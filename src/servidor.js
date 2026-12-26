import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DURACAO_APARELHO } from './aparelhos.js';
import { PARTE } from './config.js';
import { ErroPainel, lerCredencial } from './google.js';

const PUBLICO = path.join(import.meta.dirname, '..', 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SEGURANCA = {
  'content-security-policy': "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
};

// o que um aparelho ainda não autorizado pode abrir pelo endereço público
const LIVRES = new Set(['GET /parear', 'GET /parear.js', 'GET /app.css', 'GET /icone-192.png', 'POST /api/parear', 'GET /montar', 'GET /montar.js', 'GET /passos.js']);

async function corpo(req, limite) {
  const partes = [];
  let n = 0;
  for await (const p of req) {
    n += p.length;
    if (n > limite) throw new ErroPainel(413, 'grande', 'Conteúdo grande demais.');
    partes.push(p);
  }
  return Buffer.concat(partes);
}

export function criarServidor({ banco, cofre, senha, contas, indice, envio, arquivos, aparelhos, atalho, hd, copias, porta, externo = false, enderecoExterno = () => null }) {
  const daCasa = () => [`127.0.0.1:${porta()}`, `localhost:${porta()}`];
  // local = navegador deste PC. O que vem de fora chega por outra porta, que nunca é local.
  const ehLocal = (req) => !externo && daCasa().includes(req.headers.host) && !Object.keys(req.headers).some((c) => /^(x-forwarded-|tailscale-)/.test(c));
  const aparelho = (req) => /(?:^|;\s*)aparelho=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  const lembrar = (token) => `aparelho=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DURACAO_APARELHO}`;
  const biscoito = (req) => /(?:^|;\s*)painel=([\w-]+)/.exec(req.headers.cookie || '')?.[1];

  const json = (res, dados, status = 200, cab = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cab });
    res.end(JSON.stringify(dados));
  };
  const comSessao = (req, res, token) => json(res, { ok: true }, 200, {
    'set-cookie': `painel=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? senha.DURACAO / 1000 : 0}${ehLocal(req) ? '' : '; Secure'}`,
  });
  const soNoPc = (req) => { if (!ehLocal(req)) throw new ErroPainel(403, 'so-no-pc', 'Faça isto no computador onde o painel está instalado.'); };
  const pagina = (res, status, titulo, texto, voltar = true) => {
    const limpo = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Painel Drives</title><link rel="stylesheet" href="/app.css"><main class="aviso"><h1>${limpo(titulo)}</h1><p>${limpo(texto)}</p>${voltar ? '<a class="botao" href="/#contas">Voltar ao painel</a>' : ''}</main></html>`);
  };

  const receber = async (...x) => { const e = await envio.receberParte(...x); if (e.estado === 'conferido') copias.andar(); return e; };

  const rotas = {
    'GET /api/estado': (req, res) => json(res, {
      senhaDefinida: senha.definida(), logado: senha.valida(biscoito(req)), local: ehLocal(req),
      credencial: Boolean(banco.ajuste('credencial')), ...(senha.valida(biscoito(req)) && { endereco: enderecoExterno() }),
    }),
    'POST /api/senha': async (req, res) => {
      soNoPc(req);
      if (senha.definida() && !senha.valida(biscoito(req))) throw new ErroPainel(401, 'entrar', 'Entre com a senha atual primeiro.');
      comSessao(req, res, senha.definir(JSON.parse(await corpo(req, 1e4)).senha));
    },
    'POST /api/parear': async (req, res) => {
      const { codigo, nome } = JSON.parse(await corpo(req, 2000));
      json(res, { ok: true }, 200, { 'set-cookie': lembrar(aparelhos.parear(codigo, nome)) });
    },
    'POST /api/entrar': async (req, res) => comSessao(req, res, senha.entrar(JSON.parse(await corpo(req, 1e4)).senha)),
    'GET /oauth/retorno': async (req, res, { q }) => {
      soNoPc(req);
      try {
        const id = await contas.concluirLogin({ state: q.get('state'), code: q.get('code'), erro: q.get('error') });
        indice.sincronizar(id).catch(() => {});
        pagina(res, 200, 'Conta ligada', `${contas.conta(id).email} já faz parte do painel.`);
      } catch (e) { pagina(res, 400, 'Não deu certo', e instanceof ErroPainel ? e.message : 'Erro inesperado. Tente de novo.'); }
    },
  };
  const comLogin = {
    'POST /api/sair': (req, res) => { senha.sair(biscoito(req)); comSessao(req, res, ''); },
    'POST /api/credencial': async (req, res) => {
      soNoPc(req);
      const texto = (await corpo(req, 1e5)).toString('utf8');
      lerCredencial(texto);
      banco.guardarAjuste('credencial', cofre.fechar(texto));
      json(res, { ok: true });
    },
    'POST /api/convites': (req, res) => {
      soNoPc(req);
      if (!enderecoExterno()) throw new ErroPainel(409, 'sem-endereco', 'O endereço da internet ainda não está ligado. Conecte o Tailscale e clique no atalho Painel Drives.');
      const { codigo, expira } = aparelhos.convidar();
      json(res, { link: `${enderecoExterno()}/parear#${codigo}`, expira });
    },
    'POST /api/atalhos': (req, res) => {
      if (!enderecoExterno()) throw new ErroPainel(409, 'sem-endereco', 'O endereço da internet ainda não está ligado.');
      json(res, { link: `${enderecoExterno()}/api/atalho?k=${aparelhos.criarAtalho()}` });
    },
    'GET /api/atalhos': (req, res) => json(res, { ultimo: atalho.ultimo() }),
    'GET /api/aparelhos': (req, res) => json(res, { aparelhos: aparelhos.listar() }),
    'DELETE /api/aparelhos/:id': (req, res, { p }) => { soNoPc(req); aparelhos.bloquear(Number(p.id)); json(res, { ok: true }); },
    'GET /api/contas': (req, res) => json(res, { contas: contas.listar(), lendo: indice.lendo(), copias: copias.situacao() }),
    'POST /api/contas': async (req, res) => {
      soNoPc(req);
      const t = await corpo(req, 1e3);
      const { email } = t.length ? JSON.parse(t) : {};
      json(res, { url: contas.iniciarLogin(`http://127.0.0.1:${porta()}/oauth/retorno`, typeof email === 'string' ? email : undefined) });
    },
    'GET /api/discos': async (req, res) => { soNoPc(req); json(res, { discos: await hd.discos() }); },
    'POST /api/discos': async (req, res) => {
      soNoPc(req);
      const id = await hd.conectar(JSON.parse(await corpo(req, 1e3)).raiz);
      indice.sincronizar(id).then(() => copias.andar()).catch(() => {});
      json(res, { ok: true });
    },
    'DELETE /api/contas/:id': async (req, res, { p }) => { await contas.remover(Number(p.id)); json(res, { ok: true }); },
    'POST /api/contas/:id/recebe': async (req, res, { p }) => { contas.definirRecebe(Number(p.id), JSON.parse(await corpo(req, 1e3)).recebe === true); json(res, { ok: true }); },
    'POST /api/atualizar': async (req, res) => { await indice.sincronizarTodas(); json(res, { ok: true }); },
    'GET /api/fotos': (req, res, { q }) => {
      const antes = q.get('antes')?.split(',');
      json(res, indice.fotos({ antes: antes?.length === 3 ? [Number(antes[0]) || 0, Number(antes[1]) || 0, antes[2]] : undefined, busca: q.get('busca') || '' }));
    },
    'GET /api/arquivos': (req, res, { q }) => json(res, q.get('busca') ? indice.buscar(q.get('busca')) : indice.pasta({ conta: Number(q.get('conta')), pasta: q.get('pasta') || '' })),
    'GET /api/arquivos/:conta/:id/miniatura': async (req, res, { p, q }) => {
      const m = await arquivos.miniatura(Number(p.conta), p.id, q.get('t') === 'g' ? 1600 : 360);
      res.writeHead(200, { 'content-type': m.tipo, 'content-length': m.dados.length, 'cache-control': 'private, max-age=86400' });
      res.end(m.dados);
    },
    'GET /api/arquivos/:conta/:id/ver': (req, res, { p }) => arquivos.transmitir(req, res, Number(p.conta), p.id, false),
    'GET /api/arquivos/:conta/:id/baixar': (req, res, { p }) => arquivos.transmitir(req, res, Number(p.conta), p.id, true),
    'DELETE /api/arquivos/:conta/:id': async (req, res, { p }) => { await arquivos.apagar(Number(p.conta), p.id); json(res, { ok: true }); },
    'POST /api/envios': async (req, res) => json(res, await envio.iniciar(JSON.parse(await corpo(req, 1e5)))),
    'GET /api/envios/:id': async (req, res, { p }) => json(res, await envio.consultar(p.id)),
    'PUT /api/envios/:id': async (req, res, { p, q }) => json(res, await receber(p.id, Number(q.get('inicio')), await corpo(req, PARTE))),
    'DELETE /api/envios/:id': async (req, res, { p }) => { await envio.cancelar(p.id); json(res, { ok: true }); },
  };
  const tabela = [...Object.entries(rotas).map(([r, fn]) => [r, fn, false]), ...Object.entries(comLogin).map(([r, fn]) => [r, fn, true])].map(([rota, fn, login]) => {
    const [metodo, caminho] = rota.split(' ');
    return { metodo, fn, login, re: new RegExp(`^${caminho.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) };
  });

  function estatico(res, caminho) {
    const arquivo = caminho === '/md5.js' ? path.join(import.meta.dirname, 'md5.js') : path.join(PUBLICO, caminho === '/' ? 'index.html' : ['/parear', '/montar'].includes(caminho) ? `${caminho.slice(1)}.html` : path.basename(caminho));
    const tipo = TIPOS[path.extname(arquivo)];
    if (!tipo || !fs.existsSync(arquivo)) throw new ErroPainel(404, 'pagina', 'Página não encontrada.');
    res.writeHead(200, { 'content-type': tipo, 'cache-control': 'no-cache' });
    res.end(fs.readFileSync(arquivo));
  }

  async function atender(req, res) {
    for (const [k, v] of Object.entries(SEGURANCA)) res.setHeader(k, v);
    const host = req.headers.host || '';
    // impede que outro site use um domínio próprio apontando para este servidor
    if (externo ? !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net(:\d+)?$/i.test(host) : !daCasa().includes(host)) throw new ErroPainel(421, 'endereco', 'Endereço não reconhecido.');
    const url = new URL(req.url, 'http://painel');
    if (externo && url.pathname === '/api/atalho') { // app Atalhos do iPhone: sem cookie, com chave que só envia
      if (req.method !== 'POST' || !aparelhos.valido(url.searchParams.get('k'), 'atalho')) {
        res.setHeader('connection', 'close');
        throw new ErroPainel(403, 'aparelho', 'Chave do atalho recusada. Crie outra no painel, na aba Contas.');
      }
      try {
        const r = await atalho.receber(req);
        // texto puro: o atalho procura a palavra SALVO antes de oferecer para apagar a foto do iPhone. Nenhum erro usa essa palavra.
        // com um HD no painel, SALVO exige as duas cópias; com uma só, a foto está guardada mas o iPhone não deve apagar
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(r.seguro ? `SALVO ${r.resultado}` : `RECEBIDO ${r.resultado}, falta a segunda copia`);
      } catch (e) { res.setHeader('connection', 'close'); throw e; }
    }
    if (externo) {
      const token = aparelho(req);
      if (aparelhos.valido(token)) { if (url.pathname === '/api/estado') res.setHeader('set-cookie', lembrar(token)); }
      else if (!LIVRES.has(`${req.method} ${url.pathname}`)) {
        res.setHeader('connection', 'close');
        if (url.pathname.startsWith('/api/')) throw new ErroPainel(403, 'aparelho', 'Aparelho não autorizado.');
        return pagina(res, 403, 'Aparelho não autorizado', 'Para usar o painel aqui, gere um QR code no computador e aponte a câmera deste celular.', false);
      }
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origem = req.headers.origin;
      if (req.headers['x-painel'] !== '1' || (origem && URL.parse(origem)?.host !== host)) throw new ErroPainel(403, 'origem', 'Pedido recusado.');
    }
    for (const r of tabela) {
      const m = r.metodo === req.method && r.re.exec(url.pathname);
      if (!m) continue;
      if (r.login && !senha.valida(biscoito(req))) throw new ErroPainel(401, 'entrar', 'Entre com a senha do painel.');
      const p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      return r.fn(req, res, { p, q: url.searchParams });
    }
    if (req.method !== 'GET' || url.pathname.startsWith('/api/')) throw new ErroPainel(404, 'rota', 'Não encontrado.');
    return estatico(res, url.pathname);
  }

  return http.createServer((req, res) => {
    atender(req, res).catch((e) => {
      if (res.headersSent || res.destroyed) { res.destroy(); return; }
      const conhecido = e instanceof ErroPainel;
      const invalido = e instanceof SyntaxError || e instanceof URIError;
      if (!conhecido && !invalido) console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e);
      if (e.status === 413) res.setHeader('connection', 'close');
      json(res, { codigo: conhecido ? e.codigo : 'erro', erro: conhecido ? e.message : invalido ? 'Pedido inválido.' : 'Erro inesperado no painel.' }, conhecido ? e.status : invalido ? 400 : 500);
    });
  });
}
