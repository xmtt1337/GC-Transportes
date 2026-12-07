#!/usr/bin/env bash
# Roda o gradle guardando a saída. Se cair por rede (download do gradle ou de uma dependência),
# tenta mais uma vez. Se falhar de vez, o trecho do erro vira anotação do Actions: o log de um
# job só abre com login no GitHub, a anotação aparece no resumo da execução para qualquer um.
#
#   bash ../scripts/gradle-com-log.sh <argumentos do gradlew>    (rodar dentro de android/)
set -u
LOG=${RUNNER_TEMP:-/tmp}/gradle.log
REDE='Could not (resolve|download|GET|HEAD)|[Tt]imed? ?out|Connection (reset|refused)|java\.net\.|services\.gradle\.org|Received status code 5'

# mensagem de anotação: %, \r e \n precisam de escape
esc() { sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk 'BEGIN { ORS = "%0A" } { print }'; }

for tentativa in 1 2; do
  ./gradlew "$@" 2>&1 | tee "$LOG"
  [ "${PIPESTATUS[0]}" -eq 0 ] && exit 0
  echo "gradle falhou (tentativa $tentativa)"
  grep -qE "$REDE" "$LOG" || break
  sleep 20
done

{
  grep -E -A15 'What went wrong|^e: |error:' "$LOG" | head -80
  echo '--- fim do log ---'
  tail -25 "$LOG"
} | cut -c1-300 > "$LOG.resumo"
echo "::error title=gradle::$(esc < "$LOG.resumo")"
exit 1
