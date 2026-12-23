# Painel Drives — projeto

Data: 2026-12-23 · Situação: aprovado em 2026-12-23

## Para que serve

Ter um painel no celular que mostre as fotos e os arquivos de várias contas do Google Drive (cerca de 6 no início), envie fotos novas para onde houver espaço e baixe só o que for pedido, sem ocupar a memória do celular.

## Objetivos

1. Uma galeria única, por data, com as fotos de todas as contas.
2. Envio de várias fotos do celular, em qualidade original, com confirmação de que chegaram inteiras.
3. Download só quando o usuário tocar em baixar.
4. Espaço livre somado e por conta.
5. Um atalho na área de trabalho liga tudo depois que o PC reinicia.

## Fora do projeto

- Dividir um arquivo entre contas: ele precisa caber inteiro em uma.
- Apagar fotos do celular (uma página não tem essa permissão).
- Envio automático em segundo plano.
- Mostrar o que está só no Google Fotos: a API do Drive não entrega essas fotos.
- Criar contas do Google.
- Vários usuários.

## O que não pode acontecer

- Perder ou alterar arquivo que já estava no Drive.
- Dizer "enviado" sem conferir o arquivo no Drive.
- Painel acessível a aparelho não autorizado, ou senha e autorização do Google publicadas no GitHub.

## Caminhos avaliados

| Caminho | Vantagem | Desvantagem |
|---|---|---|
| **Painel próprio em Node.js (escolhido)** | Simples, feito para fotos no celular; Node já está no PC | Precisa ser escrito |
| Adaptar o 9Drive | Muita coisa pronta | Exige MySQL e, na prática, Docker; só sincroniza a pasta dele |
| rclone com união de contas | Consolidado, vira disco no Windows | Sem galeria pronta para celular |

Aprovado na conversa: painel próprio, acesso pelo Tailscale, repositório público `painel-drives`. O 9Drive (Apache-2.0) serve de referência; trecho reaproveitado leva o crédito e o aviso da licença.

## Como funciona

```
Celular (app Tailscale + painel)
   | HTTPS, só entre os aparelhos do dono
PC: servidor Node em 127.0.0.1  --  índice local (SQLite)
   | API do Google Drive
Conta 1 · Conta 2 · ... · Conta 6
```

### Tela no celular

```
+----------------------------+
| Buscar...             (=)  |
| 61 GB livres de 90 GB      |
| [Fotos] [Arquivos] [Contas]|
| Hoje                       |
| [foto] [foto] [foto]       |
| 20 de dezembro             |
| [foto] [foto] [foto]       |
|            ( + Enviar )    |
+----------------------------+
```

- **Fotos:** grade de miniaturas por data (a da câmera; sem ela, a de criação). Fotos e vídeos.
- **Arquivos:** pastas de cada conta e os demais arquivos.
- **Contas:** espaço de cada uma e aviso quando precisar entrar de novo.
- **Foto aberta:** ver, baixar apagar para sempre, com confirmação.

### Permissões no Google

- `drive`: ver, baixar, enviar e apagar. Trocada em 23/12/2026, a pedido do dono, no lugar de `drive.readonly` + `drive.file`.

Apagar é permanente, só de arquivos (nunca pastas) e sempre com confirmação. Contas ligadas com a permissão antiga só apagam o que o painel enviou, até o dono clicar em "Liberar apagar".

### Contas

O login de cada conta é feito no navegador do PC, na página do Google (credencial do tipo "Desktop app", retorno em `127.0.0.1`). O painel nunca vê a senha.

### Envio

1. O painel confere o tamanho e escolhe a conta com mais espaço livre, deixando 500 MB de reserva, porque o Gmail usa o mesmo espaço.
2. O arquivo vai em partes e passa direto do PC ao Drive, em `Painel Drives/AAAA-MM`. Se a internet cair, continua de onde parou.
3. Ao terminar, compara o MD5 calculado no PC com o informado pelo Drive. Só então mostra "Enviado e conferido".
4. Arquivo idêntico a outro já indexado é avisado antes de duplicar.

### Índice

Guarda nome, data, tamanho, tipo e conta de cada arquivo, nunca o conteúdo. A primeira leitura percorre as contas; depois, só as mudanças. Se for apagado, é refeito a partir do Drive.

### Segurança

- Servidor preso a `127.0.0.1`; acesso externo pelo Tailscale Funnel, com um aparelho próprio (`painel-drives`, pasta `endereco/`) separado do Tailscale do computador, em uma porta separada (8788) que só atende celulares autorizados por QR code (uso único, 20 minutos) e nunca é tratada como o próprio computador. Mudança aprovada em 23/12/2026; antes era só `tailscale serve`.
- Senha do painel, definida no PC no primeiro uso, com limite de tentativas.
- Credencial, autorizações e índice ficam em `C:\Users\<usuário>\PainelDrives-dados`, fora do repositório. As autorizações são cifradas com a proteção do Windows (DPAPI).

### Atalho

"Painel Drives" na área de trabalho: confere o Tailscale, liga o servidor, ativa o endereço e abre o painel. Clicar de novo não abre um segundo servidor.

## Quando algo falha

| Situação | O que o painel faz |
|---|---|
| Uma conta perde a autorização | Avisa e continua com as outras |
| Nenhuma conta tem espaço para o arquivo | Avisa antes de enviar |
| Internet cai no envio | Guarda a posição e continua |
| MD5 não bate | Marca como falha, pede novo envio e não diz que foi enviado |
| PC desligado | Painel fora do ar; as fotos seguem no app do Google Drive |

## Como será testado

Testes automáticos com um Drive de mentira: escolha da conta, retomada, conferência do MD5, conta sem autorização, senha e as travas do apagar. Depois, teste real com 2 contas e arquivos de teste, e só então as demais.

## Ordem de construção

1. Contas, espaço somado e índice.
2. Galeria, busca e download.
3. Envio com conferência.
4. Senha, Tailscale e atalho.
5. Teste real com 2 contas, depois as 6.

## Decisões minhas, para conferir

Reserva de 500 MB; pasta `Painel Drives/AAAA-MM`; senha própria do painel além do Tailscale; apagar é permanente; licença Apache-2.0.
