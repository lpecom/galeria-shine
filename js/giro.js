// A vitrine: a peça real em tela cheia, girando pelas fotos que existem. Também traz a lupa das fotos reais.
// Ângulos em graus, crescendo para o lado em que a câmera anda para a direita em volta da peça.

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = t => t * t * (3 - 2 * t);
const cria = (tag, classe) => { const e = document.createElement(tag); if (classe) e.className = classe; return e; };
const poucoMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Pinça, toque duplo e arrastar sobre uma imagem. Sem ampliação, o dedo é de quem chamou (aoDeslizar, aoSoltar).
 * No mouse, `clique` faz um clique só ampliar. Só vale gesto que começa aqui dentro: o toque que abriu a tela não conta.
 */
export function lupa(alvo, peca, { maximo = 4, clique = false, aoDeslizar, aoSoltar, aoMudar, sinal } = {}) {
  const dedos = new Map();
  let k = 1, x = 0, y = 0, andou = 0, ultimoToque = 0, distancia = 0, meio = null;

  const pintar = calma => {
    const mx = Math.max(0, (peca.offsetWidth * k - alvo.clientWidth) / 2 + 24), my = Math.max(0, (peca.offsetHeight * k - alvo.clientHeight) / 2 + 24);
    if (k === 1) x = y = 0;
    x = limitar(x, -mx, mx); y = limitar(y, -my, my);
    peca.style.transition = calma && !poucoMovimento() ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none';
    peca.style.transform = k === 1 ? '' : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(3)})`;
    alvo.classList.toggle('perto', k > 1);
    aoMudar?.(k);
  };
  // amplia mantendo parado o ponto que está sob o dedo
  const ampliar = (novo, px, py, calma) => {
    const q = alvo.getBoundingClientRect(), cx = q.left + peca.offsetLeft + peca.offsetWidth / 2, cy = q.top + peca.offsetTop + peca.offsetHeight / 2;
    novo = limitar(novo, 1, maximo);
    x = px - cx - ((px - cx - x) * novo) / k;
    y = py - cy - ((py - cy - y) * novo) / k;
    k = novo;
    pintar(calma);
  };
  const alternar = (px, py) => ampliar(k > 1 ? 1 : 2.4, px, py, true);
  const par = () => { const [a, b] = [...dedos.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const ouvir = (nome, f, extra) => alvo.addEventListener(nome, f, { signal: sinal, ...extra });

  ouvir('pointerdown', e => {
    if (e.button) return;
    if (aoDeslizar || k > 1) try { alvo.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ }
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 1) andou = 0;
    if (dedos.size === 2) { const p = par(); distancia = p.d; meio = p; andou = 99; }
  });
  ouvir('pointermove', e => {
    const d = dedos.get(e.pointerId);
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (dedos.size === 2) {
      const p = par();
      if (distancia > 0) { x += p.x - meio.x; y += p.y - meio.y; ampliar((k * p.d) / distancia, p.x, p.y); }
      distancia = p.d; meio = p;
      return;
    }
    andou += Math.abs(dx) + Math.abs(dy);
    if (andou <= 6) return;
    if (k > 1) { x += dx; y += dy; pintar(); } else aoDeslizar?.(dx, e.timeStamp);
  });
  const fim = e => {
    if (!dedos.delete(e.pointerId) || dedos.size) return;
    if (k > 1 && k < 1.08) { k = 1; pintar(true); }
    if (e.type === 'pointerup' && andou <= 6) {
      const agora = e.timeStamp;
      if ((clique && e.pointerType === 'mouse') || agora - ultimoToque < 320) { alternar(e.clientX, e.clientY); ultimoToque = 0; } else ultimoToque = agora;
    }
    aoSoltar?.(e.timeStamp);
  };
  ouvir('pointerup', fim);
  ouvir('pointercancel', fim);
  ouvir('wheel', e => {
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    ampliar(k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
  }, { passive: false });

  return {
    get ampliada() { return k > 1; },
    ampliar(f) { const q = alvo.getBoundingClientRect(); ampliar(k * f, q.left + q.width / 2, q.top + q.height / 2, true); },
    soltar() { k = 1; pintar(); },
  };
}

/** Lê na própria foto onde a peça está e que fundo ela tem, para enquadrar e assentar no estúdio sem emenda. */
function medirFoto(img) {
  const inteira = { alfa: false, fundo: null, caixa: [0, 0, 1, 1], base: null };
  try {
    const l = 120, a = Math.max(1, Math.round((l * img.naturalHeight) / img.naturalWidth));
    const tela = cria('canvas'); tela.width = l; tela.height = a;
    const g = tela.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, l, a);
    const p = g.getImageData(0, 0, l, a).data, em = (x, y) => (y * l + x) * 4;
    const borda = [];
    for (let x = 0; x < l; x++) borda.push(em(x, 0), em(x, a - 1));
    for (let y = 0; y < a; y++) borda.push(em(0, y), em(l - 1, y));
    const alfa = borda.filter(i => p[i + 3] < 128).length > borda.length / 2;
    const media = [0, 1, 2].map(c => borda.reduce((s, i) => s + p[i + c], 0) / borda.length);
    const longe = i => Math.max(...media.map((m, c) => Math.abs(p[i + c] - m)));
    if (!alfa && borda.filter(i => longe(i) > 16).length > borda.length * 0.03) return inteira; // fundo com cena: é foto, não recorte
    const cheio = i => (alfa ? p[i + 3] > 128 : longe(i) > 40);
    let x0 = l, x1 = -1, y0 = a, y1 = -1;
    for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) if (cheio(em(x, y))) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return inteira;
    let b0 = l, b1 = -1;
    for (let y = Math.max(y0, Math.round(y1 - a * 0.05)); y <= y1; y++) for (let x = x0; x <= x1; x++) if (cheio(em(x, y))) { b0 = Math.min(b0, x); b1 = Math.max(b1, x); }
    return {
      alfa, fundo: alfa ? null : `rgb(${media.map(Math.round).join(' ')})`,
      caixa: [x0 / l, y0 / a, (x1 + 1) / l, (y1 + 1) / a], base: { x0: b0 / l, x1: (b1 + 1) / l, y: (y1 + 1) / a },
    };
  } catch { return inteira; } // sem permissão para ler os pixels: mostra a foto inteira
}

/** Uma régua com um ponto em cada ângulo fotografado; o cursor preto é o ângulo na tela. */
function desenharFita(angulos, volta) {
  const vao = volta ? 360 : angulos.at(-1) - angulos[0];
  const onde = g => limitar(((g - angulos[0]) / vao) * 100, 0, 100);
  const fita = cria('div', 'fita'), voce = cria('i', 'voce');
  fita.append(...angulos.map(a => { const i = cria('i'); i.style.left = `${onde(a)}%`; return i; }), voce);
  return { fita, mover(g) { voce.style.left = `${onde(volta ? angulos[0] + ((((g - angulos[0]) % 360) + 360) % 360) : g)}%`; } };
}

/**
 * Mostra a foto real da peça dentro de `elemento`. Com `obra.giro`, arrastar gira pelas fotos; sem ele, a foto amplia.
 * @returns {{ fechar(): void }}
 */
export function abrirVitrine(obra, elemento) {
  const fim = new AbortController(), sinal = fim.signal, calmo = poucoMovimento();
  const comGiro = obra.giro?.quadros?.length > 1;
  const palco = cria('div', 'palco'), peca = cria('div', 'peca'), legenda = cria('div', 'guia');
  palco.tabIndex = 0;
  palco.append(peca);
  elemento.style.removeProperty('--estudio');
  elemento.replaceChildren(palco, legenda);

  let fotos = [], medida = null, giro = null, L = 1, A = 1;

  // a peça ocupa o máximo do palco; o vazio em volta dela na foto pode passar da borda, porque é da cor do fundo
  function enquadrar() {
    if (!medida) return;
    const W = palco.clientWidth, H = palco.clientHeight, [x0, y0, x1, y1] = medida.caixa;
    const k = Math.min((W * 0.93) / ((x1 - x0) * L), (H * 0.94) / ((y1 - y0) * A));
    Object.assign(peca.style, { width: `${L * k}px`, height: `${A * k}px`, left: `${W / 2 - ((x0 + x1) / 2) * L * k}px`, top: `${H * 0.5 - ((y0 + y1) / 2) * A * k}px` });
  }
  const olho = new ResizeObserver(enquadrar);
  olho.observe(palco);

  const abrirFoto = async f => {
    const img = cria('img');
    img.alt = ''; img.draggable = false; img.src = f.imagem;
    await img.decode();
    return { ...f, img };
  };
  const montar = f => {
    const caixa = cria('div', 'angulo'), m = medirFoto(f.img);
    if (m.alfa && m.base) {
      const s = cria('i', 'sombra'), larg = (m.base.x1 - m.base.x0) * 1.16, alt = larg * 0.1 * (L / A);
      Object.assign(s.style, { left: `${(m.base.x0 + m.base.x1 - larg) * 50}%`, width: `${larg * 100}%`, top: `${(m.base.y - alt * 0.62) * 100}%`, height: `${alt * 100}%` });
      caixa.append(s);
    }
    caixa.classList.toggle('solta', !!m.fundo);
    caixa.classList.toggle('cena', !m.fundo && !m.alfa); // foto com o lugar em volta: cantos arredondados
    caixa.append(f.img);
    return { ...f, caixa, medida: m };
  };
  const escrever = (titulo, linha) => {
    let p = legenda.querySelector('p');
    if (!p) { p = cria('p'); p.setAttribute('aria-live', 'polite'); p.append(cria('b'), cria('span')); legenda.append(p); }
    if (p.firstChild.textContent !== titulo) p.firstChild.textContent = titulo;
    if (p.lastChild.textContent !== linha) p.lastChild.textContent = linha;
  };
  const falhou = () => { if (!sinal.aborted) escrever('A foto não carregou', 'Confira a conexão e abra de novo.'); };
  const dica = `${matchMedia('(hover: hover)').matches ? 'Clique' : 'Toque'} duas vezes para ampliar`;

  // ---------- uma foto só ----------
  async function mostrarFoto() {
    const f = obra.fotos[0] ?? obra.giro?.quadros[0];
    const pronta = await abrirFoto(f);
    if (sinal.aborted) return;
    L = pronta.img.naturalWidth; A = pronta.img.naturalHeight;
    const q = montar(pronta);
    medida = q.medida;
    if (medida.fundo) elemento.style.setProperty('--estudio', medida.fundo);
    peca.append(q.caixa);
    palco.classList.add('so-foto');
    palco.setAttribute('role', 'img');
    palco.setAttribute('aria-label', `${obra.titulo}. ${f.legenda ?? obra.descricao ?? ''}`);
    enquadrar();
    peca.classList.add('pronta');
    escrever(f.legenda ?? 'A peça real', dica);
  }

  // ---------- giro ----------
  function ligarGiro(volta) {
    const angulos = fotos.map(f => f.angulo), n = fotos.length, ultimo = angulos[n - 1];
    const passo = volta ? 360 / n : (ultimo - angulos[0]) / (n - 1);
    const { fita, mover } = desenharFita(angulos, volta);
    legenda.prepend(fita);
    let a = (fotos.find(f => f.inicial) ?? fotos[0]).angulo, vel = 0, alvo = null, demo = null, dedo = false, rodando = 0, antes = 0, tMov = 0, mexeu = false, mostrada = -1;
    palco.setAttribute('role', 'slider');
    palco.setAttribute('aria-label', `Girar ${obra.titulo}`);
    palco.setAttribute('aria-valuemin', 0);
    palco.setAttribute('aria-valuemax', n - 1);

    // ângulo real mais próximo, na mesma volta em que a peça está
    const perto = g => {
      const opcoes = volta ? angulos.flatMap(x => { const v = Math.round((g - x) / 360) * 360; return [x + v - 360, x + v, x + v + 360]; }) : angulos;
      return opcoes.reduce((p, q) => (Math.abs(q - g) < Math.abs(p - g) ? q : p));
    };
    const elastico = g => (volta ? g : g < angulos[0] ? angulos[0] + Math.max(-14, (g - angulos[0]) * 0.3) : g > ultimo ? ultimo + Math.min(14, (g - ultimo) * 0.3) : g);

    function pintar() {
      const g = elastico(a);
      let i = 0, t = 0, vao = passo, local = g;
      if (volta) {
        local = angulos[0] + ((((g - angulos[0]) % 360) + 360) % 360);
        while (i < n - 1 && local >= angulos[i + 1]) i++;
        vao = i === n - 1 ? angulos[0] + 360 - ultimo : angulos[i + 1] - angulos[i];
      } else {
        while (i < n - 2 && g >= angulos[i + 1]) i++;
        vao = angulos[i + 1] - angulos[i];
      }
      t = limitar((local - angulos[i]) / vao, 0, 1);
      const j = (i + 1) % n, agora = t < 0.5 ? i : j;
      fotos.forEach((f, q) => {
        f.caixa.classList.toggle('visto', q === agora);
        // entre duas fotos a imagem inclina, para o dedo sentir a peça girar; parada, é a foto sem retoque
        if (q === i || q === j) f.caixa.style.transform = `rotateY(${(-(q === i ? local - angulos[i] : local - angulos[i] - vao) * 0.6).toFixed(2)}deg)`;
      });
      mover(g);
      if (agora !== mostrada) {
        mostrada = agora;
        palco.setAttribute('aria-valuenow', agora);
        palco.setAttribute('aria-valuetext', fotos[agora].legenda ?? `${agora + 1} de ${n}`);
      }
      escrever(fotos[agora].legenda ?? `Ângulo ${agora + 1} de ${n}`, mexeu ? (volta ? `Volta completa em ${n} fotos` : `${n} ângulos fotografados`) : 'Arraste para girar');
    }

    function quadro(t) {
      rodando = 0;
      const dt = limitar((t - antes) / 1000, 0.001, 0.04);
      antes = t;
      if (demo) {
        demo.t = Math.min(1, demo.t + dt / 2.4);
        a = demo.de + demo.vai * Math.sin(Math.PI * suave(demo.t)) ** 2;
        if (demo.t >= 1) { a = demo.de; demo = null; }
      } else if (alvo !== null) {
        // mola sem balanço: gasta a velocidade do dedo e assenta numa foto de verdade
        const w = 9;
        vel += (-w * w * (a - alvo) - 2 * w * vel) * dt;
        a += vel * dt;
        if (Math.abs(a - alvo) < 0.15 && Math.abs(vel) < 2) { a = alvo; alvo = null; vel = 0; }
      }
      pintar();
      if (demo || alvo !== null) acordar();
    }
    function acordar() { if (!rodando && !sinal.aborted) { if (!demo && alvo === null) antes = performance.now(); rodando = requestAnimationFrame(quadro); } }
    const animar = () => { antes = performance.now(); acordar(); };
    const irPara = g => { alvo = g; if (calmo) { a = g; alvo = null; vel = 0; pintar(); } else animar(); };
    const girar = lado => {
      demo = null; mexeu = true;
      const daqui = perto(alvo ?? a), i = angulos.findIndex(x => Math.abs((((daqui - x) % 360) + 360) % 360) < 0.01), q = i + lado;
      if (volta) irPara(daqui + (lado > 0 ? (q < n ? angulos[q] : angulos[0] + 360) : q >= 0 ? angulos[q] : ultimo - 360) - angulos[i]);
      else irPara(angulos[limitar(q, 0, n - 1)]);
    };

    // uma passada de dedo percorre o giro filmado inteiro; com poucas fotos, cada uma pede um arrasto curto
    const porPx = () => Math.max(passo / limitar(palco.clientWidth * 0.2, 64, 130), (volta ? 360 : ultimo - angulos[0]) / (palco.clientWidth * 0.95));
    const lente = lupa(palco, peca, {
      sinal, maximo: 3.5,
      aoDeslizar(dx, t) {
        if (!dedo) { dedo = true; demo = null; alvo = null; vel = 0; tMov = t; mexeu = true; }
        const g = -dx * porPx(), dt = Math.max(8, t - tMov) / 1000;
        a += g; vel = vel * 0.6 + (g / dt) * 0.4; tMov = t;
        if (!volta) a = limitar(a, angulos[0] - 60, ultimo + 60);
        acordar();
      },
      aoSoltar(t) {
        if (!dedo) return;
        dedo = false;
        if (t - tMov > 90) vel = 0;
        vel = limitar(vel, -passo * 14, passo * 14);
        a = elastico(a);
        irPara(perto(a + vel * 0.2));
      },
    });
    palco.addEventListener('pointerdown', () => { if (demo) { demo = null; irPara(perto(a)); } }, { signal: sinal });
    palco.addEventListener('wheel', e => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      demo = null; mexeu = true; vel = 0;
      a += e.deltaX * porPx() * 0.6;
      if (!volta) a = limitar(a, angulos[0], ultimo);
      irPara(perto(a + Math.sign(e.deltaX) * passo * 0.3));
    }, { signal: sinal, passive: false });

    giro = { girar, lente };
    pintar();
    if (!calmo) {
      // um balanço curto na abertura mostra que a peça gira
      const i = angulos.indexOf(a), pulo = Math.max(1, Math.round(n / 5)), vizinho = i + pulo < n ? angulos[i + pulo] : volta ? angulos[0] + 360 : angulos[i - pulo];
      setTimeout(() => { if (sinal.aborted || mexeu || lente.ampliada) return; demo = { de: a, vai: vizinho - a, t: 0 }; animar(); }, 500);
    }
  }

  async function mostrarGiro() {
    const [primeira, ...resto] = obra.giro.quadros;
    L = obra.giro.largura || 1; A = obra.giro.altura || 1;
    const um = await abrirFoto(primeira).catch(() => null);
    if (sinal.aborted) return;
    if (um) {
      if (!obra.giro.largura) { L = um.img.naturalWidth; A = um.img.naturalHeight; }
      um.inicial = true;
      fotos = [montar(um)];
      medida = fotos[0].medida;
      peca.append(fotos[0].caixa);
      enquadrar();
      peca.classList.add('pronta');
      escrever(um.legenda ?? 'A peça real', 'Abrindo os outros ângulos');
    }
    const outras = (await Promise.all(resto.map(f => abrirFoto(f).catch(() => null)))).filter(Boolean);
    if (sinal.aborted) return;
    fotos = [...fotos, ...outras.map(montar)].sort((p, q) => p.angulo - q.angulo);
    if (fotos.length < 2) { // só chegou uma foto: mostra essa, sem prometer giro
      if (!fotos.length) return falhou();
      return escrever(fotos[0].legenda ?? 'A peça real', dica);
    }
    // o enquadramento serve a todos os ângulos, para a peça não crescer nem encolher ao girar
    const c = fotos.map(f => f.medida.caixa);
    medida = { ...fotos[0].medida, caixa: [Math.min(...c.map(q => q[0])), Math.min(...c.map(q => q[1])), Math.max(...c.map(q => q[2])), Math.max(...c.map(q => q[3]))] };
    peca.replaceChildren(...fotos.map(f => f.caixa));
    enquadrar();
    peca.classList.add('pronta');
    ligarGiro(!!obra.giro.volta && fotos.length === obra.giro.quadros.length);
  }

  (comGiro ? mostrarGiro() : mostrarFoto().then(() => { giro = { lente: lupa(palco, peca, { sinal, clique: true }) }; })).catch(falhou);

  document.addEventListener('keydown', e => {
    if (elemento.closest('[inert]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const lado = { ArrowRight: 1, ArrowLeft: -1 }[e.key], zoom = { '+': 1.5, '=': 1.5, '-': 1 / 1.5 }[e.key];
    if (zoom) giro?.lente?.ampliar(zoom);
    else if (lado) giro?.girar?.(lado);
    else if (!/^(Arrow|Page)/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation(); // a galeria, atrás, não anda
  }, { signal: sinal, capture: true });

  return {
    fechar() {
      fim.abort();
      olho.disconnect();
      elemento.replaceChildren();
      elemento.style.removeProperty('--estudio');
    },
  };
}
