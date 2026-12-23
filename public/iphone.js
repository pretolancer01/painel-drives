// No iPhone, o caminho até o app Fotos é o menu Compartilhar.
import { el, link, recado, tentar } from './util.js';

const LIMITE = 200 * 1024 * 1024; // acima disto a memória do aparelho pode não aguentar
export const ehIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function botaoBaixar(a) {
  const normal = (texto = 'Baixar') => el('a', { className: 'botao', href: link(a, 'baixar'), download: a.nome, textContent: texto });
  if (!ehIPhone || !navigator.canShare || a.tamanho > LIMITE) return normal();
  let arquivo = null;
  const b = el('button', { className: 'botao', textContent: 'Baixar', onclick: tentar(async () => {
    if (arquivo) { // segundo toque: o iPhone só abre o menu logo depois de um toque
      try { await navigator.share({ files: [arquivo] }); } catch (e) { if (e.name !== 'AbortError') b.replaceWith(normal('Baixar arquivo')); }
      return;
    }
    b.disabled = true;
    b.textContent = 'Baixando…';
    try {
      const r = await fetch(link(a, 'baixar'));
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Não consegui baixar.');
      const dados = await r.blob();
      const nome = a.mime.startsWith('application/vnd.google-apps.') ? `${a.nome}.pdf` : a.nome;
      const f = new File([dados], nome, { type: dados.type });
      if (!navigator.canShare({ files: [f] })) { b.replaceWith(normal('Baixar arquivo')); return; }
      arquivo = f;
      b.textContent = 'Salvar no iPhone';
      recado('Pronto. Toque em "Salvar no iPhone" e escolha "Salvar Imagem" ou "Salvar em Arquivos".');
    } catch (e) { b.textContent = 'Baixar'; throw e instanceof TypeError ? new Error('A conexão caiu. Tente de novo.') : e; } finally { b.disabled = false; }
  }) });
  return b;
}
