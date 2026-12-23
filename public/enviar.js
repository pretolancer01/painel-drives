import { MD5 } from './md5.js';
import { $, api, el } from './util.js';

const PARTE = 8 * 1024 * 1024;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const fila = [];
let ativos = 0;
let trava;

async function md5Do(arquivo) {
  const m = new MD5();
  for (let i = 0; i < arquivo.size; i += PARTE) m.atualizar(new Uint8Array(await arquivo.slice(i, i + PARTE).arrayBuffer()));
  return m.final();
}

export function iniciarEnvios(aoTerminar) {
  const caixa = $('#fila');
  const titulo = el('strong');
  const fechar = el('button', { className: 'botao leve', textContent: 'Fechar', onclick: () => { caixa.hidden = true; fila.length = 0; lista.replaceChildren(); } });
  const lista = el('ul');
  caixa.append(el('div', { className: 'topo' }, titulo, fechar), el('small', { textContent: 'Deixe esta tela aberta até terminar.' }), lista);

  function contar() {
    const prontos = fila.filter((i) => i.fim === 'ok').length;
    const falhas = fila.filter((i) => i.fim === 'falha').length;
    const faltam = fila.filter((i) => !i.fim).length;
    titulo.textContent = faltam ? `Enviando: ${prontos} de ${fila.length}` : `${prontos} enviado(s) e conferido(s)${falhas ? `, ${falhas} com falha` : ''}`;
    fechar.hidden = faltam > 0;
  }

  function mostrar(item, texto, ruim, ...botoes) {
    item.texto.textContent = texto;
    item.texto.className = ruim ? 'ruim' : '';
    item.acoes.replaceChildren(...botoes);
  }

  async function enviar(item, repetir) {
    const { arquivo: a } = item;
    const pedido = { nome: a.name, mime: a.type, tamanho: a.size, data: a.lastModified, repetir };
    mostrar(item, 'Preparando…');
    let e;
    let falhas = 0;
    const insistir = async (fn) => {
      for (;;) {
        try { const r = await fn(); falhas = 0; return r; } catch (erro) {
          if (!['sem-conexao', 'google', 'erro'].includes(erro.codigo) || ++falhas > 8) throw erro;
          mostrar(item, 'Conexão instável. Tentando de novo…');
          await pausa(Math.min(1000 * 2 ** falhas, 20000));
          if (e?.id) e = await api('GET', `/api/envios/${e.id}`).catch(() => e);
        }
      }
    };
    e = await insistir(() => api('POST', '/api/envios', pedido));
    if (e.conferirMd5) {
      mostrar(item, 'Vendo se já existe…');
      pedido.md5 = await md5Do(a);
      e = await insistir(() => api('POST', '/api/envios', pedido));
    }
    if (e.repetido) {
      item.fim = 'repetido';
      item.barra.hidden = true;
      return mostrar(item, `Já está no Drive (${e.repetido.email}). Não enviei de novo.`, false,
        el('button', { className: 'botao leve', textContent: 'Enviar mesmo assim', onclick: () => { item.fim = null; item.barra.hidden = false; item.repetir = true; andar(); } }));
    }
    while (e.estado === 'enviando') {
      item.barra.value = e.proximo / a.size;
      mostrar(item, `Enviando para ${e.conta}: ${Math.floor(100 * e.proximo / a.size)}%`);
      e = await insistir(() => api('PUT', `/api/envios/${e.id}?inicio=${e.proximo}`, a.slice(e.proximo, e.proximo + PARTE)));
    }
    if (e.estado !== 'conferido') throw new Error(e.erro || 'O envio falhou.');
    item.barra.value = 1;
    item.fim = 'ok';
    mostrar(item, `Enviado e conferido em ${e.conta}`);
  }

  async function andar() {
    contar();
    while (ativos < 2) {
      const item = fila.find((i) => !i.fim && !i.andando);
      if (!item) break;
      item.andando = true;
      ativos++;
      enviar(item, item.repetir).catch((erro) => {
        item.fim = 'falha';
        mostrar(item, erro.name === 'NotReadableError' ? 'O celular não deixou ler esta foto. Escolha de novo.' : erro.message, true,
          erro.codigo === 'vazio' ? '' : el('button', { className: 'botao leve', textContent: 'Tentar de novo', onclick: () => { item.fim = null; andar(); } }));
      }).finally(() => { item.andando = false; ativos--; andar(); });
    }
    document.title = ativos ? 'Enviando - Painel Drives' : 'Painel Drives'; // o aplicativo mantém a tela acesa por este título
    if (ativos && !trava) trava = await navigator.wakeLock?.request('screen').catch(() => null); // tela acesa durante o envio
    if (!ativos) { trava?.release(); trava = null; aoTerminar(); }
  }

  $('#escolher').addEventListener('change', (ev) => {
    const novos = [...ev.target.files];
    if (!novos.length) return;
    for (const arquivo of novos) {
      const item = { arquivo, texto: el('small', { textContent: 'Na fila' }), barra: el('progress', { max: 1, value: 0 }), acoes: el('div', { className: 'acoes' }) };
      fila.push(item);
      lista.append(el('li', {}, arquivo.name, item.barra, item.texto, item.acoes));
    }
    ev.target.value = '';
    caixa.hidden = false;
    andar();
  });
  // chamada pelo aplicativo quando o usuário usa "Compartilhar" na galeria
  window.receberDoCelular = (n) => {
    const d = $('#recebidas');
    if (d.open) return;
    d.replaceChildren(el('p', {}, el('strong', { textContent: n === 1 ? '1 arquivo recebido da galeria.' : `${n} arquivos recebidos da galeria.` })),
      el('div', { className: 'acoes' },
        el('button', { className: 'botao', textContent: 'Enviar agora', onclick: () => { $('#escolher').click(); d.close(); } }),
        el('button', { className: 'botao leve', textContent: 'Cancelar', onclick: () => d.close('cancelar') })));
    d.returnValue = '';
    d.onclose = () => { if (d.returnValue === 'cancelar') location.href = 'paineldrives:cancelar'; };
    d.oncancel = () => { d.returnValue = 'cancelar'; };
    d.showModal();
  };
  addEventListener('beforeunload', (ev) => { if (ativos) ev.preventDefault(); });
}
