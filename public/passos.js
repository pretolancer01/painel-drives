// Passo a passo do app Atalhos, usado na página do QR code e na aba Contas do iPhone.
const PASSOS = ['Abra o app Atalhos e toque em + no alto.', 'Busque "Repetir com Cada" e toque para adicionar.',
  'Na linha "Repetir com cada item em", toque em "Itens" e escolha "Entrada do Atalho".',
  'No bloco "Receber", que aparece no alto, toque em "Lugar Nenhum" e ligue "Mostrar na Folha de Compartilhamento".',
  'Busque "Obter Conteúdo de URL" e adicione. Se ela ficar abaixo de "Parar Repetição", segure e arraste para cima dele.', 'No campo URL dessa ação, cole o link.',
  'Toque na setinha depois do link. Em Método, escolha POST. Em Pedir Corpo, escolha Formulário.',
  'Toque em "Adicionar novo campo" e escolha Arquivo. No nome, escreva foto.',
  'Ao lado de foto, segure em "Escolher", toque em "Selecionar Variável" e depois em "Item de Repetição". O espaço pode ficar em branco: é normal.',
  'Toque no nome do atalho, no alto, e renomeie para Enviar ao Painel. Teste com 2 fotos.'];

function criar(tag, props, ...filhos) { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; }

export function guia(pegarLink) {
  const aviso = criar('p', { role: 'status' });
  const campo = criar('input', { type: 'text', readOnly: true, hidden: true, ariaLabel: 'Link do atalho', onfocus: () => campo.select() });
  let link; // um link só, mesmo tocando várias vezes
  const copiar = criar('button', { className: 'botao', textContent: 'Copiar o link', onclick: async () => {
    link ||= pegarLink();
    try { // o Safari só deixa copiar se o pedido começar junto com o toque
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': link.then((l) => new Blob([l], { type: 'text/plain' })) })]);
      copiar.textContent = 'Link copiado ✓';
      aviso.textContent = '';
    } catch {
      try { campo.value = await link; campo.hidden = false; aviso.textContent = 'Segure no link abaixo e escolha Copiar.'; } catch (e) { link = null; aviso.textContent = e.message; }
    }
  } });
  return [criar('h2', { textContent: '1. Copie o link' }), copiar, aviso, campo,
    criar('h2', { textContent: '2. Monte no app Atalhos' }), criar('a', { className: 'botao leve', href: 'shortcuts://create-shortcut', textContent: 'Abrir o app Atalhos' }),
    criar('ol', {}, ...PASSOS.map((p) => criar('li', { textContent: p }))),
    criar('small', { textContent: 'O link é secreto: quem tiver ele consegue enviar arquivos para o seu Drive, mas não ver nem apagar. Para cancelar, use Bloquear no computador.' })];
}
