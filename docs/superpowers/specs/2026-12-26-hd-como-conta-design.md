# HD como conta, no modo misto

**Pedido:** ligar um HD externo ao PC e usá-lo no painel como mais uma nuvem, somada às contas do Google.

**Caminhos avaliados:** rclone (mais um programa, e a galeria teria de ser adaptada a ele); Immich (Docker e outro aplicativo); HD como conta do próprio painel. Escolhido pelo dono: o último, no modo misto.

## Como funciona
- `contas.tipo = 'hd'`. O painel só usa a pasta `Painel Drives` do HD; o resto do disco nunca é lido nem alterado.
- O HD é reconhecido por uma marca (`.painel-hd.json`), não pela letra da unidade.
- Arquivo novo vai para o HD, em pastas por mês, e é relido do disco para conferir. Depois o painel copia para o Google enquanto couber.
- Foto enviada pelo painel com o HD desligado vai para o Google e é copiada para o HD quando ele voltar.
- A galeria mostra uma vez só a foto que está nos dois lugares, com 1 ou 2 cópias.
- Apagar remove as duas cópias. Se uma delas está no HD desligado, o painel recusa, para a foto não voltar depois.
- Atalho do iPhone: com um HD ligado ao painel, só responde `SALVO` quando as duas cópias foram conferidas na hora. Com uma, responde `RECEBIDO`.
- HD desconectado: nada sai da lista. Uma leitura interrompida nunca apaga fichas.
- Miniatura: usa a do Google se houver segunda cópia; senão, faz com o ffmpeg e guarda no próprio HD.

## Fora do escopo
Formatar o HD, mostrar o que já existia fora da pasta do painel, copiar para o HD o acervo antigo do Google.
