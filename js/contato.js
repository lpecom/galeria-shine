// Monta a mensagem e o link de contratação.

export const CONTATO = {
  // Preencher quando o Rafael passar o número, com DDI: '5511999999999'
  whatsapp: '',
  instagram: 'rafaelshine',
};

export function linkContato({ whatsapp, instagram }, obra) {
  const texto = obra
    ? `Oi, Rafael! Vi "${obra.titulo}" na sua galeria e quero um trabalho assim.`
    : 'Oi, Rafael! Vi sua galeria e quero contratar um trabalho.';
  const numero = (whatsapp ?? '').replace(/\D/g, '');
  return numero
    ? { url: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, texto, copiar: false }
    : { url: `https://ig.me/m/${instagram}`, texto, copiar: true };
}

export function linkLoja(contato) {
  const texto = 'Oi, Rafael! Me avisa quando a loja abrir?';
  const l = linkContato(contato);
  return { ...l, texto, url: l.copiar ? l.url : l.url.replace(/text=.*/, 'text=' + encodeURIComponent(texto)) };
}
