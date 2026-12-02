# Instala o ColadorNeon numa maquina: baixa a extensao e o codigo do GitHub, gera o
# ColadorNeon.exe, cria atalhos e abre a pasta.
#
# O .exe nao fica no repositorio (binario de 24 MB), entao ele e gerado aqui mesmo.
# Se nao tiver Python, instala pelo winget.
#
# Uso (PowerShell):  irm https://raw.githubusercontent.com/xmtt1337/GC-Transportes/master/automacao/instalar_colador.ps1 | iex
#   ou cole este arquivo inteiro no PowerShell.

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$destino = 'C:\XM\ColadorNeon'
$raw     = 'https://raw.githubusercontent.com/xmtt1337/GC-Transportes/master/automacao'
$build   = Join-Path $env:TEMP 'colador_build'

function Baixar($rel, $para) {
    $pasta = Split-Path -Parent $para
    if (-not (Test-Path $pasta)) { New-Item -ItemType Directory -Force $pasta | Out-Null }
    Invoke-WebRequest -UseBasicParsing -Uri "$raw/$rel" -OutFile $para
}

# O "python" do Windows pode ser so o atalho da Microsoft Store, que nao roda nada:
# por isso testa executando, nao so procurando o comando.
function AcharPython {
    $candidatos = @('python', 'py') + (Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName)
    foreach ($c in $candidatos) {
        try { if ((& $c -c "print(1)" 2>$null) -eq '1') { return $c } } catch {}
    }
    return $null
}

Write-Host "`n== ColadorNeon: instalando em $destino ==`n" -ForegroundColor Cyan

# 1) Python
$py = AcharPython
if (-not $py) {
    Write-Host "Python nao encontrado. Instalando pelo winget..." -ForegroundColor Yellow
    winget install -e --id Python.Python.3.12 --scope user --silent --accept-package-agreements --accept-source-agreements
    $py = AcharPython
    if (-not $py) { throw "Nao consegui instalar o Python. Instale em python.org e rode de novo." }
}
Write-Host "Python: $py"

# 2) Codigo do colador
Write-Host "Baixando o codigo..."
if (Test-Path $build) { Remove-Item -Recurse -Force $build }
foreach ($f in 'colador_neon.py', 'ponte_navegador.py', 'colador_neon.spec', 'logo-gc.ico') {
    Baixar $f (Join-Path $build $f)
}

# 3) Gera o .exe
Write-Host "Instalando dependencias (pode levar 1-2 min)..."
& $py -m pip install -q --disable-pip-version-check psycopg2-binary customtkinter pyautogui keyboard pywin32 pillow websockets pyinstaller
if ($LASTEXITCODE -ne 0) { throw "Falhou o pip install." }
Write-Host "Gerando o ColadorNeon.exe..."
Push-Location $build
try {
    & $py -m PyInstaller --noconfirm --log-level WARN colador_neon.spec
    if ($LASTEXITCODE -ne 0) { throw "Falhou o PyInstaller." }
} finally { Pop-Location }

# 4) Copia pro destino (fecha o colador aberto, senao o .exe esta travado)
Get-Process ColadorNeon -ErrorAction SilentlyContinue | Stop-Process -Force
New-Item -ItemType Directory -Force $destino | Out-Null
Copy-Item (Join-Path $build 'dist\ColadorNeon.exe') $destino -Force

Write-Host "Baixando a extensao..."
foreach ($f in 'manifest.json', 'background.js', 'content_script.js', 'interceptador.js', 'popup.html', 'popup.js', 'LEIA-ME.txt') {
    Baixar "extensao-colador/$f" (Join-Path $destino "extensao-colador\$f")
}
Baixar 'LEIA-ME-MACROS.txt' (Join-Path $destino 'LEIA-ME-MACROS.txt')

# 5) Atalhos (area de trabalho e menu Iniciar)
$exe = Join-Path $destino 'ColadorNeon.exe'
$wsh = New-Object -ComObject WScript.Shell
foreach ($lnk in @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ColadorNeon.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'ColadorNeon.lnk'))) {
    $s = $wsh.CreateShortcut($lnk)
    $s.TargetPath = $exe
    $s.WorkingDirectory = $destino
    $s.IconLocation = "$exe,0"
    $s.Save()
}

# 6) Fixar na barra de tarefas. O Windows 11 nao deixa programa nenhum fixar sozinho;
#    o verbo so existe no Windows 10 antigo. Tenta, e se nao der explica o clique.
$fixou = $false
try {
    $item = (New-Object -ComObject Shell.Application).Namespace($destino).ParseName('ColadorNeon.exe')
    $verbo = $item.Verbs() | Where-Object { $_.Name.Replace('&', '') -match 'barra de tarefas|taskbar' -and $_.Name -notmatch 'Desafixar|Unpin' }
    if ($verbo) { $verbo.DoIt(); $fixou = $true }
} catch {}

Remove-Item -Recurse -Force $build -ErrorAction SilentlyContinue

Write-Host "`n== Pronto! ==" -ForegroundColor Green
Write-Host "Pasta: $destino"
if (-not $fixou) {
    Write-Host "Pra fixar na barra: abra o ColadorNeon, clique com o botao direito no icone dele na barra > 'Fixar na barra de tarefas'." -ForegroundColor Yellow
}
Write-Host @"

Falta so:
  1. Chrome > chrome://extensions > ligar 'Modo do desenvolvedor'
  2. 'Carregar sem compactacao' > escolher  $destino\extensao-colador
  3. F5 na aba do SPX
  4. Abrir o ColadorNeon e colar a connection string do Neon (so na 1a vez)
"@

explorer.exe $destino
Start-Process $exe
