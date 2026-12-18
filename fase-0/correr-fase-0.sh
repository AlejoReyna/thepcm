#!/usr/bin/env bash
# Fase 0: corre las pruebas de permisos de Bitso con UNA sola llave de solo lectura y guarda los
# resultados.
#
# - Decisión de Alexis (18 dic 2026): la fase 0 se hace con su cuenta real de Bitso y una llave
#   con solo "Ver saldos" y "Ver información de la cuenta". No usa el sandbox.
# - Pide la llave en la terminal sin mostrarla. No se guarda en ningún archivo.
# - Con la cuenta real, los scripts corren con --produccion-solo-lectura: solo llamadas GET, y
#   cada script te pregunta en la terminal y solo sigue si escribes "si".
# - No pide llaves de órdenes, retiros ni seguridad, y no corre probar-cotizaciones.mjs (esa
#   prueba pasó a la fase 3 y es solo para stage).
# - Los resultados quedan en ./resultados: solo método, ruta, estado HTTP y código. Sin llaves,
#   secretos, saldos ni datos de la cuenta.
#
# Solo lo corre Alexis. Un agente no corre este archivo contra la cuenta real (AGENTS.md, regla 7).
#
# Uso:  bash correr-fase-0.sh

DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS="$DIR/scripts"
OUT="$DIR/resultados"
mkdir -p "$OUT"

if ! command -v node >/dev/null 2>&1; then
  echo "No encontré Node. Instala Node 18 o más nuevo y vuelve a correr esto."
  exit 1
fi
NODE_MAYOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAYOR" -lt 18 ]; then
  echo "Tu Node es $(node --version). Hace falta 18 o más nuevo."
  exit 1
fi

echo "¿Contra qué cuenta corro?"
echo "  1) mi cuenta real de Bitso, solo lectura (api.bitso.com)"
echo "  2) sandbox  (api-sandbox.bitso.com)"
echo "  3) stage    (stage.bitso.com)"
printf "Escribe 1, 2 o 3: "
read -r OPCION
MODO=""
case "$OPCION" in
  1) BASE="https://api.bitso.com"; MODO="--produccion-solo-lectura" ;;
  2) BASE="https://api-sandbox.bitso.com" ;;
  3) BASE="https://stage.bitso.com" ;;
  *) BASE="${BITSO_BASE_URL_PRUEBA:-}" ;;
esac
if [ -z "$BASE" ]; then
  echo "Opción no válida."
  exit 1
fi
export BITSO_BASE_URL="$BASE"
echo "Servidor: $BASE"
echo "$BASE" > "$OUT/servidor.txt"

if [ -n "$MODO" ]; then
  echo
  echo "Vas a usar tu cuenta REAL de Bitso, solo con llamadas GET (no mueve dinero)."
  echo "La llave tiene que tener SOLO \"Ver saldos\" y \"Ver información de la cuenta\"."
  echo "Cada script te va a preguntar otra vez antes de llamar a Bitso."
fi

# Borra un resultado si por error contiene la llave o el secreto.
revisar_fuga() {
  archivo="$1"
  [ -f "$archivo" ] || return 0
  if [ -n "$BITSO_API_KEY" ] && grep -qF -- "$BITSO_API_KEY" "$archivo"; then
    rm -f "$archivo"; echo "  OJO: $archivo traía la llave y lo borré. No lo compartas; avísale a Claude."
    return 0
  fi
  if [ -n "$BITSO_API_SECRET" ] && grep -qF -- "$BITSO_API_SECRET" "$archivo"; then
    rm -f "$archivo"; echo "  OJO: $archivo traía el secreto y lo borré. No lo compartas; avísale a Claude."
  fi
}

pedir_llave() {
  etiqueta="$1"; permisos="$2"
  echo
  echo "== Llave \"$etiqueta\" ($permisos) =="
  printf "Pega la API key (no se verá; Enter vacío para saltar): "
  read -rs BITSO_API_KEY; echo
  if [ -z "$BITSO_API_KEY" ]; then
    echo "  Saltada."
    return 1
  fi
  printf "Pega el API secret (no se verá): "
  read -rs BITSO_API_SECRET; echo
  if [ -z "$BITSO_API_SECRET" ]; then
    echo "  Falta el secreto. Saltada."
    unset BITSO_API_KEY
    return 1
  fi
  export BITSO_API_KEY BITSO_API_SECRET
  return 0
}

olvidar_llave() {
  unset BITSO_API_KEY BITSO_API_SECRET BITSO_ETIQUETA
}

correr() {
  # correr <archivo de salida> <script> [argumentos...]
  salida="$1"; shift
  node "$@" > "$salida" 2>&1
  estado=$?
  revisar_fuga "$salida"
  echo "  -> $(basename "$salida") (terminó con código $estado)"
}

# Pruebas 0.2 y 0.3: una sola llave, la de lectura.
etiqueta="lectura"
if pedir_llave "$etiqueta" "solo Ver saldos y Ver información de la cuenta"; then
  export BITSO_ETIQUETA="$etiqueta"
  echo "  Detectando permisos..."
  correr "$OUT/permisos-llave-$etiqueta.txt" "$SCRIPTS/detectar-permisos.mjs" $MODO
  echo "  Probando lecturas de historial..."
  correr "$OUT/historial-$etiqueta.txt" "$SCRIPTS/probar-permisos.mjs" $MODO
  olvidar_llave
fi

olvidar_llave
echo
echo "Listo. Resultados en: $OUT"
ls -1 "$OUT"
echo
echo "Ábrelos y revisa que solo tengan métodos, rutas, estados HTTP y códigos."
echo "Después mándale esos archivos a Claude. Si no vas a usar esa llave para la prueba 1.7, bórrala en Bitso."
