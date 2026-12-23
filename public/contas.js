import { api, el, quando, recado, tamanho, tentar } from './util.js';

export async function contas(alvo, estado, vivo, mudou) {
  const { contas: l, lendo } = await api('GET', '/api/contas');
  if (!vivo()) return;
  const refazer = tentar(() => contas(alvo, estado, vivo, mudou));
  const ligar = tentar(async () => { location.href = (await api('POST', '/api/contas')).url; });
  const partes = [];

  if (estado.local && !estado.credencial) {
    const campo = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: tentar(async () => {
      if (!campo.files[0]) return;
      await api('POST', '/api/credencial', campo.files[0]);
      estado.credencial = true;
      recado('Credencial guardada. Agora ligue a primeira conta.');
      refazer();
    }) });
    partes.push(el('h2', { textContent: 'Primeiro passo' }), el('p', { textContent: 'Escolha o arquivo da credencial que você baixou do Google (começa com client_secret).' }),
      el('label', { className: 'botao' }, 'Escolher credencial', campo));
  } else if (!estado.credencial) partes.push(el('div', { className: 'vazio', textContent: 'Abra o painel no computador para escolher a credencial do Google.' }));

  partes.push(...(l.length ? [el('ul', { className: 'lista' }, ...l.map((c) => {
    const cheia = c.limite ? Math.min(c.uso / c.limite, 1) : 0;
    const novo = c.estado !== 'ativa';
    const instituicao = !c.email.endsWith('@gmail.com');
    return el('li', { className: 'conta' }, el('strong', { textContent: c.email }),
      el('small', { textContent: c.limite ? `${tamanho(Math.max(c.limite - c.uso, 0))} livres de ${tamanho(c.limite)}` : `${tamanho(c.uso)} usados` }),
      el('progress', { max: 1, value: cheia, ariaLabel: 'Espaço usado' }),
      instituicao ? el('small', { textContent: 'Este é o espaço da instituição inteira, não só o seu.' }) : null,
      el('small', { textContent: c.recebe ? 'Recebe fotos novas: sim' : 'Recebe fotos novas: não (só ver e baixar)' }),
      novo ? el('small', { className: 'ruim', textContent: `O Google pediu para entrar de novo.${estado.local ? '' : ' Faça isso no computador.'}` })
        : c.erro ? el('small', { className: 'ruim', textContent: c.erro })
          : el('small', { textContent: c.sincronizada_em ? `Atualizada em ${quando(c.sincronizada_em)}` : `Lendo os arquivos… ${c.arquivos.toLocaleString('pt-BR')} até agora` }),
      el('div', { className: 'acoes' },
        novo && estado.local ? el('button', { className: 'botao', textContent: 'Entrar de novo', onclick: ligar }) : null,
        el('button', { className: 'botao leve', textContent: c.recebe ? 'Não receber fotos' : 'Receber fotos', onclick: tentar(async () => {
          if (!c.recebe && instituicao && !confirm('A instituição pode ver os arquivos e encerrar esta conta. Enviar fotos novas para ela mesmo assim?')) return;
          await api('POST', `/api/contas/${c.id}/recebe`, { recebe: !c.recebe });
          mudou(); refazer();
        }) }),
        el('button', { className: 'botao perigo', textContent: 'Tirar do painel', onclick: tentar(async () => {
          if (!confirm(`Tirar ${c.email} do painel? Os arquivos continuam no Google Drive.`)) return;
          await api('DELETE', `/api/contas/${c.id}`);
          mudou(); refazer();
        }) })));
  }))] : []));

  if (estado.credencial) {
    partes.push(el('div', { className: 'acoes' },
      estado.local ? el('button', { className: 'botao', textContent: 'Ligar conta do Google', onclick: ligar }) : null,
      l.length ? el('button', { className: 'botao leve', textContent: 'Atualizar agora', onclick: tentar(async (e) => { e.target.disabled = true; await api('POST', '/api/atualizar'); mudou(); refazer(); }) }) : null));
    if (!estado.local) partes.push(el('p', {}, el('small', { textContent: 'Para ligar outra conta, abra o painel no computador.' })));
  }
  if (estado.local) partes.push(el('h2', { textContent: 'No celular' }), estado.endereco
    ? el('p', {}, 'Com o Tailscale ligado, abra: ', el('strong', { textContent: estado.endereco }))
    : el('p', { textContent: 'O acesso pelo celular ainda não está ligado. Use o atalho "Painel Drives" da área de trabalho com o Tailscale conectado.' }));
  partes.push(el('div', { className: 'acoes' }, el('button', { className: 'botao leve', textContent: 'Sair', onclick: tentar(async () => { await api('POST', '/api/sair'); location.reload(); }) })));
  alvo.replaceChildren(...partes);
  if (lendo) setTimeout(() => vivo() && refazer(), 3000);
}
