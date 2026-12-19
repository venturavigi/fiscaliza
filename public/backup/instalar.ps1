# Instalador do Backup do Fiscaliza. O app junta este texto com a chave da pessoa e o backup.ps1
# num arquivo "Instalar backup do Fiscaliza.cmd" (dois cliques para instalar; não precisa ser administrador do Windows).
# Antes deste texto vêm $FZ (url, apikey, chave) e $FZ_BACKUP (o conteúdo do backup.ps1).
$ErrorActionPreference = 'Stop'
$utf8bom = New-Object System.Text.UTF8Encoding($true)
$dir = Join-Path $env:LOCALAPPDATA 'Fiscaliza Backup'
try {
  Write-Host ''
  Write-Host '  Instalando o Backup do Fiscaliza...' -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  [IO.File]::WriteAllText((Join-Path $dir 'backup.ps1'), $FZ_BACKUP, $utf8bom)
  [IO.File]::WriteAllText((Join-Path $dir 'config.json'), ($FZ | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
  # Roda o PowerShell sem abrir janela nenhuma.
  $vbs = @'
Dim args, i
args = ""
For i = 0 To WScript.Arguments.Count - 1
  args = args & " " & WScript.Arguments(i)
Next
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & Replace(WScript.ScriptFullName, "rodar.vbs", "backup.ps1") & """" & args, 0, False
'@
  [IO.File]::WriteAllText((Join-Path $dir 'rodar.vbs'), $vbs, [System.Text.Encoding]::ASCII)
  $des = "@echo off`r`nschtasks /Delete /TN ""Fiscaliza Backup"" /F`r`nrmdir /S /Q ""$dir""`r`necho Backup do Fiscaliza removido deste computador. Os backups ja salvos continuam na pasta.`r`npause`r`n"
  [IO.File]::WriteAllText((Join-Path $dir 'desinstalar.cmd'), $des, [System.Text.Encoding]::ASCII)

  # Agendador de Tarefas: todo dia, de 15 em 15 minutos (se o computador estava desligado, roda quando ligar); o backup.ps1 decide se já é hora.
  $acao = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + (Join-Path $dir 'rodar.vbs') + '"')
  $repete = New-ScheduledTaskTrigger -Daily -At '00:00'
  $repete.Repetition = (New-ScheduledTaskTrigger -Once -At '00:00' -RepetitionInterval (New-TimeSpan -Minutes 15) -RepetitionDuration (New-TimeSpan -Hours 23 -Minutes 59)).Repetition
  $ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 4) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'Fiscaliza Backup' -Action $acao -Trigger $repete -Settings $ajustes -Description 'Backup do Fiscaliza nos horários escolhidos em Configurações.' -Force | Out-Null

  # Avisa o app que o programa foi instalado e confere a chave.
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $corpo = [System.Text.Encoding]::UTF8.GetBytes('{"acao":"fim","situacao":"instalado","detalhe":"Programa instalado em ' + $env:COMPUTERNAME + '"}')
  Invoke-WebRequest -UseBasicParsing -Method Post -Uri ($FZ.url + '/functions/v1/backup') -Headers @{ apikey = $FZ.apikey; 'x-backup-chave' = $FZ.chave } -ContentType 'application/json; charset=utf-8' -Body $corpo -TimeoutSec 60 | Out-Null

  Write-Host ''
  Write-Host '  Pronto! O backup vai rodar sozinho nos horarios escolhidos em Configuracoes.' -ForegroundColor Green
  Write-Host '  Agora mesmo ele faz o primeiro backup, escondido. No fim aparece um aviso no canto da tela.'
  Write-Host "  Para tirar o programa deste computador: $dir\desinstalar.cmd"
  Start-Process -FilePath 'wscript.exe' -ArgumentList @(('"' + (Join-Path $dir 'rodar.vbs') + '"'), '-Agora') -WindowStyle Hidden
} catch {
  Write-Host ''
  Write-Host ('  Nao consegui instalar: ' + $_.Exception.Message) -ForegroundColor Red
  Write-Host '  Se a mensagem fala de chave ou de permissao, baixe o programa de novo no app (Meu perfil).'
}
