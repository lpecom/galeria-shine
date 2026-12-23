// Liga tudo: carrega, desenha e decide o que cada gesto faz em cada momento.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
import { G, criarOrdem, jato } from './materiais.js';
import { construirSalas } from './salas.js';
import * as P from './percurso.js';
import { ouvirGestos } from './gestos.js';

const { limitar } = P;
const suave = t => t * t * t * (t * (t * 6 - 15) + 10);
const mistura = (a, b, t) => a + (b - a) * t;
const VOO = 5.24; // altura do voo: acima das paredes e luminárias, abaixo das vigas
const ZONAS = { coringa: [0.3, 0.755] }; // trechos que o spray pinta em separado

// rede de celular oscila: cada arquivo tem três chances antes de desistir
async function insistir(f) {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) {
      if (i === 2) throw e;
      await new Promise(r => setTimeout(r, 400 * (i + 1)));
    }
  }
}

export async function iniciar(ui) {
  const raiz = document.documentElement, tela = document.getElementById('cena');
  const poucoMovimento = matchMedia('(prefers-reduced-motion: reduce)');
  const render = new THREE.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' });
  const cena = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.05, 190);
  camera.rotation.order = 'YXZ';

  // ---------- arquivos ----------
  const carregador = new THREE.TextureLoader();
  const carregar = async (url, { cor = false, repete = false, luz = false } = {}) => {
    const t = await insistir(() => carregador.loadAsync(url));
    await t.image.decode?.().catch(() => {}); // decodifica fora do desenho, para não engasgar a caminhada
    if (cor) t.colorSpace = THREE.SRGBColorSpace;
    if (luz) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } // luz é lisa: sem as cópias menores, ocupa um quarto a menos
    if (repete) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, render.capabilities.getMaxAnisotropy());
    render.initTexture(t);
    return t;
  };
  const json = url => insistir(async () => { const x = await fetch(url); if (!x.ok) throw new Error(url); return x.json(); });
  // o que falta aparece como avanço real, peça por peça
  let prontos = 0, ultimo = performance.now(), relogio;
  const conta = p => p.then(v => { ultimo = performance.now(); ui.convidar(`Abrindo a galeria: ${Math.round((++prontos / 8) * 100)}%`); return v; });
  const parado = new Promise((_, nao) => { relogio = setInterval(() => { if (performance.now() - ultimo > 30000) nao(new Error('a rede parou')); }, 1000); });
  const [sala, luzPiso, luzParedes, luzTeto, largo, fino, pano0, logo] = await Promise.race([parado, Promise.all([
    json('3d/sala.json'), carregar('3d/luz-piso.webp', { luz: true }), carregar('3d/luz-paredes.webp', { luz: true }), carregar('3d/luz-teto.webp', { luz: true }),
    carregar('img/piso-largo.webp', { repete: true }), carregar('img/piso-fino.webp', { repete: true }), carregar('3d/pano0.webp', { repete: true }),
    carregar('img/logo-shine.webp', { cor: true }),
  ].map(conta))]).finally(() => clearInterval(relogio));
  G.uLargo.value = largo; G.uFino.value = fino; G.uEnv.value = pano0;
  criarOrdem();
  // o piso reflete a própria galeria: a cena é desenhada de baixo para cima numa imagem menor
  const alvoReflexo = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const reflexo = { textura: alvoReflexo.texture, tela: { value: new THREE.Vector2(1, 1) }, foco: { value: 1 } };
  const salas = construirSalas(cena, { sala, luz: { piso: luzPiso, paredes: luzParedes, teto: luzTeto }, reflexo });
  const { tintas, piso } = salas;
  salas.porPano(0, pano0);
  salas.pendurar('logo', logo, { zonas: [1, 1] });
  const olhoBaixo = new THREE.PerspectiveCamera();
  olhoBaixo.rotation.order = 'YXZ';

  // ---------- estado ----------
  const est = { s: 0, alvo: 0, vel: 0, auto: null, obra: null, lista: false, engolir: false, mexendo: false, assenta: 0, espera: '', cam: null, salto: null };
  const parada = id => P.PARADAS.find(p => p.id === id);

  function redimensionar() {
    const w = innerWidth, h = innerHeight, asp = w / h, onde = P.paradaEm(est.s).id, preso = Math.abs(P.paradaEm(est.s).s - est.s) < 0.6;
    const indo = est.auto && P.paradaEm(est.auto.para).id, daObra = est.obra?.t.chave;
    const m = ui.margens?.() ?? {};
    P.ajustar(asp, m);
    // virar o aparelho mantém a pessoa diante da mesma obra
    if (indo) est.auto.para = parada(indo).s;
    else if (daObra || preso) est.s = est.alvo = parada(daObra ?? onde).s;
    camera.aspect = asp;
    camera.fov = P.LENTE.campo;
    camera.updateProjectionMatrix();
    render.setSize(w, h, false);
    render.getDrawingBufferSize(reflexo.tela.value);
    const ah = Math.min(720, Math.round(h * 0.8));
    alvoReflexo.setSize(Math.max(64, Math.round(ah * asp)), ah);
    reflexo.foco.value = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360));
    ui.medir?.();
    if (daObra && !est.obra.fechando) {
      const o = est.obra, perto = o.alvoD < o.dIni * 0.7;
      Object.assign(o, enquadrar(o.t, parada(daObra)));
      o.d = o.alvoD = perto ? Math.max(0.7, o.dIni * 0.42) : o.dIni;
      est.volta = parada(daObra).s;
      prender();
    }
  }
  let nitidez = Math.min(devicePixelRatio || 1, 2);
  render.setPixelRatio(nitidez);
  addEventListener('resize', redimensionar);
  redimensionar();
  const inicial = P.SECOES.find(x => '#' + x.id === location.hash);
  if (inicial) { est.s = est.alvo = inicial.parada; ui.andou(); }
  else est.s = est.alvo = P.PARADAS[0].s;

  // ---------- obras: chegam conforme a pessoa se aproxima ----------
  const daRota = P.PARADAS.filter(p => ui.porId[p.id]).map(p => p.id);
  const pedidas = new Map();
  const folha = document.querySelector('link[href*="Familjen"]');
  const fonte = new Promise(f => { if (!folha || (folha.sheet && folha.media !== 'print')) f(); else folha.addEventListener('load', () => f(), { once: true }); }).then(() => document.fonts?.load("600 60px 'Familjen Grotesk'"));
  async function trazer(id) {
    const o = ui.porId[id], par = P.PARADAS.find(p => p.id === id);
    // a plaqueta espera a fonte, mas não segura a obra
    Promise.race([fonte, new Promise(f => setTimeout(f, 4000))]).catch(() => {}).then(() => salas.porPlaca(o));
    if (par.tipo === 'objeto') {
      const [b, pele] = await Promise.all([json(`3d/peca-${id}.json`), carregar(o.imagem, { cor: true })]);
      return pesar(salas.porPeca(id, b, pele));
    }
    const mapa = await carregar(o.imagem, { cor: true });
    return pesar(salas.pendurar(id, mapa, { zonas: par.tipo === 'mural' ? ZONAS[id] ?? [1, 1] : null }));
  }
  const pesar = t => { t.peso = (t.textura.image.width * t.textura.image.height * 4 * 1.34) / 1e6; return t; };
  let trazendo = 0, avisou = false;
  function pedir(id) {
    if (!pedidas.has(id)) {
      trazendo++;
      const p = trazer(id).catch(e => {
        console.error(e);
        setTimeout(() => pedidas.delete(id), 4000);
        if (!avisou) { avisou = true; ui.avisar('Uma obra não carregou. Confira a conexão.'); }
      }).finally(() => { trazendo--; });
      pedidas.set(id, p);
    }
    return pedidas.get(id);
  }
  // celular tem pouca memória de vídeo: as obras mais distantes saem dela e voltam quando a pessoa chega perto
  const LIMITE = matchMedia('(pointer: coarse)').matches ? 90 : 260, RAIO = 34;
  const longe = p => Math.min(Math.abs(p.s - est.s), est.auto ? Math.abs(p.s - est.auto.para) : Infinity);
  const memoria = () => tintas.reduce((s, t) => s + (t.fora ? 0 : t.peso ?? 0), 0);
  let voltando = false;
  async function arrumar() {
    const fila = tintas.filter(t => ui.porId[t.chave]).map(t => ({ t, d: longe(parada(t.chave)) })).sort((a, b) => b.d - a.d);
    let total = memoria();
    for (const { t, d } of fila) if (total > LIMITE && !t.fora && d > 12 && t !== est.obra?.t) { t.fora = true; total -= t.peso; mostrar(t, false); t.textura.dispose(); }
    if (voltando) return;
    const { t } = fila.findLast(({ t, d }) => t.fora && d < 26) ?? {};
    if (!t || (total + t.peso > LIMITE && longe(parada(t.chave)) > 12)) return;
    voltando = true;
    await t.textura.image.decode?.().catch(() => {});
    render.initTexture(t.textura);
    t.fora = false; mostrar(t, true); voltando = false;
  }
  const mostrar = (t, v) => { (t.pivo ?? t.malha).visible = v; };
  /** Pede as obras mais próximas primeiro, duas por vez. */
  function buscarPerto() {
    arrumar();
    if (trazendo > 1) return;
    const falta = P.PARADAS.filter(p => ui.porId[p.id] && !pedidas.has(p.id))
      .map(p => ({ id: p.id, d: p.s - (est.auto ? est.auto.para : est.s) })).map(p => ({ ...p, d: p.d < -3 ? -p.d * 1.6 : Math.abs(p.d) })).sort((a, b) => a.d - b.d)[0];
    if (falta && falta.d < RAIO) pedir(falta.id);
  }
  // o resto do salão chega em trechos, do mais perto para o mais longe
  const faltam = new Map(sala.trechos), panosFaltam = new Set(Array.from({ length: salas.totalPanos - 1 }, (_, k) => k + 1));
  const resto = (async () => {
    const perto = ks => [...ks].sort((a, b) => Math.abs(sala.panos[a][2] + (est.auto?.para ?? est.s)) - Math.abs(sala.panos[b][2] + (est.auto?.para ?? est.s)))[0];
    let falhas = 0;
    while (faltam.size || panosFaltam.size) {
      const k = perto(faltam.size ? faltam.keys() : panosFaltam);
      try {
        if (faltam.has(k)) { salas.porBlocos(await json(`3d/trecho-${k}.json`)); faltam.delete(k); }
        if (panosFaltam.has(k)) { const t = await carregar(`3d/pano${k}.webp`, { repete: true }); salas.porPano(k, t); panosFaltam.delete(k); }
      } catch (e) {
        console.error(e);
        if (++falhas > 12) return;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  })();

  // ---------- névoa do spray ----------
  const nevoa = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    d.addColorStop(0, 'rgba(255,255,255,.55)'); d.addColorStop(0.4, 'rgba(255,255,255,.2)'); d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d; g.fillRect(0, 0, 64, 64);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0 }));
    m.renderOrder = 9; m.visible = false;
    cena.add(m);
    return m;
  })();

  // ---------- andar ----------
  /** Interromper um voo não derruba a câmera: ela desliza de onde está até o caminho. */
  const pousar = () => { if (est.auto?.voo && est.cam) est.salto = { ...est.cam, u: 0 }; };
  const parar = () => { pousar(); est.auto = null; est.alvo = est.s; est.vel = 0; };
  const indice = s => P.PARADAS.indexOf(P.paradaEm(s));
  /** Até a obra vizinha, anda; para mais longe, sobrevoa as paredes. */
  function irAte(destino, { depois } = {}) {
    if (Math.abs(destino - P.PARADAS[0].s) > 0.1) ui.andou();
    if (Math.abs(destino - est.s) < 0.05) { parar(); depois?.(); return; }
    if (poucoMovimento.matches) {
      raiz.classList.add('troca');
      setTimeout(() => { parar(); est.s = est.alvo = destino; raiz.classList.remove('troca'); depois?.(); }, 230);
      return;
    }
    est.vel = 0;
    const voa = Math.abs(indice(destino) - indice(est.s)) > 1 && Math.abs(destino - est.s) > 9;
    pousar();
    const noAr = est.salto && est.salto.u < 0.5 ? est.cam : null;
    est.auto = { de: est.s, para: destino, t: 0, dura: voa ? limitar(1.9 + Math.abs(destino - est.s) * 0.022, 2.2, 4.6) : P.duracaoCaminhada(est.s, destino), voo: voa, a: noAr ?? P.pose(est.s), depois };
  }
  const irObra = (id, op) => { const p = parada(id); if (p) { pedir(id); irAte(p.s, op); } };
  const passar = lado => irAte(P.vizinha(est.auto ? est.auto.para : est.s, lado).s);
  for (const b of ui.botoes) b.onclick = () => { if (est.obra) pedirFechar(); irAte(P.SECOES.find(x => x.id === b.dataset.secao).parada); };
  ui.inicio.onclick = () => irAte(P.PARADAS[0].s);
  ui.aoIrObra?.(id => { if (est.obra) pedirFechar(); irObra(id); });
  ui.aoPassar?.(passar);
  ui.aoAbrir?.(id => abrir(id));
  ui.aoAlternarLista(v => { est.lista = v; if (!v) { redimensionar(); acordar(); } });
  /** Ao soltar o dedo, a caminhada termina diante de uma obra. */
  function assentar(vel) {
    const previsto = est.alvo + vel * 0.42, perto = P.paradaEm(previsto);
    let destino = perto;
    if (Math.abs(vel) > 1.2 && Math.sign(perto.s - est.s) !== Math.sign(vel)) destino = P.vizinha(est.s, Math.sign(vel), 0.05);
    const dist = Math.abs(destino.s - est.s);
    if (dist < 0.02) return;
    est.vel = 0;
    est.auto = { de: est.s, para: destino.s, t: 0, dura: limitar(0.5 + dist * 0.13, 0.55, 2), v0: limitar((vel * limitar(0.5 + dist * 0.13, 0.55, 2)) / (destino.s - est.s), 0, 2.6), solto: true };
  }

  // ---------- obra aberta ----------
  const altVisivel = d => 2 * d * Math.tan((camera.fov * Math.PI) / 360);
  /** Distância e posição da câmera para a obra caber inteira no espaço livre acima da ficha, ou ao lado dela. */
  function enquadrar(t, par) {
    const m = { base: 0, esquerda: 0, ...ui.margensObra?.() }, topo = m.esquerda ? 0.05 : 0.1, tg = Math.tan((camera.fov * Math.PI) / 360);
    const livreH = 1 - m.base - topo - (m.esquerda ? 0.05 : 0.03), livreW = 1 - m.esquerda;
    const d = limitar(Math.max(t.altura / livreH, t.largura / camera.aspect / (livreW * 0.94)) / 2 / tg, 0.7, m.esquerda ? Infinity : par.d * 1.12);
    return { dIni: d, dMax: d * 1.02, desvio: m.esquerda ? 0 : m.base - topo, lado: m.esquerda };
  }
  function abrir(id) {
    const par = parada(id), t = tintas.find(q => q.chave === id);
    if (est.obra || !ui.porId[id] || !par) return;
    if (!t || t.fora) {
      // só abre se a pessoa continuar ali esperando
      est.espera = id; ui.esperar?.(id);
      const segue = () => est.espera === id && !est.auto && !est.lista && !ui.menuAberto?.() && P.paradaEm(est.s).id === id;
      pedir(id).then(async q => { while (q?.fora && segue()) await new Promise(f => setTimeout(f, 80)); const abre = q && segue(); if (est.espera === id) { est.espera = ''; ui.esperar?.(''); } if (abre) abrir(id); });
      return;
    }
    if (Math.abs(est.s - par.s) > 4) { irObra(id, { depois: () => abrir(id) }); return; }
    parar();
    est.s = est.alvo = est.s; est.volta = par.s;
    ui.andou();
    ui.mostrarObra(ui.porId[id]);
    const q = enquadrar(t, par);
    est.obra = { t, ...q, d: q.dIni, alvoD: q.dIni, u: 0, alvoU: 0, v: 0, alvoV: 0, mix: 0, fechando: false };
    prender();
    est.obra.u = est.obra.alvoU;
    t.acesa = [true, true, true];
    if (location.hash !== '#obra-' + id) location.hash = 'obra-' + id;
  }
  function prender() {
    const o = est.obra, h = altVisivel(o.alvoD), w = h * camera.aspect;
    const mu = Math.max(0, o.t.largura / 2 - w * 0.36), mv = Math.max(0, o.t.altura / 2 - h * 0.28);
    o.alvoU = limitar(o.alvoU, -mu, mu);
    o.alvoV = limitar(o.alvoV, -mv, mv);
  }
  function fechar() {
    if (!est.obra || est.obra.fechando) return;
    est.obra.fechando = true;
    est.s = est.alvo = est.volta;
    ui.esconderObra();
  }
  // o botão voltar do celular fecha a obra: abrir empilha uma âncora, voltar a remove
  let saindo = 0; // toque duplo no X não pode voltar duas páginas
  const pedirFechar = () => {
    if (performance.now() - saindo < 600) return;
    saindo = performance.now();
    if (location.hash.startsWith('#obra-')) history.back(); else fechar();
  };
  ui.fechar.onclick = pedirFechar;
  addEventListener('hashchange', () => {
    if (location.hash.startsWith('#obra-')) { if (!est.obra) abrir(location.hash.slice(6)); return; }
    if (est.obra) return fechar();
    const x = P.SECOES.find(q => '#' + q.id === location.hash);
    if (x) irAte(x.parada);
  });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (ui.menuAberto?.()) ui.fecharMenu(); else if (ui.fotosAbertas()) ui.fecharFotos(); else if (est.obra) pedirFechar();
  });

  // ---------- gestos ----------
  const raio = new THREE.Raycaster();
  const metros = () => 0.0165 * Math.min(1.3, 780 / innerHeight);
  const eixo = (x, y) => (Math.abs(x) > Math.abs(y) ? -x : -y);
  const [ini, fim] = [() => P.PARADAS[0].s, () => P.COMPRIMENTO];
  ouvirGestos(tela, {
    aoTocar() { est.engolir = !!est.auto && !est.auto.solto; est.mexendo = true; if (!est.obra) parar(); },
    aoArrastar(dx, dy) {
      if (est.obra) {
        const o = est.obra, k = altVisivel(o.d) / innerHeight;
        o.alvoU -= dx * k; o.alvoV += dy * k;
        prender();
        return;
      }
      est.alvo = limitar(est.alvo + eixo(dx, dy) * metros(), ini(), fim());
    },
    aoSoltar(vx, vy) {
      est.mexendo = false;
      if (est.obra) { est.obra.alvoU -= vx * 160 * (altVisivel(est.obra.d) / innerHeight); prender(); return; }
      assentar(limitar(eixo(vx, vy) * 1000 * metros(), -16, 16));
    },
    aoAmpliar(f) {
      const o = est.obra;
      if (!o) return;
      o.alvoD = limitar(o.alvoD / f, 0.7, Math.min(o.dIni * 1.6, o.dMax));
      prender();
    },
    aoClicar(x, y) {
      est.mexendo = false;
      raio.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
      const alvos = tintas.filter(t => ui.porId[t.chave] && !t.fora);
      const hit = raio.intersectObjects(alvos.map(t => t.malha), false)[0];
      const t = hit && alvos.find(q => q.malha === hit.object);
      if (est.obra) {
        // tocar na obra aberta aproxima; tocar de novo afasta
        const o = est.obra, perto = o.alvoD < o.dIni * 0.7;
        o.alvoD = perto ? o.dIni : Math.max(0.7, o.dIni * 0.42);
        if (!perto && t === o.t && !t.objeto) { o.alvoU = (hit.uv.x - 0.5) * t.largura; o.alvoV = (hit.uv.y - 0.5) * t.altura; }
        prender();
        return;
      }
      if (est.engolir) return assentar(0);
      const a = t && Math.abs(P.PARADAS.find(p => p.id === t.chave).s - est.s);
      if (!t || a > 6) return assentar(0);
      abrir(t.chave);
    },
    aoPasso(v, origem) {
      if (est.lista || ui.fotosAbertas() || ui.menuAberto?.()) return false;
      if (est.obra) { est.obra.alvoU += origem === 'tecla' ? v * 0.8 : v * 0.004; prender(); return true; }
      if (origem === 'tecla') { passar(Math.sign(v)); return true; }
      if (est.auto) parar();
      est.alvo = limitar(est.alvo + v * 0.008, ini(), fim());
      est.assenta = 0.22;
      return true;
    },
  });

  // ---------- desenho ----------
  const ate = new THREE.Vector3();

  function acenderTintas(dt) {
    let jorro = null;
    for (const t of tintas) {
      if (!t.spray) continue;
      t.acesa ??= [false, false, false];
      const par = P.PARADAS.find(p => p.id === t.chave), v = t.tempos.value, cortes = [0, t.zonas[0], t.zonas[1], 1];
      for (let i = 0; i < 3; i++) {
        const a = cortes[i], b = cortes[i + 1];
        if (b <= a) continue;
        ate.copy(t.centro); ate.x += ((a + b) / 2 - 0.5) * t.largura;
        // a pintura começa pouco antes de a pessoa chegar à parada
        if (!t.acesa[i]) t.acesa[i] = est.s > par.s - 2.6 && camera.position.y < 3 && camera.position.z > t.centro.z;
        const k = 'xyz'[i];
        // no voo, o que fica pelo caminho já está pintado
        if (est.auto?.voo && est.auto.t > 0.12 && Math.abs(par.s - est.auto.para) > 1) { t.acesa[i] = true; v[k] = 1; }
        if (t.acesa[i] && v[k] < 1) {
          v[k] = Math.min(1, v[k] + dt / 1.05);
          const [jx, jy] = jato(v[k]);
          jorro = { x: ate.x + (jx - 0.5) * (b - a) * t.largura, y: t.centro.y + (jy - 0.5) * t.altura, z: t.centro.z + 0.12, tam: Math.min(1.9, t.altura * 0.62), f: Math.sin(Math.PI * v[k]) };
        }
      }
    }
    jorrando = nevoa.visible = !!jorro;
    if (jorro) { nevoa.position.set(jorro.x, jorro.y, jorro.z); nevoa.scale.setScalar(jorro.tam); nevoa.material.opacity = 0.7 * jorro.f; }
  }

  let aliviada = false, jorrando = false, antes = 0, rodando = false, lentos = 0, rapidos = 0, retomadas = 0, medidos = 0, diante = null, volta = 0;
  const nitido = nitidez;
  // o sistema pode tirar a placa de vídeo da página: se não devolver em 3 segundos à vista, entra a lista
  let perdida = false;
  tela.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    if (perdida) return;
    perdida = true;
    let segundos = 0;
    const vigia = setInterval(() => {
      if (!perdida) return clearInterval(vigia);
      if (document.hidden || ++segundos < 3) return;
      clearInterval(vigia); est.lista = true;
      if (est.obra) { est.obra = null; ui.esconderObra(); }
      ui.sem3D('O 3D parou neste aparelho. As obras estão logo abaixo.');
    }, 1000);
  });
  tela.addEventListener('webglcontextrestored', () => { perdida = false; acordar(); });
  const deslocar = (c, d) => { c.projectionMatrix.elements[9] = -d; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); };
  function quadro(agora) {
    if (est.lista || document.hidden || perdida) { rodando = false; return; }
    const coberta = ui.cenaCoberta?.() && !est.auto && (!est.obra || est.obra.mix >= 1); // uma foto cobre tudo: descansa a placa de vídeo
    requestAnimationFrame(quadro);
    const bruto = (agora - antes) / 1000, dt = Math.min(0.05, Math.max(0.001, bruto));
    antes = agora;
    if (++volta % 20 === 0) buscarPerto();

    // avanço
    let c = null;
    if (est.auto) {
      const a = est.auto;
      a.t = Math.min(1, a.t + dt / a.dura);
      // solto do dedo, o passo continua na velocidade que tinha e só então assenta
      const t = a.t, e = a.solto ? a.v0 * (t - 2 * t * t + t * t * t) + (3 * t * t - 2 * t * t * t) : suave(t);
      est.s = est.alvo = mistura(a.de, a.para, e);
      if (a.voo) {
        const b = P.pose(a.para), alto = suave(limitar(t / 0.3, 0, 1)) * suave(limitar((1 - t) / 0.3, 0, 1));
        const lado = suave(limitar((t - 0.12) / 0.76, 0, 1));
        c = { pos: [mistura(a.a.pos[0], b.pos[0], lado), mistura(mistura(a.a.pos[1], b.pos[1], e), VOO, alto), mistura(a.a.pos[2], b.pos[2], e)], giro: 0, inclina: -0.30 * alto, desvio: mistura(a.a.desvio, b.desvio, e) * (1 - alto) };
      }
      if (a.t >= 1) { est.auto = null; a.depois?.(); }
    } else {
      est.s += (est.alvo - est.s) * (1 - Math.exp(-dt * 14));
      if (est.assenta > 0 && !est.mexendo && !est.obra && (est.assenta -= dt) <= 0) assentar(0);
    }
    c ??= P.pose(est.s);
    let [x, y, z] = c.pos, { giro, inclina, desvio } = c;
    if (est.salto) {
      const q = est.salto, m = suave(q.u = Math.min(1, q.u + dt / 0.7));
      x = mistura(q.pos[0], x, m); y = mistura(q.pos[1], y, m); z = mistura(q.pos[2], z, m);
      giro = mistura(q.giro, giro, m); inclina = mistura(q.inclina, inclina, m); desvio = mistura(q.desvio, desvio, m);
      if (q.u >= 1) est.salto = null;
    }
    est.cam = { pos: [x, y, z], giro, inclina, desvio };

    const o = est.obra;
    if (o) {
      o.mix = limitar(o.mix + (o.fechando ? -dt : dt) / (poucoMovimento.matches ? 0.001 : 0.7), 0, 1);
      const k = 1 - Math.exp(-dt * 11);
      o.u = mistura(o.u, o.alvoU, k); o.v = mistura(o.v, o.alvoV, k); o.d = mistura(o.d, o.alvoD, k);
      const m = suave(o.mix), t = o.t;
      x = mistura(x, t.centro.x + o.u, m);
      y = mistura(y, Math.max(0.12, t.centro.y + o.v), m);
      z = mistura(z, t.centro.z + o.d, m);
      giro = mistura(giro, 0, m);
      desvio = mistura(desvio, o.desvio, m);
      x -= o.lado * altVisivel(o.d) * camera.aspect * 0.5 * m;
      if (o.fechando && o.mix <= 0) est.obra = null;
    }
    camera.position.set(x, y, z);
    camera.rotation.set(inclina, giro, 0);
    deslocar(camera, desvio);
    camera.updateMatrixWorld();

    for (const t of tintas) if (t.pivo) {
      // a peça acompanha quem passa, sem passar do ângulo em que a foto convence
      const g = Math.atan2(x - t.centro.x, Math.max(0.6, z - t.centro.z));
      t.pivo.rotation.y += (limitar(g * 0.7 + Math.sin(agora / 2600) * 0.13, -0.5, 0.5) - t.pivo.rotation.y) * (1 - Math.exp(-dt * 5));
    }

    acenderTintas(dt);
    ui.mostrarPosicao(est.s, P.secaoEm(est.s));
    if (est.s > P.PARADAS[0].s + 1.2) ui.andou(); else if (!est.auto && !est.obra && est.s < P.PARADAS[0].s + 0.8) ui.naEntrada();
    const p = P.paradaEm(est.auto && !est.auto.solto ? est.auto.para : est.s), novo = ui.porId[p.id] ? p.id : '';
    if (est.espera && (novo !== est.espera || est.auto)) { est.espera = ''; ui.esperar?.(''); }
    if (novo !== diante) { diante = novo; ui.mostrarDiante?.(novo, novo ? daRota.indexOf(novo) : -1); }

    if (coberta) return;
    olhoBaixo.position.set(x, -y, z);
    olhoBaixo.rotation.set(-inclina, giro, 0);
    olhoBaixo.projectionMatrix.copy(camera.projectionMatrix);
    deslocar(olhoBaixo, -desvio);
    piso.visible = nevoa.visible = false;
    G.uEspelho.value = 1;
    render.setRenderTarget(alvoReflexo);
    render.render(cena, olhoBaixo);
    render.setRenderTarget(null);
    G.uEspelho.value = 0;
    piso.visible = true; nevoa.visible = jorrando;
    render.render(cena, camera);

    // aparelho lento: baixa a nitidez antes de perder fluidez. 30 quadros por segundo é o normal em economia de energia, não lentidão
    if (bruto < 0.25 && ++medidos > 20) {
      lentos = Math.max(0, lentos + (bruto > 0.04 ? 1 : -0.5));
      rapidos = bruto < 0.022 ? rapidos + 1 : 0;
      if (rapidos > 300 && retomadas < 6 && (nitidez < nitido || aliviada)) { // sobrou fôlego: devolve o que tirou
        rapidos = 0; retomadas++;
        if (nitidez < nitido) { nitidez = Math.min(nitido, nitidez + 0.25); render.setPixelRatio(nitidez); redimensionar(); } else { aliviada = false; ui.aliviar?.(false); }
      }
      if (lentos > 24 && !aliviada) { aliviada = true; ui.aliviar?.(true); lentos = 0; } // primeiro abre mão do vidro desfocado
      else if (lentos > 24 && nitidez > 1) { nitidez = Math.max(1, nitidez - 0.25); render.setPixelRatio(nitidez); redimensionar(); lentos = 0; }
    }
  }
  function acordar() {
    if (rodando || est.lista || document.hidden || perdida) return;
    rodando = true; medidos = 0;
    antes = performance.now();
    requestAnimationFrame(quadro);
  }
  document.addEventListener('visibilitychange', acordar);
  acordar();

  requestAnimationFrame(() => requestAnimationFrame(() => {
    raiz.classList.add('pronta');
    ui.convidar(matchMedia('(hover: hover)').matches ? 'Role ou arraste para andar' : 'Deslize para andar');
  }));
  // só para os testes: posição atual, sem expor mais nada
  tela.irPara = s => { parar(); est.s = est.alvo = s; };
  tela.estado = () => ({ s: est.s, auto: !!est.auto, voo: !!est.auto?.voo, obra: est.obra?.t.chave ?? '', diante, prontas: tintas.filter(t => !t.fora).map(t => t.chave), y: camera.position.y, memoria: memoria(), visiveis: tintas.filter(t => (t.pivo ?? t.malha).visible).map(t => t.chave), area: est.obra && areaDaObra() });
  const areaDaObra = () => {
    const { centro: c, largura: w, altura: h } = est.obra.t, p = [-1, 1].map(k => new THREE.Vector3(c.x + (k * w) / 2, c.y + (k * h) / 2, c.z).project(camera));
    return [(p[0].x + 1) / 2 * innerWidth, (1 - p[1].y) / 2 * innerHeight, (p[1].x + 1) / 2 * innerWidth, (1 - p[0].y) / 2 * innerHeight];
  };
  if (location.hash.startsWith('#obra-')) {
    const id = location.hash.slice(6), p = P.PARADAS.find(q => q.id === id);
    if (p && ui.porId[id]) {
      est.s = est.alvo = p.s;
      history.replaceState(null, '', '#' + p.sala); // assim, voltar fecha a obra em vez de sair
      abrir(id);
    }
  }
  await resto;
}
