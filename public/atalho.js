// Enviar pelo Compartilhar da galeria do iPhone: começa por um QR code no computador.
import { ehIPhone } from './iphone.js';
import { guia } from './passos.js';
import { api, el, quando, tentar } from './util.js';

export const textoDoUltimo = (u) => `Último envio pelo atalho, ${quando(u.quando)}: ${u.ok} enviada(s) e conferida(s)${u.repetidas ? `, ${u.repetidas} já estava(m) no Drive` : ''}${u.falhas ? `, ${u.falhas} com falha. ${u.erro}` : '.'}`;

export async function mostrarAtalho(alvo, desenharQr) {
  const { ultimo } = await api('GET', '/api/atalhos');
  const criarLink = async () => (await api('POST', '/api/atalhos')).link;
  const espaco = el('div');
  alvo.replaceChildren(...[el('p', { textContent: 'Escolha as fotos no app Fotos, toque em Compartilhar e em Enviar ao Painel. Precisa montar o atalho uma vez.' }),
    ultimo ? el('p', { textContent: textoDoUltimo(ultimo) }) : null,
    ehIPhone ? el('details', {}, el('summary', { textContent: 'Montar o atalho' }), ...guia(criarLink))
      : el('div', { className: 'acoes' }, el('button', { className: 'botao', textContent: 'Mostrar QR code do atalho', onclick: tentar(async () => {
        const u = new URL(await criarLink());
        espaco.replaceChildren(el('div', { className: 'qr' }, await desenharQr(`${u.origin}/montar#${u.searchParams.get('k')}`),
          el('p', { textContent: 'Aponte a câmera do iPhone e abra o link. O passo a passo aparece no iPhone.' }),
          el('small', { textContent: 'Não mostre este código a outras pessoas nem mande print dele.' })));
      }) })), espaco].filter(Boolean));
}
