# XM Espelho: deixa C:\Macros igual a pasta automacao/ do GitHub (xmtt1337/GC-Transportes, master).
#
# Pedido de 23/12/2026: na outra maquina (LEANDROXM) e em maquina nova, as ferramentas XM se
# atualizam sozinhas. O que entra no automacao/ aparece la, o que muda atualiza, o que sai do
# repositorio some la tambem, sem ninguem colar comando.
#
# Como funciona (o Agendador de Tarefas roda isto a cada 2 minutos, sem janela):
#   1. Le o commit do master pelo endereco que o proprio git usa (info/refs). Esse nao conta no
#      limite da API do GitHub (60 por hora sem login; o 304 com ETag conta, testado em 23/12).
#   2. So quando o master mudou: pede a arvore de automacao/ (1 chamada da API). Se a pasta nao
#      mudou (commit so do site ou do backend), para ai.
#   3. Baixa so o arquivo cujo hash (o mesmo do git) e diferente do que esta no disco, do
#      raw.githubusercontent.com pelo commit (nao pega copia velha do cache).
#   4. Apaga o que saiu do repositorio, MAS so arquivo que o proprio Espelho colocou (lista em
#      %LOCALAPPDATA%\XM Espelho\estado.json). Arquivo que outra pessoa pos na pasta nunca e
#      apagado, e pasta dentro de um repositorio git (computador de desenvolvimento) nunca e tocada.
#   5. Extensao do Chrome que mudou: anota em C:\Macros\xm-atualizador\extensao\xm-estado.json; a
#      extensao XM - Atualizador le isso e recarrega a extensao no Chrome (e da F5 nas paginas dela).
#      Nunca fecha o Chrome.
#   6. Vigia (alimentacao) mudou e estava rodando: reinicia o vigia.
#   7. Pasta com xm-atalho.json ({ "nome", "alvo" }): cria o atalho na Area de Trabalho uma vez.
#
# Onde cada coisa vai:
#   automacao/alimentacao/...  -> a pasta do kit que ja existe (Desktop\Macro\Macros\alimentacao-shopee
#                                 ou C:\Macros\alimentacao-shopee); sem kit, C:\Macros\alimentacao-shopee
#   automacao/<resto>          -> C:\Macros\<resto>
#   extensao que o Chrome carrega de OUTRA pasta (mesmo nome no manifest) -> essa pasta tambem
#   pastas "testes" e "__pycache__" ficam de fora.
#
# Uso:
#   instalar (uma vez, o bloco do txt faz isto):  espelho.ps1 -Instalar
#   rodar agora, conferindo tudo:                 espelho.ps1 -Completo
#   tirar do agendador (os arquivos ficam):        espelho.ps1 -Desinstalar
#
# So ASCII neste arquivo: o PowerShell 5 le .ps1 sem BOM como ANSI e quebraria acento.

param(
    [switch]$Instalar,
    [switch]$Desinstalar,
    # Confere todos os arquivos mesmo sem commit novo.
    [switch]$Completo,
    [string]$Raiz = 'C:\Macros',
    [string]$Repo = 'xmtt1337/GC-Transportes',
    [string]$Ramo = 'master',
    [string]$Estado = (Join-Path $env:LOCALAPPDATA 'XM Espelho'),
    # Nome da tarefa no Agendador (outro nome so no teste de ponta a ponta).
    [string]$Tarefa = 'XM Espelho',
    # Teste de ponta a ponta num computador que ja tem as ferramentas: tudo fica dentro de $Raiz
    # (kit em $Raiz\alimentacao-shopee, atalhos em $Estado\atalhos), sem copia nas pastas que o
    # Chrome carrega e sem reiniciar o vigia. Vai junto para a tarefa instalada.
    [switch]$Isolado,
    # Para os testes (testes/espelho.test.js): arvore e arquivos de uma pasta, sem GitHub,
    # sem Chrome, sem vigia e sem Area de Trabalho de verdade.
    [string]$TesteArvore,
    [string]$TesteFonte,
    [string]$TesteKit,
    [string]$TesteChrome,   # pastas separadas por |
    [string]$TesteAtalhos,
    # Com -TesteArvore: baixa por HTTP deste endereco (servidor do teste no lugar do
    # raw.githubusercontent.com e da API), em vez de copiar de -TesteFonte.
    [string]$TesteRaw,
    # Para os testes: mostra o programa e a linha de comando que -Instalar poe na tarefa, e sai.
    [switch]$TesteMostrarTarefa,
    # Rodada agendada rodando ha mais que isso esta presa: a proxima encerra (teste usa 0).
    [int]$MinutosPreso = 10
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$Testando = [bool]$TesteArvore
$Cab = @{ 'User-Agent' = 'xm-espelho' }
# Cuidado: o PowerShell nao diferencia maiuscula de minuscula no nome da variavel. Um $pasta
# dentro de funcao cobre este $Pasta (foi o que quebrou o download na primeira instalacao real).
$Pasta = 'automacao'
$BaseRaw = 'https://raw.githubusercontent.com'
$BaseApi = 'https://api.github.com'
if ($Testando -and $TesteRaw) { $BaseRaw = $TesteRaw.TrimEnd('/'); $BaseApi = $TesteRaw.TrimEnd('/') + '/api' }
# Tantos arquivos seguidos sem conseguir baixar: para a rodada (o resto fica para a proxima),
# em vez de insistir arquivo por arquivo e gastar o limite da API.
$MaxFalhasSeguidas = 5
$script:FalhasSeguidas = 0
# Sem commit novo, confere os arquivos do disco de hora em hora (alguem apagou um arquivo,
# o Chrome passou a carregar a extensao de outra pasta...).
$MinutosEntreCompletos = 60
$NomeTarefa = $Tarefa
$NomeAtualizador = 'XM - Atualizador'

if (-not (Test-Path $Estado)) { New-Item -ItemType Directory -Force -Path $Estado | Out-Null }
$ArqEstado = Join-Path $Estado 'estado.json'
$ArqLog = Join-Path $Estado 'espelho.log'

# ---------------------------------------------------------------------------- utilidades

function Log([string]$texto) {
    $linha = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $texto
    Write-Host $texto
    try {
        if ((Test-Path $ArqLog) -and (Get-Item $ArqLog).Length -gt 1MB) {
            Move-Item -Force $ArqLog "$ArqLog.1"
        }
        Add-Content -Path $ArqLog -Value $linha -Encoding UTF8
    } catch { }
}

$Utf8 = New-Object System.Text.UTF8Encoding $false

function Gravar-Texto([string]$caminho, [string]$texto) {
    $tmp = "$caminho.gravando"
    [IO.File]::WriteAllText($tmp, $texto, $Utf8)
    Move-Item -Force -LiteralPath $tmp -Destination $caminho
}

# O mesmo hash que o git da a um arquivo: sha1("blob <tamanho>\0" + conteudo).
function Sha-Git([string]$arquivo) {
    $bytes = [IO.File]::ReadAllBytes($arquivo)
    $cabeca = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
    $sha = [Security.Cryptography.SHA1]::Create()
    try {
        [void]$sha.TransformBlock($cabeca, 0, $cabeca.Length, $null, 0)
        [void]$sha.TransformFinalBlock($bytes, 0, $bytes.Length)
        return ([BitConverter]::ToString($sha.Hash) -replace '-', '').ToLower()
    } finally { $sha.Dispose() }
}

function Sha-Texto([string]$texto) {
    $sha = [Security.Cryptography.SHA1]::Create()
    try { return ([BitConverter]::ToString($sha.ComputeHash($Utf8.GetBytes($texto))) -replace '-', '').ToLower() }
    finally { $sha.Dispose() }
}

function Normal([string]$p) {
    if (-not $p) { return '' }
    try { $p = [IO.Path]::GetFullPath($p) } catch { }
    return $p.TrimEnd('\').ToLower()
}

function Dentro([string]$caminho, [string]$raiz) {
    $c = Normal $caminho; $r = Normal $raiz
    return $r -and ($c -eq $r -or $c.StartsWith($r + '\'))
}

$CacheGit = @{}
function Dentro-De-Git([string]$p) {
    $chave = Normal $p
    if ($CacheGit.ContainsKey($chave)) { return $CacheGit[$chave] }
    $r = $false
    $d = $p
    while ($d) {
        if (Test-Path -LiteralPath (Join-Path $d '.git')) { $r = $true; break }
        $pai = Split-Path -Parent $d
        if (-not $pai -or $pai -eq $d) { break }
        $d = $pai
    }
    $CacheGit[$chave] = $r
    return $r
}

# Nome sem acento, espaco ou caixa (o nome do manifest pode chegar com acento trocado).
function Chave([string]$nome) {
    $n = ([string]$nome).Normalize([Text.NormalizationForm]::FormD)
    return (($n -replace '\p{Mn}', '') -replace '[^A-Za-z0-9]', '').ToLower()
}

function Ler-Json([string]$arquivo) {
    try { return [IO.File]::ReadAllText($arquivo, $Utf8) | ConvertFrom-Json } catch { return $null }
}

function Em-Hashtable($obj) {
    $h = @{}
    if ($obj) { foreach ($p in $obj.PSObject.Properties) { $h[$p.Name] = $p.Value } }
    return $h
}

# ---------------------------------------------------------------------------- estado

function Ler-Estado {
    $e = Ler-Json $ArqEstado
    $s = @{
        ref = ''; arvore = ''; pendente = $false; completo_em = ''; espera_ate = ''; kit = ''
        itens = @(); arquivos = @{}; atalhos = @{}; extensoes = @(); primeira_feita = $false
    }
    if ($e) {
        foreach ($k in 'ref', 'arvore', 'completo_em', 'espera_ate', 'kit') { if ($e.$k) { $s[$k] = [string]$e.$k } }
        if ($e.pendente) { $s.pendente = $true }
        if ($e.primeira_feita) { $s.primeira_feita = $true }
        if ($e.itens) { $s.itens = @($e.itens) }
        if ($e.extensoes) { $s.extensoes = @($e.extensoes) }
        $s.arquivos = Em-Hashtable $e.arquivos
        $s.atalhos = Em-Hashtable $e.atalhos
    }
    return $s
}

function Salvar-Estado($s) {
    Gravar-Texto $ArqEstado (ConvertTo-Json -InputObject $s -Depth 6 -Compress)
}

# ---------------------------------------------------------------------------- GitHub

function Pedir-Ref {
    # info/refs do git: a lista de ramos com o commit de cada um. Nao e a API (nao tem o limite).
    $r = Invoke-WebRequest -UseBasicParsing -Headers $Cab -TimeoutSec 30 `
        -Uri "https://github.com/$Repo.git/info/refs?service=git-upload-pack"
    $t = if ($r.Content -is [byte[]]) { [Text.Encoding]::ASCII.GetString($r.Content) } else { [string]$r.Content }
    $m = [regex]::Match($t, "([0-9a-f]{40}) refs/heads/$([regex]::Escape($Ramo))(\s|$)")
    if (-not $m.Success) { throw "o GitHub nao mostrou o ramo $Ramo" }
    return $m.Groups[1].Value
}

# { sha (da pasta automacao), itens: [{ p (caminho dentro de automacao), s (sha do git) }] }
function Pedir-Arvore([string]$ref) {
    try {
        $a = Invoke-RestMethod -Headers $Cab -TimeoutSec 60 `
            -Uri "$BaseApi/repos/$Repo/git/trees/$ref`:$Pasta`?recursive=1"
    } catch {
        $resp = $_.Exception.Response
        if ($resp -and ([int]$resp.StatusCode -eq 403 -or [int]$resp.StatusCode -eq 429)) {
            $reset = $resp.Headers['X-RateLimit-Reset']
            $ate = if ($reset) { [DateTimeOffset]::FromUnixTimeSeconds([int64]$reset).LocalDateTime } else { (Get-Date).AddMinutes(15) }
            $err = New-Object Exception "limite da API do GitHub; tento de novo depois de $($ate.ToString('HH:mm'))"
            $err.Data['espera_ate'] = $ate.ToString('o')
            throw $err
        }
        throw
    }
    if ($a.truncated) { throw 'a arvore veio cortada pelo GitHub' }
    $itens = @($a.tree | Where-Object { $_.type -eq 'blob' -and $_.mode -ne '120000' } |
        ForEach-Object { [pscustomobject]@{ p = [string]$_.path; s = [string]$_.sha } })
    return @{ sha = [string]$a.sha; itens = $itens }
}

function Url-Do-Arquivo([string]$ref, [string]$rel) {
    $caminho = (("$Pasta/$rel" -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
    return "$BaseRaw/$Repo/$ref/$caminho"
}

function Baixar([string]$ref, [string]$rel, [string]$destino) {
    $dirDestino = Split-Path -Parent $destino
    if (-not (Test-Path -LiteralPath $dirDestino)) { New-Item -ItemType Directory -Force -Path $dirDestino | Out-Null }
    $tmp = "$destino.baixando"
    if ($Testando -and -not $TesteRaw) {
        Copy-Item -LiteralPath (Join-Path $TesteFonte ($rel -replace '/', '\')) -Destination $tmp -Force
    } else {
        if ($script:FalhasSeguidas -ge $MaxFalhasSeguidas) {
            $pulado = New-Object Exception 'pulado (o GitHub nao esta entregando arquivos agora)'
            $pulado.Data['pulado'] = $true
            throw $pulado
        }
        $caminho = (("$Pasta/$rel" -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
        # raw pelo commit (nao muda) duas vezes e, se o raw cair, a API (outro servidor).
        $url = Url-Do-Arquivo $ref $rel
        $fontes = @(
            @{ Uri = $url; Cab = $Cab },
            @{ Uri = $url; Cab = $Cab },
            @{ Uri = "$BaseApi/repos/$Repo/contents/$caminho`?ref=$ref"; Cab = $Cab + @{ 'Accept' = 'application/vnd.github.raw' } }
        )
        for ($n = 0; $n -lt $fontes.Count; $n++) {
            try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Headers $fontes[$n].Cab -Uri $fontes[$n].Uri -OutFile $tmp; break }
            catch {
                if ($n -eq $fontes.Count - 1) {
                    $script:FalhasSeguidas++
                    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
                    throw
                }
                Start-Sleep -Seconds $(if ($Testando) { 0 } else { 3 })
            }
        }
        $script:FalhasSeguidas = 0
    }
    Move-Item -Force -LiteralPath $tmp -Destination $destino
}

# ---------------------------------------------------------------------------- onde fica cada coisa

function Achar-Kit($s) {
    if ($Testando) { return $(if ($TesteKit) { $TesteKit } else { Join-Path $Raiz 'alimentacao-shopee' }) }
    if ($Isolado) { return (Join-Path $Raiz 'alimentacao-shopee') }
    if ($s.kit -and (Test-Path -LiteralPath $s.kit)) { return $s.kit }
    $desktops = @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:USERPROFILE 'Desktop')) | Select-Object -Unique
    foreach ($d in $desktops) {
        $k = Join-Path $d 'Macro\Macros\alimentacao-shopee'
        if (Test-Path -LiteralPath (Join-Path $k 'vigia_alimentacao.py')) { return $k }
    }
    return (Join-Path $Raiz 'alimentacao-shopee')
}

function Destino-Principal([string]$rel, [string]$kit) {
    if ($rel.StartsWith('alimentacao/')) { return Join-Path $kit ($rel.Substring(12) -replace '/', '\') }
    return Join-Path $Raiz ($rel -replace '/', '\')
}

# Pastas de extensao "sem compactacao" que o Chrome/Edge deste usuario carrega.
function Pastas-Do-Chrome {
    if ($Testando) { return @(([string]$TesteChrome) -split '\|' | Where-Object { $_ }) }
    if ($Isolado) { return @() }
    $achadas = @()
    foreach ($raizNav in "$env:LOCALAPPDATA\Google\Chrome\User Data", "$env:LOCALAPPDATA\Microsoft\Edge\User Data") {
        if (-not (Test-Path $raizNav)) { continue }
        foreach ($perfil in Get-ChildItem $raizNav -Directory -ErrorAction SilentlyContinue) {
            foreach ($arq in 'Secure Preferences', 'Preferences') {
                $f = Join-Path $perfil.FullName $arq
                if (-not (Test-Path -LiteralPath $f)) { continue }
                $texto = $null
                try { $texto = [IO.File]::ReadAllText($f, $Utf8) } catch { continue }
                foreach ($m in [regex]::Matches($texto, '"path"\s*:\s*"((?:[^"\\]|\\.)*)"')) {
                    $p = $null
                    try { $p = [regex]::Unescape($m.Groups[1].Value) } catch { continue }
                    if ($p -match '^[A-Za-z]:\\' -and (Test-Path -LiteralPath (Join-Path $p 'manifest.json'))) { $achadas += $p }
                }
            }
        }
    }
    return @($achadas | Select-Object -Unique)
}

function Nome-Do-Manifest([string]$pastaExt) {
    $m = Ler-Json (Join-Path $pastaExt 'manifest.json')
    if ($m) { return [string]$m.name } else { return '' }
}

# ---------------------------------------------------------------------------- vigia e atalhos

function Reiniciar-Vigia([string]$kit) {
    if ($Testando -or $Isolado) { return }
    if (Dentro-De-Git $kit) { return }
    $nossos = (Normal (Join-Path $kit 'vigia_alimentacao.py'))
    $procs = @(Get-CimInstance Win32_Process -Filter "Name='pythonw.exe' OR Name='python.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $m = [regex]::Match([string]$_.CommandLine, '"?([^"]*vigia_alimentacao\.py)"?')
            # rodar_vigia.bat chama com caminho relativo (pythonw vigia_alimentacao.py); com caminho
            # inteiro (o "iniciar com o Windows"), so se for o deste kit.
            $m.Success -and ((-not [IO.Path]::IsPathRooted($m.Groups[1].Value.Trim())) -or (Normal $m.Groups[1].Value.Trim()) -eq $nossos)
        })
    if (-not $procs.Count) { Log '  vigia: nao estava rodando, nao abri'; return }
    $bat = Join-Path $kit 'rodar_vigia.bat'
    if (-not (Test-Path -LiteralPath $bat)) { Log "  vigia: sem $bat, nao reiniciei"; return }
    foreach ($p in $procs) { try { Stop-Process -Id $p.ProcessId -Force } catch { } }
    Start-Sleep -Seconds 2
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "`"$bat`"" -WorkingDirectory $kit -WindowStyle Hidden
    Log '  vigia: reiniciado com a versao nova'
}

function Pasta-Dos-Atalhos {
    if ($Testando) { return $TesteAtalhos }
    if ($Isolado) {
        $p = Join-Path $Estado 'atalhos'
        if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType Directory -Force -Path $p | Out-Null }
        return $p
    }
    return [Environment]::GetFolderPath('Desktop')
}

function Criar-Atalho([string]$lnk, [string]$alvo) {
    if ($Testando) {
        # sem COM nos testes: um arquivo de texto com o alvo
        Gravar-Texto $lnk $alvo
        return
    }
    $ws = New-Object -ComObject WScript.Shell
    $a = $ws.CreateShortcut($lnk)
    $a.TargetPath = $alvo
    $a.WorkingDirectory = Split-Path -Parent $alvo
    $a.Save()
}

function Alvo-Do-Atalho([string]$lnk) {
    if ($Testando) { return [IO.File]::ReadAllText($lnk, $Utf8) }
    try { return (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).TargetPath } catch { return '' }
}

# ---------------------------------------------------------------------------- a sincronizacao

function Sincronizar($s, [string]$ref, $itens) {
    $script:FalhasSeguidas = 0
    $kitAntigo = $s.kit
    $kit = Achar-Kit $s
    $s.kit = $kit
    $donos = @($Raiz, $kit)

    $validos = @($itens | Where-Object { $_.p -notmatch '(^|/)(testes|__pycache__)/' })

    # Pastas de extensao no repositorio (as que tem manifest.json) e as copias que o Chrome carrega.
    $dirsExt = @($validos | Where-Object { $_.p -match '(^|/)manifest\.json$' } |
        ForEach-Object { $_.p.Substring(0, $_.p.Length - 'manifest.json'.Length).TrimEnd('/') })
    $doChrome = Pastas-Do-Chrome

    # Destinos de cada arquivo: o principal e as copias extras de extensao.
    $desejados = @{}   # destino -> @{ rel; sha }
    foreach ($i in $validos) { $desejados[(Destino-Principal $i.p $kit)] = @{ rel = $i.p; sha = $i.s } }

    $novos = 0; $mudados = 0; $removidos = 0; $falhas = 0
    $mexidos = New-Object System.Collections.Generic.List[string]    # rel de tudo que mudou
    $alterados = New-Object System.Collections.Generic.List[string]  # rel do que ja existia e mudou

    # Primeiro os principais (o nome da extensao sai do manifest ja atualizado).
    foreach ($dest in @($desejados.Keys)) {
        $d = $desejados[$dest]
        try {
            $existe = Test-Path -LiteralPath $dest
            if (-not $existe -or (Sha-Git $dest) -ne $d.sha) {
                if (Dentro-De-Git (Split-Path -Parent $dest)) { continue }
                Baixar $ref $d.rel $dest
                if ($existe) { $mudados++; $alterados.Add($d.rel) } else { $novos++ }
                $mexidos.Add($d.rel)
            }
            $s.arquivos[$dest] = $d.sha
        } catch { $falhas++; if (-not $_.Exception.Data['pulado']) { Log "  falhou $($d.rel): $($_.Exception.Message)" } }
    }

    # Copias extras: extensao que o Chrome carrega de outra pasta, com o mesmo nome no manifest.
    $extras = @{}   # dir extra -> dir da extensao no repo
    foreach ($dir in $dirsExt) {
        $principal = Destino-Principal $dir $kit
        $nome = Nome-Do-Manifest $principal
        if (-not $nome) { continue }
        foreach ($p in $doChrome) {
            if ((Normal $p) -eq (Normal $principal)) { continue }
            if ((Chave (Nome-Do-Manifest $p)) -ne (Chave $nome)) { continue }
            if (Dentro-De-Git $p) { Log "  (pasta de desenvolvimento, nao mexi: $p)"; continue }
            $extras[$p] = $dir
        }
    }
    foreach ($p in $extras.Keys) {
        $dir = $extras[$p]
        $donos += $p
        foreach ($i in @($validos | Where-Object { $_.p.StartsWith($dir + '/') })) {
            $dest = Join-Path $p ($i.p.Substring($dir.Length + 1) -replace '/', '\')
            $desejados[$dest] = @{ rel = $i.p; sha = $i.s }
            try {
                if (-not (Test-Path -LiteralPath $dest) -or (Sha-Git $dest) -ne $i.s) {
                    Baixar $ref $i.p $dest
                    $mexidos.Add($i.p)
                }
                $s.arquivos[$dest] = $i.s
            } catch { $falhas++; if (-not $_.Exception.Data['pulado']) { Log "  falhou $($i.p) em $p : $($_.Exception.Message)" } }
        }
    }

    if ($script:FalhasSeguidas -ge $MaxFalhasSeguidas) {
        Log "  o GitHub nao entregou $MaxFalhasSeguidas arquivos seguidos: parei, o resto fica para a proxima rodada"
    }

    # O que saiu do repositorio: so arquivo que o Espelho colocou, e so dentro das pastas dele.
    foreach ($dest in @($s.arquivos.Keys)) {
        if ($desejados.ContainsKey($dest)) { continue }
        $dono = $donos | Where-Object { Dentro $dest $_ } | Select-Object -First 1
        # o kit mudou de lugar: o que o Espelho pos no lugar antigo sai de la
        if (-not $dono -and $kitAntigo -and (Dentro $dest $kitAntigo)) { $dono = $kitAntigo }
        if (-not $dono) {
            # fora de qualquer pasta do Espelho (ex.: o Chrome parou de carregar daquela pasta): esquece
            $s.arquivos.Remove($dest); continue
        }
        try {
            if ((Test-Path -LiteralPath $dest) -and -not (Dentro-De-Git (Split-Path -Parent $dest))) {
                Remove-Item -LiteralPath $dest -Force
                $removidos++
                # sobe apagando pasta que ficou vazia, sem nunca apagar a pasta dona
                $topo = $dono
                $pai = Split-Path -Parent $dest
                while ($pai -and (Dentro $pai $topo) -and (Normal $pai) -ne (Normal $topo)) {
                    if (@(Get-ChildItem -LiteralPath $pai -Force -ErrorAction SilentlyContinue).Count) { break }
                    Remove-Item -LiteralPath $pai -Force
                    $pai = Split-Path -Parent $pai
                }
            }
            $s.arquivos.Remove($dest)
        } catch { $falhas++; Log "  falhou ao apagar $dest : $($_.Exception.Message)" }
    }

    # Extensoes: carimbo de cada uma pro XM - Atualizador.
    $conhecidas = @{}
    foreach ($n in @($s.extensoes)) { $conhecidas[[string]$n] = $true }
    $lista = @()
    foreach ($dir in $dirsExt) {
        $principal = Destino-Principal $dir $kit
        $man = Ler-Json (Join-Path $principal 'manifest.json')
        if (-not $man -or -not $man.name) { continue }
        $arqs = @($validos | Where-Object { $_.p.StartsWith($dir + '/') } | Sort-Object p | ForEach-Object { "$($_.p):$($_.s)" })
        $padroes = @()
        foreach ($cs in @($man.content_scripts)) { if ($cs -and $cs.matches) { $padroes += @($cs.matches) } }
        $lista += [ordered]@{
            nome = [string]$man.name
            versao = [string]$man.version
            carimbo = Sha-Texto ($arqs -join "`n")
            matches = @($padroes | Select-Object -Unique)
            pasta = $principal
            nova = [bool]($s.primeira_feita -and -not $conhecidas.ContainsKey($dir))
        }
    }
    $s.extensoes = @($dirsExt)
    $json = ConvertTo-Json -InputObject ([ordered]@{ commit = $ref; extensoes = @($lista) }) -Depth 5
    $pastasAtualizador = @($lista | Where-Object { (Chave $_.nome) -eq (Chave $NomeAtualizador) } | ForEach-Object { $_.pasta })
    foreach ($p in $extras.Keys) { if ((Chave (Nome-Do-Manifest $p)) -eq (Chave $NomeAtualizador)) { $pastasAtualizador += $p } }
    foreach ($p in $pastasAtualizador) {
        $arq = Join-Path $p 'xm-estado.json'
        $atual = if (Test-Path -LiteralPath $arq) { [IO.File]::ReadAllText($arq, $Utf8) } else { '' }
        if ($atual -ne $json -and -not (Dentro-De-Git $p)) { Gravar-Texto $arq $json }
    }

    # Atalhos na Area de Trabalho (pasta com xm-atalho.json).
    $pastaAtalhos = Pasta-Dos-Atalhos
    $querAtalhos = @{}
    foreach ($i in @($validos | Where-Object { $_.p -match '^[^/]+/xm-atalho\.json$' })) {
        $dirRel = $i.p.Split('/')[0]
        $cfg = Ler-Json (Destino-Principal $i.p $kit)
        if (-not $cfg -or -not $cfg.nome -or -not $cfg.alvo) { continue }
        $nomeLnk = (([string]$cfg.nome) -replace '[\\/:*?"<>|]', '') + '.lnk'
        $lnk = Join-Path $pastaAtalhos $nomeLnk
        $alvo = Join-Path (Destino-Principal $dirRel $kit) ([string]$cfg.alvo)
        $querAtalhos[$lnk] = $true
        # So na primeira vez (ou quando o xm-atalho.json muda): atalho que a pessoa apagou nao volta sozinho.
        if ($s.atalhos[$lnk] -ne $i.s) {
            try { Criar-Atalho $lnk $alvo; $s.atalhos[$lnk] = $i.s; Log "  atalho: $nomeLnk" } catch { Log "  falhou o atalho $nomeLnk : $($_.Exception.Message)" }
        }
    }
    foreach ($lnk in @($s.atalhos.Keys)) {
        if ($querAtalhos.ContainsKey($lnk)) { continue }
        # O programa saiu do repositorio: tira o atalho se ele ainda aponta pra pasta do Espelho.
        if ((Test-Path -LiteralPath $lnk) -and (Dentro (Alvo-Do-Atalho $lnk) $Raiz)) { Remove-Item -LiteralPath $lnk -Force }
        $s.atalhos.Remove($lnk)
    }

    # Vigia: reinicia se mudou um arquivo dele que ja estava no kit (nao a extensao). Kit novo
    # (computador novo) nao tem vigia rodando ainda.
    if (@($alterados | Where-Object { $_ -match '^alimentacao/[^/]+\.(py|bat)$' }).Count) { Reiniciar-Vigia $kit }

    $s.primeira_feita = $true
    return @{ novos = $novos; mudados = $mudados; removidos = $removidos; falhas = $falhas }
}

# ---------------------------------------------------------------------------- uma rodada

function Rodar {
    $s = Ler-Estado
    $agora = Get-Date

    if (-not $Completo -and $s.espera_ate) {
        try { if ($agora -lt [datetime]::Parse($s.espera_ate)) { return } } catch { }
    }

    if ($Testando) {
        $t = Ler-Json $TesteArvore
        $ref = [string]$t.ref
        $arvore = @{ sha = [string]$t.sha; itens = @($t.itens) }
    } else {
        try { $ref = Pedir-Ref } catch { Log "sem resposta do GitHub: $($_.Exception.Message)"; return }
        $arvore = $null
    }

    $venceu = $true
    try { $venceu = -not $s.completo_em -or ($agora - [datetime]::Parse($s.completo_em)).TotalMinutes -ge $MinutosEntreCompletos } catch { }
    if ($ref -eq $s.ref -and -not $s.pendente -and -not $Completo -and -not $venceu) { return }

    if (-not $arvore) {
        if ($ref -eq $s.ref -and $s.itens.Count) {
            # mesmo commit: confere o disco com a arvore guardada, sem gastar a API
            $arvore = @{ sha = $s.arvore; itens = $s.itens }
        } else {
            try { $arvore = Pedir-Arvore $ref }
            catch {
                if ($_.Exception.Data['espera_ate']) { $s.espera_ate = $_.Exception.Data['espera_ate']; Salvar-Estado $s }
                Log "nao consegui a lista de arquivos: $($_.Exception.Message)"
                return
            }
            $s.espera_ate = ''
            if ($arvore.sha -eq $s.arvore -and -not $s.pendente -and -not $Completo -and -not $venceu) {
                # commit novo, mas a pasta automacao nao mudou (era o site ou o backend)
                $s.ref = $ref
                Salvar-Estado $s
                return
            }
        }
    }

    $r = Sincronizar $s $ref $arvore.itens
    $s.ref = $ref
    $s.arvore = $arvore.sha
    $s.itens = @($arvore.itens)
    $s.pendente = [bool]$r.falhas
    $s.completo_em = $agora.ToString('o')
    Salvar-Estado $s

    $curto = $ref.Substring(0, [Math]::Min(7, $ref.Length))
    if ($r.novos -or $r.mudados -or $r.removidos -or $r.falhas) {
        Log ("commit {0}: {1} novo(s), {2} alterado(s), {3} removido(s){4}" -f $curto, $r.novos, $r.mudados, $r.removidos, $(if ($r.falhas) { ", $($r.falhas) falha(s) (tento de novo na proxima)" } else { '' }))
    } elseif ($Completo -or $Instalar) {
        Log "commit ${curto}: tudo igual ao GitHub"
    }
}

# ---------------------------------------------------------------------------- instalar

# O Agendador chama direto a copia do Espelho que o proprio Espelho mantem em dia
# ($Raiz\espelho\espelho.ps1). Ate 23/12/2026 chamava um iniciar.ps1 gerado aqui que, se essa copia
# falhasse, baixava o espelho.ps1 do GitHub e rodava da memoria, com a politica de execucao
# desligada: o Avast apagou o iniciar.ps1 como ameaca (IDP.HELU.PSD11, deteccao por
# comportamento). Agora nada e baixado e rodado da memoria, e a politica e RemoteSigned (basta:
# arquivo baixado pelo Invoke-WebRequest nao fica marcado como vindo da internet).
# Preco: um push que quebre o espelho.ps1 para o Espelho naquela maquina, e o conserto precisa
# do bloco de instalacao de novo.
# Na linha de comando so vao parametros que existem desde a primeira versao (-Raiz, -Estado,
# -Tarefa, -Isolado). Nunca tirar nenhum deles: a tarefa ja instalada passaria a falhar.
function Acao-Da-Tarefa([string]$nome) {
    $raizCheia = [IO.Path]::GetFullPath($Raiz).TrimEnd('\')
    $estadoCheio = [IO.Path]::GetFullPath($Estado).TrimEnd('\')
    $principal = Join-Path $raizCheia 'espelho\espelho.ps1'
    $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $argsPs = "-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File `"$principal`" -Raiz `"$raizCheia`" -Estado `"$estadoCheio`" -Tarefa `"$nome`""
    if ($Isolado) { $argsPs += ' -Isolado' }
    # conhost --headless: sem janela nenhuma, nem piscando, nem no Terminal do Windows 11.
    $conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
    if ((Test-Path $conhost) -and [Environment]::OSVersion.Version.Build -ge 18362) {
        return @{ Execute = $conhost; Argument = "--headless `"$ps`" $argsPs" }
    }
    return @{ Execute = $ps; Argument = "-WindowStyle Hidden $argsPs" }
}

function Instalar-Tarefa([string]$nome = $NomeTarefa, [string]$caminho = '\') {
    $principal = Join-Path $Raiz 'espelho\espelho.ps1'
    if (-not (Test-Path -LiteralPath $principal)) {
        throw "nao consegui baixar $principal; a tarefa nao foi instalada, rode o bloco de instalacao de novo"
    }
    $a = Acao-Da-Tarefa $nome
    if ($Testando) {
        # sem Agendador nos testes: o que seria registrado vai para um arquivo
        Gravar-Texto (Join-Path $Estado 'tarefa-teste.txt') "$nome`n$($a.Execute)`n$($a.Argument)"
        Remove-Item -LiteralPath (Join-Path $Estado 'iniciar.ps1') -Force -ErrorAction SilentlyContinue
        return
    }
    $acao = New-ScheduledTaskAction -Execute $a.Execute -Argument $a.Argument
    $usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $gatilhos = @(
        (New-ScheduledTaskTrigger -AtLogOn -User $usuario),
        (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2))
    )
    $config = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
        -MultipleInstances Parallel -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -Hidden
    $quem = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $nome -TaskPath $caminho -Action $acao -Trigger $gatilhos -Settings $config -Principal $quem `
        -Description 'Deixa C:\Macros igual ao automacao/ do GitHub (XM). automacao/espelho/espelho.ps1' -Force | Out-Null
    # o lancador das instalacoes antigas (ver Acao-Da-Tarefa)
    Remove-Item -LiteralPath (Join-Path $Estado 'iniciar.ps1') -Force -ErrorAction SilentlyContinue
}

# Instalacao de antes de 23/12/2026: a tarefa chama o iniciar.ps1 (ver Acao-Da-Tarefa), que roda
# esta copia. Ela troca a tarefa para chamar o espelho.ps1 direto, com o mesmo nome (o teste de
# ponta a ponta usa outro, e o iniciar.ps1 nao passava -Tarefa), e apaga o iniciar.ps1. Se o
# Avast ja apagou o iniciar.ps1, a tarefa nao roda mais nada: so o bloco de instalacao conserta.
function Trocar-Tarefa-Antiga {
    $iniciar = Join-Path $Estado 'iniciar.ps1'
    if ($Testando -or -not (Test-Path -LiteralPath $iniciar)) { return }
    $marcas = @($iniciar.ToLower(), (Normal $iniciar)) | Select-Object -Unique
    try {
        $tarefas = @(Get-ScheduledTask -ErrorAction Stop | Where-Object {
            $args1 = (@($_.Actions | ForEach-Object { [string]$_.Arguments }) -join ' ').ToLower()
            @($marcas | Where-Object { $args1.Contains($_) }).Count
        })
    } catch { Log "nao consegui ler o Agendador para trocar o iniciar.ps1: $($_.Exception.Message)"; return }
    if (-not $tarefas.Count) {
        Remove-Item -LiteralPath $iniciar -Force -ErrorAction SilentlyContinue
        return
    }
    foreach ($t in $tarefas) {
        try {
            Instalar-Tarefa $t.TaskName $t.TaskPath
            Log "tarefa '$($t.TaskName)': agora chama o espelho.ps1 direto, sem o iniciar.ps1"
        } catch { Log "nao consegui trocar a tarefa '$($t.TaskName)': $($_.Exception.Message) (tento de novo na proxima)" }
    }
}

# ---------------------------------------------------------------------------- rodada presa

# Uma rodada do agendador que travou (visto em 23/12/2026: PowerShell parado, sem rede, por 8+
# minutos) seguraria a trava para sempre: o agendador mata o conhost no tempo limite, mas o
# PowerShell filho fica vivo. Toda rodada encerra as rodadas agendadas DESTE Espelho que estao
# rodando ha mais de $MinutosPreso minutos. Nunca mexe em outro PowerShell.
# Rodada agendada = linha de comando com -Estado "<esta pasta de estado>" e -Tarefa "<esta
# tarefa>" (ver Acao-Da-Tarefa) ou, nas instalacoes antigas, com o iniciar.ps1 desta pasta.
function Eh-Rodada-Agendada([string]$cmd) {
    $cmd = $cmd.ToLower()
    $tarefa = "-tarefa `"$($NomeTarefa.ToLower())`""
    # o caminho como foi dado e o normalizado (GetFullPath expande nome curto, como RECEBI~1)
    foreach ($e in (@($Estado.TrimEnd('\').ToLower(), (Normal $Estado)) | Select-Object -Unique)) {
        if ($cmd.Contains("-estado `"$e`"") -and $cmd.Contains($tarefa)) { return $true }
        if ($cmd.Contains("$e\iniciar.ps1")) { return $true }
    }
    return $false
}

function Encerrar-Presos([int]$minutos = $MinutosPreso) {
    $limite = (Get-Date).AddMinutes(-$minutos)
    $presos = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='conhost.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $_.ProcessId -ne $PID -and $_.CreationDate -and $_.CreationDate -le $limite -and (Eh-Rodada-Agendada ([string]$_.CommandLine))
        })
    foreach ($p in $presos) {
        try {
            Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
            Log ("rodada anterior presa desde {0:HH:mm} ({1} {2}): encerrada" -f $p.CreationDate, $p.Name, $p.ProcessId)
        } catch { }
    }
}

# ---------------------------------------------------------------------------- entrada

if ($Desinstalar) {
    Unregister-ScheduledTask -TaskName $NomeTarefa -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Tarefa '$NomeTarefa' removida. Os arquivos em $Raiz ficaram."
    return
}

if ($TesteMostrarTarefa) {
    $a = Acao-Da-Tarefa $NomeTarefa
    Write-Host $a.Execute
    Write-Host $a.Argument
    return
}

# Instalando, qualquer rodada agendada deste Espelho sai, de qualquer idade: a instalacao a
# substitui. Sem isso, uma rodada suspensa pelo Avast (ver LEIA-ME) seguraria a trava e a
# instalacao desistiria calada depois de 2 minutos.
Encerrar-Presos $(if ($Instalar) { 0 } else { $MinutosPreso })

# Uma rodada por vez (o agendador e um -Completo na mao podem coincidir).
$trava = New-Object System.Threading.Mutex($false, $(if ($Testando) { 'Local\XM_Espelho_Teste' } else { 'Local\XM_Espelho_' + (Sha-Texto (Normal $Estado)).Substring(0, 8) }))
$temTrava = $false
try { $temTrava = $trava.WaitOne($(if ($Instalar -or $Completo) { 120000 } else { 0 })) } catch [System.Threading.AbandonedMutexException] { $temTrava = $true }
if (-not $temTrava) {
    if ($Instalar -or $Completo) {
        Log 'outra rodada do Espelho esta rodando ha mais de 2 minutos e nao saiu; nada foi feito. Se o Avast abriu um aviso, responda e rode de novo.'
    }
    return
}
try {
    if ($Instalar) {
        if (-not (Test-Path -LiteralPath $Raiz)) { New-Item -ItemType Directory -Force -Path $Raiz | Out-Null }
        Write-Host "Baixando as ferramentas XM do GitHub para $Raiz ..."
        $Completo = $true
        Rodar
        Instalar-Tarefa
        Log "instalado: a tarefa '$NomeTarefa' roda a cada 2 minutos"
    } else {
        Trocar-Tarefa-Antiga
        Rodar
    }
} catch {
    Log "erro: $($_.Exception.Message)"
} finally {
    if ($temTrava) { $trava.ReleaseMutex() }
    $trava.Dispose()
}
