# Política de privacidade — Painel Drives

Atualizada em 23 de dezembro de 2026.

O Painel Drives é um programa de uso pessoal. Ele roda no computador do próprio dono e mostra em um só lugar os arquivos das contas do Google Drive que ele mesmo ligou.

## O que o programa acessa

- E-mail, nome e espaço de armazenamento de cada conta ligada.
- Lista, miniaturas e conteúdo dos arquivos do Google Drive, para mostrar e baixar quando o dono pede (`drive.readonly`).
- Criação de arquivos e alteração somente dos que foram enviados pelo próprio programa (`drive.file`).

## Onde os dados ficam

- No computador do dono ficam a lista dos arquivos (nome, data, tamanho, tipo), a autorização de cada conta, que é cifrada, e um registro de erros.
- Também fica no computador a lista dos celulares autorizados (modelo e último uso).
- O aplicativo Android guarda só o endereço do painel e a autorização daquele celular.
- O conteúdo dos arquivos não é gravado no computador. Ele só passa por lá durante o envio ou o download.
- O programa não tem servidor central. Quem escreveu o código não recebe nenhum dado.

## Compartilhamento

Os dados não são vendidos, compartilhados, usados em publicidade nem para treinar inteligência artificial. A comunicação é feita entre os aparelhos do dono e o Google. Entre o celular e o computador, ela passa cifrada pela rede do [Tailscale](https://tailscale.com/privacy-policy).

O uso das informações recebidas das APIs do Google segue a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de uso limitado.

## Como apagar

- "Tirar do painel", na aba Contas, apaga a lista e a autorização da conta no computador e pede ao Google para cancelar o acesso.
- O acesso também pode ser cancelado em https://myaccount.google.com/connections.
- Apagar a pasta `PainelDrives-dados` remove tudo o que o programa guardou.

## Contato

https://github.com/pretolancer01/painel-drives/issues
