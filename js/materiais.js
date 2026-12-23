// A luz da galeria foi calculada fora do navegador (Cycles) e gravada em mapas.
// Aqui os materiais só aplicam essa luz e somam o que muda com o olhar: reflexos e brilho.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const px = (r, g, b, a = 255) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** Uniforms comuns a todos os materiais. */
export const G = {
  uEspelho: { value: 0 },            // 1 enquanto desenha o reflexo do piso
  uExpo: { value: 1.06 },
  uLuzMax: { value: 2.5 },
  uEnvMax: { value: 9 },
  uEnv: { value: px(120, 120, 120) },
  uEnvPos: { value: new THREE.Vector3() },
  uCaixaA: { value: new THREE.Vector3(-8, 0, -60) }, uCaixaB: { value: new THREE.Vector3(8, 6.6, 10) },   // cantos do salão
  uLargo: { value: px(128, 128, 128) },
  uFino: { value: px(140, 128, 0) },
  uOrdem: { value: px(0, 0, 0) },
};

const SAIDA = /* glsl */`
  uniform float uEspelho, uExpo, uLuzMax, uEnvMax;
  vec3 luzDe(vec3 e){ return pow(e, vec3(2.2))*uLuzMax; }
  // Khronos PBR Neutral: clareia os brancos sem mudar as cores das obras
  vec3 neutro(vec3 c){
    float x = min(c.r, min(c.g, c.b));
    float o = x < .08 ? x - 6.25*x*x : .04;
    c -= o;
    float p = max(c.r, max(c.g, c.b));
    const float s = .76;
    if(p < s) return c;
    float d = 1. - s, n = 1. - d*d/(p + d - s);
    c *= n/p;
    float g = 1. - 1./(.15*(p - n) + 1.);
    return mix(c, vec3(n), g);
  }
  float chuvisco(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
  vec4 sair(vec3 c, float a, float alt){
    if(uEspelho > .5) return vec4(sqrt(clamp(c/uEnvMax, 0., 1.)), a < 1. ? a : clamp(alt/9., 0., 1.));
    c = neutro(c*uExpo);
    c = mix(c*12.92, 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4)) - .055, step(.0031308, c));
    return vec4(c + (chuvisco(gl_FragCoord.xy) - .5)/255., a);
  }`;

const AMBIENTE = /* glsl */`
  uniform sampler2D uEnv; uniform vec3 uEnvPos, uCaixaA, uCaixaB;
  // panorama real da sala, corrigido para a posição do objeto dentro dela
  vec3 ambiente(vec3 p, vec3 r, float rug){
    vec3 a = (uCaixaB - p)/r, b = (uCaixaA - p)/r, m = max(a, b);
    float t = min(min(m.x, m.y), m.z);
    vec3 d = normalize(p + r*t - uEnvPos);
    vec2 uv = vec2(.5 + atan(d.x, -d.z)*.15915494, .5 + asin(clamp(d.y, -1., 1.))*.31830989);
    vec3 e = textureLod(uEnv, uv, rug*6.5).rgb;
    return pow(e, vec3(2.2))*uEnvMax;
  }`;

const material = (vertexShader, fragmentShader, uniforms, resto = {}) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader, uniforms: { ...G, ...uniforms }, ...resto,
  fragmentShader: `precision highp float; precision highp sampler2D; out vec4 cor;\n${SAIDA}\n${fragmentShader}`,
});

const VERT_CASCA = /* glsl */`
  uniform vec3 uMin, uTam; in vec2 luz; out vec3 vP; out vec2 vL;
  void main(){
    vP = position*uTam + uMin; vL = luz;
    gl_Position = projectionMatrix*viewMatrix*vec4(vP, 1.);
  }`;

/** Paredes e teto: tinta fosca, com a textura fina do rolo. */
export function matCasca(b, mapa) {
  return material(VERT_CASCA, /* glsl */`
    in vec3 vP; in vec2 vL; uniform sampler2D uLuz, uFino; uniform vec3 uCor;
    void main(){
      vec2 q = vec2(vP.x + vP.z, vP.y + (vP.x - vP.z)*.3);
      float g = texture(uFino, q*1.9).r + texture(uFino, q*.43).r - 1.1;
      cor = sair(uCor*(1. + g*.045)*luzDe(texture(uLuz, vL).rgb), 1., vP.y);
    }`, {
    uMin: { value: new THREE.Vector3(...b.min) }, uTam: { value: new THREE.Vector3(...b.tam) },
    uCor: { value: new THREE.Vector3(...b.cor) }, uLuz: { value: mapa },
  }, { side: THREE.DoubleSide });
}

/** Concreto polido: cor em duas escalas, juntas serradas e reflexo que borra com a altura do que reflete. */
export function matPiso(b, mapa, reflexo) {
  return material(VERT_CASCA, /* glsl */`
    in vec3 vP; in vec2 vL; uniform sampler2D uLuz, uLargo, uFino, uRefl; uniform vec2 uTela; uniform vec3 uCor; uniform float uFoco;
    void main(){
      vec2 p = vP.xz;
      vec3 a = texture(uLargo, p/5.5).rgb, b = texture(uLargo, mat2(.825,.565,-.565,.825)*p/9.7).rgb;
      vec3 f = texture(uFino, p/1.1).rgb, f2 = texture(uFino, p/.37 + .3).rgb;
      float tom = (1. + (a.r - .5)*.62 + (b.b - .5)*.46)*(.45 + f.r + (f2.r - .55)*.35);
      vec2 j = abs(fract(vec2(p.x/3.6667 + .5, (p.y + 1.)/3.25)) - .5)*vec2(3.6667, 3.25), w = fwidth(p) + .0022;
      float junta = max(1. - smoothstep(.0022, .0022 + w.x, .5*3.6667 - j.x), 1. - smoothstep(.0022, .0022 + w.y, .5*3.25 - j.y));
      float longe = clamp(.0044/(w.x + w.y)*2.2, .12, 1.);
      tom *= 1. - .62*junta*longe;
      vec3 v = cameraPosition - vP; float d = length(v); v /= d;
      float rug = clamp(.050 + (a.g - .5)*.10 + (b.g - .5)*.07 + (f.g - .5)*.05 + f.b*.05, .012, .2);

      vec2 s = vec2(gl_FragCoord.x, uTela.y - gl_FragCoord.y)/uTela;
      // relevo mínimo do polimento: quebra a linha perfeita do reflexo
      s += (vec2(a.b, b.r) - .5)*.010;
      float alt = 0.;
      for(int i = 0; i < 6; i++){ float an = float(i)*1.0472; alt += textureLod(uRefl, s + vec2(cos(an), sin(an)*.7)*.045, 4.).a; }
      alt *= 1.5;   // média de seis pontos, em metros: muda devagar, sem degrau no borrão
      float t = alt/max(v.y, .06);
      rug = mix(rug, .075, smoothstep(1.5, 5., alt));   // no alto, o grão fino do piso não pode picotar a borda da claraboia
      float raio = rug*uFoco*t/(t + d)*(1. + alt*.5);   // o que está no alto se espalha mais no polimento
      float lod = max(0., log2(raio*float(textureSize(uRefl, 0).y)*.55));
      float giro = chuvisco(gl_FragCoord.xy)*6.2832;
      vec3 r = vec3(0.);
      for(int i = 0; i < 9; i++){
        float k = (float(i) + .5)/9., an = float(i)*2.39996 + giro;
        vec3 e = textureLod(uRefl, s + vec2(cos(an)*.62, sin(an)*1.7)*sqrt(k)*raio, lod).rgb;
        r += e*e;
      }
      r *= uEnvMax/9.;
      float fr = .075 + .925*pow(1. - clamp(v.y, 0., 1.), 5.);
      fr *= (1. - junta*longe)*(1. - rug*1.6);
      vec3 L = luzDe(texture(uLuz, vL).rgb);
      cor = sair(uCor*tom*L*(1. - fr) + r*fr*1.15, 1., 0.);
    }`, {
    uMin: { value: new THREE.Vector3(...b.min) }, uTam: { value: new THREE.Vector3(...b.tam) },
    uCor: { value: new THREE.Vector3(...b.cor) }, uLuz: { value: mapa }, uRefl: { value: reflexo.textura },
    uTela: reflexo.tela, uFoco: reflexo.foco,
  });
}

const VERT_PECA = /* glsl */`
  uniform vec3 uMin, uTam; in vec4 luz; out vec3 vP, vN;
  void main(){
    vec4 w = modelMatrix*vec4(position*uTam + uMin, 1.);
    vP = w.xyz; vN = mat3(modelMatrix)*normal;`;

/** Peças: aço, laca, madeira, pedra, folhas e luminárias. A luz vem gravada em cada vértice. */
export function matPecas(b, mats) {
  const n = mats.length;
  return material(`uniform vec4 uMat[${n}]; uniform float uTipo[${n}]; out vec4 vM; out vec3 vL; flat out float vT; ${VERT_PECA}
      int i = int(luz.a*255. + .5); vM = uMat[i]; vT = uTipo[i]; vL = luz.rgb;
      gl_Position = projectionMatrix*viewMatrix*w;
    }`, /* glsl */`
    in vec3 vP, vN, vL; in vec4 vM; flat in float vT; uniform sampler2D uFino, uLargo;
    ${AMBIENTE}
    void main(){
      vec3 c = vM.rgb;
      if(vT > 3.5){ cor = sair(c*(uEspelho > .5 ? .5 : 1.), 1., vP.y); return; }
      vec3 v = normalize(cameraPosition - vP), n = normalize(vN);
      float nv = dot(n, v); if(nv < 0. && vT > 2.5){ n = -n; nv = -nv; }
      nv = clamp(nv, 0., 1.);
      vec3 L = luzDe(vL); float rug = vM.a;
      if(vT > 2.5) c *= .65 + 1.1*fract(sin(dot(floor(vP.xy*31.), vec2(12.99, 78.23)))*43758.5);
      else if(vT > 1.5) c *= .55 + .8*texture(uFino, vec2(vP.x + vP.z, vP.y)*1.3).r;
      else if(vT > .5){
        float q = texture(uLargo, vec2(vP.x*1.9 + vP.y*2.3, vP.z*.085)).r*.6 + texture(uFino, vec2(vP.x*2.6 + vP.y*3., vP.z*.07)).r*.4;
        c = mix(vec3(.20,.115,.058), vec3(.56,.40,.245), smoothstep(.34, .68, q));
      }
      float f = .04 + (1. - .04)*pow(1. - nv, 5.)*(1. - rug*.75);
      float som = clamp(dot(L, vec3(.5)), 0., 1.);
      vec3 r = ambiente(vP, reflect(-v, n), rug);
      cor = sair(c*L*(1. - f) + r*f*som, 1., vP.y);
    }`, {
    uMin: { value: new THREE.Vector3(...b.min) }, uTam: { value: new THREE.Vector3(...b.tam) },
    uMat: { value: mats.map(m => new THREE.Vector4(m[0], m[1], m[2], m[3])) }, uTipo: { value: mats.map(m => m[4]) },
  }, { side: THREE.DoubleSide });
}

// o alfa do reflexo guarda altura: quem é transparente mistura só a cor e deixa a altura de trás
const SOBRE = {
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

/** Peça pintada: a foto real sobre o relevo, com o contorno exato da foto e verniz que reflete a sala. */
export function matPecaReal(b, pele) {
  return material(`in vec2 pele; out vec2 vU; out vec3 vL; ${VERT_PECA}
      vU = pele; vL = luz.rgb;
      gl_Position = projectionMatrix*viewMatrix*w;
    }`, /* glsl */`
    in vec3 vP, vN, vL; in vec2 vU; uniform sampler2D uPele;
    ${AMBIENTE}
    void main(){
      vec4 t = texture(uPele, vU);
      float a = clamp((t.a - .5)/max(fwidth(t.a), .02) + .5, 0., 1.);
      if(a < .02) discard;
      vec3 v = normalize(cameraPosition - vP), n = normalize(vN);
      float nv = clamp(dot(n, v), 0., 1.);
      float f = .035 + .965*pow(1. - nv, 5.);
      vec3 L = luzDe(vL);
      vec3 r = ambiente(vP, reflect(-v, n), .10);
      vec3 c = t.rgb*L*1.05 + r*f*.6*clamp(dot(L, vec3(.6)), 0., 1.);
      if(uEspelho > .5) cor = vec4(sqrt(clamp(c/uEnvMax, 0., 1.)), a);
      else cor = sair(c, a, vP.y);
    }`, {
    uMin: { value: new THREE.Vector3(...b.min) }, uTam: { value: new THREE.Vector3(...b.tam) }, uPele: { value: pele },
  }, { side: THREE.DoubleSide, transparent: true, depthWrite: true, ...SOBRE });
}

/** Obra na parede. Com zonas, ela aparece com o jato de spray; sem zonas, já está lá. */
export function matObra(mapa, luzMapa, { zonas = null, tempos = { value: new THREE.Vector3() } } = {}) {
  return material(/* glsl */`
    in vec2 luz; out vec2 vU, vL; out vec3 vP;
    void main(){ vU = uv; vL = luz; vP = position; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }`, /* glsl */`
    in vec2 vU, vL; in vec3 vP; uniform sampler2D uMapa, uLuz, uOrdem, uFino; uniform vec3 uT; uniform vec2 uZonas;
    float zona(float t, float a, float b, float grao){
      if(t <= 0. || b <= a) return 0.;
      float x = (vU.x - a)/(b - a);
      float fora = max(max(-x, x - 1.), 0.)*(b - a)*9.;
      float o = texture(uOrdem, vec2(clamp(x, .02, .98), vU.y)).r;
      return smoothstep(o + fora, o + fora + .2, t*1.5 + (grao - .5)*.42);
    }
    void main(){
      vec4 m = texture(uMapa, vU);
      float a = m.a;
      #ifdef SPRAY
        float g = texture(uFino, vec2(vP.x + vP.z, vP.y)*1.7).r;
        a *= max(max(zona(uT.x, 0., uZonas.x, g), zona(uT.y, uZonas.x, uZonas.y, g)), zona(uT.z, uZonas.y, 1., g));
      #endif
      if(a < .004) discard;
      float g2 = texture(uFino, vec2(vP.x + vP.z, vP.y)*1.9).r - .55;
      vec3 c = m.rgb*(1. + g2*.06)*luzDe(texture(uLuz, vL).rgb)*1.06;
      if(uEspelho > .5) cor = vec4(sqrt(clamp(c/uEnvMax, 0., 1.)), a);
      else cor = sair(c, a, vP.y);
    }`, {
    uMapa: { value: mapa }, uLuz: { value: luzMapa }, uT: tempos, uZonas: { value: new THREE.Vector2(...(zonas ?? [1, 1])) },
  }, {
    defines: zonas ? { SPRAY: 1 } : {}, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    ...SOBRE,
  });
}

/** Mapa com a ordem em que o jato de spray passa: vai e vem de cima para baixo. */
export function criarOrdem() {
  const n = 64, tela = document.createElement('canvas');
  tela.width = tela.height = n;
  const g = tela.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, n, n);
  const N = 420;
  for (let i = N; i >= 0; i--) {
    const [x, y] = jato(i / N), v = Math.round((i / N) * 235);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    g.arc(x * n, (1 - y) * n, n * 0.12, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(tela);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  G.uOrdem.value = t;
}

/** Posição do jato (0..1, 0..1) no instante t. */
export function jato(t) {
  const voltas = 5, f = t * voltas, i = Math.floor(f), r = f - i;
  return [i % 2 ? 1 - r : r, 1 - (t * 0.96 + 0.02) + Math.sin(t * 40) * 0.015];
}
