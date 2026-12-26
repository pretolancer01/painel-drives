import { textoDoUltimo } from './atalho.js';
import { contas } from './contas.js';
import { iniciarEnvios } from './enviar.js';
import { fotos } from './galeria.js';
import { arquivos } from './pastas.js';
import { encerrar, selecionando } from './selecao.js';
import { $, api, el, recado, tamanho, tentar } from './util.js';

let estado;
let vez = 0;

function entrada() {
  const alvo = $('#entrada');
  alvo.hidden = false;
  const criar = !estado.senhaDefinida;
  if (criar && !estado.local) return alvo.replaceChildren(el('h1', { textContent: 'Painel Drives' }), el('p', { textContent: 'Abra o painel no computador para criar a senha.' }));
  const campo = el('input', { type: 'password', required: true, minLength: criar ? 8 : 1, autocomplete: criar ? 'new-password' : 'current-password', ariaLabel: 'Senha', placeholder: criar ? 'Nova senha (8 ou mais caracteres)' : 'Senha' });
  const outra = criar ? el('input', { type: 'password', required: true, autocomplete: 'new-password', ariaLabel: 'Repita a senha', placeholder: 'Repita a senha' }) : null;
  const erro = el('p', { className: 'ruim', role: 'alert' });
  alvo.replaceChildren(el('h1', { textContent: 'Painel Drives' }), el('p', { textContent: criar ? 'Crie a senha do painel. Ela será pedida no celular.' : 'Entre com a senha do painel.' }),
    el('form', { onsubmit: async (ev) => {
      ev.preventDefault();
      if (outra && outra.value !== campo.value) { erro.textContent = 'As senhas estão diferentes.'; return; }
      try { await api('POST', criar ? '/api/senha' : '/api/entrar', { senha: campo.value }); location.reload(); } catch (e) { erro.textContent = e.message; }
    } }, campo, outra, el('button', { className: 'botao', textContent: criar ? 'Criar senha' : 'Entrar' }), erro));
}

const espaco = tentar(async () => {
  const { contas: l } = await api('GET', '/api/contas');
  const com = l.filter((c) => c.limite && c.recebe && c.estado !== 'desconectado');
  $('#espaco').textContent = com.length ? `${tamanho(com.reduce((s, c) => s + Math.max(c.limite - c.uso, 0), 0))} livres de ${tamanho(com.reduce((s, c) => s + c.limite, 0))} em ${com.length} conta(s)` : '';
  $('#enviar').hidden = !l.some((c) => c.estado === 'ativa' && c.recebe);
});

const mostrar = tentar(async () => {
  const aba = ['arquivos', 'contas'].find((a) => location.hash === `#${a}`) || 'fotos';
  const minha = ++vez;
  encerrar();
  const vivo = () => vez === minha;
  document.querySelectorAll('nav button').forEach((b) => (b.dataset.aba === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('#busca').hidden = aba === 'contas';
  const busca = $('#busca').value.trim();
  if (aba === 'fotos') fotos($('#conteudo'), busca, vivo);
  else if (aba === 'arquivos') await arquivos($('#conteudo'), busca, vivo);
  else await contas($('#conteudo'), estado, vivo, espaco);
});

estado = await api('GET', '/api/estado').catch((e) => { document.body.replaceChildren(el('main', { className: 'aviso' }, el('h1', { textContent: 'Painel Drives' }), el('p', { textContent: `${e.message} Confira se ele está ligado.` }))); throw e; });
if (!estado.logado) entrada();
else {
  $('#painel').hidden = false;
  document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => { if (location.hash === `#${b.dataset.aba}`) mostrar(); else location.hash = b.dataset.aba; }));
  addEventListener('hashchange', mostrar);
  let espera;
  $('#busca').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(mostrar, 350); });
  iniciarEnvios(() => { espaco(); if (!location.hash || location.hash === '#fotos') mostrar(); });
  addEventListener('espaco', espaco);
  // ao voltar para o painel, mostra o que o atalho do iPhone mandou nesse meio-tempo
  let visto = (await api('GET', '/api/atalhos').catch(() => ({}))).ultimo?.quando || 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    const { ultimo } = await api('GET', '/api/atalhos').catch(() => ({}));
    if (!ultimo || ultimo.quando === visto) return;
    visto = ultimo.quando;
    recado(textoDoUltimo(ultimo));
    espaco();
    if ((!location.hash || location.hash === '#fotos') && !selecionando() && !document.querySelector('dialog[open]')) mostrar();
  });
  espaco();
  mostrar();
}
