#!/usr/bin/env bash
# Teste de fumaça no emulador Android (roda no Actions, dentro do android-emulator-runner):
# instala o APK, abre, faz o cadastro (sem conta), toca em cada aba e guarda print, árvore
# da tela e logcat.
# Falhas vão para <saída>/falhas.txt; quem decide se o job falha é o teste-relatorio.sh.
#
#   bash scripts/teste-emulador.sh <apk> <pasta de saída>
set -u
APK=$1
OUT=$2
PKG=br.com.xmtt.nutri
mkdir -p "$OUT"
: > "$OUT/falhas.txt"
falha() { echo "$1" | tee -a "$OUT/falhas.txt"; }

if ! adb install -r "$APK"; then
  falha "não instalou o APK"
  exit 0
fi
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null

vivo() { [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]; }

# árvore de acessibilidade da tela atual em $OUT/ui.xml
arvore() {
  for _ in 1 2 3; do
    if adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# centro do elemento cuja descrição (accessibilityLabel) ou texto é exatamente $1
# (ou começa com "$1. ", para opções que trazem uma explicação)
centro() {
  python3 - "$1" "$OUT/ui.xml" <<'PY'
import re, sys, xml.etree.ElementTree as ET
alvo, arq = sys.argv[1], sys.argv[2]
nos = list(ET.parse(arq).iter('node'))
for exato in (True, False):
    for attr in ('content-desc', 'text'):
        for n in nos:
            v = n.get(attr) or ''
            if (v == alvo) if exato else v.startswith(alvo + '. '):
                x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds', '')))
                print((x1 + x2) // 2, (y1 + y2) // 2)
                sys.exit(0)
sys.exit(1)
PY
}

# toca no elemento $1 (lê a tela antes)
tocar() {
  arvore
  local xy
  if ! xy=$(centro "$1"); then
    falha "não achei \"$1\" na tela"
    return 1
  fi
  # shellcheck disable=SC2086
  adb shell input tap $xy
  sleep 1
}

# toca no campo $1 e digita $2 (espaço vira %s no input text)
digitar() {
  tocar "$1" || return 1
  adb shell input text "${2// /%s}"
  adb shell input keyevent 111 # fecha o teclado
  sleep 1
}

print() {
  # grava no aparelho e copia: pelo exec-out o PNG chegava cortado (resto da imagem cinza)
  sleep 2
  adb shell screencap -p /sdcard/print.png && adb pull /sdcard/print.png "$OUT/$1.png" > /dev/null
  arvore && cp "$OUT/ui.xml" "$OUT/$1.xml"
}

erro_na_tela() { [ -f "$OUT/$1.xml" ] && grep -q 'Algo deu errado' "$OUT/$1.xml"; }

# 1. abrir (a primeira abertura cria o banco): boas-vindas
aberto=0
for _ in $(seq 1 30); do
  if arvore && grep -qE '"(Começar|Usar sem conta)"' "$OUT/ui.xml"; then aberto=1; break; fi
  vivo || break
  sleep 3
done
print 01-boas-vindas
if [ $aberto = 0 ]; then
  vivo && falha "o app abriu, mas as boas-vindas não apareceram em 90 s" || falha "o app fechou ao abrir"
fi

# 2. cadastro sem conta (pessoa fictícia)
if [ $aberto = 1 ]; then
  if grep -q '"Usar sem conta"' "$OUT/ui.xml"; then tocar "Usar sem conta"; else tocar "Começar"; fi
  sleep 2
  digitar "Nome" "Pessoa TESTE"
  tocar "Continuar"
  tocar "Masculino"
  digitar "Idade" "28"
  tocar "Continuar"
  digitar "Altura" "178"
  digitar "Peso" "74.5"
  tocar "Continuar"
  tocar "Ativo"
  tocar "Continuar"
  tocar "Ganhar massa"
  print 02-objetivo
  tocar "Continuar"
  tocar "Continuar"
  print 03-metas
  grep -q 'kcal' "$OUT/03-metas.xml" || falha "a tela de metas não mostrou as calorias"
  tocar "Usar estas metas"
  pronto=0
  for _ in $(seq 1 10); do
    if arvore && grep -q '"Diário"' "$OUT/ui.xml"; then pronto=1; break; fi
    vivo || break
    sleep 2
  done
  print 04-diario
  [ $pronto = 1 ] || falha "depois do cadastro o Diário não apareceu"
  if erro_na_tela 04-diario; then falha "o Diário mostrou erro depois do cadastro"; fi
fi

# 3. cada aba
n=5
for par in "Histórico:historico" "Alimentos:alimentos" "Perfil:perfil" "Diário:diario"; do
  aba=${par%%:*}
  nome=$(printf '%02d-%s' $n "${par##*:}")
  n=$((n + 1))
  vivo || break
  arvore
  if ! xy=$(centro "$aba"); then
    falha "não achei a aba $aba na tela"
    continue
  fi
  # shellcheck disable=SC2086
  adb shell input tap $xy
  sleep 6
  if ! vivo; then
    falha "o app fechou ao tocar em $aba"
    print "$nome"
    break
  fi
  print "$nome"
  if erro_na_tela "$nome"; then
    falha "a tela $aba mostrou erro: $(python3 -c 'import sys, xml.etree.ElementTree as ET; print(" | ".join(n.get("text") for n in ET.parse(sys.argv[1]).iter("node") if n.get("text")))' "$OUT/$nome.xml")"
  fi
done

adb logcat -d > "$OUT/logcat.txt" 2>&1
exit 0
