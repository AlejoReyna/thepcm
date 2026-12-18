#!/usr/bin/env bash
# Fase 0: corre las tres pruebas del sandbox de Bitso en orden y guarda los resultados.
#
# - Pide cada llave en la terminal sin mostrarla. No se guarda en ningún archivo.
# - Solo corre contra el sandbox o stage de Bitso (los scripts se niegan a otro host).
# - Los resultados quedan en ./resultados y no traen llaves, secretos, saldos ni montos.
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

echo "¿En qué servidor de pruebas creaste la cuenta?"
echo "  1) sandbox  (api-sandbox.bitso.com)"
echo "  2) stage    (stage.bitso.com)"
printf "Escribe 1 o 2: "
read -r OPCION
case "$OPCION" in
  1) BASE="https://api-sandbox.bitso.com" ;;
  2) BASE="https://stage.bitso.com" ;;
  *) BASE="${BITSO_BASE_URL_PRUEBA:-}" ;;
esac
if [ -z "$BASE" ]; then
  echo "Opción no válida."
  exit 1
fi
export BITSO_BASE_URL="$BASE"
echo "Servidor: $BASE"
echo "$BASE" > "$OUT/servidor.txt"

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
  printf "Pega la API key (no se verá; Enter vacío para saltar esta llave): "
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

# Prueba 1 y 2: una llave por permiso. Las de saldos, cuenta y órdenes también corren
# la prueba de historial.
for par in \
  "saldos|solo Ver saldos" \
  "cuenta|solo Ver información de la cuenta" \
  "ordenes|solo Hacer órdenes" \
  "retiros|solo Hacer retiros" \
  "seguridad|solo Acciones de seguridad"; do
  etiqueta="${par%%|*}"; permisos="${par#*|}"
  if pedir_llave "$etiqueta" "$permisos"; then
    export BITSO_ETIQUETA="$etiqueta"
    echo "  Detectando permisos..."
    correr "$OUT/permisos-llave-$etiqueta.txt" "$SCRIPTS/detectar-permisos.mjs"
    case "$etiqueta" in
      saldos|cuenta|ordenes)
        echo "  Probando lecturas de historial..."
        correr "$OUT/historial-$etiqueta.txt" "$SCRIPTS/probar-permisos.mjs"
        ;;
    esac
    if [ "$etiqueta" = "ordenes" ]; then
      echo "  Probando cotizaciones sin convertir (tarda unos 35 segundos)..."
      correr "$OUT/cotizaciones-sin-convertir.txt" "$SCRIPTS/probar-cotizaciones.mjs"
      echo
      echo "  Siguiente: una conversión de 10 pesos de prueba a BTC en el sandbox."
      echo "  Es dinero de prueba, pero sí convierte. Sirve para ver estados y la doble ejecución."
      printf "  ¿La hago? Escribe si para hacerla, o Enter para saltarla: "
      read -r SI
      if [ "$SI" = "si" ] || [ "$SI" = "sí" ]; then
        correr "$OUT/cotizaciones-con-conversion.txt" "$SCRIPTS/probar-cotizaciones.mjs" --ejecutar
      else
        echo "  Saltada."
      fi
    fi
    olvidar_llave
  fi
done

olvidar_llave
echo
echo "Listo. Resultados en: $OUT"
ls -1 "$OUT"
echo
echo "Ábrelos y revisa que solo tengan rutas, estados, códigos y tiempos."
echo "Después mándale esos archivos a Claude y borra las llaves de prueba en el sandbox."
