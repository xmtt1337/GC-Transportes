# Atualiza extensoes XM (automacao/<pasta>/extensao) com a versao mais nova do GitHub.
#
# Feito para colar no PowerShell da outra maquina, a partir dos txt de
# Desktop\XM - Comandos de console\PowerShell:
#   & ([scriptblock]::Create((Invoke-RestMethod 'https://raw.githubusercontent.com/xmtt1337/GC-Transportes/master/automacao/atualizar-extensao.ps1'))) -Extensao xm-agrupamento-loggi
#
# - Pega o commit mais novo do master e baixa TUDO dele (nao o cache do raw, que demora uns minutos).
# - A lista de arquivos vem do proprio GitHub: arquivo novo entra sozinho; testes ficam de fora.
# - Baixa em C:\Macros\<pasta> e TAMBEM na pasta de onde o Chrome/Edge carrega a extensao, se
#   for outra (acha pelo nome no manifest.json, nas Preferences do navegador).
# - Pasta dentro de um repositorio git (computador de desenvolvimento) nunca e tocada.
# - -SoInstaladas: so atualiza as que ja existem nesta maquina (para o "atualizar todas").

param(
    [Parameter(Mandatory = $true)][string[]]$Extensao,
    [string]$Raiz = 'C:\Macros',
    [switch]$SoInstaladas,
    [switch]$SemChrome
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'xmtt1337/GC-Transportes'
$cab = @{ 'User-Agent' = 'xm-atualizador' }

function Pedir($uri) {
    for ($n = 1; $n -le 3; $n++) {
        try { return Invoke-RestMethod -Headers $cab -Uri $uri } catch { if ($n -eq 3) { throw } ; Start-Sleep -Seconds 3 }
    }
}

$commit = (Pedir "https://api.github.com/repos/$repo/commits/master").sha
$arvore = Pedir "https://api.github.com/repos/$repo/git/trees/$commit`?recursive=1"
Write-Host "GitHub: commit $($commit.Substring(0, 7))"

function Baixar($caminho, $destino) {
    $pasta = Split-Path -Parent $destino
    if (-not (Test-Path $pasta)) { New-Item -ItemType Directory -Force -Path $pasta | Out-Null }
    $tmp = "$destino.baixando"
    # raw pelo commit (nao muda) e, se o raw cair, a API do GitHub (outro servidor)
    $fontes = @(
        @{ Uri = "https://raw.githubusercontent.com/$repo/$commit/$caminho"; Cab = $cab },
        @{ Uri = "https://raw.githubusercontent.com/$repo/$commit/$caminho"; Cab = $cab },
        @{ Uri = "https://api.github.com/repos/$repo/contents/$caminho`?ref=$commit"; Cab = $cab + @{ 'Accept' = 'application/vnd.github.raw' } }
    )
    for ($n = 0; $n -lt $fontes.Count; $n++) {
        try { Invoke-WebRequest -UseBasicParsing -Headers $fontes[$n].Cab -Uri $fontes[$n].Uri -OutFile $tmp; break }
        catch { if ($n -eq $fontes.Count - 1) { throw } ; Start-Sleep -Seconds 3 }
    }
    Move-Item -Force $tmp $destino
}

function Versao($pastaExt) {
    try { (Get-Content (Join-Path $pastaExt 'manifest.json') -Raw | ConvertFrom-Json).version } catch { '-' }
}
function NomeDa($pastaExt) {
    try { (Get-Content (Join-Path $pastaExt 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).name } catch { '' }
}
# Nome sem acento/espaco: o raw pode chegar com a acentuacao trocada no PowerShell 5.
function Chave($nome) { ([string]$nome) -replace '[^A-Za-z0-9]', '' }
function DentroDeGit($p) {
    $d = $p
    while ($d) { if (Test-Path (Join-Path $d '.git')) { return $true } ; $d = Split-Path -Parent $d }
    return $false
}

# Pastas de extensao "sem compactacao" que o Chrome/Edge carrega neste computador.
$carregadas = @()
if (-not $SemChrome) {
    foreach ($raizNav in "$env:LOCALAPPDATA\Google\Chrome\User Data", "$env:LOCALAPPDATA\Microsoft\Edge\User Data") {
        if (-not (Test-Path $raizNav)) { continue }
        foreach ($perfil in Get-ChildItem $raizNav -Directory -ErrorAction SilentlyContinue) {
            foreach ($arq in 'Secure Preferences', 'Preferences') {
                $f = Join-Path $perfil.FullName $arq
                if (-not (Test-Path $f)) { continue }
                $texto = Get-Content $f -Raw -ErrorAction SilentlyContinue
                if (-not $texto) { continue }
                foreach ($m in [regex]::Matches($texto, '"path"\s*:\s*"([A-Za-z]:\\\\[^"]+)"')) {
                    $p = $m.Groups[1].Value -replace '\\\\', '\'
                    if (Test-Path (Join-Path $p 'manifest.json')) { $carregadas += $p }
                }
            }
        }
    }
    $carregadas = @($carregadas | Select-Object -Unique)
}

foreach ($ext in $Extensao) {
    $prefixo = "automacao/$ext/"
    $arquivos = @($arvore.tree | Where-Object { $_.type -eq 'blob' -and $_.path.StartsWith($prefixo) -and $_.path -notmatch '/(testes|__pycache__)/' })
    Write-Host ''
    if (-not $arquivos.Count) { Write-Host "$ext : nao existe no GitHub (nome certo?)"; continue }

    $local = Join-Path $Raiz $ext
    $extLocal = Join-Path $local 'extensao'
    $manifesto = Invoke-RestMethod -Headers $cab -Uri "https://raw.githubusercontent.com/$repo/$commit/$($prefixo)extensao/manifest.json"
    if ($manifesto -is [string]) { $manifesto = $manifesto | ConvertFrom-Json }
    $nome = $manifesto.name
    $doChrome = @($carregadas | Where-Object { (Chave (NomeDa $_)) -eq (Chave $nome) -and $_.TrimEnd('\') -ine $extLocal.TrimEnd('\') })
    $dev = @($doChrome | Where-Object { DentroDeGit $_ })
    $doChrome = @($doChrome | Where-Object { -not (DentroDeGit $_) })

    if ($SoInstaladas -and -not (Test-Path $local) -and -not $doChrome.Count) { Write-Host "$nome : nao esta neste computador, pulei."; continue }

    $antes = Versao $extLocal
    foreach ($a in $arquivos) { Baixar $a.path (Join-Path $local ($a.path.Substring($prefixo.Length) -replace '/', '\')) }
    $nome = NomeDa $extLocal   # lido do arquivo em UTF-8, com o acento certo
    Write-Host "$nome : $antes -> $(Versao $extLocal)   ($local)"

    foreach ($p in $doChrome) {
        $antesC = Versao $p
        foreach ($a in @($arquivos | Where-Object { $_.path.StartsWith("$($prefixo)extensao/") })) {
            Baixar $a.path (Join-Path $p ($a.path.Substring("$($prefixo)extensao/".Length) -replace '/', '\'))
        }
        Write-Host "  o Chrome carrega de outra pasta, atualizei ela tambem: $p ($antesC -> $(Versao $p))"
    }
    foreach ($p in $dev) { Write-Host "  (pasta de desenvolvimento, nao mexi: $p)" }
    $todas = @($carregadas | Where-Object { (Chave (NomeDa $_)) -eq (Chave $nome) })
    if (-not $SemChrome -and -not $todas.Count) {
        Write-Host "  O Chrome ainda NAO tem esta extensao: chrome://extensions > Modo do desenvolvedor > Carregar sem compactacao > $extLocal"
    }
}

Write-Host ''
Write-Host 'Falta: chrome://extensions > botao RECARREGAR de cada extensao atualizada, e F5 nas paginas (Arco, SPX, Anjun, DS).'
