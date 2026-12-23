// Passo a passo do app Atalhos: enviar pelo Compartilhar da galeria do iPhone.
import { ehIPhone } from './iphone.js';
import { api, el, quando, recado, tentar } from './util.js';

export const textoDoUltimo = (u) => `Último envio pelo atalho, ${quando(u.quando)}: ${u.ok} enviada(s) e conferida(s)${u.repetidas ? `, ${u.repetidas} já estava(m) no Drive` : ''}${u.falhas ? `, ${u.falhas} com falha. ${u.erro}` : '.'}`;

export async function mostrarAtalho(alvo) {
  const { ultimo } = await api('GET', '/api/atalhos');
  const campo = el('input', { type: 'text', readOnly: true, hidden: true, ariaLabel: 'Link do atalho', onfocus: () => campo.select() });
  const copiar = tentar(async () => {
    const pedido = api('POST', '/api/atalhos').then((r) => { campo.value = r.link; campo.hidden = false; return r.link; });
    try { // o Safari só deixa copiar se o pedido começar junto com o toque
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': pedido.then((l) => new Blob([l], { type: 'text/plain' })) })]);
      recado('Link copiado. Agora abra o app Atalhos.');
    } catch { await pedido; recado('Toque no link que apareceu, segure e escolha Copiar.'); }
  });
  const passos = ['Toque em "Copiar link do atalho", aqui embaixo.', 'Abra o app Atalhos e toque em + para criar um novo.', 'Busque "Repetir com Cada" e adicione.',
    'Busque "Obter Conteúdo de URL" e coloque dentro da repetição. No campo URL, cole o link.', 'Abra as opções dessa ação. Em Método, escolha POST. Em Corpo, escolha Formulário.',
    'Adicione um campo do tipo Arquivo. No nome, escreva foto. No valor, escolha "Item Repetido".', 'Toque no nome do atalho, no alto, e renomeie para Enviar ao Painel.',
    'Toque no botão de informações (i) e ligue "Mostrar na Folha de Compartilhamento".', 'Na ação "Repetir com Cada", o item deve ser "Entrada do Atalho".'];
  alvo.replaceChildren(...[ultimo ? el('p', { textContent: textoDoUltimo(ultimo) }) : null,
    ehIPhone ? el('details', {}, el('summary', { textContent: 'Montar o atalho (uma vez)' }), el('ol', {}, ...passos.map((p) => el('li', { textContent: p }))),
      el('div', { className: 'acoes' }, el('button', { className: 'botao', textContent: 'Copiar link do atalho', onclick: copiar })), campo,
      el('small', { textContent: 'O link é secreto: quem tiver ele consegue enviar arquivos para o seu Drive, mas não ver nem apagar. Para cancelar, use Bloquear no computador.' }))
      : el('p', { textContent: 'Abra esta aba no iPhone para montar o atalho.' })].filter(Boolean));
}
