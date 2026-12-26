// HD ligado no computador: escolher e acompanhar.
import { api, el, quando, recado, tamanho, tentar } from './util.js';

export async function conectarHd(alvo, pronto) {
  alvo.replaceChildren(el('p', { textContent: 'Procurando…' }));
  const { discos } = await api('GET', '/api/discos').catch((e) => { alvo.replaceChildren(); throw e; });
  const livres = discos.filter((d) => !d.ligado);
  if (!livres.length) { alvo.replaceChildren(el('p', { textContent: 'Não encontrei outro HD. Ligue o cabo no computador, espere alguns segundos e clique de novo.' })); return; }
  alvo.replaceChildren(el('p', { textContent: 'Escolha o HD. Nada é formatado: o painel cria a pasta "Painel Drives" e só usa ela.' }), el('ul', { className: 'lista' }, ...livres.map((d) => el('li', { className: 'conta' },
    el('strong', { textContent: `${d.nome || 'Disco sem nome'} (${d.raiz.slice(0, 2)})` }), el('small', { textContent: `${tamanho(d.livre)} livres de ${tamanho(d.total)}` }),
    d.formato === 'FAT32' ? el('small', { className: 'ruim', textContent: 'Este formato não aceita vídeos com 4 GB ou mais; eles irão para o Google.' }) : null,
    el('div', { className: 'acoes' }, el('button', { className: 'botao', textContent: 'Usar este', onclick: tentar(async (e) => {
      e.target.disabled = true;
      await api('POST', '/api/discos', { raiz: d.raiz }).catch((erro) => { e.target.disabled = false; throw erro; });
      recado('HD conectado ao painel.');
      pronto();
    }) }))))));
}

export function cartaoHd(c, copias, mudou) {
  const fora = c.estado !== 'ativa';
  const n = (x) => x.toLocaleString('pt-BR');
  return el('li', { className: 'conta' }, el('strong', { textContent: `💽 ${c.email}${c.nome ? ` · ${c.nome}` : ''}` }),
    el('small', { textContent: `${tamanho(Math.max(c.limite - c.uso, 0))} livres de ${tamanho(c.limite)}` }),
    el('progress', { max: 1, value: c.limite ? c.uso / c.limite : 0, ariaLabel: 'Espaço usado' }),
    fora ? el('small', { className: 'ruim', textContent: 'Desconectado. As fotos novas vão para o Google até ele voltar.' })
      : c.erro ? el('small', { className: 'ruim', textContent: c.erro })
        : el('small', { textContent: c.sincronizada_em ? `Conectado · lido em ${quando(c.sincronizada_em)}` : 'Lendo o HD…' }),
    el('small', { textContent: c.recebe ? 'Recebe fotos novas: sim' : 'Recebe fotos novas: não' }),
    copias?.total ? el('small', { textContent: copias.faltam ? `${n(copias.total - copias.faltam)} de ${n(copias.total)} já têm 2 cópias${copias.copiando ? '. Copiando…' : ''}` : `Todas as ${n(copias.total)} têm 2 cópias (HD e Google)` }) : null,
    copias?.motivo ? el('small', { className: 'ruim', textContent: `Segunda cópia parada: ${copias.motivo}` }) : null,
    el('div', { className: 'acoes' },
      el('button', { className: 'botao leve', textContent: c.recebe ? 'Não receber fotos' : 'Receber fotos', onclick: tentar(async () => { await api('POST', `/api/contas/${c.id}/recebe`, { recebe: !c.recebe }); mudou(); }) }),
      el('button', { className: 'botao perigo', textContent: 'Tirar do painel', onclick: tentar(async () => {
        if (!confirm(`Tirar ${c.email} do painel? Os arquivos continuam no HD.`)) return;
        await api('DELETE', `/api/contas/${c.id}`);
        mudou();
      }) })));
}
