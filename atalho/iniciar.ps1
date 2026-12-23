# Liga o painel, liga o endereço da internet e abre o navegador.
param([switch]$SemNavegador)
$ErrorActionPreference = 'Stop'
$projeto = Split-Path $PSScriptRoot
$dados = Join-Path $env:USERPROFILE 'PainelDrives-dados'
$porta = 8787
$local = "http://127.0.0.1:$porta"

function Show-Aviso($texto) {
  if ($SemNavegador) { Write-Output "AVISO: $texto"; return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][Windows.Forms.MessageBox]::Show($texto, 'Painel Drives')
}
function Test-Painel {
  try { return $null -ne (Invoke-RestMethod "$local/api/estado" -TimeoutSec 2).senhaDefinida } catch { return $false }
}
New-Item -ItemType Directory -Force $dados | Out-Null
$endereco = Join-Path $dados 'endereco.txt'

if (-not (Test-Painel)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Show-Aviso 'O Node.js não foi encontrado neste computador.'; exit 1 }
  Start-Process $node -ArgumentList 'src/index.js --registro' -WorkingDirectory $projeto -WindowStyle Hidden
  $prazo = (Get-Date).AddSeconds(30)
  while (-not (Test-Painel)) {
    if ((Get-Date) -gt $prazo) { Show-Aviso "O painel não ligou. Veja o arquivo $dados\painel.log"; exit 1 }
    Start-Sleep -Milliseconds 400
  }
}

# O endereço da internet é um aparelho separado no Tailscale (painel-drives). O Tailscale deste computador não é alterado.
$aviso = $null; $link = $null
$programa = Join-Path $projeto 'endereco\painel-endereco.exe'
if (-not (Test-Path $programa)) { $aviso = 'Falta montar o programa do endereço. Veja o passo 2 do README.' }
else {
  $login = Join-Path $dados 'login.txt'
  $ligado = Get-CimInstance Win32_Process -Filter "Name='painel-endereco.exe'" | Where-Object { $_.ExecutablePath -eq $programa }
  if (-not $ligado) {
    Remove-Item $endereco, $login -ErrorAction SilentlyContinue
    Start-Process $programa -ArgumentList "-dados `"$dados`"" -WindowStyle Hidden
  }
  $prazo = (Get-Date).AddSeconds(30)
  while (-not (Test-Path $endereco) -and -not (Test-Path $login) -and (Get-Date) -lt $prazo) { Start-Sleep -Milliseconds 400 }
  if (Test-Path $endereco) { }
  elseif (Test-Path $login) { $link = (Get-Content $login -Raw).Trim(); $aviso = "Falta autorizar o endereço no Tailscale, só esta vez. Vou abrir a página: entre na sua conta e clique em Connect." }
  else { $aviso = "O endereço da internet não ligou. Veja o arquivo $dados\endereco.log" }
}
if (-not $SemNavegador) { Start-Process $local }
if ($aviso) { Show-Aviso "O painel está ligado neste computador, mas o celular ainda não consegue entrar.`n`n$aviso"; if ($link -like 'https://login.tailscale.com/*') { if ($SemNavegador) { Write-Output $link } else { Start-Process $link } } }
elseif ($SemNavegador) { Write-Output "Ligado. Na internet: $(Get-Content $endereco)" }
