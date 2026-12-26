import { mostrarAtalho } from './atalho.js';
import { conectarHd, cartaoHd } from './hd.js';
import { api, el, quando, recado, tamanho, tentar } from './util.js';

function desenharQr(texto) {
  const q = window.qrcode(0, 'M');
  q.addData(texto);
  q.make();
  const n = q.getModuleCount();
  const escala = 8;
  const tela = el('canvas', { width: (n + 8) * escala, height: (n + 8) * escala, ariaLabel: 'QR code', role: 'img' });
  const c = tela.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, tela.width, tela.height);
  c.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect((x + 4) * escala, (y + 4) * escala, escala, escala);
  return tela;
}
const carregarQr = () => window.qrcode || new Promise((ok, erro) => document.head.append(el('script', { src: '/qrcode.js', onload: ok, onerror: () => erro(new Error('Não consegui abrir o QR code.')) })));

async function mostrarCelulares(alvo, estado, vivo) {
  const { aparelhos } = await api('GET', '/api/aparelhos');
  if (!vivo()) return;
  const refazer = () => mostrarCelulares(alvo, estado, vivo);
  const espaco = el('div');
  const autorizar = tentar(async () => {
    await carregarQr();
    const { link, expira } = await api('POST', '/api/convites');
    espaco.replaceChildren(el('div', { className: 'qr' }, desenharQr(link), el('p', { textContent: 'Aponte a câmera do celular para este código e abra o link que aparecer.' }), el('small', { textContent: `Vale uma vez, até ${new Date(expira).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}. Não mostre a outras pessoas.` })));
    const maior = Math.max(0, ...aparelhos.map((a) => a.id));
    while (vivo() && alvo.isConnected && Date.now() < expira) { // espera o celular entrar
      await new Promise((r) => setTimeout(r, 3000));
      const novo = (await api('GET', '/api/aparelhos')).aparelhos.find((a) => a.id > maior);
      if (novo) { recado(`${novo.nome} autorizado.`); break; }
    }
    if (vivo()) refazer();
  });
  alvo.replaceChildren(aparelhos.length ? el('ul', { className: 'lista' }, ...aparelhos.map((a) => el('li', { className: 'conta' }, el('strong', { textContent: a.nome }), el('small', { textContent: `Usado em ${quando(a.visto_em)}` }),
    estado.local ? el('div', { className: 'acoes' }, el('button', { className: 'botao perigo', textContent: 'Bloquear', onclick: tentar(async () => {
      if (!confirm(`Bloquear ${a.nome}? Ele perde o acesso na hora.`)) return;
      await api('DELETE', `/api/aparelhos/${a.id}`);
      await refazer();
    }) })) : null))) : el('p', { textContent: 'Nenhum celular autorizado ainda.' }),
  estado.local ? el('div', { className: 'acoes' }, el('button', { className: 'botao', textContent: 'Autorizar celular', onclick: autorizar })) : el('small', { textContent: 'Para autorizar ou bloquear, use o computador.' }), espaco);
}

export async function contas(alvo, estado, vivo, mudou) {
  const { contas: todas, lendo, copias } = await api('GET', '/api/contas');
  if (!vivo()) return;
  const l = todas.filter((c) => c.tipo !== 'hd');
  const hds = todas.filter((c) => c.tipo === 'hd');
  const refazer = tentar(() => contas(alvo, estado, vivo, mudou));
  const ligar = (email) => tentar(async () => { location.href = (await api('POST', '/api/contas', { email })).url; });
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

  if (todas.length) { // no alto, para não sumir depois da lista de contas
    const atalho = el('div');
    partes.push(el('h2', { textContent: 'Enviar direto da galeria do iPhone' }), atalho);
    mostrarAtalho(atalho, async (t) => { await carregarQr(); return desenharQr(t); }).catch((e) => recado(e.message));
  }
  partes.push(el('h2', { textContent: 'HD deste computador' }));
  if (hds.length) partes.push(el('ul', { className: 'lista' }, ...hds.map((c) => cartaoHd(c, copias, () => { mudou(); refazer(); }))));
  else partes.push(el('p', { textContent: 'Um HD ligado neste computador pode guardar suas fotos junto com o Google.' }));
  const discos = el('div');
  partes.push(estado.local ? el('div', { className: 'acoes' }, el('button', { className: 'botao', textContent: hds.length ? 'Conectar outro HD' : 'Conectar HD', onclick: tentar(() => conectarHd(discos, () => { mudou(); refazer(); })) }))
    : el('small', { textContent: 'Para conectar um HD, abra o painel no computador.' }), discos);
  if (l.length) partes.push(el('h2', { textContent: 'Contas do Google' }));
  partes.push(...(l.length ? [el('ul', { className: 'lista' }, ...l.map((c) => {
    const cheia = c.limite ? Math.min(c.uso / c.limite, 1) : 0;
    const novo = c.estado !== 'ativa';
    const instituicao = !c.email.endsWith('@gmail.com');
    return el('li', { className: 'conta' }, el('strong', { textContent: c.email }),
      el('small', { textContent: c.limite ? `${tamanho(Math.max(c.limite - c.uso, 0))} livres de ${tamanho(c.limite)}` : `${tamanho(c.uso)} usados` }),
      el('progress', { max: 1, value: cheia, ariaLabel: 'Espaço usado' }),
      instituicao ? el('small', { textContent: 'Este é o espaço da instituição inteira, não só o seu.' }) : null,
      el('small', { textContent: c.recebe ? 'Recebe fotos novas: sim' : 'Recebe fotos novas: não' }),
      c.apaga ? null : el('small', { textContent: `Apagar arquivos antigos: ainda não liberado${estado.local ? '' : ' (libere no computador)'}` }),
      novo ? el('small', { className: 'ruim', textContent: `O Google pediu para entrar de novo.${estado.local ? '' : ' Faça isso no computador.'}` })
        : c.erro ? el('small', { className: 'ruim', textContent: c.erro })
          : el('small', { textContent: c.sincronizada_em ? `Atualizada em ${quando(c.sincronizada_em)}` : `Lendo os arquivos… ${c.arquivos.toLocaleString('pt-BR')} até agora` }),
      el('div', { className: 'acoes' },
        novo && estado.local ? el('button', { className: 'botao', textContent: 'Entrar de novo', onclick: ligar(c.email) }) : null,
        !c.apaga && !novo && estado.local ? el('button', { className: 'botao', textContent: 'Liberar apagar', onclick: ligar(c.email) }) : null,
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
      estado.local ? el('button', { className: 'botao', textContent: 'Ligar conta do Google', onclick: ligar() }) : null,
      l.length ? el('button', { className: 'botao leve', textContent: 'Atualizar agora', onclick: tentar(async (e) => { e.target.disabled = true; await api('POST', '/api/atualizar'); mudou(); refazer(); }) }) : null));
    if (!estado.local) partes.push(el('p', {}, el('small', { textContent: 'Para ligar outra conta, abra o painel no computador.' })));
  }
  const celulares = el('div');
  partes.push(el('h2', { textContent: 'Celulares autorizados' }), celulares);
  mostrarCelulares(celulares, estado, vivo).catch((e) => recado(e.message));
  partes.push(el('div', { className: 'acoes' }, el('button', { className: 'botao leve', textContent: 'Sair', onclick: tentar(async () => { await api('POST', '/api/sair'); location.reload(); }) })));
  alvo.replaceChildren(...partes);
  if (lendo) setTimeout(() => vivo() && refazer(), 3000);
}
