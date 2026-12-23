"use strict";
(function () {
  const $ = (id) => document.getElementById(id);
  const CORES = ["#f0503c", "#8a4fd0", "#e8871e", "#1c86d1", "#d93b86", "#17936b"];
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

  /* ---------- Voz ---------- */
  const falas = new Map();
  let ultimaFala = 0;

  // Resolve quando a fala termina. O limite evita que o jogo trave se a voz não responder.
  function falar(texto, rapida) {
    const id = ++ultimaFala;
    pararSom();
    return new Promise((ok) => {
      const fim = () => { clearTimeout(limite); falas.delete(id); ok(); };
      const limite = setTimeout(fim, 6000);
      falas.forEach((encerrar) => encerrar()); // a fala nova substitui a anterior
      falas.set(id, fim);
      if (window.Android) Android.falar(id, texto, !!rapida);
      else setTimeout(fim, 700); // teste no navegador, sem voz
    });
  }
  function calar() { if (window.Android) Android.calar(); }

  /* ---------- Sons gravados: letras e sílabas (método fônico), palavras e frases ---------- */
  let audio = null;
  function ligarAudio() {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    return audio;
  }

  // Mesma regra de nome_arquivo() em ferramentas/gerar_sons.py: acentos viram números.
  const MARCAS = { "\u0301": "1", "\u0302": "2", "\u0303": "3", "\u0327": "4" };
  function nomeDoSom(texto) {
    return texto.normalize("NFD").replace(/[\u0301\u0302\u0303\u0327]/g, (m) => MARCAS[m]) + ".mp3";
  }

  const gravados = new Map(); // caminho -> promessa do áudio (null se o arquivo não existe)
  function carregarSom(caminho) {
    if (!gravados.has(caminho)) {
      gravados.set(caminho, fetch("sons/" + caminho)
        .then((r) => { if (!r.ok) throw new Error(caminho); return r.arrayBuffer(); })
        .then((dados) => new Promise((ok, erro) => ligarAudio().decodeAudioData(dados, ok, erro)))
        .catch(() => null));
    }
    return gravados.get(caminho);
  }

  let somAtual = null;
  let pedidoDeSom = 0;
  function pararSom() {
    pedidoDeSom++;
    if (somAtual) { const s = somAtual; somAtual = null; s.parar(); }
  }

  // Toca o som gravado; se não existir, usa a voz do aparelho com o texto de reserva.
  async function tocarSom(caminho, reserva, rapida = true) {
    pararSom();
    const pedido = pedidoDeSom;
    calar();
    const dados = await carregarSom(caminho);
    if (pedido !== pedidoDeSom) return;
    if (!dados) { await falar(reserva, rapida); return; }
    await new Promise((ok) => {
      const fonte = ligarAudio().createBufferSource();
      const limite = setTimeout(ok, dados.duration * 1000 + 500);
      const fim = () => { clearTimeout(limite); ok(); };
      fonte.buffer = dados;
      fonte.connect(audio.destination);
      fonte.onended = fim;
      somAtual = { parar: () => { fonte.onended = null; try { fonte.stop(); } catch (e) { /* já parou */ } fim(); } };
      fonte.start();
    });
  }

  const caminhoLetra = (som) => "letras/" + nomeDoSom(som);
  const caminhoSilaba = (fala) => "silabas/" + nomeDoSom(fala);
  const caminhoPalavra = (p) => "palavras/" + nomeDoSom(p.palavra.toLowerCase());
  const caminhoFrase = (p) => "frases/" + nomeDoSom(p.palavra.toLowerCase());
  // Sem gravação, o acento evita que a voz do aparelho soletre a sílaba ("lha" -> "lhá").
  function reservaDaSilaba(fala) {
    if (/[áéíóúâêôãõ]/.test(fala)) return fala;
    return fala.replace(/[aeiou](?=[^aeiou]*$)/, (v) => ({ a: "á", e: "ê", i: "í", o: "ô", u: "ú" })[v]);
  }
  const falasDasSilabas = (p) => p.falaSilabas || p.silabas.map((s) => s.toLowerCase());

  // Som de cada letra conforme a posição na palavra: o C de CASA é "k", o S é "z",
  // e em ABELHA tanto o L quanto o H tocam "lh". null = letra muda.
  function sonsDaPalavra(p) {
    // "rró" e "ssou" só reforçam o som da sílaba; aqui voltam a ter uma letra só.
    const falas = falasDasSilabas(p).map((f) => f.replace(/^(rr|ss)/, (par) => par[0]));
    const t = p.silabas.map((s, i) => (falas[i].length === s.length ? falas[i] : s.toLowerCase())).join("");
    const vogal = /[aeiouáéíóúâêôãõyw]/, branda = /[eéêií]/;
    const pares = { lh: "lh", nh: "nh", ch: "x", rr: "rr", ss: "s" };
    const simples = { "á": "a", "â": "a", "ê": "e", "í": "i", y: "i", "ô": "o", "ú": "u", w: "u", q: "k", "ç": "s" };
    return t.split("").map((c, i) => {
      const antes = t[i - 1] || "", depois = t[i + 1] || "";
      if (pares[c + depois]) return pares[c + depois];
      if (pares[antes + c]) return pares[antes + c];
      if (c === "h") return null;
      if (c === "u" && (antes === "q" || antes === "g") && branda.test(depois)) return antes === "q" ? "k" : "g";
      if (c === "c") return branda.test(depois) ? "s" : "k";
      if (c === "g") return branda.test(depois) ? "j" : "g";
      if (c === "r") return !antes || /[nls]/.test(antes) || !vogal.test(depois) ? "rr" : "r";
      if (c === "l") return vogal.test(depois) ? "l" : "u";
      return simples[c] || c;
    });
  }
  function tocarLetra(letra, som) {
    const nome = dados.letras[letra] || letra;
    return tocarSom(som ? caminhoLetra(som) : "letras/h.mp3", nome); // H mudo: diz "agá"
  }
  // Som principal da letra, usado no painel. Vogais no som aberto.
  const SOM_PRINCIPAL = { C: "k", E: "é", O: "ó", Q: "k", R: "rr", W: "u", Y: "i", H: null };
  const somPrincipal = (letra) => (letra in SOM_PRINCIPAL ? SOM_PRINCIPAL[letra] : letra.toLowerCase());

  /* ---------- Som de acerto (gerado na hora, sem arquivos) ---------- */
  function tocarNotas(notas) {
    try {
      ligarAudio();
      notas.forEach((freq, i) => {
        const t = audio.currentTime + i * 0.1;
        const nota = audio.createOscillator(), volume = audio.createGain();
        nota.type = "triangle";
        nota.frequency.value = freq;
        volume.gain.setValueAtTime(0.0001, t);
        volume.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        nota.connect(volume);
        volume.connect(audio.destination);
        nota.start(t);
        nota.stop(t + 0.4);
      });
    } catch (e) { /* sem áudio, o jogo continua */ }
  }

  function estrelas(x, y, quantas) {
    for (let i = 0; i < quantas; i++) {
      const e = document.createElement("div");
      e.className = "estrela";
      e.innerHTML = '<svg viewBox="0 0 24 24"><path fill="' + (i % 2 ? "#ffd23f" : "#fff") +
        '" stroke="#26415a" stroke-width="1" d="M12 2l3 7 7 .6-5.4 4.7L18.3 21.5 12 17.6 5.7 21.5l1.7-7.2L2 9.6 9 9z"/></svg>';
      $("area").appendChild(e);
      const ang = (i / quantas) * 2 * Math.PI, dist = 70 + Math.random() * 60;
      const de = "translate(" + (x - 17) + "px," + (y - 17) + "px)";
      const ate = "translate(" + (x - 17 + Math.cos(ang) * dist) + "px," + (y - 17 + Math.sin(ang) * dist) + "px)";
      e.animate([{ transform: de + " scale(.2)", opacity: 1 }, { transform: ate + " scale(1) rotate(160deg)", opacity: 0 }],
        { duration: 800, easing: "ease-out" }).onfinish = () => e.remove();
    }
  }

  /* ---------- Jogo ---------- */
  let dados = null;
  let nivel = 1;       // nível mostrado no alfabeto
  let letraDaFase = "A";
  let alfabeto = [];   // todas as palavras, na ordem: nível 1 de A a Z, depois nível 2
  let modo = "sorteio"; // sorteio | alfabeto
  let caminho = [];    // sequência em jogo: { palavra, lote }
  let atual = 0;       // posição no caminho
  let palavra = null;  // item do palavras.json
  let letras = [];     // { el, letra, contorno, casa: {x, y}, u, v }
  let contornos = [];  // { el, letra, x, y, ocupado }
  let lado = 0;        // tamanho de cada letra
  let fase = "inicio"; // inicio | alfabeto | palavras | mostrando | montando | silabas | cena | festa
  let narrando = false; // durante a narração, toques não interrompem a fala
  let partida = 0;     // muda ao sair ou recomeçar; passos atrasados da partida antiga param

  function desenho(letra, cor) {
    const fill = cor ? ' fill="' + cor + '"' : "";
    return '<svg viewBox="0 0 100 100"><text x="50" y="89"' + fill + ">" + letra + "</text></svg>";
  }
  function criar(classe, letra, cor) {
    const el = document.createElement("div");
    el.className = classe;
    el.innerHTML = desenho(letra, cor);
    $("area").appendChild(el);
    return el;
  }
  function mover(el, x, y, escala) { el.style.transform = "translate(" + x + "px," + y + "px) scale(" + (escala || 1) + ")"; }

  function embaralhar(lista) {
    for (let i = lista.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const troca = lista[i]; lista[i] = lista[j]; lista[j] = troca;
    }
    return lista;
  }

  // Palavra montada: separada em sílabas ou, na cena, menor e acima da frase.
  function arrumarMontada(L, A) {
    const n = letras.length, espaco = fase === "silabas" ? 0.45 : 0;
    const vaos = espaco * (palavra.silabas.length - 1);
    const novo = Math.min(lado, (L * 0.94) / (n + vaos), fase === "cena" ? A * 0.24 : lado);
    const inicioX = (L - novo * (n + vaos)) / 2;
    const y = fase === "cena" ? A * 0.6 : contornos[0].y + (lado - novo) / 2;
    letras.forEach((l) => {
      const i = contornos.indexOf(l.contorno);
      mover(l.el, inicioX + novo * (i + espaco * silabaDa(i)), y, novo / lado);
    });
  }
  function silabaDa(posicao) {
    let fim = 0;
    return palavra.silabas.findIndex((s) => (fim += s.length) > posicao);
  }

  // Recalcula tudo pelo tamanho da tela: contornos embaixo, letras espalhadas em cima.
  function arrumar() {
    if (!letras.length) return;
    const L = $("area").clientWidth, A = $("area").clientHeight, n = letras.length;
    const margem = 112; // espaço dos botões nos cantos de cima
    const ladoCom = (k) => Math.min((L * 0.9) / n, (L - 2 * margem) / Math.ceil(n / k), A * (k === 1 ? 0.4 : 0.29), 300);
    const linhas = ladoCom(2) > ladoCom(1) ? 2 : 1;
    lado = ladoCom(linhas);

    const inicioX = (L - lado * n) / 2, contornoY = A * 0.95 - lado;
    contornos.forEach((c, i) => {
      c.x = inicioX + i * lado;
      c.y = contornoY;
      c.el.style.width = c.el.style.height = lado + "px";
      mover(c.el, c.x, c.y);
    });

    const altura = (contornoY - A * 0.04) / linhas;
    letras.forEach((l) => {
      const linha = l.vaga % linhas, coluna = Math.floor(l.vaga / linhas);
      const colunas = Math.ceil((n - linha) / linhas);
      const largura = (L - 2 * margem) / colunas;
      const folgaX = Math.max(0, largura - lado), folgaY = Math.max(0, altura - lado);
      l.casa = {
        x: margem + coluna * largura + (largura - lado) / 2 + (l.u - 0.5) * folgaX * 0.6,
        y: A * 0.04 + linha * altura + l.v * folgaY,
      };
      l.el.style.width = l.el.style.height = lado + "px";
      if (fase === "silabas" || fase === "cena") return; // posicionadas por arrumarMontada
      if (l.contorno) mover(l.el, l.contorno.x, l.contorno.y);
      else if (fase === "mostrando") { const c = contornos[l.ordem]; mover(l.el, c.x, (A - lado) / 2); }
      else mover(l.el, l.casa.x, l.casa.y);
    });
    if (fase === "silabas" || fase === "cena") arrumarMontada(L, A);
  }

  function mostrarTela(id) {
    ["inicio", "alfabeto", "palavras", "palco", "festa", "adulto"].forEach((t) => { $(t).hidden = t !== id; });
    $("proxima").hidden = id === "inicio" || id === "adulto";
    convidar(id !== "palco");
    $("confirmar").hidden = true;
  }
  const dizerPalavra = () => tocarSom(caminhoPalavra(palavra), palavra.fala || palavra.palavra.toLowerCase(), false);
  const dizerFrase = () => tocarSom(caminhoFrase(palavra), palavra.frase, false);

  /* Navegação: início > alfabeto > palavras da letra > jogo > festa */
  const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const corDaLetra = (letra) => CORES[ALFABETO.indexOf(letra) % CORES.length];
  const inicial = (p) => p.palavra[0].normalize("NFD")[0];
  const palavrasDe = (n, letra) => dados.palavras.filter((p) => p.nivel === n && inicial(p) === letra);

  // Dois caminhos, em trechos ("lotes") que terminam em festa:
  // - alfabeto: todas as palavras em ordem; o lote é a letra (nível 1) ou 4 palavras (nível 2);
  // - sorteio: uma palavra por letra, de A a Z; festa a cada 5 letras.
  function montarAlfabeto() {
    alfabeto = [];
    [1, 2].forEach((n) => {
      let i = 0;
      ALFABETO.forEach((letra) => palavrasDe(n, letra).forEach((p) => {
        alfabeto.push({ palavra: p, lote: n === 1 ? "1" + letra : "2-" + Math.floor(i++ / 4) });
      }));
    });
  }

  const jaSorteadas = new Set(); // só repete depois de passar por todas as palavras da letra
  function sortear(n) {
    const escolhidas = [];
    ALFABETO.forEach((letra) => {
      const todas = palavrasDe(n, letra);
      if (!todas.length) return;
      let novas = todas.filter((p) => !jaSorteadas.has(p));
      if (!novas.length) { todas.forEach((p) => jaSorteadas.delete(p)); novas = todas; }
      const p = novas[Math.floor(Math.random() * novas.length)];
      jaSorteadas.add(p);
      escolhidas.push(p);
    });
    return escolhidas.map((p, i) => ({ palavra: p, lote: "s" + n + "-" + Math.min(Math.floor(i / 5), 4) }));
  }

  function jogarSorteio(n) {
    modo = "sorteio";
    caminho = sortear(n);
    comecar(0);
  }
  function jogarAlfabeto(p) {
    modo = "alfabeto";
    caminho = alfabeto;
    comecar(alfabeto.findIndex((x) => x.palavra === p));
  }

  // A seta avança sempre, do ponto em que a criança está.
  function avancar() {
    if (fase === "alfabeto") jogarAlfabeto(alfabeto.find((x) => x.palavra.nivel === nivel).palavra);
    else if (fase === "palavras") jogarAlfabeto(palavrasDe(1, letraDaFase)[0]);
    else if (fase === "cena" && !narrando && fimDoLote()) festejar();
    else if (atual + 1 < caminho.length) comecar(atual + 1);
    else if (modo === "sorteio") jogarSorteio(3 - palavra.nivel); // Z: novo sorteio, no outro nível
    else comecar(0);
  }
  const fimDoLote = () => atual + 1 === caminho.length || caminho[atual + 1].lote !== caminho[atual].lote;
  // Libera a seta e chama a atenção para ela só quando é hora de avançar.
  // Durante a palavra ela fica no mesmo lugar, apagada e sem ação.
  function convidar(sim) {
    $("proxima").classList.toggle("convida", sim);
    $("proxima").disabled = !sim;
  }

  function sair(novaFase) {
    partida++;
    fase = novaFase;
    narrando = false;
    pararSom();
    calar();
    limparArea();
    mostrarTela(novaFase);
  }

  const ESTRELA = "M50 18l9.5 21 23 2.5-17 15.5 4.8 22.5L50 68 29.7 79.5l4.8-22.5-17-15.5 23-2.5z";
  function abrirAlfabeto() {
    $("letras").innerHTML = "";
    ALFABETO.forEach((letra) => {
      const b = document.createElement("button"), lista = palavrasDe(nivel, letra);
      b.innerHTML = desenho(letra, corDaLetra(letra));
      b.setAttribute("aria-label", "Letra " + letra);
      b.disabled = !lista.length;
      b.addEventListener("click", () => {
        if (nivel === 1) abrirPalavras(letra);
        else jogarAlfabeto(lista[0]);
      });
      $("letras").appendChild(b);
    });
    // Uma estrela no nível 1, duas no nível 2.
    $("nivel").firstElementChild.innerHTML = nivel === 1
      ? '<path d="' + ESTRELA + '"/>'
      : '<path transform="translate(4 24) scale(.52)" d="' + ESTRELA + '"/><path transform="translate(44 24) scale(.52)" d="' + ESTRELA + '"/>';
    sair("alfabeto");
  }

  // Sair do jogo sempre pede confirmação, para um toque sem querer não perder a palavra.
  function perguntarSaida() { $("confirmar").hidden = false; }

  // Do jogo, volta ao início (sorteio), aos cartões da letra (nível 1) ou ao alfabeto (nível 2).
  function voltarDoJogo() {
    if (modo === "sorteio") sair("inicio");
    else if (palavra.nivel === 1) abrirPalavras(inicial(palavra));
    else abrirAlfabeto();
  }

  function abrirPalavras(letra) {
    letraDaFase = letra;
    $("letra-da-fase").innerHTML = desenho(letra, corDaLetra(letra));
    $("cartoes").innerHTML = "";
    palavrasDe(1, letra).forEach((p) => {
      const b = document.createElement("button"), img = document.createElement("img"), nome = document.createElement("span");
      img.src = "imagens/" + p.imagem;
      img.alt = "";
      nome.textContent = p.palavra;
      b.appendChild(img);
      b.appendChild(nome);
      b.addEventListener("click", () => jogarAlfabeto(p));
      $("cartoes").appendChild(b);
    });
    sair("palavras");
    tocarLetra(letra, somPrincipal(letra));
  }

  async function comecar(posicao) {
    const minha = ++partida;
    atual = posicao;
    palavra = caminho[atual].palavra;
    nivel = palavra.nivel;
    pararSom();
    calar();
    narrando = false;
    fase = "mostrando";
    mostrarTela("palco");
    ["de-novo", "cena", "frase"].forEach((id) => { $(id).hidden = true; });
    $("imagem").src = "imagens/" + palavra.imagem; // já carrega para a cena
    $("imagem").className = palavra.animacao;
    $("area").innerHTML = "";

    const todas = palavra.palavra.split("");
    const sons = sonsDaPalavra(palavra);
    sons.forEach((s) => { if (s) carregarSom(caminhoLetra(s)); });
    falasDasSilabas(palavra).forEach((s) => carregarSom(caminhoSilaba(s)));
    carregarSom(caminhoPalavra(palavra));
    carregarSom(caminhoFrase(palavra));
    const vagas = embaralhar(todas.map((_, i) => i));
    contornos = todas.map((letra) => ({ el: criar("contorno", letra), letra: letra, ocupado: false }));
    letras = todas.map((letra, i) => ({
      el: criar("letra", letra, CORES[i % CORES.length]),
      letra: letra, som: sons[i], ordem: i, vaga: vagas[i], u: Math.random(), v: Math.random(), contorno: null,
    }));
    contornos.forEach((c) => { c.el.hidden = true; });
    arrumar();
    letras.forEach(prepararArrasto);

    await espera(400);
    if (minha !== partida) return;
    await Promise.all([dizerPalavra(), espera(1300)]);
    if (minha !== partida) return;

    fase = "montando";
    contornos.forEach((c) => { c.el.hidden = false; });
    letras.forEach((l) => l.el.classList.add("anda"));
    arrumar();
  }

  function prepararArrasto(l) {
    let dedo = null, dx = 0, dy = 0, x = 0, y = 0;
    l.el.addEventListener("pointerdown", (ev) => {
      if (fase === "mostrando" || narrando || dedo !== null) return;
      tocarLetra(l.letra, l.som);
      if (l.contorno) { pular(l.el); return; }
      dedo = ev.pointerId;
      l.el.setPointerCapture(dedo);
      const r = l.el.getBoundingClientRect();
      x = r.left; y = r.top;
      dx = ev.clientX - x; dy = ev.clientY - y;
      l.el.classList.remove("anda");
      l.el.classList.add("pega");
      mover(l.el, x, y);
    });
    l.el.addEventListener("pointermove", (ev) => {
      if (ev.pointerId !== dedo) return;
      x = ev.clientX - dx; y = ev.clientY - dy;
      mover(l.el, x, y);
    });
    const soltar = (ev) => {
      if (ev.pointerId !== dedo) return;
      dedo = null;
      l.el.classList.remove("pega");
      l.el.classList.add("anda");
      const alvo = ev.type === "pointerup" ? contornoPerto(l.letra, x, y) : null;
      if (alvo) encaixar(l, alvo);
      else mover(l.el, l.casa.x, l.casa.y);
    };
    l.el.addEventListener("pointerup", soltar);
    l.el.addEventListener("pointercancel", soltar);
  }

  // Letras repetidas servem em qualquer contorno igual; escolhe o livre mais próximo.
  function contornoPerto(letra, x, y) {
    let melhor = null, menor = Math.max(lado * 0.65, 48);
    contornos.forEach((c) => {
      const d = Math.hypot(c.x - x, c.y - y);
      if (!c.ocupado && c.letra === letra && d < menor) { menor = d; melhor = c; }
    });
    return melhor;
  }

  function pular(el) {
    el.classList.remove("pulo");
    void el.offsetWidth; // reinicia a animação
    el.classList.add("pulo");
  }

  function encaixar(l, c) {
    c.ocupado = true;
    l.contorno = c;
    l.el.classList.add("fixa");
    mover(l.el, c.x, c.y);
    pular(l.el);
    estrelas(c.x + lado / 2, c.y + lado / 2, 8);
    tocarNotas([660, 880]);
    if (contornos.every((k) => k.ocupado)) completar();
  }

  async function completar() {
    const minha = partida;
    narrando = true;
    await espera(700);
    if (minha !== partida) return;
    tocarNotas([523, 659, 784, 1047]);
    letras.forEach((l) => { pular(l.el); estrelas(l.contorno.x + lado / 2, l.contorno.y + lado / 2, 10); });
    await espera(500);
    if (minha !== partida) return;

    // Sílabas, uma por vez: BO - LA
    fase = "silabas";
    contornos.forEach((c) => { c.el.hidden = true; });
    arrumar();
    await espera(600);
    for (let s = 0; s < palavra.silabas.length; s++) {
      if (minha !== partida) return;
      letras.forEach((l) => {
        const daVez = silabaDa(contornos.indexOf(l.contorno)) === s;
        l.el.classList.toggle("apagada", !daVez);
        if (daVez) pular(l.el);
      });
      const fala = falasDasSilabas(palavra)[s];
      await Promise.all([tocarSom(caminhoSilaba(fala), reservaDaSilaba(fala)), espera(1400)]);
      await espera(250);
    }
    if (minha !== partida) return;

    // Palavra inteira e significado
    letras.forEach((l) => l.el.classList.remove("apagada"));
    fase = "cena";
    arrumar();
    $("cena").hidden = false;
    await Promise.all([dizerPalavra(), espera(1000)]);
    if (minha !== partida) return;
    mostrarFrase();
    await Promise.all([dizerFrase(), espera(1500)]);
    if (minha !== partida) return;
    narrando = false;
    $("de-novo").hidden = false;
    convidar(true);
  }

  // Frase em maiúsculas, com a palavra em destaque.
  function mostrarFrase() {
    const partes = palavra.frase.toUpperCase().split(/([A-ZÀ-Ý]+)/);
    $("frase").textContent = "";
    partes.forEach((texto) => {
      const el = document.createElement(texto === palavra.palavra ? "b" : "span");
      el.textContent = texto;
      $("frase").appendChild(el);
    });
    $("frase").hidden = false;
  }

  async function festejar() {
    const minha = ++partida;
    fase = "festa";
    limparArea();
    $("figuras").innerHTML = "";
    caminho.filter((x) => x.lote === caminho[atual].lote).map((x) => x.palavra).forEach((p) => {
      const img = document.createElement("img");
      img.alt = "";
      img.src = "imagens/" + p.imagem;
      $("figuras").appendChild(img);
    });
    mostrarTela("festa");
    tocarNotas([523, 659, 784, 1047, 784, 1047]);
    await espera(700);
    if (minha === partida) tocarSom("frases/muito-bem.mp3", "Muito bem!", false);
  }

  function limparArea() {
    letras = [];
    contornos = [];
    $("area").innerHTML = "";
  }


  /* ---------- Área do adulto: abre segurando a engrenagem por 3 segundos ---------- */
  const noApp = (metodo, ...valores) => { if (window.Android && Android[metodo]) return Android[metodo](...valores); };
  let segurando = 0;
  function soltarEngrenagem() { clearTimeout(segurando); $("engrenagem").classList.remove("segurando"); }
  $("engrenagem").addEventListener("pointerdown", () => {
    soltarEngrenagem();
    $("dica-adulto").hidden = false;
    void $("engrenagem").offsetWidth;
    $("engrenagem").classList.add("segurando");
    segurando = setTimeout(() => {
      soltarEngrenagem();
      $("versao").textContent = noApp("versao") || "";
      sair("adulto");
      $("dica-adulto").hidden = true;
    }, 3000);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((t) => $("engrenagem").addEventListener(t, soltarEngrenagem));

  // Situações enviadas pelo atualizador do app.
  const TEXTOS = {
    procurando: () => "Procurando no GitHub…",
    atual: () => "Você já tem a versão mais nova.",
    nova: (v) => "Versão " + v + " disponível!",
    baixando: (p) => "Baixando… " + p + "%",
    permitir: () => "Autorize a instalação para este app e toque em Atualizar de novo.",
    instalando: () => "Confirme a atualização na janela do Android.",
    erro: (m) => m,
  };
  let versaoNova = "";
  function aoAtualizar(estado, detalhe) {
    if (estado === "nova") versaoNova = detalhe;
    if (estado === "atual") versaoNova = "";
    $("engrenagem").classList.toggle("tem-nova", !!versaoNova);
    $("situacao").textContent = TEXTOS[estado](detalhe);
    $("atualizar").textContent = versaoNova ? "Atualizar para " + versaoNova : "Procurar atualização";
    $("atualizar").disabled = ["procurando", "baixando"].indexOf(estado) >= 0;
  }
  $("atualizar").addEventListener("click", () => noApp(versaoNova ? "instalarAtualizacao" : "procurarAtualizacao"));
  $("sugerir").addEventListener("click", () => noApp("abrirPagina", "sugerir"));
  $("projeto").addEventListener("click", () => noApp("abrirPagina", "projeto"));
  $("adulto-volta").addEventListener("click", () => sair("inicio"));

  /* ---------- Chamadas feitas pelo app Android ---------- */
  window.jogo = {
    aoAtualizar,
    aoTerminarFala: (id) => { const fim = falas.get(id); if (fim) fim(); },
    aoMudarVoz: () => {}, // as vozes já vêm no app; a do aparelho é só reserva
    aoVoltar: () => {
      if (fase === "inicio") return false;
      if (fase === "alfabeto" || fase === "adulto") sair("inicio");
      else if (fase === "palavras" || fase === "festa") abrirAlfabeto();
      else $("confirmar").hidden = !$("confirmar").hidden; // no jogo: abre ou fecha a pergunta
      return true;
    },
  };

  $("jogar").addEventListener("click", () => { if (dados) jogarSorteio(1); });
  $("escolher").addEventListener("click", () => { if (dados) { nivel = 1; abrirAlfabeto(); } });
  $("nivel").addEventListener("click", () => { nivel = 3 - nivel; abrirAlfabeto(); });
  $("proxima").addEventListener("click", avancar);
  $("alfabeto-casa").addEventListener("click", () => sair("inicio"));
  $("palavras-volta").addEventListener("click", abrirAlfabeto);
  $("letra-da-fase").addEventListener("click", () => tocarLetra(letraDaFase, somPrincipal(letraDaFase)));
  $("de-novo").addEventListener("click", () => comecar(atual));
  $("festa-casa").addEventListener("click", abrirAlfabeto);
  $("festa-de-novo").addEventListener("click", () => comecar(caminho.findIndex((x) => x.lote === caminho[atual].lote)));
  $("casa").addEventListener("click", perguntarSaida);
  $("continuar").addEventListener("click", () => { $("confirmar").hidden = true; });
  $("sair").addEventListener("click", voltarDoJogo);
  $("ouvir").addEventListener("click", () => { if (fase !== "mostrando" && !narrando) dizerPalavra(); });
  window.addEventListener("resize", arrumar);

  fetch("palavras.json").then((r) => r.json()).then((d) => { dados = d; montarAlfabeto(); });
  if (window.Android) Android.pedirEstadoDaVoz();
})();
