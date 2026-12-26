import { abrir } from './galeria.js';
import { botaoSelecionar, encerrar, marcar, selecionando } from './selecao.js';
import { api, el, quando, recado, tamanho, tentar } from './util.js';

const PASTA = 'application/vnd.google-apps.folder';
const sinal = (a) => (a.mime === PASTA ? '📁' : a.mime.startsWith('image/') ? '🖼️' : a.mime.startsWith('video/') ? '🎬' : a.mime.startsWith('audio/') ? '🎵' : '📄');

export async function arquivos(alvo, busca, vivo) {
  const { contas } = await api('GET', '/api/contas');
  const linha = (icone, titulo, detalhe, onclick) => el('li', {}, el('button', { className: 'linha', onclick }, el('span', { textContent: icone, ariaHidden: 'true' }), el('span', {}, titulo, detalhe ? el('small', { textContent: detalhe }) : null)));

  function mostrar(itens, cabeca = [], vazio = 'Pasta vazia.') {
    if (!vivo()) return;
    encerrar();
    if (itens.some((a) => a.mime !== PASTA)) cabeca.push(botaoSelecionar());
    alvo.replaceChildren(...cabeca, itens.length ? el('ul', { className: 'lista' }, ...itens.map((a) => {
      const li = linha(sinal(a), a.nome, a.mime === PASTA ? '' : `${quando(a.data)}${a.tamanho ? ` · ${tamanho(a.tamanho)}` : ''}`,
        () => {
          if (a.mime === PASTA) { if (selecionando()) recado('Pastas não podem ser apagadas por aqui, só os arquivos.'); else pasta(a.conta, a.id); }
          else if (selecionando()) marcar(li.firstElementChild, a, () => li.remove());
          else abrir(a, () => li.remove());
        });
      return li;
    })) : el('div', { className: 'vazio', textContent: vazio }));
    scrollTo(0, 0);
  }
  const pasta = tentar(async (conta, id) => {
    const r = await api('GET', `/api/arquivos?${new URLSearchParams({ conta, pasta: id })}`);
    mostrar(r.itens, [el('div', { className: 'acoes' }, el('button', { className: 'botao leve', textContent: '← Voltar', onclick: () => (r.acima === null ? inicio() : pasta(conta, r.acima)) })), el('h2', { textContent: r.nome })]);
  });
  function inicio() {
    encerrar();
    if (!contas.length) alvo.replaceChildren(el('div', { className: 'vazio', textContent: 'Nenhuma conta ligada ainda.' }));
    else alvo.replaceChildren(el('ul', { className: 'lista' }, ...contas.map((c) => linha(c.tipo === 'hd' ? '💽' : '☁️', c.email, `${c.arquivos.toLocaleString('pt-BR')} itens`, () => pasta(c.id, '')))));
  }
  if (busca) mostrar((await api('GET', `/api/arquivos?${new URLSearchParams({ busca })}`)).itens, [], 'Nada com esse nome.');
  else if (vivo()) inicio();
}
