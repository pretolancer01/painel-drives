# Cria o atalho "Painel Drives" na área de trabalho. Com -ComWindows, cria também o que liga o painel ao entrar no Windows, sem abrir o navegador.
param([switch]$ComWindows)
$ErrorActionPreference = 'Stop'
$projeto = Split-Path $PSScriptRoot
function New-Atalho($pasta, $extra) {
  $atalho = Join-Path $pasta 'Painel Drives.lnk'
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
  $s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSScriptRoot\iniciar.ps1`"$extra"
  $s.WorkingDirectory = $projeto
  $s.WindowStyle = 7
  $s.IconLocation = "$PSScriptRoot\painel.ico"
  $s.Description = 'Liga o painel das contas do Google Drive'
  $s.Save()
  Write-Output "Atalho criado: $atalho"
}
New-Atalho ([Environment]::GetFolderPath('Desktop')) ''
if ($ComWindows) { New-Atalho ([Environment]::GetFolderPath('Startup')) ' -SemNavegador' }
