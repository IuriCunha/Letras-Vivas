"""Gera os sons das letras e as sílabas (método fônico) em assets/www/sons.

Uso:  python gerar_sons.py VOZ.onnx [--asr PASTA_WHISPER] [--so silabas|letras] [--parte i/n] [--refazer]

VOZ.onnx: voz Piper pt_BR-cadu-medium com a saída de alinhamento
          (python -m piper_tts.patch_voice_with_alignment ...), com o .onnx.json ao lado.
--asr:    pasta do sherpa-onnx-whisper-small; escolhe, entre várias versões, a mais bem reconhecida.

Só gera o que falta. As sílabas vêm de "falaSilabas" (ou "silabas") do palavras.json.
Escrita da fala: é/ó = som aberto, e/o = som fechado, z = som de Z (CASA -> "ca", "za").
Dependências: numpy, onnxruntime, sherpa-onnx (só com --asr) e ffmpeg.
"""
import argparse, json, re, subprocess, unicodedata
from pathlib import Path
import numpy as np
import onnxruntime as ort

WWW = Path(__file__).resolve().parent.parent / "app/src/main/assets/www"
SR = 22050
RITMO = 0.72  # velocidade final de sílabas, vogais e consoantes curtas (1 = original)

VOGAIS = {"a": "a", "á": "a", "â": "a", "ã": "ɐ̃", "e": "e", "ê": "e", "é": "ɛ", "i": "i", "í": "i", "y": "i",
          "o": "o", "ô": "o", "ó": "ɔ", "õ": "õ", "u": "u", "ú": "u", "w": "u"}
# LH e NH: esta voz pronuncia "lj" e "nj" melhor do que "ʎ" e "ɲ" em sílaba solta.
CONSOANTES = [("lh", "lj"), ("nh", "nj"), ("ch", "ʃ"), ("rr", "x"), ("ss", "s"), ("b", "b"), ("d", "d"), ("f", "f"),
              ("j", "ʒ"), ("k", "k"), ("q", "k"), ("l", "l"), ("m", "m"), ("n", "n"), ("p", "p"), ("s", "s"), ("ç", "s"),
              ("t", "t"), ("v", "v"), ("x", "ʃ"), ("z", "z"), ("h", "")]
# Sons das letras: consoantes que se prolongam e consoantes curtas (com um "â" breve).
LONGAS = {"f": "f", "j": "ʒ", "l": "l", "m": "m", "n": "n", "nh": "ɲ", "rr": "x", "s": "s", "v": "v", "x": "ʃ", "z": "z"}
CURTAS = {"b": "b", "k": "k", "d": "d", "g": "ɡ", "lh": "lj", "p": "p", "r": "ɾ", "t": "t"}
SONS_VOGAIS = ["a", "ã", "é", "e", "i", "ó", "o", "õ", "u"]


def nome_arquivo(texto):
    """Mesma regra de nomeDoSom() no jogo.js: acentos viram números."""
    marcas = {"\u0301": "1", "\u0302": "2", "\u0303": "3", "\u0327": "4"}
    return "".join(marcas.get(c, c) for c in unicodedata.normalize("NFD", texto)) + ".mp3"


def ipa_da_silaba(s):
    if "ch" not in s:
        s = re.sub(r"c(?=[eéêií])", "s", s).replace("c", "k")
    s = re.sub(r"qu(?=[eéêií])", "k", s)
    s = re.sub(r"[qg]u(?=[aáãoó])", lambda m: m[0][0].replace("q", "k") + "w", s)
    saida, i = "", 0
    while i < len(s):
        c, depois = s[i], s[i + 1:i + 2]
        if s.startswith("ão", i):
            saida, i = saida + "ˈɐ̃ʊ̃", i + 2
        elif s.startswith("em", i):
            saida, i = saida + "ˈeɪm", i + 2
        elif c in "iuyw" and depois and depois in VOGAIS and "ˈ" not in saida and not (c == "i" and depois == "u"):
            saida, i = saida + ("j" if c in "iy" else "w"), i + 1  # IO, UÓ: vogal de apoio
        elif c in VOGAIS:
            if "ˈ" in saida:
                saida += {"i": "ɪ", "u": "ʊ", "a": "ɐ"}.get(c, VOGAIS[c])
            else:
                nasal = "\u0303" if c in "aeou" and depois in ("m", "n") and s[i + 2:i + 3] != "h" else ""
                saida += "ˈ" + ("ɐ" if c == "a" and nasal else VOGAIS[c]) + nasal
            i += 1
        elif c == "g":
            saida, i = saida + ("ʒ" if depois in tuple("eéêií") else "ɡ"), i + 1
        elif c == "r" and depois != "r":
            saida, i = saida + "ɾ", i + 1  # som de R forte: escrever "rr" na fala
        elif c == "l" and i == len(s) - 1:
            saida, i = saida + "w", i + 1
        else:
            letras, som = next(k for k in CONSOANTES if s.startswith(k[0], i))
            saida, i = saida + som, i + len(letras)
    # "ô" solto fica mais claro com um "u" breve no fim (BO, LO).
    return saida + "ʊ" if saida.endswith("ˈo") and len(saida) > 2 else saida


class Voz:
    def __init__(self, caminho):
        self.mapa = json.load(open(caminho + ".json"))["phoneme_id_map"]
        opcoes = ort.SessionOptions()
        opcoes.intra_op_num_threads = 1
        self.sessao = ort.InferenceSession(caminho, opcoes)

    def falar(self, ipa, lentidao):
        """Devolve o áudio e, para cada fonema, (símbolo, início, fim) em amostras."""
        ipa = unicodedata.normalize("NFD", ipa)
        ids = self.mapa["^"] + [0]
        for p in ipa:
            ids += self.mapa[p] + [0]
        ids += self.mapa["$"]
        audio, larguras = self.sessao.run(None, {
            "input": np.array([ids], dtype=np.int64),
            "input_lengths": np.array([len(ids)], dtype=np.int64),
            "scales": np.array([0.4, lentidao, 0.3], dtype=np.float32),
        })
        t = np.concatenate([[0], np.cumsum(larguras.squeeze() * 256)]).astype(int)
        return audio.squeeze(), [(p, t[2 + 2 * i], t[4 + 2 * i]) for i, p in enumerate(ipa)]


def aparar(x, limite=0.012, entrada=0.004, inicio=True):
    """Tira o silêncio das pontas, iguala o volume e suaviza o começo e o fim."""
    n = SR // 200
    energia = np.array([np.sqrt(np.mean(x[i:i + n] ** 2)) for i in range(0, max(1, len(x) - n), n)])
    vivos = np.where(energia > limite * energia.max() + 1e-5)[0]
    x = x[(max(0, vivos[0] - 3) if inicio else 0) * n:(vivos[-1] + 5) * n].copy()
    a, b = min(len(x) // 4, int(entrada * SR)), min(len(x) // 3, SR // 50)
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b)
    return x / np.abs(x).max() * 0.85


def desacelerar(x):
    """Deixa a fala mais calma, sem mudar o tom."""
    return esticar(x, len(x) / SR / RITMO)


def recorte_silaba(voz, ipa, tentativa):
    lentidao = (1.15, 1.35, 1.55)[tentativa % 3]
    vogal = ipa[0] == "ˈ"
    # Vogal começa suave, sem estalo; consoante mantém o começo, que pode ser bem fraco (R, P, NH).
    op = {"entrada": 0.05 if vogal else 0.004, "inicio": vogal}
    antes = SR // 20 if vogal else SR // 100
    # Alterna: após uma pausa / logo depois de uma vogal (melhor para LH, NH, R) /
    # no início de uma palavra, cortando antes do "p" seguinte.
    if tentativa % 5 > 2:
        audio, al = voz.falar(f"ˈa, {ipa}pɐ, ˈa.", lentidao)
        ini = next(f for p, _, f in al if p == ",")
        fim = [i for p, i, _ in al if p == "p"][-1]
        return aparar(audio[ini - antes:fim - SR // 30], **op)  # sem o fechar dos lábios
    if tentativa % 5 < 2:
        frase, alvo = f"ˈa, {ipa}, {ipa}, ˈa.", 2
        audio, al = voz.falar(frase, lentidao)
        v = [k for k, (p, _, _) in enumerate(al) if p == ","]
        return aparar(audio[al[v[alvo - 1]][2] - antes:al[v[alvo]][2]], **op)
    audio, al = voz.falar(f"ɐ{ipa}, ˈa.", lentidao)
    fim = next(k for k, (p, _, _) in enumerate(al) if p == ",")
    return aparar(audio[al[1][1]:al[fim][2]], **op)


def limpar(texto):
    t = "".join(c for c in unicodedata.normalize("NFD", texto.lower()) if c.isalpha() or c in " ,.-!?\u0303")
    return [p for p in re.split(r"[ ,.\-!?]+", t) if p]


def distancia(a, b):
    linha = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        nova = [i]
        for j, cb in enumerate(b, 1):
            nova.append(min(linha[j] + 1, nova[-1] + 1, linha[j - 1] + (ca != cb)))
        linha = nova
    return linha[-1]


def grafias(s):
    base = "".join(limpar(s))
    formas = {base}
    for a, b in [("k", "c"), ("c", "k"), ("lh", "li"), ("lh", "ll"), ("a\u0303o", "ao"), ("en", "em"), ("s", "z")]:
        formas |= {f.replace(a, b) for f in formas if not (a == "s" and f.startswith("s"))}
    return formas


class Ouvido:
    def __init__(self, pasta):
        import sherpa_onnx
        self.r = sherpa_onnx.OfflineRecognizer.from_whisper(
            encoder=f"{pasta}/small-encoder.onnx", decoder=f"{pasta}/small-decoder.int8.onnx",
            tokens=f"{pasta}/small-tokens.txt", language="pt", task="transcribe", num_threads=1)

    def ouvir(self, x):
        pausa = np.zeros(SR // 4, dtype=np.float32)
        fluxo = self.r.create_stream()
        fluxo.accept_waveform(SR, np.concatenate([pausa, x, pausa, x, pausa, x, pausa]).astype(np.float32))
        self.r.decode_stream(fluxo)
        return fluxo.result.text.strip()

    def erro(self, x, silaba):
        ouvido = self.ouvir(x)
        partes = limpar(ouvido)[:3] or ["????"]
        return np.mean([min(distancia(p, g) for g in grafias(silaba)) for p in partes]), ouvido


def salvar(x, destino):
    destino.parent.mkdir(parents=True, exist_ok=True)
    x = np.concatenate([np.zeros(SR // 50), x, np.zeros(SR // 25)])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "48k", "-map_metadata", "-1", str(destino)],
                   input=x.astype(np.float32).tobytes(), check=True)


def esticar(x, segundos):
    """Prolonga um trecho estável sem mudar o tom (ffmpeg atempo)."""
    fator, filtros = len(x) / SR / segundos, []
    while fator < 0.5:
        filtros.append("atempo=0.5")
        fator /= 0.5
    filtros.append(f"atempo={min(fator, 1):.4f}")
    cru = ["-f", "f32le", "-ar", str(SR), "-ac", "1"]
    r = subprocess.run(["ffmpeg", "-v", "error", *cru, "-i", "-", "-af", ",".join(filtros), *cru, "-"],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32)


def som_da_letra(voz, letra):
    if letra in LONGAS:
        audio, al = voz.falar(f"ˈa{LONGAS[letra]}ˈa.", 3.5)
        _, i, f = al[2]
        folga = (f - i) // 6
        x = esticar(audio[i + folga:f - folga], 1.0)
        m = SR // 20
        x = x[:int(0.85 * SR)].copy()
        x[:m] *= np.linspace(0, 1, m)
        x[-2 * m:] *= np.linspace(1, 0, 2 * m)
        return x / np.abs(x).max() * 0.7
    if letra in CURTAS:
        audio, al = voz.falar(f"ˈa, {CURTAS[letra]}ə, ˈa.", 0.9)
        v = [k for k, (p, _, _) in enumerate(al) if p == ","]
        return aparar(audio[al[v[0]][2] - SR // 20:al[v[1]][2]])
    return None  # vogais: tratadas como sílabas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("voz")
    ap.add_argument("--asr")
    ap.add_argument("--so", choices=["silabas", "letras"])
    ap.add_argument("--parte", default="0/1")
    ap.add_argument("--refazer", action="store_true")
    ap.add_argument("--tentativas", type=int, default=12)
    op = ap.parse_args()
    voz, ouvido = Voz(op.voz), Ouvido(op.asr) if op.asr else None
    i, n = map(int, op.parte.split("/"))

    tarefas = []
    if op.so != "letras":
        dados = json.loads((WWW / "palavras.json").read_text(encoding="utf-8"))
        silabas = {s.lower() for p in dados["palavras"] for s in p.get("falaSilabas", p["silabas"])}
        tarefas += [("silabas", s) for s in sorted(silabas)]
    if op.so != "silabas":
        tarefas += [("letras", s) for s in [*LONGAS, *CURTAS, *SONS_VOGAIS]]

    for tipo, texto in tarefas[i::n]:
        destino = WWW / "sons" / tipo / nome_arquivo(texto)
        if destino.exists() and not op.refazer:
            continue
        if tipo == "letras" and texto not in SONS_VOGAIS:
            x, nota = som_da_letra(voz, texto), "-"
        else:
            ipa, melhor = ipa_da_silaba(texto), None
            for t in range(op.tentativas if ouvido else 1):
                candidato = recorte_silaba(voz, ipa, t)
                erro, ouvi = ouvido.erro(candidato, texto) if ouvido else (0, "")
                if melhor is None or erro < melhor[0]:
                    melhor = (erro, ouvi, candidato)
                if erro == 0:
                    break
            x, nota = melhor[2], f"erro {melhor[0]:.2f} ouvido {melhor[1]!r}"
        if tipo == "silabas" or texto not in LONGAS:
            x = desacelerar(x)
        salvar(x, destino)
        print(f"{tipo:8} {texto:5} {destino.name:10} {len(x) / SR:.2f}s {nota}", flush=True)


if __name__ == "__main__":
    main()
