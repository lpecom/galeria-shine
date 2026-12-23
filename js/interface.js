// Tudo que é HTML: barra, menu de obras, ficha, vitrine, fotos reais, contato e lista. Não conhece o 3D.
import { validarObras, ficha } from './obras.js';
import { CONTATO, linkContato, linkLoja } from './contato.js';
import { SECOES } from './percurso.js';
import { abrirVitrine, lupa } from './giro.js';

const $ = id => document.getElementById(id);
const raiz = document.documentElement;
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const cria = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function ligarInterface() {
  const buscar = async vez => {
    try { const r = await fetch('dados/obras.json'); if (!r.ok) throw new Error('obras.json'); return await r.json(); } catch (erro) {
      if (vez === 2) throw erro;
      await new Promise(f => setTimeout(f, 500 * (vez + 1)));
      return buscar(vez + 1);
    }
  };
  const obras = validarObras(await buscar(0));
  const porId = Object.fromEntries(obras.map(o => [o.id, o]));
  const mini = (o, extra) => cria('img', { ...extra, src: o.mini, alt: '', width: 360, height: 360, decoding: 'async', draggable: false });

  // ---------- contato ----------
  const ligar = (a, link) => {
    a.href = link.url;
    a.onclick = () => {
      if (!link.copiar) return;
      navigator.clipboard?.writeText(link.texto).then(() => avisar('Mensagem copiada. É só colar na conversa.'), () => {});
    };
  };
  for (const id of ['contratar', 'contratar-fim']) ligar($(id), linkContato(CONTATO));
  for (const a of [$('avisar'), ...document.querySelectorAll('[data-loja]')]) ligar(a, linkLoja(CONTATO));
  for (const a of document.querySelectorAll('[data-contato]')) ligar(a, linkContato(CONTATO, porId[a.dataset.contato]));

  let relogio;
  function avisar(texto) {
    $('aviso').textContent = texto;
    $('aviso').classList.add('visivel');
    clearTimeout(relogio);
    relogio = setTimeout(() => $('aviso').classList.remove('visivel'), 3600);
  }

  // ---------- botão voltar do celular ----------
  // Cada camada aberta empilha uma entrada sem mexer no endereço: o "#obra-" do 3D não percebe.
  const pilha = [];
  let depois = null;
  function empilhar(aoSair) {
    pilha.push(aoSair);
    try { history.pushState({ camada: pilha.length }, ''); } catch { /* sem histórico, só não há botão voltar */ }
  }
  function desempilhar(ate) {
    recuando = false;
    while (pilha.length > ate) pilha.pop()();
    const f = depois;
    depois = null;
    f?.();
  }
  addEventListener('popstate', () => desempilhar(history.state?.camada ?? 0));
  let recuando = false; // toque duplo no X não pode voltar duas páginas
  function recuar(f) {
    if (recuando) return;
    recuando = true;
    depois = f;
    if (history.state?.camada !== pilha.length) return desempilhar(pilha.length - 1);
    const quantas = pilha.length;
    history.back();
    setTimeout(() => { if (pilha.length === quantas) desempilhar(quantas - 1); }, 400); // o aparelho não respondeu ao voltar
  }

  // O toque que abriu uma camada ainda vai soltar um clique no mesmo lugar: só vale clique de toque que começou nela.
  const camadas = [$('obra'), $('fotos'), $('painel')];
  for (const c of camadas) {
    c.addEventListener('pointerdown', () => { c.tocada = true; }, true);
    c.addEventListener('click', e => { if (!c.tocada && e.isTrusted && e.detail) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
  const revelar = c => { c.tocada = false; c.hidden = false; };

  // O segundo toque de um toque duplo no X cairia no Contratar, que fica embaixo dele.
  let dedo = [0, 0], fechou = { t: -1e4, x: 0, y: 0 };
  addEventListener('pointerdown', e => { dedo = [e.clientX, e.clientY]; }, true);
  const marcarFechada = () => { fechou = { t: performance.now(), x: dedo[0], y: dedo[1] }; };
  addEventListener('click', e => {
    if (!e.isTrusted || !e.detail || performance.now() - fechou.t > 450 || Math.hypot(e.clientX - fechou.x, e.clientY - fechou.y) > 48) return;
    e.preventDefault(); e.stopPropagation();
  }, true);

  // ---------- seções ----------
  const secoes = SECOES.filter(s => s.id !== 'entrada' && s.id !== 'contato');
  const botoes = secoes.map(s => {
    const b = cria('button', { type: 'button', textContent: s.nome });
    b.dataset.secao = s.id;
    b.dataset.nome = s.nome;
    return b;
  });
  $('menu').append(...botoes);
  let secaoAtual = 'entrada', diante = null;
  function medir() {
    const b = botoes.find(x => x.dataset.secao === secaoAtual), p = $('ponto');
    p.classList.toggle('visivel', !!b);
    if (b) { p.style.transform = `translateX(${b.offsetLeft}px)`; p.style.width = `${b.offsetWidth}px`; }
  }
  addEventListener('resize', medir);
  document.fonts?.ready.then(medir);
  document.fonts?.addEventListener?.('loadingdone', medir);
  function mostrarPosicao(s, secao) {
    if (secao === secaoAtual) return;
    secaoAtual = secao;
    for (const b of botoes) b.dataset.secao === secao ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
    raiz.classList.toggle('no-contato', secao === 'contato');
    medir();
    pintarCentro();
  }

  // ---------- o que está à frente ----------
  let irObra = id => { pedido = id; }, passar = () => {}, abrirObra = () => {}, pedido = '', convite = 'Abrindo a galeria';
  function pintarCentro() {
    const naLoja = !diante && secaoAtual === 'loja', noFim = !diante && secaoAtual === 'contato';
    $('ver-obra').hidden = !diante;
    $('avisar').hidden = !naLoja;
    $('contratar-fim').hidden = !noFim;
    $('andando').hidden = !!diante || naLoja || noFim;
    $('diante-secao').textContent = secaoAtual === 'entrada' ? `${obras.length} obras` : SECOES.find(s => s.id === secaoAtual)?.nome ?? '';
    $('convite').textContent = convite;
    $('diante-conta').textContent = diante ? `${obras.indexOf(diante) + 1}/${obras.length}` : '';
    $('anterior').setAttribute('aria-disabled', !diante && secaoAtual === 'entrada');
    $('proxima').setAttribute('aria-disabled', noFim);
    $('proxima').hidden = noFim;
  }
  const linhaDe = o => o.local || o.cliente || o.tecnica || '';
  /** A pessoa pediu para abrir e a foto ainda está chegando; '' quando a espera acaba. */
  function esperar(id) { if (diante) $('diante-linha').textContent = id ? 'Carregando a obra' : linhaDe(diante); }
  /** Obra à frente da pessoa; '' quando nenhuma. */
  function mostrarDiante(id) {
    const i = obras.findIndex(o => o.id === id), obra = obras[i] ?? null;
    if (obra === diante) return;
    diante = obra;
    if (obra) {
      $('diante-mini').src = obra.mini;
      $('diante-titulo').textContent = obra.titulo;
      $('diante-linha').textContent = linhaDe(obra);
      $('ver-obra').setAttribute('aria-label', `Abrir ${obra.titulo}, obra ${i + 1} de ${obras.length}`);
      $('fala').textContent = `À frente: ${obra.titulo}, ${i + 1} de ${obras.length}`;
    }
    for (const b of linhas) b.dataset.obra === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
    pintarCentro();
  }
  for (const [b, lado] of [[$('anterior'), -1], [$('proxima'), 1]]) b.onclick = () => {
    if (b.getAttribute('aria-disabled') !== 'true') fecharMenu(() => passar(lado));
  };
  $('ver-obra').onclick = () => diante && fecharMenu(() => abrirObra(diante.id));
  for (const e of [$('menu'), $('inicio')]) e.addEventListener('click', () => fecharMenu(), true);

  // ---------- painel de obras ----------
  const salas = [...new Set([...secoes.map(s => s.id), ...obras.map(o => o.sala)])];
  const linhas = [];
  for (const sala of salas) {
    const daSala = obras.filter(o => o.sala === sala);
    if (!daSala.length) continue;
    $('painel-lista').append(cria('section', {}, cria('h3', { textContent: secoes.find(s => s.id === sala)?.nome ?? sala }), cria('ol', {}, ...daSala.map(o => {
      const b = cria('button', { type: 'button' }, mini(o, { loading: 'lazy' }), cria('b', { textContent: o.titulo }), cria('small', { textContent: o.local || o.cliente || o.com || o.tecnica || '' }));
      b.dataset.obra = o.id;
      b.onclick = () => fecharMenu(() => irObra(o.id));
      linhas.push(b);
      return cria('li', {}, b);
    }))));
  }
  $('painel-lista').append(cria('button', { id: 'ver-lista', className: 'fio', type: 'button', textContent: 'Ver em lista, sem 3D', onclick: () => fecharMenu(() => alternarLista(true)) }));

  const menuAberto = () => !$('painel').hidden, atras = [document.querySelector('.topo'), $('base'), $('cena')];
  function abrirMenu() {
    if (menuAberto()) return;
    revelar($('painel'));
    $('fora').hidden = false;
    raiz.classList.add('com-painel');
    for (const e of atras) e.inert = true;
    $('abrir-obras').setAttribute('aria-expanded', 'true');
    const l = $('painel-lista'), b = linhas.find(x => x.dataset.obra === diante?.id);
    l.scrollTop = b ? b.offsetTop - (l.clientHeight - b.offsetHeight) / 2 : 0;
    $('painel').focus({ preventScroll: true });
    empilhar(() => {
      const dentro = $('painel').contains(document.activeElement);
      $('painel').hidden = $('fora').hidden = true;
      raiz.classList.remove('com-painel');
      for (const e of atras) e.inert = false;
      marcarFechada();
      $('abrir-obras').setAttribute('aria-expanded', 'false');
      if (dentro) $('abrir-obras').focus({ preventScroll: true });
    });
  }
  /** Fecha o painel, se estiver aberto, e só então faz o resto. */
  function fecharMenu(f) { menuAberto() ? recuar(f) : f?.(); }
  $('abrir-obras').onclick = abrirMenu;
  $('painel-fechar').onclick = () => fecharMenu();
  $('fora').onclick = () => fecharMenu();
  $('painel').addEventListener('keydown', e => {
    if (!/^(Arrow|Page|Home|End| )/.test(e.key)) return;
    e.stopPropagation(); // as setas percorrem a lista, não a galeria
    const lado = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (!lado) return;
    e.preventDefault();
    const i = linhas.indexOf(document.activeElement), atual = linhas.findIndex(b => b.dataset.obra === diante?.id);
    linhas[i < 0 ? Math.max(0, atual) : limitar(i + lado, 0, linhas.length - 1)].focus();
  });

  // ---------- fotos reais ----------
  let voltarPara = null, fimFotos = null;
  const fotosAbertas = () => !$('fotos').hidden;
  function abrirFotos(obra, primeira = 0) {
    if (fotosAbertas()) return;
    voltarPara = document.activeElement;
    fimFotos = new AbortController();
    const t = $('fotos-trilho'), lentes = [];
    t.replaceChildren(...obra.fotos.map((f, i) => {
      const img = new Image(f.largura, f.altura), fig = cria('figure', {}, img);
      Object.assign(img, { alt: `${obra.titulo}. ${f.legenda}`, loading: i === primeira ? 'eager' : 'lazy', draggable: false, src: f.imagem });
      lentes.push(lupa(fig, img, { sinal: fimFotos.signal, clique: true, aoMudar(k) { t.classList.toggle('perto', k > 1); if (k > 1) $('fotos').classList.add('ampliou'); } }));
      return fig;
    }));
    ligar($('fotos-contato'), linkContato(CONTATO, obra));
    $('fotos-dica').textContent = matchMedia('(hover: hover)').matches ? 'Clique para ampliar' : 'Toque duas vezes para ampliar';
    revelar($('fotos'));
    $('obra').inert = true;
    t.scrollLeft = primeira * t.clientWidth;
    legenda(obra);
    t.onscroll = () => legenda(obra);
    const ir = d => () => { lentes.forEach(l => l.ampliada && l.soltar()); t.scrollBy({ left: d * t.clientWidth, behavior: calmo() ? 'auto' : 'smooth' }); };
    $('fotos-antes').onclick = ir(-1);
    $('fotos-depois').onclick = ir(1);
    $('fotos-passos').hidden = obra.fotos.length < 2;
    $('fotos-fechar').focus({ preventScroll: true });
    empilhar(() => {
      fimFotos.abort();
      $('fotos').hidden = true;
      $('obra').inert = false;
      t.classList.remove('perto');
      t.replaceChildren();
      voltarPara?.focus?.({ preventScroll: true });
    });
  }
  function legenda(obra) {
    const t = $('fotos-trilho'), n = obra.fotos.length, i = limitar(Math.round(t.scrollLeft / (t.clientWidth || 1)), 0, n - 1);
    const texto = [obra.fotos[i].legenda, obra.foto && `Foto: ${obra.foto}`].filter(Boolean).join('. ');
    if ($('fotos-legenda').textContent !== texto) $('fotos-legenda').textContent = texto;
    $('fotos-conta').textContent = `${i + 1} de ${n}`;
    $('fotos-antes').disabled = i === 0;
    $('fotos-depois').disabled = i === n - 1;
  }
  const fecharFotos = () => { if (fotosAbertas()) recuar(); };
  $('fotos-fechar').onclick = fecharFotos;

  // ---------- obra ----------
  const placa = $('placa'), detalhes = $('detalhes');
  let voltarObra = null, vitrine = null;
  const alturaCheia = () => Math.min(detalhes.scrollHeight, innerHeight * 0.52);
  function puxar(aberta) {
    placa.classList.toggle('aberta', aberta);
    detalhes.style.height = aberta ? `${alturaCheia()}px` : '';
    if (!aberta) detalhes.scrollTop = 0;
    $('obra-mais').setAttribute('aria-expanded', aberta);
  }
  const medirPlaca = () => { if (!$('obra').hidden) raiz.style.setProperty('--placa', `${placa.offsetHeight - detalhes.offsetHeight + 8}px`); };

  function mostrarObra(obra) {
    if (menuAberto()) desempilhar(0); // sem voltar no histórico: o 3D está prestes a gravar o "#obra-"
    voltarObra = document.activeElement;
    // o lugar já está sob o título, então não se repete na ficha
    const linha = obra.local || obra.cliente || obra.tecnica || '';
    $('obra-titulo').textContent = obra.titulo;
    $('obra-linha').textContent = linha;
    $('obra-resumo').textContent = obra.resumo ?? '';
    $('obra-resumo').hidden = !obra.resumo;
    $('obra-ficha').replaceChildren(...ficha(obra).filter(([, v]) => v !== linha).map(([r, v]) => cria('div', {}, cria('dt', { textContent: r }), cria('dd', { textContent: v }))));
    $('obra-post').hidden = !obra.post;
    if (obra.post) $('obra-post').href = obra.post;
    ligar($('obra-contato'), linkContato(CONTATO, obra));
    const peca = obra.tipo === 'objeto';
    $('obra-fotos').hidden = !obra.fotos.length;
    $('obra-fotos').scrollLeft = 0;
    $('obra-fotos').replaceChildren(...obra.fotos.map((f, i) => {
      const b = cria('button', { type: 'button', onclick: () => abrirFotos(obra, i) }, cria('img', { src: f.mini || f.imagem, alt: '', draggable: false, decoding: 'async' }), cria('span', { textContent: f.legenda }));
      b.setAttribute('aria-label', `Foto real: ${f.legenda}`);
      return b;
    }));
    puxar(false);
    revelar($('obra'));
    raiz.classList.add('com-obra');
    medirPlaca();
    vitrine?.fechar();
    vitrine = null;
    $('vitrine').hidden = !peca;
    if (peca) vitrine = abrirVitrine(obra, $('vitrine')); // peça física abre na foto real
    $('fechar').focus({ preventScroll: true });
  }
  function esconderObra() {
    if (fotosAbertas()) recuar();
    vitrine?.fechar();
    vitrine = null;
    $('obra').hidden = $('vitrine').hidden = true;
    raiz.classList.remove('com-obra');
    marcarFechada();
    voltarObra?.focus?.({ preventScroll: true });
  }
  $('obra-mais').onclick = () => puxar(!placa.classList.contains('aberta'));

  // puxar a ficha com o dedo; um toque no título também abre e fecha
  let puxao = null;
  const puxador = $('puxador'), emPe = () => getComputedStyle($('obra-mais')).display !== 'none';
  puxador.addEventListener('pointerdown', e => {
    if (e.button || !emPe()) return;
    puxao = { dedo: e.pointerId, y: e.clientY, h: detalhes.offsetHeight, andou: false, v: 0, t: e.timeStamp, ultimo: e.clientY, noBotao: !!e.target.closest('button') };
    if (!puxao.noBotao) puxador.setPointerCapture(e.pointerId);
  });
  puxador.addEventListener('pointermove', e => {
    if (!puxao || e.pointerId !== puxao.dedo) return;
    const dy = puxao.y - e.clientY;
    if (!puxao.andou && Math.abs(dy) < 6) return;
    if (!puxao.andou) { puxao.andou = true; puxador.setPointerCapture(e.pointerId); placa.classList.add('puxando'); }
    puxao.v = puxao.v * 0.5 + ((puxao.ultimo - e.clientY) / Math.max(8, e.timeStamp - puxao.t)) * 0.5;
    puxao.t = e.timeStamp; puxao.ultimo = e.clientY;
    detalhes.style.height = `${limitar(puxao.h + dy, 0, alturaCheia())}px`;
  });
  const largar = e => {
    if (!puxao || e.pointerId !== puxao.dedo) return;
    const { andou, v, noBotao } = puxao;
    puxao = null;
    if (!andou) { if (e.type === 'pointerup' && !noBotao) puxar(!placa.classList.contains('aberta')); return; }
    const h = detalhes.offsetHeight;
    placa.classList.remove('puxando');
    detalhes.offsetHeight; // aplica a altura do dedo antes de animar até a final
    puxar(Math.abs(v) > 0.25 ? v > 0 : h > alturaCheia() / 2);
  };
  puxador.addEventListener('pointerup', largar);
  puxador.addEventListener('pointercancel', largar);
  addEventListener('resize', () => { if (!$('obra').hidden) { puxar(placa.classList.contains('aberta')); medirPlaca(); } });

  // Esc fecha primeiro o que está mais à frente; a obra em si é o 3D que fecha
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !(menuAberto() || fotosAbertas())) return;
    e.stopPropagation();
    recuar();
  }, true);

  // ---------- lista ----------
  let aoAlternarLista = () => {};
  function alternarLista(ligada) {
    raiz.classList.toggle('em-lista', ligada);
    scrollTo(0, 0);
    medir();
    (ligada ? $('ver-galeria') : $('abrir-obras')).focus({ preventScroll: true });
    aoAlternarLista(ligada);
  }
  $('ver-galeria').onclick = () => alternarLista(false);

  function sem3D(motivo) {
    if (menuAberto()) recuar();
    $('de-novo').hidden = !raiz.classList.contains('tem3d'); // sem placa de vídeo não adianta tentar
    raiz.classList.remove('tem3d', 'pronta', 'em-lista', 'com-obra', 'andou');
    if (motivo) $('sem-3d').textContent = motivo;
    $('sem-3d').hidden = false;
    irObra = id => $(`lista-${id}`)?.scrollIntoView();
    if (pedido) irObra(pedido);
  }

  // Parte da tela sob os controles, de 0 a 1 em cada lado, para o 3D enquadrar a obra no que sobra.
  /** Andando: logo em cima, controles embaixo. */
  function margens() {
    return { topo: $('inicio').getBoundingClientRect().bottom / innerHeight, base: 1 - $('base').getBoundingClientRect().top / innerHeight };
  }
  /** Com uma obra aberta: a ficha recolhida embaixo, no celular em pé, ou ao lado, nas outras telas. */
  function margensObra() {
    if ($('obra').hidden) return { base: 0, esquerda: 0 };
    return emPe() ? { base: (placa.offsetHeight - detalhes.offsetHeight + 8) / innerHeight, esquerda: 0 } : { base: 0, esquerda: placa.getBoundingClientRect().right / innerWidth };
  }

  pintarCentro();
  return {
    obras, porId, botoes, avisar, mostrarPosicao, mostrarDiante, mostrarObra, esconderObra, fotosAbertas, fecharFotos, menuAberto, fecharMenu, sem3D, medir, margens, margensObra,
    inicio: $('inicio'), fechar: $('fechar'),
    /** Verdadeiro quando uma foto real cobre a cena inteira: o 3D pode parar de desenhar. */
    cenaCoberta: () => fotosAbertas() || !!vitrine,
    /** Aparelho lento: troca o vidro desfocado por branco quase opaco. */
    aliviar(v = true) { raiz.classList.toggle('sem-vidro', v); },
    esperar,
    aoIrObra(f) { irObra = f; if (pedido) f(pedido); pedido = ''; },
    aoPassar(f) { passar = f; },
    aoAbrir(f) { abrirObra = f; },
    aoAlternarLista(f) { aoAlternarLista = f; },
    convidar(texto) { convite = texto; pintarCentro(); },
    andou() { raiz.classList.add('andou'); },
    naEntrada() { raiz.classList.remove('andou'); },
  };
}
