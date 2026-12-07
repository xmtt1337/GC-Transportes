#!/usr/bin/env bash
# Resultado do teste no emulador como anotações do Actions (aparecem no resumo da execução):
# cada print vira um aviso com a imagem reduzida em base64 (título "tela NN-nome"),
# as falhas e o erro do logcat viram erros. Sai com 1 se houve falha.
#
#   bash scripts/teste-relatorio.sh <pasta de saída do teste-emulador.sh>
set -u
OUT=$1

# mensagem de anotação: %, \r e \n precisam de escape
esc() { sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk 'BEGIN { ORS = "%0A" } { print }'; }

command -v convert > /dev/null || sudo apt-get install -y -qq imagemagick > /dev/null

for png in "$OUT"/*.png; do
  [ -f "$png" ] || continue
  nome=$(basename "$png" .png)
  for q in 45 32 22; do
    convert "$png" -alpha off -resize 300x -strip -quality $q "$OUT/$nome.jpg"
    b64=$(base64 -w0 "$OUT/$nome.jpg")
    [ ${#b64} -lt 60000 ] && break
  done
  echo "::notice title=tela $nome::$b64"
done

if [ -f "$OUT/logcat.txt" ]; then
  # erro de JS (ReactNativeJS), crash nativo (AndroidRuntime) e exceção fatal do React Native
  grep -E ' E (ReactNativeJS|AndroidRuntime|ReactNative|ReactNativeJNI|unknown:ReactNative)|FATAL EXCEPTION|JavascriptException' "$OUT/logcat.txt" \
    | cut -c1-400 | head -60 > "$OUT/erros.txt"
  if [ -s "$OUT/erros.txt" ]; then
    echo "::error title=logcat::$(esc < "$OUT/erros.txt")"
  fi
fi

if [ -s "$OUT/falhas.txt" ]; then
  echo "::error title=teste no emulador::$(esc < "$OUT/falhas.txt")"
  exit 1
fi
echo "teste no emulador: ok"
