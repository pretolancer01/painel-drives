import { botaoBaixar } from './iphone.js';
import { apagar, botaoSelecionar, marcar, selecionando } from './selecao.js';
import { $, api, el, ehMidia, link, quando, tamanho, tentar } from './util.js';

const dia = (ms) => {
  const d = new Date(ms).toDateString();
  if (d === new Date().toDateString()) return 'Hoje';
  if (d === new Date(Date.now() - 86400000).toDateString()) return 'Ontem';
  return new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
};

export function abrir(a, aoApagar, vizinho = () => null) {
  const v = $('#visor');
  const video = a.mime.startsWith('video/');
  const falhou = () => meio.replaceChildren(el('p', { textContent: 'Sem visualização. Toque em Baixar para abrir.' }));
  const meio = el('div', { className: 'meio' }, video
    ? el('video', { src: link(a, 'ver'), controls: true, autoplay: true, playsInline: true, onerror: falhou })
    : ehMidia(a) ? el('img', { src: link(a, 'miniatura?t=g'), alt: a.nome, onerror: falhou }) : 'Arquivo');
  if (!ehMidia(a)) falhou();
  const ir = (passo) => { const o = vizinho(a, passo); if (o) abrir(o, aoApagar, vizinho); };
  let x = null;
  meio.addEventListener('touchstart', (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  meio.addEventListener('touchend', (e) => { const d = x === null ? 0 : e.changedTouches[0].clientX - x; if (Math.abs(d) > 60) ir(d < 0 ? 1 : -1); }, { passive: true });
  v.onkeydown = (e) => { if (e.key === 'ArrowRight') ir(1); if (e.key === 'ArrowLeft') ir(-1); };
  v.onclose = () => v.replaceChildren(); // para o vídeo
  const lixo = tentar(() => apagar([{ a, remover: () => aoApagar(a) }], () => v.close()));
  v.replaceChildren(meio, el('div', { className: 'barra' }, el('strong', { textContent: a.nome }),
    el('small', { textContent: `${quando(a.data)}${a.tamanho ? ` · ${tamanho(a.tamanho)}` : ''}${a.copias > 1 ? ' · No HD e no Google' : a.tipo === 'hd' ? ' · Só no HD' : ''}` }),
    el('div', { className: 'acoes' },
      botaoBaixar(a),
      el('button', { className: 'botao perigo', textContent: 'Apagar', onclick: lixo }),
      el('button', { className: 'botao leve', textContent: 'Fechar', onclick: () => v.close() }))));
  if (!v.open) v.showModal();
}

export function fotos(alvo, busca, vivo) {
  let proximo = null;
  let carregando = false;
  let acabou = false;
  let ultimoDia = '';
  let grade;
  const lista = [];
  const fim = el('div', { className: 'vazio', textContent: 'Carregando…' });
  alvo.replaceChildren(botaoSelecionar(), fim);
  const vizinho = (a, passo) => { const i = lista.indexOf(a); return lista[i + passo]; };

  const mais = tentar(async () => {
    if (carregando || acabou) return;
    carregando = true;
    try {
      const r = await api('GET', `/api/fotos?${new URLSearchParams({ busca, ...(proximo && { antes: proximo.join(',') }) })}`);
      if (!vivo()) return;
      for (const a of r.itens) {
        const d = dia(a.data);
        if (d !== ultimoDia) { ultimoDia = d; grade = el('div', { className: 'grade' }); fim.before(el('h2', { textContent: d }), grade); }
        const minha = grade;
        const remover = () => {
          b.remove();
          const i = lista.indexOf(a);
          if (i >= 0) lista.splice(i, 1);
          if (!minha.children.length && minha !== grade) { minha.previousElementSibling?.remove(); minha.remove(); }
        };
        const b = el('button', { className: 'foto', 'aria-label': a.nome, onclick: () => (selecionando() ? marcar(b, a, remover) : abrir(a, remover, vizinho)) });
        const img = el('img', { loading: 'lazy', alt: '', src: link(a, 'miniatura'), onerror: () => img.replaceWith(el('span', { className: 'nome', textContent: a.nome })) });
        b.append(img);
        if (a.tipo === 'hd' || a.copias > 1) b.append(el('span', { className: `copias${a.copias > 1 ? '' : ' uma'}`, textContent: a.copias > 1 ? '2 cópias' : '1 cópia' }));
        if (a.mime.startsWith('video/')) b.append(el('span', { className: 'tempo', textContent: a.duracao ? `${Math.floor(a.duracao / 60000)}:${String(Math.floor(a.duracao / 1000) % 60).padStart(2, '0')}` : 'vídeo' }));
        lista.push(a);
        grade.append(b);
      }
      proximo = r.proximo;
      acabou = !proximo;
      fim.textContent = !acabou ? 'Carregando…' : lista.length ? '' : busca ? 'Nenhuma foto com esse nome.' : 'Nenhuma foto ainda. As contas são ligadas na aba Contas.';
    } catch (e) { acabou = true; fim.textContent = e.message; } finally { carregando = false; }
    if (!acabou && fim.getBoundingClientRect().top < innerHeight * 2) mais();
  });
  new IntersectionObserver((e, o) => { if (!vivo()) o.disconnect(); else if (e.some((x) => x.isIntersecting)) mais(); }, { rootMargin: '800px' }).observe(fim);
}
