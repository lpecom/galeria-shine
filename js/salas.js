// Monta a galeria a partir dos arquivos gravados: malhas, mapas de luz e panoramas.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
import { G, matCasca, matPiso, matPecas, matPecaReal, matObra } from './materiais.js';
import { PLANTA } from './planta.js';

const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer;

function geometria(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(bytes(b.pos)), 4, true));
  if (b.nor) g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(b.nor)), 4, true));
  if (b.luz) g.setAttribute('luz', new THREE.BufferAttribute(new Uint8Array(bytes(b.luz)), 4, true));
  g.setIndex(new THREE.BufferAttribute(b.largo ? new Uint32Array(bytes(b.i)) : new Uint16Array(bytes(b.i)), 1));
  const c = b.min.map((v, k) => v + b.tam[k] / 2);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...c), Math.hypot(...b.tam) / 2);
  return g;
}
const uv16 = t => new THREE.BufferAttribute(new Uint16Array(bytes(t)), 2, true);
const malha = (g, m, cena) => { const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; cena.add(o); return o; };

/** Quadrilátero no mundo, a partir dos 4 cantos: baixo-esq, baixo-dir, alto-dir, alto-esq. */
function quadro(cantos, luz) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(cantos.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('luz', new THREE.Float32BufferAttribute(luz.flat(), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export function construirSalas(cena, { sala, luz, reflexo }) {
  G.uLuzMax.value = sala.luzMax;
  G.uEnvMax.value = sala.envMax;
  G.uCaixaA.value.set(...sala.caixa[0]);
  G.uCaixaB.value.set(...sala.caixa[1]);
  const item = Object.fromEntries(PLANTA.itens.map(i => [i.id, i]));
  let piso;
  for (const b of sala.casca) {
    const g = geometria(b);
    g.setAttribute('luz', uv16(b.uv));
    const o = malha(g, b.nome === 'piso' ? matPiso(b, luz.piso, reflexo) : matCasca(b, luz[b.nome]), cena);
    if (b.nome === 'piso') piso = o;
  }
  // cada peça reflete o panorama mais próximo; enquanto ele não chega, usa o primeiro
  const comPano = [], panos = [];
  const usarPano = (m, k) => {
    m.uniforms.uEnv = { value: panos[k] ?? G.uEnv.value };
    m.uniforms.uEnvPos = { value: new THREE.Vector3(...sala.panos[k]) };
    comPano.push([m, k]);
  };
  const panoEm = z => sala.panos.reduce((a, p, k) => (Math.abs(p[2] - z) < Math.abs(sala.panos[a][2] - z) ? k : a), 0);
  const porBlocos = blocos => {
    for (const b of blocos) {
      const m = matPecas(b, sala.mats);
      usarPano(m, b.pano);
      malha(geometria(b), m, cena);
    }
  };
  porBlocos(sala.blocos);

  const tintas = [];
  const alvo = (id, extra) => {
    const i = item[id], t = { chave: id, tempos: { value: new THREE.Vector3() }, zonas: [1, 1], centro: new THREE.Vector3(i.cx, i.z, -i.frente), largura: i.w, altura: i.h, ...extra };
    tintas.push(t);
    return t;
  };

  return {
    tintas, piso, porBlocos, totalPanos: sala.panos.length,
    /** Põe a imagem da obra na parede dela. Com spray, ela é pintada quando a pessoa chega. */
    pendurar(id, mapa, { zonas = null } = {}) {
      const { pos, luz: l } = sala.arte[id];
      const t = alvo(id, { zonas: zonas ?? [1, 1], spray: !!zonas, textura: mapa });
      t.malha = malha(quadro(pos, l), matObra(mapa, luz.paredes, { zonas, tempos: t.tempos }), cena);
      t.malha.renderOrder = 2;
      t.centro.z = pos[0][2];
      return t;
    },
    /** Peça pintada sobre o pedestal. O pivô gira de leve para acompanhar quem passa. */
    porPeca(id, b, pele) {
      const g = geometria(b), m = matPecaReal(b, pele), pivo = new THREE.Group();
      g.setAttribute('pele', uv16(b.uv));
      usarPano(m, panoEm(b.origem[2]));
      pivo.position.set(...b.origem);
      const corpo = new THREE.Mesh(g, m);
      corpo.renderOrder = 3;
      pivo.add(corpo);
      const [w, h] = b.tam3d, caixa = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.5));
      caixa.position.y = h / 2; caixa.visible = false;
      pivo.add(caixa);
      cena.add(pivo);
      const t = alvo(id, { malha: caixa, objeto: true, pivo, largura: w, altura: h, textura: pele });
      t.tempos.value.set(1, 1, 1);
      t.centro.set(b.origem[0], b.origem[1] + h / 2, b.origem[2]);
      return t;
    },
    /** Plaqueta ao lado da obra, com os dados dela. */
    porPlaca(obra) {
      const lugar = sala.arte[`texto-${obra.id}`];
      if (!lugar) return;
      const t = document.createElement('canvas'); t.width = 512; t.height = 342;
      const c = t.getContext('2d'), fonte = "'Familjen Grotesk', 'Helvetica Neue', Arial, sans-serif";
      c.scale(2 / 3, 2 / 3);
      c.fillStyle = '#e9e8e4'; c.fillRect(0, 0, 768, 513);
      c.fillStyle = '#111'; c.font = `600 66px ${fonte}`; c.fillText(obra.titulo, 60, 124, 650);
      c.font = `400 37px ${fonte}`;
      ['Rafael Shine', obra.tecnica, obra.dimensoes, obra.local].filter(Boolean).slice(0, 4).forEach((l, k) => c.fillText(l, 60, 202 + k * 54, 650));
      const tex = new THREE.CanvasTexture(t);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      malha(quadro(lugar.pos, lugar.luz), matObra(tex, luz.paredes), cena).renderOrder = 2;
    },
    porPano(k, textura) {
      panos[k] = textura;
      for (const [m, q] of comPano) if (q === k) m.uniforms.uEnv.value = textura;
    },
  };
}
