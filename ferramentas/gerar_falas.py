"""Grava as palavras e as frases do palavras.json em assets/www/sons (palavras/ e frases/).

Uso:  python gerar_falas.py PASTA_SUPERTONIC [--asr PASTA_WHISPER] [--so PALAVRA,...] [--parte i/n] [--refazer]

PASTA_SUPERTONIC: modelo sherpa-onnx-supertonic-3-tts-int8 (sherpa-onnx, versão "tts-models").
--asr: pasta do sherpa-onnx-whisper-small; escolhe, entre várias versões, a mais bem reconhecida.

Só gera o que falta. ESCRITA traz a grafia usada só para a voz, quando a original soa errada.
Dependências: numpy, sherpa-onnx e ffmpeg.
"""
import argparse, difflib, json, re, subprocess, unicodedata
from pathlib import Path
import numpy as np
import sherpa_onnx as so

WWW = Path(__file__).resolve().parent.parent / "app/src/main/assets/www"
VOZ = 0            # "Supertonic A", escolhida pelo responsável pelo projeto
RITMO_PALAVRA, RITMO_FRASE = 0.65, 0.7  # 1 = velocidade normal da voz
ESCRITA = {"xale": "chale", "xampu": "champu", "ioiô": "yoyô"}


def nome_arquivo(texto):
    """Mesma regra de nomeDoSom() no jogo.js: acentos viram números."""
    marcas = {"\u0301": "1", "\u0302": "2", "\u0303": "3", "\u0327": "4"}
    return "".join(marcas.get(c, c) for c in unicodedata.normalize("NFD", texto)) + ".mp3"


def carregar_voz(pasta, fios):
    p = Path(pasta)
    c = so.OfflineTtsConfig()
    c.model.supertonic = so.OfflineTtsSupertonicModelConfig(
        duration_predictor=str(p / "duration_predictor.int8.onnx"), text_encoder=str(p / "text_encoder.int8.onnx"),
        vector_estimator=str(p / "vector_estimator.int8.onnx"), vocoder=str(p / "vocoder.int8.onnx"),
        tts_json=str(p / "tts.json"), unicode_indexer=str(p / "unicode_indexer.bin"), voice_style=str(p / "voice.bin"))
    c.model.num_threads = fios
    return so.OfflineTts(c)


def falar(voz, texto, ritmo):
    g = so.GenerationConfig()
    g.sid, g.speed, g.num_steps, g.extra = VOZ, ritmo, 12, {"lang": "pt"}
    a = np.asarray(voz.generate(texto, g).samples, dtype=np.float32)
    return aparar(a, voz.sample_rate), voz.sample_rate


def aparar(a, sr):
    """Tira o silêncio das pontas, com folga para não cortar sons fracos."""
    alto = np.flatnonzero(np.abs(a) > 0.01)
    if not len(alto):
        return a
    a = a[max(0, alto[0] - int(sr * 0.08)): alto[-1] + int(sr * 0.15)].copy()
    n = int(sr * 0.02)
    a[:n] *= np.linspace(0, 1, n)
    a[-n:] *= np.linspace(1, 0, n)
    return a


def carregar_ouvido(pasta):
    p = Path(pasta)
    r = so.OfflineRecognizer.from_whisper(encoder=str(p / "small-encoder.onnx"), decoder=str(p / "small-decoder.int8.onnx"),
                                          tokens=str(p / "small-tokens.txt"), language="pt", task="transcribe", num_threads=1)

    def ouvir(a, sr):
        s, z = r.create_stream(), np.zeros(sr // 2, dtype=np.float32)
        s.accept_waveform(sr, np.concatenate([z, a, z]))
        r.decode_stream(s)
        return s.result.text.strip()
    return ouvir


def limpo(t):
    t = "".join(c for c in unicodedata.normalize("NFD", t.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z]", "", t)


def gravar(a, sr, destino):
    destino.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
                    "-af", "loudnorm=I=-18:TP=-2", "-ar", "24000", "-b:a", "48k", str(destino)],
                   input=a.tobytes(), check=True)


def main():
    o = argparse.ArgumentParser()
    o.add_argument("modelo")
    o.add_argument("--asr")
    o.add_argument("--so")
    o.add_argument("--parte", default="0/1")
    o.add_argument("--tentativas", type=int, default=3)
    o.add_argument("--refazer", action="store_true")
    o = o.parse_args()

    itens = [("frases/muito-bem.mp3", "Muito bem!", RITMO_FRASE), ("letras/h.mp3", "Agá.", RITMO_PALAVRA)]
    for p in json.loads((WWW / "palavras.json").read_text(encoding="utf8"))["palavras"]:
        nome = p["palavra"].lower()
        if o.so and p["palavra"] not in o.so.split(","):
            continue
        itens.append(("palavras/" + nome_arquivo(nome), nome.capitalize() + ".", RITMO_PALAVRA))
        itens.append(("frases/" + nome_arquivo(nome), p["frase"], RITMO_FRASE))
    i, n = map(int, o.parte.split("/"))

    voz, ouvir = carregar_voz(o.modelo, 1), carregar_ouvido(o.asr) if o.asr else None
    for arquivo, texto, ritmo in itens[i::n]:
        destino = WWW / "sons" / arquivo
        if destino.exists() and not o.refazer:
            continue
        dito = texto
        for de, para in ESCRITA.items():
            dito = re.sub(rf"\b{de}\b", para, dito, flags=re.I)
        melhor = None
        for _ in range(o.tentativas if ouvir else 1):
            a, sr = falar(voz, dito, ritmo)
            escutado = ouvir(a, sr) if ouvir else ""
            nota = difflib.SequenceMatcher(None, limpo(texto), limpo(escutado)).ratio()
            if melhor is None or nota > melhor[0]:
                melhor = (nota, escutado, a, sr)
            if nota == 1:
                break
        gravar(melhor[2], melhor[3], destino)
        print(f"@@ {melhor[0]:.2f} {len(melhor[2]) / melhor[3]:.1f}s {arquivo} | {texto} -> {melhor[1]}", flush=True)


if __name__ == "__main__":
    main()
