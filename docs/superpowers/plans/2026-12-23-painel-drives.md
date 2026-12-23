# Painel Drives — plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execução na própria sessão, sem subagentes (preferência do dono).

**Goal:** painel no celular que reúne ~6 contas do Google Drive para ver, enviar e baixar fotos.
**Architecture:** servidor Node em `127.0.0.1:8787`, índice SQLite local, API do Drive por `fetch`; acesso externo por `tailscale serve`.
**Tech Stack:** Node 24+ (http, fetch, node:sqlite, node:test), HTML/CSS/JS puros. Zero dependências de npm.
**Spec:** `docs/superpowers/specs/2026-12-23-painel-drives-design.md`

## Global Constraints

- Permissões: só `drive.readonly` e `drive.file`. Reserva por conta: 500 MB. Pasta: `Painel Drives/AAAA-MM`.
- Dados em `C:\Users\<usuário>\PainelDrives-dados`; nada pessoal no repositório; nunca usar Funnel.
- "Enviado e conferido" só depois de comparar o MD5. Apagar = lixeira, e só arquivo enviado pelo painel.

## Review Focus

1. Usuário desmarca uma permissão na tela do Google → conta recusada com explicação (tarefa 1).
2. Servidor reinicia no meio de um envio → continua e o MD5 ainda confere (tarefa 2).
3. Resposta final do Google se perde → não duplica nem dá falso "enviado" (tarefa 2).
4. Nome com acento, aspas ou emoji → envia e baixa com o nome certo (tarefas 2 e 3).
5. Uma conta sem autorização → as outras continuam (tarefa 1).

## Tarefas

Cada uma: teste falhando → código → teste passando → commit. Rodar com `npm test`.

### 1. Contas e índice
Arquivos: `src/{config,cofre,banco,google,contas,indice}.js`, `tests/{drive-falso,ajuda}.js`, `tests/contas.test.js`
- `criarContas({banco,cofre,google}) → {iniciarLogin(redirect), concluirLogin({state,code}), chamar(contaId,url,opcoes), atualizarEspaco(id), listar(), remover(id)}`
- `criarIndice({banco,contas}) → {sincronizar(id), sincronizarTodas(), guardar(contaId,arquivo), fotos({antes,limite,busca}), pasta({conta,pasta}), buscar(texto), obter(conta,id)}`

### 2. Envio
Arquivos: `src/{md5,envio}.js`, `tests/envio.test.js`
- `class MD5 {atualizar(bytes), final(), exportar()}` com estado que pode ser salvo; usada também no navegador.
- `criarEnvio({banco,cofre,contas,indice}) → {escolherConta(tamanho), iniciar(dados), receberParte(id,inicio,bytes), consultar(id), cancelar(id)}`
- Partes de 8 MiB. Próximo byte = menor entre o que o Google tem e o que o MD5 já somou.

### 3. Servidor
Arquivos: `src/{senha,arquivos,servidor,index}.js`, `tests/servidor.test.js`
- Senha criada só no PC; 5 erros bloqueiam por 15 min; toda rota de dados exige sessão; `Host` e `Origin` conferidos.

### 4. Telas
Arquivos: `public/*`. Conferidas no navegador em tamanho de celular, com o Drive de mentira.

### 5. Atalho e Tailscale
Arquivos: `atalho/{iniciar,criar-atalho}.ps1`. Clicar duas vezes não abre dois servidores.

### 6. Teste real
Com a credencial do dono: 2 contas, depois as 6.
