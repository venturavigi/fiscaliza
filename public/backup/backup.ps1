# Backup do Fiscaliza (roda escondido pelo Agendador de Tarefas do Windows, de 15 em 15 minutos).
# Nos horários escolhidos em Configurações, baixa os dados do app e os arquivos guardados
# e grava numa pasta nova com a data. No fim, mostra um aviso no canto da tela.
# Sem -Agora, só faz o backup quando passou um horário marcado desde o último.
param([switch]$Agora)

$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = Get-Content -Raw -Encoding UTF8 (Join-Path $dir 'config.json') | ConvertFrom-Json
$arqEstado = Join-Path $dir 'estado.json'
$log = Join-Path $dir 'backup.log'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Registrar($t) { try { Add-Content -Path $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $t) -Encoding UTF8 } catch {} }

function Avisar($titulo, $texto) {
  try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $esc = { param($s) [Security.SecurityElement]::Escape([string]$s) }
    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$(& $esc $titulo)</text><text>$(& $esc $texto)</text></binding></visual></toast>")
    $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))
  } catch {
    try {
      Add-Type -AssemblyName System.Windows.Forms
      $n = New-Object System.Windows.Forms.NotifyIcon
      $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true
      $n.ShowBalloonTip(8000, $titulo, $texto, 'Info'); Start-Sleep -Seconds 9; $n.Dispose()
    } catch { Registrar "Aviso não mostrado: $titulo - $texto" }
  }
}

function Pedir($corpo) {
  $bytes = $utf8.GetBytes(($corpo | ConvertTo-Json -Compress -Depth 5))
  $h = @{ 'apikey' = $cfg.apikey; 'x-backup-chave' = $cfg.chave }
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Method Post -Uri ($cfg.url + '/functions/v1/backup') -Headers $h -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 120
    $ms = New-Object IO.MemoryStream; $r.RawContentStream.CopyTo($ms)
    return [pscustomobject]@{ status = 200; texto = $utf8.GetString($ms.ToArray()) }
  } catch [System.Net.WebException] {
    $resp = $_.Exception.Response
    if ($resp) {
      $sr = New-Object IO.StreamReader($resp.GetResponseStream(), $utf8)
      return [pscustomobject]@{ status = [int]$resp.StatusCode; texto = $sr.ReadToEnd() }
    }
    throw
  }
}
function PedirJson($corpo) {
  for ($i = 1; $i -le 3; $i++) {
    $r = Pedir $corpo
    if ($r.status -eq 200) { return ($r.texto | ConvertFrom-Json) }
    $j = $null; try { $j = $r.texto | ConvertFrom-Json } catch {}
    if ($r.status -eq 403 -and $j.desligado) { throw ('DESLIGADO: ' + $j.erro) }
    if ($i -eq 3) { throw ('O servidor respondeu ' + $r.status + ': ' + $(if ($j.erro) { $j.erro } else { $r.texto })) }
    Start-Sleep -Seconds (5 * $i)
  }
}
function Fim($situacao, $pasta, $detalhe) { try { Pedir @{ acao = 'fim'; situacao = $situacao; pasta = $pasta; detalhe = $detalhe } | Out-Null } catch {} }

function NomeLimpo($t) { $t = ([string]$t) -replace '[\\/:*?"<>|\x00-\x1f]', '_'; $t = $t.Trim().TrimEnd('.'); if (-not $t) { '_' } else { $t } }

# Um backup por vez neste computador.
$trava = New-Object System.Threading.Mutex($false, 'Local\FiscalizaBackup')
if (-not $trava.WaitOne(0)) { exit 0 }
$estado = @{ ultimo = ''; desligadoAvisado = $false; falhouEm = ''; arquivos = @{} }
try {
  if (Test-Path $arqEstado) {
    $e = Get-Content -Raw -Encoding UTF8 $arqEstado | ConvertFrom-Json
    $estado.ultimo = [string]$e.ultimo; $estado.desligadoAvisado = [bool]$e.desligadoAvisado; $estado.falhouEm = [string]$e.falhouEm
    if ($e.arquivos) { foreach ($p in $e.arquivos.PSObject.Properties) { $estado.arquivos[$p.Name] = [string]$p.Value } }
  }
} catch {}
function SalvarEstado { [IO.File]::WriteAllText($arqEstado, ($estado | ConvertTo-Json -Depth 4), $utf8) }

$destino = ''; $ultimoHorario = $null; $aviso = $null
try {
  $plano = PedirJson @{ acao = 'plano' }
  if ($estado.desligadoAvisado) { $estado.desligadoAvisado = $false; SalvarEstado }

  # Passou algum horário marcado desde o último backup?
  $agoraDt = Get-Date
  $horarios = @($plano.horarios | Where-Object { $_ -match '^\d{2}:\d{2}$' })
  $ultimoHorario = $null
  foreach ($d in @($agoraDt.Date.AddDays(-1), $agoraDt.Date)) {
    foreach ($h in $horarios) {
      $t = $d.AddHours([int]$h.Substring(0, 2)).AddMinutes([int]$h.Substring(3, 2))
      if ($t -le $agoraDt -and ($ultimoHorario -eq $null -or $t -gt $ultimoHorario)) { $ultimoHorario = $t }
    }
  }
  $ultimo = $null; if ($estado.ultimo) { try { $ultimo = [datetime]::Parse($estado.ultimo) } catch {} }
  if (-not $Agora) {
    if ($ultimoHorario -eq $null) { exit 0 }
    if ($ultimo -ne $null -and $ultimo -ge $ultimoHorario) { exit 0 }
  }

  $base = [Environment]::ExpandEnvironmentVariables([string]$plano.pasta).Trim()
  if (-not $base) { $base = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Backup Fiscaliza' }
  if (-not (Test-Path $base)) { New-Item -ItemType Directory -Force -Path $base | Out-Null }
  $nome = Get-Date -Format "yyyy-MM-dd HH'h'mm"
  $destino = Join-Path $base $nome
  if (Test-Path -LiteralPath $destino) { $destino = Join-Path $base (Get-Date -Format "yyyy-MM-dd HH'h'mm'-'ss") }
  $parcial = $destino + ' (em andamento)'
  if (Test-Path $parcial) { Remove-Item -Recurse -Force $parcial }
  New-Item -ItemType Directory -Force -Path (Join-Path $parcial 'dados') | Out-Null
  Registrar "Backup começou em $destino"

  # 1. Dados do app: uma pasta por tabela, 1000 linhas por arquivo (JSON).
  $linhas = 0
  foreach ($t in $plano.tabelas) {
    $pastaT = Join-Path (Join-Path $parcial 'dados') $t.nome
    New-Item -ItemType Directory -Force -Path $pastaT | Out-Null
    $paginas = [Math]::Max(1, [Math]::Ceiling([double]$t.total / 1000))
    for ($p = 0; $p -lt $paginas; $p++) {
      $r = Pedir @{ acao = 'tabela'; nome = $t.nome; pagina = $p }
      if ($r.status -ne 200) { Start-Sleep -Seconds 5; $r = Pedir @{ acao = 'tabela'; nome = $t.nome; pagina = $p } }
      if ($r.status -ne 200) { throw ('Não consegui baixar a tabela ' + $t.nome + ' (resposta ' + $r.status + ').') }
      [IO.File]::WriteAllText((Join-Path $pastaT ('pagina-{0:D3}.json' -f ($p + 1))), $r.texto, $utf8)
    }
    $linhas += [int]$t.total
  }

  # 2. Arquivos guardados (abas Arquivos e Legislação), com o nome e a pasta que têm no app.
  #    O que não mudou desde o último backup é copiado de lá, sem baixar de novo.
  $arquivos = @($plano.arquivos)
  $novos = @{}; $usados = @{}; $baixados = 0; $copiados = 0; $falhas = @()
  $faltam = @()
  foreach ($a in $arquivos) {
    $aba = if ($a.aba -eq 'legislacao') { 'Legislação' } else { 'Arquivos' }
    $rel = Join-Path $aba (Join-Path $(if ($a.pasta) { NomeLimpo $a.pasta } else { 'Sem pasta' }) (NomeLimpo $a.nome))
    # Dois arquivos com o mesmo nome na mesma pasta: o segundo ganha " (2)".
    $ext = [IO.Path]::GetExtension($rel); $raiz = $rel.Substring(0, $rel.Length - $ext.Length); $n = 2
    while ($usados.ContainsKey($rel.ToLower())) { $rel = "$raiz ($n)$ext"; $n++ }
    $usados[$rel.ToLower()] = $true
    $alvo = Join-Path (Join-Path $parcial 'arquivos') $rel
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $alvo) | Out-Null
    $antes = $estado.arquivos[$a.caminho]
    if ($antes -and (Test-Path -LiteralPath $antes) -and ((Get-Item -LiteralPath $antes).Length -eq [long]$a.tamanho -or -not $a.tamanho)) {
      Copy-Item -LiteralPath $antes -Destination $alvo -Force; $copiados++
      $novos[$a.caminho] = Join-Path $destino (Join-Path 'arquivos' $rel)
    } else { $faltam += [pscustomobject]@{ caminho = $a.caminho; alvo = $alvo; rel = $rel; nome = $a.nome } }
  }
  for ($i = 0; $i -lt $faltam.Count; $i += 50) {
    $lote = @($faltam[$i..([Math]::Min($i + 49, $faltam.Count - 1))])
    $u = PedirJson @{ acao = 'urls'; caminhos = @($lote | ForEach-Object { $_.caminho }) }
    $mapa = @{}; foreach ($x in $u.urls) { if ($x.caminho) { $mapa[$x.caminho] = $x.url } }
    foreach ($f in $lote) {
      try {
        if (-not $mapa[$f.caminho]) { throw 'sem endereço' }
        Invoke-WebRequest -UseBasicParsing -Uri $mapa[$f.caminho] -OutFile $f.alvo -TimeoutSec 600 | Out-Null
        $baixados++; $novos[$f.caminho] = Join-Path $destino (Join-Path 'arquivos' $f.rel)
      } catch { $falhas += $f.nome }
    }
  }

  $leia = @"
Backup do Fiscaliza feito em $(Get-Date -Format 'dd/MM/yyyy') às $(Get-Date -Format 'HH:mm').

dados\      tabelas do app (agenda, retornos, informes, normas, colinhas...), em JSON, 1000 linhas por arquivo.
arquivos\   os arquivos guardados nas abas Arquivos e Legislação, com o nome e a pasta que têm no app.

Ficam de fora o que é particular de cada pessoa: recibos da Folha, dados pessoais, Meus documentos do RH,
mensagens, post-its pessoais e alertas do Diário Oficial.
"@
  [IO.File]::WriteAllText((Join-Path $parcial 'LEIA-ME.txt'), $leia, (New-Object System.Text.UTF8Encoding($true)))
  Rename-Item -LiteralPath $parcial -NewName (Split-Path -Leaf $destino)

  $estado.ultimo = $agoraDt.ToString('o'); $estado.arquivos = $novos; $estado.falhouEm = ''; SalvarEstado
  $detalhe = "$linhas registro(s), $($arquivos.Count) arquivo(s) ($baixados baixado(s), $copiados copiado(s) do backup anterior)"
  if ($falhas.Count) { $detalhe += "; não baixou: " + (($falhas | Select-Object -First 5) -join ', ') }
  Registrar "Backup salvo: $detalhe"
  Fim $(if ($falhas.Count) { 'erro' } else { 'ok' }) $destino $detalhe
  if ($falhas.Count) { $aviso = @('Backup do Fiscaliza salvo, com falhas', "Salvo em $destino. $($falhas.Count) arquivo(s) não baixaram; o próximo backup tenta de novo.") }
  else { $aviso = @('Backup do Fiscaliza salvo', "Salvo em $destino") }
} catch {
  $m = $_.Exception.Message
  Registrar "Erro: $m"
  if ($m -like 'DESLIGADO:*') {
    if (-not $estado.desligadoAvisado) { $estado.desligadoAvisado = $true; SalvarEstado; $aviso = @('Backup do Fiscaliza desligado', $m.Substring(11)) }
  } else {
    # Não marca como feito: tenta de novo na próxima volta (15 minutos), até dar certo.
    # O aviso e o registro em Configurações saem só na primeira falha de cada horário.
    $chaveFalha = if ($ultimoHorario) { $ultimoHorario.ToString('o') } else { 'agora' }
    if ($Agora -or $estado.falhouEm -ne $chaveFalha) {
      $estado.falhouEm = $chaveFalha; try { SalvarEstado } catch {}
      Fim 'erro' $destino $m
      $aviso = @('Backup do Fiscaliza não foi feito', ($m + ' O app tenta de novo a cada 15 minutos.'))
    }
    if ($destino -and (Test-Path -LiteralPath ($destino + ' (em andamento)'))) { try { Remove-Item -Recurse -Force -LiteralPath ($destino + ' (em andamento)') } catch {} }
  }
} finally { $trava.ReleaseMutex() }
# O aviso no canto da tela fica fora do backup: se o Windows não mostrar, o backup continua valendo.
if ($aviso) { try { Avisar $aviso[0] $aviso[1] } catch { Registrar ('Aviso não mostrado: ' + $aviso[1]) } }
