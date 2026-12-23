// Aberta pelo QR code. O código fica depois do "#", que o navegador nunca manda na rede.
const APK = 'https://github.com/pretolancer01/painel-drives/releases/latest/download/PainelDrives.apk';
const PACOTE = 'io.github.pretolancer01.paineldrives';
const codigo = location.hash.slice(1);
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

if (!codigo) $('#texto').textContent = 'Gere um QR code no computador, na aba Contas, e aponte a câmera deste celular.';
else if (app) {
  $('#texto').textContent = 'Autorizando…';
  await autorizar();
  if ($('#erro').textContent) { $('#texto').textContent = 'Não deu certo.'; opcao('Tentar de novo', 'botao', null, autorizar); }
} else if (/Android/.test(ua)) {
  $('#texto').textContent = 'Instale o aplicativo, volte a esta página e toque em "Abrir no aplicativo".';
  opcao('1. Baixar o aplicativo', 'botao', APK);
  opcao('2. Abrir no aplicativo', 'botao', `intent://parear?host=${encodeURIComponent(location.host)}&codigo=${encodeURIComponent(codigo)}#Intent;scheme=paineldrives;package=${PACOTE};end`);
  opcao('Usar só no navegador', 'botao leve', null, autorizar);
} else opcao('Autorizar e entrar', 'botao', null, autorizar);
