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

  /* ---------- Som de acerto (gerado na hora, sem arquivos) ---------- */
  let audio = null;
  function tocarNotas(notas) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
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
  let palavra = "";
  let letras = [];     // { el, letra, contorno, casa: {x, y}, u, v }
  let contornos = [];  // { el, letra, x, y, ocupado }
  let lado = 0;        // tamanho de cada letra
  let fase = "inicio"; // inicio | mostrando | montando | completa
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
  function mover(el, x, y) { el.style.transform = "translate(" + x + "px," + y + "px)"; }

  function embaralhar(lista) {
    for (let i = lista.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const troca = lista[i]; lista[i] = lista[j]; lista[j] = troca;
    }
    return lista;
  }

  // Recalcula tudo pelo tamanho da tela: contornos embaixo, letras espalhadas em cima.
  function arrumar() {
    if (!letras.length) return;
    const L = $("area").clientWidth, A = $("area").clientHeight, n = letras.length;
    const linhas = n > 5 ? 2 : 1;
    const margem = 112; // espaço dos botões nos cantos de cima
    lado = Math.min((L * 0.9) / n, (L - 2 * margem) / Math.ceil(n / linhas), A * (linhas === 1 ? 0.4 : 0.29), 300);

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
      if (l.contorno) mover(l.el, l.contorno.x, l.contorno.y);
      else if (fase === "mostrando") { const c = contornos[l.ordem]; mover(l.el, c.x, (A - lado) / 2); }
      else mover(l.el, l.casa.x, l.casa.y);
    });
  }

  async function comecar() {
    const minha = ++partida;
    palavra = dados.palavras[0].palavra;
    fase = "mostrando";
    $("inicio").hidden = true;
    $("palco").hidden = false;
    $("de-novo").hidden = true;
    $("area").innerHTML = "";

    const todas = palavra.split("");
    const vagas = embaralhar(todas.map((_, i) => i));
    contornos = todas.map((letra) => ({ el: criar("contorno", letra), letra: letra, ocupado: false }));
    letras = todas.map((letra, i) => ({
      el: criar("letra", letra, CORES[i % CORES.length]),
      letra: letra, ordem: i, vaga: vagas[i], u: Math.random(), v: Math.random(), contorno: null,
    }));
    contornos.forEach((c) => { c.el.hidden = true; });
    arrumar();
    letras.forEach(prepararArrasto);

    await espera(400);
    if (minha !== partida) return;
    await Promise.all([falar(palavra.toLowerCase()), espera(1300)]);
    if (minha !== partida) return;

    fase = "montando";
    contornos.forEach((c) => { c.el.hidden = false; });
    letras.forEach((l) => l.el.classList.add("anda"));
    arrumar();
  }

  function prepararArrasto(l) {
    let dedo = null, dx = 0, dy = 0, x = 0, y = 0;
    l.el.addEventListener("pointerdown", (ev) => {
      if (fase === "mostrando" || dedo !== null) return;
      falar(dados.letras[l.letra] || l.letra, true);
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
    fase = "completa";
    await espera(700);
    if (minha !== partida) return;
    tocarNotas([523, 659, 784, 1047]);
    letras.forEach((l) => { pular(l.el); estrelas(l.contorno.x + lado / 2, l.contorno.y + lado / 2, 10); });
    await espera(500);
    if (minha !== partida) return;
    await falar(palavra.toLowerCase());
    if (minha !== partida) return;
    $("de-novo").hidden = false;
  }

  function irParaInicio() {
    partida++;
    fase = "inicio";
    calar();
    letras = [];
    contornos = [];
    $("area").innerHTML = "";
    $("palco").hidden = true;
    $("inicio").hidden = false;
  }

  /* ---------- Chamadas feitas pelo app Android ---------- */
  window.jogo = {
    aoTerminarFala: (id) => { const fim = falas.get(id); if (fim) fim(); },
    aoMudarVoz: (estado) => { $("aviso-voz").hidden = estado !== "ausente"; },
    aoVoltar: () => { if (fase === "inicio") return false; irParaInicio(); return true; },
  };

  $("jogar").addEventListener("click", () => { if (dados) comecar(); });
  $("de-novo").addEventListener("click", comecar);
  $("casa").addEventListener("click", irParaInicio);
  $("ouvir").addEventListener("click", () => { if (fase !== "mostrando") falar(palavra.toLowerCase()); });
  $("instalar-voz").addEventListener("click", () => { if (window.Android) Android.instalarVoz(); });
  window.addEventListener("resize", arrumar);

  fetch("palavras.json").then((r) => r.json()).then((d) => { dados = d; });
  if (window.Android) Android.pedirEstadoDaVoz();
})();
