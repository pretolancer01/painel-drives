# Liga o painel, ativa o endereço do celular pelo Tailscale e abre o navegador.
param([switch]$SemNavegador)
$ErrorActionPreference = 'Stop'
$projeto = Split-Path $PSScriptRoot
$dados = Join-Path $env:USERPROFILE 'PainelDrives-dados'
$porta = 8787
$externa = 8788
$local = "http://127.0.0.1:$porta"

function Show-Aviso($texto) {
  if ($SemNavegador) { Write-Output "AVISO: $texto"; return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][Windows.Forms.MessageBox]::Show($texto, 'Painel Drives')
}
function Test-Painel {
  try { return $null -ne (Invoke-RestMethod "$local/api/estado" -TimeoutSec 2).senhaDefinida } catch { return $false }
}
# roda o Tailscale com prazo, para o atalho nunca ficar preso
function Invoke-Tailscale([string]$argumentos) {
  $i = New-Object Diagnostics.ProcessStartInfo $script:tailscale, $argumentos
  $i.UseShellExecute = $false; $i.CreateNoWindow = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
  $p = [Diagnostics.Process]::Start($i)
  $saida = $p.StandardOutput.ReadToEndAsync(); $erro = $p.StandardError.ReadToEndAsync()
  $terminou = $p.WaitForExit(15000)
  if (-not $terminou) { $p.Kill(); $p.WaitForExit() }
  return @{ ok = ($terminou -and $p.ExitCode -eq 0); saida = $saida.Result; erro = $erro.Result }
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

$aviso = $null
$script:tailscale = (Get-Command tailscale -ErrorAction SilentlyContinue).Source
if (-not $script:tailscale) { $aviso = 'O Tailscale não está instalado.' }
else {
  $estado = $null
  try { $estado = (Invoke-Tailscale 'status --json').saida | ConvertFrom-Json } catch { }
  if ($estado.BackendState -ne 'Running') { $aviso = 'O Tailscale não está conectado. Abra o Tailscale, entre na sua conta e clique de novo no atalho.' }
  else {
    # O Funnel cria o endereço da internet. Ele aponta para a porta 8788, que só atende celulares autorizados.
    $nome = "$($estado.Self.DNSName)".TrimEnd('.')
    $https = 443
    try {
      $usado = ((Invoke-Tailscale 'serve status --json').saida | ConvertFrom-Json).Web."${nome}:443".Handlers.'/'.Proxy
      if ($usado -and $usado -notmatch ":$externa$") { $https = 8443 } # não derruba outro programa que já use a 443
    } catch { }
    $r = Invoke-Tailscale "funnel --bg --https=$https $externa"
    if ($r.ok -and $nome) { [IO.File]::WriteAllText($endereco, "https://$nome$(if ($https -ne 443) { ":$https" })") }
    else {
      $link = [regex]::Match("$($r.saida) $($r.erro)", 'https://login\.tailscale\.com/\S+').Value
      $aviso = if ($link) { "Falta autorizar o endereço no Tailscale. Abra este link e depois clique de novo no atalho:`n$link" } else { "O Tailscale não ativou o endereço:`n$($r.erro)" }
    }
  }
}
if ($aviso) { Remove-Item $endereco -ErrorAction SilentlyContinue }
if (-not $SemNavegador) { Start-Process $local }
if ($aviso) { Show-Aviso "O painel está ligado neste computador, mas o celular ainda não consegue entrar.`n`n$aviso" }
elseif ($SemNavegador) { Write-Output "Ligado. Na internet: $(Get-Content $endereco)" }
