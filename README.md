# Painel Drives

Painel pessoal para ver, enviar e baixar fotos e arquivos de várias contas do Google Drive em um só lugar, pelo celular.

- **Fotos** de todas as contas juntas, por data, com busca e espaço livre somado.
- **Envio** em qualidade original para a conta com mais espaço. Só aparece como "enviado" depois de conferir o arquivo no Drive.
- **HD deste computador** como mais uma conta: a foto fica no HD e ganha uma segunda cópia no Google enquanto couber. O painel só usa a pasta `Painel Drives` do HD.
- **Download** só quando você pede. Nada fica guardado no celular nem no computador, a não ser no HD que você conectar.
- **Apagar para sempre**, um ou vários de uma vez, sempre com confirmação. Não passa pela lixeira e não tem volta. Pastas não são apagadas.
- **Android e iPhone:** aplicativo no Android; no iPhone, ícone na tela de início.
- Roda no seu computador (Windows). De fora, só entra celular autorizado por QR code, e ainda com a senha.

Este repositório contém **apenas código**. Senha, credencial e autorizações ficam em `C:\Users\<você>\PainelDrives-dados`, com as autorizações cifradas.

## Instalar

1. Instale o [Node.js](https://nodejs.org) 24 ou mais novo e o [Go](https://go.dev/dl/), e crie uma conta gratuita no [Tailscale](https://tailscale.com).
2. Baixe este repositório. Na pasta `endereco`, rode `go build -trimpath -ldflags "-s -w -H windowsgui" -o painel-endereco.exe .`. Depois, na pasta principal, rode `powershell -ExecutionPolicy Bypass -File atalho\criar-atalho.ps1` (com `-ComWindows` no fim, o painel também liga sozinho quando você entra no Windows).
3. Clique no atalho **Painel Drives** e crie a senha.
4. No [Google Cloud](https://console.cloud.google.com): crie um projeto, ative a API do Google Drive, configure o app como **Externo**, **publique** e crie uma credencial do tipo **App para computador**. Baixe o JSON.
5. Na aba **Contas**, escolha esse arquivo e ligue cada conta, marcando a permissão do Google Drive.
6. Na primeira vez, o atalho abre uma página do Tailscale: entre na sua conta e autorize o aparelho `painel-drives`. Ele cria o endereço da internet (Tailscale Funnel), separado de qualquer Tailscale já instalado no computador.
7. Na aba **Contas**, clique em **Autorizar celular** e aponte a câmera do celular para o QR code. No Android, instale o aplicativo. No iPhone (iOS 16.4 ou mais novo), adicione à tela de início e autorize **pelo ícone**, porque ele não divide a autorização com o Safari.

O endereço fica visível na internet, mas quem não tem um celular autorizado é recusado antes da tela de senha. No iPhone, a aba **Contas** também ensina a montar um atalho para enviar pelo Compartilhar do app Fotos; a chave dele só envia, não vê nem apaga. Perdeu o celular? Clique em **Bloquear**, na aba **Contas** do computador.

Use somente contas que já são suas.

## Limites

- Com o computador desligado, o painel sai do ar; as fotos continuam no Google Drive.
- Um arquivo não é dividido entre contas.
- Fotos que estão só no Google Fotos não aparecem.
- O painel não apaga nada do celular.

## Para quem programa

Sem dependências de npm. `npm test` roda os testes; `npm run demo` abre o painel com dados inventados, sem falar com o Google; `npm run redefinir-senha` apaga a senha.

[Projeto](docs/superpowers/specs/2026-12-23-painel-drives-design.md) · [Plano](docs/superpowers/plans/2026-12-23-painel-drives.md) · Licença Apache-2.0
