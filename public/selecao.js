// Escolher vários itens e apagar para sempre.
import { $, api, el, link, recado, tamanho, tentar } from './util.js';

const marcados = new Map(); // botão na tela -> { a, remover }
let ativa = false;

export const selecionando = () => ativa;

export function perguntar(titulo, texto, botao) {
  const d = $('#pergunta');
  d.returnValue = '';
  d.replaceChildren(el('h2', { textContent: titulo }), el('p', { textContent: texto }), el('div', { className: 'acoes' },
    el('button', { className: 'botao leve', textContent: 'Cancelar', onclick: () => d.close('') }),
    el('button', { className: 'botao perigo', textContent: botao, onclick: () => d.close('sim') })));
  d.oncancel = () => { d.returnValue = ''; };
  d.showModal();
  return new Promise((ok) => { d.onclose = () => ok(d.returnValue === 'sim'); });
}

export async function apagar(itens, antes = () => {}) { // itens: [{ a, remover }]
  const n = itens.length;
  const soma = itens.reduce((s, i) => s + (i.a.tamanho || 0), 0);
  const hd = itens.some((i) => i.a.tipo === 'hd' || i.a.copias > 1);
  const google = itens.some((i) => i.a.tipo !== 'hd' || i.a.copias > 1);
  const lugar = hd && google ? 'do HD e do Google Drive' : hd ? 'do HD' : 'do Google Drive';
  const certeza = await perguntar(n === 1 ? 'Apagar para sempre?' : `Apagar ${n} arquivos para sempre?`,
    `${n === 1 ? `"${itens[0].a.nome}"` : 'Eles'} ${n === 1 ? 'sai' : 'saem'} ${lugar} agora${soma ? ` (${tamanho(soma)})` : ''}. Não vai para a lixeira e não dá para recuperar.`, 'Apagar para sempre');
  if (!certeza) return false;
  antes();
  const resto = [...itens];
  const erros = [];
  let feitos = 0;
  const um = async () => {
    for (let i = resto.shift(); i; i = resto.shift()) {
      try {
        await api('DELETE', link(i.a, '').slice(0, -1)).catch((e) => { if (e.codigo !== 'nao-achei') throw e; });
        i.remover();
        feitos++;
      } catch (e) {
        erros.push(e.message);
        if (e.codigo === 'sem-conexao') resto.length = 0;
      }
      if (n > 1) recado(`Apagando: ${feitos} de ${n}`);
    }
  };
  await Promise.all([um(), um(), um()]);
  dispatchEvent(new Event('espaco'));
  const faltam = n - feitos;
  recado(faltam ? `${feitos} apagado(s), ${faltam} não. ${erros[0]}` : n === 1 ? 'Apagado para sempre.' : `${n} arquivos apagados para sempre.`);
  return true;
}

function atualizar() {
  document.body.classList.toggle('selecionando', ativa);
  const n = marcados.size;
  $('#selecao').hidden = !ativa;
  $('#selecao').replaceChildren(el('strong', { textContent: n ? `${n} escolhido(s)` : 'Toque nos itens' }), el('div', { className: 'acoes' },
    el('button', { className: 'botao leve', textContent: 'Cancelar', onclick: encerrar }),
    el('button', { className: 'botao perigo', textContent: 'Apagar', disabled: !n, onclick: tentar(() => apagar([...marcados.values()], encerrar)) })));
}
export function encerrar() {
  for (const b of marcados.keys()) b.removeAttribute('aria-pressed');
  marcados.clear();
  ativa = false;
  atualizar();
}
export function marcar(b, a, remover) {
  if (marcados.delete(b)) b.removeAttribute('aria-pressed');
  else { marcados.set(b, { a, remover }); b.setAttribute('aria-pressed', 'true'); }
  atualizar();
}
export const botaoSelecionar = () => el('div', { className: 'acoes escolher' }, el('button', { className: 'botao leve', textContent: 'Selecionar', onclick: () => { ativa = true; atualizar(); } }));
