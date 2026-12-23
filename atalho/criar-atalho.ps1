# Cria o atalho "Painel Drives" na área de trabalho.
$ErrorActionPreference = 'Stop'
$projeto = Split-Path $PSScriptRoot
$atalho = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Painel Drives.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSScriptRoot\iniciar.ps1`""
$s.WorkingDirectory = $projeto
$s.WindowStyle = 7
$s.IconLocation = "$PSScriptRoot\painel.ico"
$s.Description = 'Liga o painel das contas do Google Drive'
$s.Save()
Write-Output "Atalho criado: $atalho"
