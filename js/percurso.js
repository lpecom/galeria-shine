// O caminho pela galeria. A posição `s` é quantos metros a pessoa avançou no salão.
// Cada obra tem uma parada em que aparece inteira na tela; a distância depende do formato do aparelho.
import { PLANTA } from './planta.js';

export const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const mistura = (a, b, t) => a + (b - a) * t;
const OLHO = 1.6;
const NOMES = { entrada: 'Entrada', rua: 'Rua', telas: 'Telas', capacetes: 'Capacetes', custom: 'Custom', loja: 'Loja', contato: 'Contato' };

export let COMPRIMENTO = 0;
/** Onde a pessoa para, em ordem: { id, tipo, s, obra } */
export let PARADAS = [];
export const LENTE = { campo: 60 };
let NOS = [], M = [];

export const SECOES = [...new Set(PLANTA.itens.map(i => i.sala))].map(id => ({ id, nome: NOMES[id] ?? id, inicio: 0, fim: 0, parada: 0 }));

const lateral = i => -i.lado * (i.tipo === 'objeto' ? 1.2 : 1.9); // por onde se passa ao lado da parede da obra

/** Refaz as paradas para a tela atual. topo e base: parte da altura coberta pelos controles. */
export function ajustar(aspecto, { topo = 0.08, base = 0.2 } = {}) {
  const largo = limitar((aspecto - 0.6) / 0.7, 0, 1);
  // em pé, a lente abre até mostrar 0,72 m de largura por metro de distância
  const t = Math.min(0.80, Math.max(0.36 / aspecto, 0.466));
  LENTE.campo = (2 * Math.atan(t) * 180) / Math.PI;
  const util = 1 - topo - base, fw = mistura(0.92, 0.62, largo), fh = mistura(0.86, 0.80, largo) * util;
  const nos = [];
  let antes = -Infinity;
  PARADAS = PLANTA.itens.map((i, k) => {
    const [w, h] = i.tipo === 'objeto' ? [i.foco[0] * mistura(1, 1.5, largo), i.foco[1] * mistura(1, 1.2, largo)] : [i.w, i.h];
    const cabe = i.tipo === 'objeto' || i.w > 5 ? fw : fw * 0.913; // obra média respira mais
    let d = Math.max(w / cabe / (2 * t * aspecto), h / fh / (2 * t));
    if (i.tipo === 'final') d = Math.max(d, 6.5);
    // nunca antes da parada anterior nem atrás da parede que vem do mesmo lado
    let s = i.frente - d;
    s = Math.max(s, k ? antes + (i.tipo === 'objeto' ? 2.2 : 3) : 0);
    antes = s;
    d = i.frente - s;
    const olho = i.tipo === 'objeto' && i.ped[2] > 0.8 ? 1.46 : OLHO;
    // sobe o quadro sem inclinar a câmera: as verticais continuam verticais, como em foto de arquitetura
    const centro = 1 - 2 * (topo + util / 2), natural = (i.z - olho) / (d * t);
    nos.push({ s, x: i.cx, olho, desvio: limitar(centro - natural, -0.6, 0.6), parada: true });
    if (i.tipo === 'objeto') nos.push({ s: i.frente - 0.5, x: i.cx - i.lado * (i.ped[0] / 2 + 0.86), olho: 1.52, desvio: 0.04, junto: true });
    if (i.tipo !== 'final') for (const q of [-0.35, 0.35]) nos.push({ s: i.y + q, x: lateral(i), olho: OLHO, desvio: 0.04, muro: i }); // passa reto ao lado da parede
    return { id: i.id, tipo: i.tipo, sala: i.sala, s, d };
  });
  nos.sort((a, b) => a.s - b.s);
  const fim = PARADAS.at(-1).s;
  // passagem colada numa parada não precisa de nó próprio: quem para ali já está do lado livre
  NOS = nos.filter(n => n.s <= fim + 1e-6 && (n.parada || n.junto || !nos.some(p => p.parada && p.s > n.muro.y - 1.3 && p.s < n.s + 0.9 && Math.abs(p.x - n.muro.cx) > n.muro.pw / 2 + 0.45)));
  M = ['x', 'olho', 'desvio'].map(inclinacoes);
  COMPRIMENTO = fim;
  for (const sec of SECOES) {
    const meus = PARADAS.filter(p => p.sala === sec.id);
    sec.parada = meus[0].s;
    sec.fim = meus.at(-1).s;
  }
  SECOES.forEach((sec, k) => {
    const prox = SECOES[k + 1];
    sec.inicio = k ? SECOES[k - 1].fim : 0;
    sec.fim = prox ? mistura(sec.fim, prox.parada, 0.5) : fim;
  });
}

// Hermite com inclinação limitada (Fritsch-Carlson): suave e sem passar do ponto. Nas paradas, a câmera não desliza de lado.
function inclinacoes(c) {
  const n = NOS.length, d = [];
  for (let i = 0; i < n - 1; i++) d.push((NOS[i + 1][c] - NOS[i][c]) / Math.max(1e-6, NOS[i + 1].s - NOS[i].s));
  return NOS.map((no, i) => {
    const a = d[i - 1], b = d[i];
    return no.parada || a === undefined || b === undefined || a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
}

function em(s, c, k) {
  let i = 0;
  while (i < NOS.length - 2 && s > NOS[i + 1].s) i++;
  const a = NOS[i], b = NOS[i + 1], h = b.s - a.s, t = limitar((s - a.s) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * M[k][i] + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * M[k][i + 1];
}

/** Câmera no ponto s. giro em radianos, positivo para a esquerda; desvio é o deslocamento vertical da lente. */
export function pose(s) {
  s = limitar(s, 0, COMPRIMENTO);
  const x = em(s, 'x', 0), e = 0.7;   // olha 70 cm para cada lado: o corpo vira aos poucos
  const dx = (em(Math.min(s + e, COMPRIMENTO), 'x', 0) - em(Math.max(s - e, 0), 'x', 0)) / (2 * e);
  const reto = limitar(Math.abs(paradaEm(s).s - s) / 0.9, 0, 1), calma = reto * reto * (3 - 2 * reto); // diante da obra, de frente para ela
  return { pos: [x, em(s, 'olho', 1), -s], giro: -Math.atan(dx) * 0.12 * calma, inclina: 0, desvio: em(s, 'desvio', 2) };
}

export function secaoEm(s) {
  return (SECOES.find(x => s < x.fim) ?? SECOES.at(-1)).id;
}

/** Parada mais próxima de s. */
export const paradaEm = s => PARADAS.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));

/** Parada seguinte (1) ou anterior (-1) a partir de s. */
export function vizinha(s, lado, folga = 0.35) {
  return lado > 0 ? PARADAS.find(p => p.s > s + folga) ?? PARADAS.at(-1) : PARADAS.findLast(p => p.s < s - folga) ?? PARADAS[0];
}

export function duracaoCaminhada(de, para) {
  return limitar(1.1 + Math.abs(para - de) * 0.075, 1.3, 6);
}

ajustar(0.462);
