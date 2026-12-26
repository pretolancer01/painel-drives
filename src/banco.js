import { DatabaseSync } from 'node:sqlite';

export function abrirBanco(caminho) {
  const db = new DatabaseSync(caminho);
  db.exec(`
    pragma journal_mode = wal;
    pragma foreign_keys = on;
    create table if not exists ajustes (chave text primary key, valor text not null);
    create table if not exists sessoes (hash text primary key, expira integer not null);
    create table if not exists aparelhos (
      id integer primary key autoincrement, nome text not null, hash text not null unique, criado_em integer not null, visto_em integer not null, tipo text not null default 'tela'
    );
    create table if not exists contas (
      id integer primary key autoincrement,
      email text not null unique, nome text, refresh text not null,
      estado text not null default 'ativa', limite integer, uso integer not null default 0,
      espaco_em integer not null default 0, raiz text, marcador text, sincronizada_em integer, erro text, recebe integer not null default 1, apaga integer not null default 0,
      tipo text not null default 'google', caminho text, disco text, formato text
    );
    create table if not exists arquivos (
      conta_id integer not null references contas(id) on delete cascade,
      id text not null, nome text not null, nome_norm text not null, mime text not null,
      tamanho integer not null default 0, md5 text, data integer not null, pai text,
      largura integer, altura integer, duracao integer, do_painel integer not null default 0,
      miniatura text, miniatura_em integer not null default 0, rodada integer not null default 0,
      primary key (conta_id, id)
    );
    create index if not exists arquivos_data on arquivos (data desc, conta_id desc, id desc);
    create index if not exists arquivos_pai on arquivos (conta_id, pai);
    create index if not exists arquivos_md5 on arquivos (md5);
    create index if not exists arquivos_tamanho on arquivos (tamanho);
    create table if not exists pastas_painel (
      conta_id integer not null references contas(id) on delete cascade,
      chave text not null, id text not null, primary key (conta_id, chave)
    );
    create table if not exists envios (
      id text primary key, conta_id integer not null references contas(id) on delete cascade,
      nome text not null, mime text not null, tamanho integer not null, data integer not null,
      sessao text not null, no_google integer not null default 0, no_md5 integer not null default 0,
      md5 text, recurso text, estado text not null default 'enviando', erro text, criado_em integer not null, copia integer not null default 0
    );
  `);
  if (!db.prepare('pragma table_info(contas)').all().some((c) => c.name === 'recebe')) {
    db.exec("alter table contas add column recebe integer not null default 1; update contas set recebe = 0 where email not like '%@gmail.com'");
  }
  if (!db.prepare('pragma table_info(contas)').all().some((c) => c.name === 'apaga')) db.exec('alter table contas add column apaga integer not null default 0');
  if (!db.prepare('pragma table_info(aparelhos)').all().some((c) => c.name === 'tipo')) db.exec("alter table aparelhos add column tipo text not null default 'tela'");
  if (!db.prepare('pragma table_info(contas)').all().some((c) => c.name === 'tipo')) {
    db.exec("alter table contas add column tipo text not null default 'google'; alter table contas add column caminho text; alter table contas add column disco text; alter table contas add column formato text");
  }
  if (!db.prepare('pragma table_info(envios)').all().some((c) => c.name === 'copia')) db.exec('alter table envios add column copia integer not null default 0');
  const prontas = new Map();
  const p = (sql) => {
    if (!prontas.has(sql)) prontas.set(sql, db.prepare(sql));
    return prontas.get(sql);
  };
  return {
    um: (sql, ...v) => p(sql).get(...v),
    todos: (sql, ...v) => p(sql).all(...v),
    rodar: (sql, ...v) => p(sql).run(...v),
    juntos(fn) {
      db.exec('begin');
      try { const r = fn(); db.exec('commit'); return r; } catch (e) { db.exec('rollback'); throw e; }
    },
    ajuste: (chave) => p('select valor from ajustes where chave = ?').get(chave)?.valor,
    guardarAjuste: (chave, valor) => p('insert into ajustes values (?, ?) on conflict (chave) do update set valor = excluded.valor').run(chave, valor),
    fechar: () => db.close(),
  };
}
