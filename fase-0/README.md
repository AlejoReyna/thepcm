# Fase 0: verificar en el sandbox de Bitso

Esta fase contesta, con el sandbox de Bitso, lo que la documentación no dice:

1. Qué permiso pide cada lectura (saldo, cuenta, trades, órdenes, ledger, depósitos, retiros).
2. Si se puede saber desde la API qué permisos tiene una llave (para que el asistente se niegue a
   arrancar con una llave que pueda retirar).
3. Cómo se portan las cotizaciones de conversión: cuánto duran, qué pasa al ejecutar una
   caducada, si pedir una nueva anula la anterior y qué pasa si ejecutas dos veces la misma.

Todo corre en tu computadora. Las llaves no se mandan por el chat ni se guardan en ningún
archivo: el script las pide en la terminal sin mostrarlas y las olvida al terminar cada una.
Los resultados solo traen rutas, estados HTTP, códigos de error y tiempos.

## Qué hay en esta carpeta

| Archivo | Qué es |
|---|---|
| `correr-fase-0.sh` | Corre todo en orden y guarda los resultados en `resultados/`. |
| `scripts/detectar-permisos.mjs` | Qué responde Bitso a cada permiso (solo lecturas). |
| `scripts/probar-permisos.mjs` | Qué lecturas de historial acepta cada llave (solo GET). |
| `scripts/probar-cotizaciones.mjs` | Cómo se portan las cotizaciones de conversión v4. |

Los tres scripts son copias sin cambios de los de `bitso-pruebas/`. Cada uno se niega a correr
contra cualquier servidor que no sea de pruebas.

## Paso 1. Node

Necesitas Node 18 o más nuevo (`node --version`). No hay nada que instalar con npm.

## Paso 2. Cuenta en el sandbox

1. Crea una cuenta en el entorno de pruebas de Bitso. Hay dos y una cuenta de uno no sirve en el
   otro: **sandbox** (`sandbox.bitso.com`, API en `api-sandbox.bitso.com`) o **stage**
   (`stage.bitso.com`). Usa el que te deje registrarte y recuerda cuál fue.
2. En pruebas no llegan SMS. La verificación de teléfono se pide por correo al soporte de
   desarrolladores de Bitso.
3. Para la prueba de cotizaciones la cuenta necesita pesos de prueba. Si sale el código `0379`
   (saldo insuficiente), pídele saldo de prueba al mismo soporte.

## Paso 3. Cinco llaves, un permiso cada una

En la cuenta del sandbox crea estas llaves. Un permiso por llave deja ver directo qué abre cada
permiso.

| Nombre | Único permiso marcado |
|---|---|
| `saldos` | Ver saldos (View balances) |
| `cuenta` | Ver información de la cuenta (View account information) |
| `ordenes` | Hacer órdenes (Place orders) |
| `retiros` | Hacer retiros (Make withdrawals) |
| `seguridad` | Acciones de seguridad (Perform security actions) |

Las llaves de retiros y seguridad existen solo para ver cómo las reconoce Bitso; el asistente
nunca usará una así. Con ellas el script solo hace lecturas. Si alguna no te deja crearse, sáltala.

Ten el secreto de cada una a la mano: Bitso lo muestra una sola vez.

## Paso 4. Correr la fase

```bash
cd fase-0
bash correr-fase-0.sh
```

El script:

1. Pregunta si tu cuenta es de sandbox o de stage.
2. Pide cada llave y su secreto, en el orden de la tabla. No se ven al pegarlos. Enter vacío salta
   esa llave.
3. Con cada llave detecta sus permisos. Con `saldos`, `cuenta` y `ordenes` también prueba las
   lecturas de historial.
4. Con `ordenes` prueba las cotizaciones sin convertir nada (unos 35 segundos) y luego te pregunta
   si hace **una conversión de 10 pesos de prueba a BTC**. Es dinero de prueba del sandbox, pero sí
   convierte. Escribe `si` para hacerla o Enter para saltarla. Sin ella no se sabe por qué estados
   pasa una conversión ni qué pasa al ejecutar dos veces la misma.

Tarda un par de minutos. Si un resultado trajera por error la llave o el secreto, el script lo
borra y te avisa.

Si algo falla:

- `0201`, `0207`, `0213` o `0215`: llave o secreto mal pegados, servidor equivocado (sandbox contra
  stage), IP no permitida en la llave o nonce. Revisa y corre otra vez.
- `0206` o `0207` con el nonce en las cotizaciones: corre `export BITSO_NONCE=v1` y vuelve a correr.
- Monto mínimo en la conversión: corre `export BITSO_GASTAR=20` (o un poco más) y repite.

"Acciones de seguridad: sin probar" es normal: la API no tiene lecturas para ese permiso y las
pruebas de escritura quedan fuera de esta fase.

## Paso 5. Mandar los resultados

1. Abre los archivos de `resultados/` y revisa que solo tengan rutas, estados, códigos y tiempos.
2. Mándalos en el chat del proyecto. Son texto y se pueden compartir.
3. Borra las cinco llaves de prueba en el sandbox.

Con eso marco tus pruebas de la fase 0 en `PHASES.md` y ajusto el plan a lo que salga.
