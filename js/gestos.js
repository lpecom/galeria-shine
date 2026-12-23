// Dedo, mouse, roda e teclado viram quatro eventos: tocar, arrastar, ampliar e passo.

export function ouvirGestos(alvo, { aoTocar, aoSoltar, aoArrastar, aoAmpliar, aoClicar, aoPasso }) {
  const dedos = new Map();
  let andou = 0, inicio = 0, vx = 0, vy = 0, ultimo = 0, distancia = 0;

  const par = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  alvo.addEventListener('pointerdown', e => {
    try { alvo.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ }
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 1) { andou = 0; inicio = ultimo = e.timeStamp; vx = vy = 0; aoTocar(); }
    if (dedos.size === 2) { distancia = par(); andou = 99; }
  });

  alvo.addEventListener('pointermove', e => {
    const d = dedos.get(e.pointerId);
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (dedos.size === 2) {
      const n = par();
      if (distancia > 0 && n > 0) aoAmpliar(n / distancia);
      distancia = n;
      return;
    }
    andou += Math.abs(dx) + Math.abs(dy);
    const dt = Math.max(8, e.timeStamp - ultimo);
    ultimo = e.timeStamp;
    vx = vx * 0.6 + (dx / dt) * 0.4;
    vy = vy * 0.6 + (dy / dt) * 0.4;
    if (andou > 6) aoArrastar(dx, dy);
  });

  const fim = e => {
    if (!dedos.delete(e.pointerId)) return;
    if (dedos.size) return;
    const parado = e.timeStamp - ultimo > 90;
    if (e.type === 'pointerup' && andou <= 6 && e.timeStamp - inicio < 500) aoClicar(e.clientX, e.clientY);
    else aoSoltar(parado ? 0 : vx, parado ? 0 : vy);
  };
  alvo.addEventListener('pointerup', fim);
  alvo.addEventListener('pointercancel', fim);

  alvo.addEventListener('wheel', e => {
    e.preventDefault();
    const m = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
    if (e.ctrlKey) aoAmpliar(Math.exp(-e.deltaY * 0.01));
    else aoPasso((Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * m, 'roda');
  }, { passive: false });

  addEventListener('keydown', e => {
    if (e.target.closest?.('button, a, .trilho') && (e.key === ' ' || e.key === 'Enter')) return;
    const p = { ArrowUp: 1, ArrowRight: 1, PageDown: 3, ' ': 3, ArrowDown: -1, ArrowLeft: -1, PageUp: -3 }[e.key];
    if (p && !e.metaKey && !e.ctrlKey && !e.altKey) { if (aoPasso(p, 'tecla') !== false) e.preventDefault(); }
  });
}
