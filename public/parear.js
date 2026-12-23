// Aberta pelo QR code. O código fica depois do "#", que o navegador nunca manda na rede.
// No iPhone, o ícone da tela de início não divide a autorização com o Safari: ele guarda este
// endereço, com o código, e a autorização é feita dentro do próprio ícone.
const APK = 'https://github.com/pretolancer01/painel-drives/releases/latest/download/PainelDrives.apk';
const PACOTE = 'io.github.pretolancer01.paineldrives';
const codigo = location.hash.slice(1) || new URLSearchParams(location.search).get('c') || '';
const ua = navigator.userAgent;
const app = /PainelDrivesApp\/\d+ \(([^)]*)\)/.exec(ua);
const $ = (s) => document.querySelector(s);

async function autorizar() {
  $('#erro').textContent = '';
  const nome = app ? `${app[1]} (aplicativo)` : `${/iPhone|iPad/.exec(ua)?.[0] || (/Android/.test(ua) ? 'Android' : 'Computador')} (navegador)`;
  try {
    const r = await fetch('/api/parear', { method: 'POST', headers: { 'x-painel': '1' }, body: JSON.stringify({ codigo, nome }) });
    if (!r.ok) throw new Error((await r.json()).erro);
    location.replace('/');
  } catch (e) { $('#erro').textContent = e instanceof TypeError ? 'Sem conexão com o computador. Tente de novo.' : e.message; }
}

function opcao(texto, classe, href, fazer) {
  const a = document.createElement(href ? 'a' : 'button');
  a.className = classe;
  a.textContent = texto;
  if (href) a.href = href; else a.addEventListener('click', fazer);
  $('#opcoes').append(a);
}

const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const peloIcone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const jaAutorizado = await fetch('/api/estado').then((r) => r.ok, () => null);

if (jaAutorizado) location.replace('/');
else if (jaAutorizado === null) {
  $('#texto').textContent = 'O painel não respondeu. Confira a internet e se o computador está ligado com o Painel Drives aberto.';
  opcao('Tentar de novo', 'botao', null, () => location.reload());
} else if (!codigo) $('#texto').textContent = 'Gere um QR code no computador, na aba Contas, e aponte a câmera deste celular.';
else if (app) {
  $('#texto').textContent = 'Autorizando…';
  await autorizar();
  if ($('#erro').textContent) { $('#texto').textContent = 'Não deu certo.'; opcao('Tentar de novo', 'botao', null, autorizar); }
} else if (/Android/.test(ua)) {
  $('#texto').textContent = 'Instale o aplicativo, volte a esta página e toque em "Abrir no aplicativo".';
  opcao('1. Baixar o aplicativo', 'botao', APK);
  opcao('2. Abrir no aplicativo', 'botao', `intent://parear?host=${encodeURIComponent(location.host)}&codigo=${encodeURIComponent(codigo)}#Intent;scheme=paineldrives;package=${PACOTE};end`);
  opcao('Usar só no navegador', 'botao leve', null, autorizar);
} else if (iphone && !peloIcone) {
  history.replaceState(null, '', `/parear?c=${encodeURIComponent(codigo)}#${codigo}`); // vai junto para o ícone
  $('#texto').textContent = 'Primeiro coloque o ícone do painel no seu iPhone:';
  const passos = document.createElement('ol');
  for (const t of ['Toque em Compartilhar, o quadrado com a seta para cima. Em alguns iPhones ele fica no botão "…".', 'Escolha "Adicionar à Tela de Início" e confirme.', 'Abra o Painel Drives pelo ícone novo e toque em "Autorizar e entrar".']) {
    const li = document.createElement('li');
    li.textContent = t;
    passos.append(li);
  }
  $('#texto').after(passos);
  opcao('Usar só no navegador', 'botao leve', null, autorizar);
} else opcao('Autorizar e entrar', 'botao', null, autorizar);
