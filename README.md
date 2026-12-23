# Painel Drives

Painel pessoal para ver, enviar e baixar fotos e arquivos de várias contas do Google Drive em um só lugar, pelo celular.

- **Fotos** de todas as contas juntas, por data, com busca e espaço livre somado.
- **Envio** em qualidade original para a conta com mais espaço. Só aparece como "enviado" depois de conferir o arquivo no Drive.
- **Download** só quando você pede. Nada fica guardado no celular nem no computador.
- **Arquivos antigos protegidos:** o painel só pode mexer no que ele mesmo enviou; essa trava é do próprio Google.
- Roda no seu computador (Windows). O acesso de fora é por rede privada (Tailscale).

Este repositório contém **apenas código**. Senha, credencial e autorizações ficam em `C:\Users\<você>\PainelDrives-dados`, com as autorizações cifradas.

## Instalar

1. Instale o [Node.js](https://nodejs.org) 24 ou mais novo e o [Tailscale](https://tailscale.com/download) no computador e no celular, com a mesma conta.
2. Baixe este repositório e rode `powershell -ExecutionPolicy Bypass -File atalho\criar-atalho.ps1`.
3. Clique no atalho **Painel Drives** e crie a senha.
4. No [Google Cloud](https://console.cloud.google.com): crie um projeto, ative a API do Google Drive, configure o app como **Externo**, **publique** e crie uma credencial do tipo **App para computador**. Baixe o JSON.
5. Na aba **Contas**, escolha esse arquivo e ligue cada conta, marcando as duas permissões.
6. No celular, abra o endereço mostrado na aba **Contas** e adicione à tela inicial.

Use somente contas que já são suas.

## Limites

- Com o computador desligado, o painel sai do ar; as fotos continuam no Google Drive.
- Um arquivo não é dividido entre contas.
- Fotos que estão só no Google Fotos não aparecem.
- O painel não apaga nada do celular.

## Para quem programa

Sem dependências de npm. `npm test` roda os testes; `npm run demo` abre o painel com dados inventados, sem falar com o Google; `npm run redefinir-senha` apaga a senha.

[Projeto](docs/superpowers/specs/2026-12-23-painel-drives-design.md) · [Plano](docs/superpowers/plans/2026-12-23-painel-drives.md) · Licença Apache-2.0
