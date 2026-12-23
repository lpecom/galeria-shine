// Conteúdo das obras: conferência e campos da ficha.

const TIPOS = ['mural', 'quadro', 'objeto', 'cartaz'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function validarObras(json) {
  const vistos = new Set();
  return json.obras.map(o => {
    const erro = m => { throw new Error(`Obra "${o.id}": ${m}`); };
    if (!o.titulo) erro('falta o título');
    if (!o.arte) erro('falta o crédito de arte');
    if (!TIPOS.includes(o.tipo)) erro(`tipo desconhecido (${o.tipo})`);
    if (vistos.has(o.id)) erro('id repetido');
    vistos.add(o.id);
    const fotos = o.fotos ?? [];
    // com um ângulo só não há o que girar
    const giro = o.giro?.quadros?.length > 1 ? o.giro : null;
    if (giro && !giro.quadros.every(q => q.imagem && Number.isFinite(q.angulo))) erro('quadro do giro sem imagem ou sem ângulo');
    if (o.tipo === 'objeto' && !fotos.length && !giro) erro('peça em 3D precisa de foto real');
    return { ...o, fotos, giro, mini: o.mini || fotos[0]?.imagem || o.imagem };
  });
}

/** "2026-08-22" vira "agosto de 2026"; só o ano continua só o ano. */
export function mesPorExtenso(data) {
  const [ano, mes] = String(data ?? '').split('-');
  return MESES[mes - 1] ? `${MESES[mes - 1]} de ${ano}` : ano;
}

export function ficha(o) {
  return [
    ['Local', o.local], ['Publicado', mesPorExtenso(o.publicado)], ['Técnica', o.tecnica], ['Dimensões', o.dimensoes],
    ['Cliente', o.cliente], ['Evento', o.evento], ['Com', o.com], ['Arte', o.arte], ['Foto', o.foto],
  ].filter(([, v]) => v);
}
