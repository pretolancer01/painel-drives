# Painel Drives

Painel pessoal para ver, enviar e baixar fotos e arquivos de várias contas do Google Drive em um só lugar, pelo celular.

- **Fotos** de todas as contas juntas, por data, com busca e espaço livre somado.
- **Envio** em qualidade original para a conta com mais espaço. Só aparece como "enviado" depois de conferir o arquivo no Drive.
- **Download** só quando você pede. Nada fica guardado no celular nem no computador.
- **Arquivos antigos protegidos:** o painel só pode mexer no que ele mesmo enviou; essa trava é do próprio Google.
- Roda no seu computador (Windows). De fora, só entra celular autorizado por QR code, e ainda com a senha.

Este repositório contém **apenas código**. Senha, credencial e autorizações ficam em `C:\Users\<você>\PainelDrives-dados`, com as autorizações cifradas.

## Instalar

1. Instale o [Node.js](https://nodejs.org) 24 ou mais novo e o [Tailscale](https://tailscale.com/download) no computador, e entre na sua conta do Tailscale.
2. Baixe este repositório e rode `powershell -ExecutionPolicy Bypass -File atalho\criar-atalho.ps1`.
3. Clique no atalho **Painel Drives** e crie a senha.
4. No [Google Cloud](https://console.cloud.google.com): crie um projeto, ative a API do Google Drive, configure o app como **Externo**, **publique** e crie uma credencial do tipo **App para computador**. Baixe o JSON.
5. Na aba **Contas**, escolha esse arquivo e ligue cada conta, marcando as duas permissões.
6. Clique de novo no atalho, para ligar o endereço da internet (Tailscale Funnel). Na primeira vez, o Tailscale pede uma autorização.
7. Na aba **Contas**, clique em **Autorizar celular** e aponte a câmera do celular para o QR code. No Android, instale o aplicativo; no iPhone, use o navegador e adicione à tela inicial.

O endereço fica visível na internet, mas quem não tem um celular autorizado é recusado antes da tela de senha. Perdeu o celular? Clique em **Bloquear**, na aba **Contas** do computador.

Use somente contas que já são suas.

## Limites

- Com o computador desligado, o painel sai do ar; as fotos continuam no Google Drive.
- Um arquivo não é dividido entre contas.
- Fotos que estão só no Google Fotos não aparecem.
- O painel não apaga nada do celular.

## Para quem programa

Sem dependências de npm. `npm test` roda os testes; `npm run demo` abre o painel com dados inventados, sem falar com o Google; `npm run redefinir-senha` apaga a senha.

[Projeto](docs/superpowers/specs/2026-12-23-painel-drives-design.md) · [Plano](docs/superpowers/plans/2026-12-23-painel-drives.md) · Licença Apache-2.0
