# Fase 0: verificar con tu cuenta real de Bitso, solo lectura

Cambio de plan (18 dic 2026): Alexis decidió no usar el sandbox, porque pide contactar a soporte
de Bitso ("no quiero contactar formalmente ni a soporte de bitso ni a un dev"). La fase 0 se hace
con su cuenta real y **una sola llave de solo lectura** (Ver saldos y Ver información de la
cuenta). Esta fase contesta lo que la documentación no dice:

1. Qué lecturas acepta una llave de solo lectura (saldo, cuenta, trades, órdenes, ledger,
   depósitos, retiros) y cuáles rechaza con `0202`.
2. Qué responde Bitso a cada permiso, para que el asistente se niegue a arrancar con una llave que
   pueda hacer más de lo que debe.

Todo corre en tu computadora. La llave no se manda por el chat ni se guarda en ningún archivo: el
script la pide en la terminal sin mostrarla y la olvida al terminar. Los resultados solo traen
método, ruta, estado HTTP y código de error; nunca saldos ni datos de tu cuenta.

**Solo Alexis corre esto contra su cuenta real.** Un agente no lo corre nunca (`AGENTS.md`,
regla 7).

## Qué hay en esta carpeta

| Archivo | Qué es |
|---|---|
| `correr-fase-0.sh` | Pide la llave de lectura, corre las dos pruebas y guarda los resultados en `resultados/`. |
| `scripts/detectar-permisos.mjs` | Qué responde Bitso a cada permiso. Solo lecturas GET, en cualquier modo. |
| `scripts/probar-permisos.mjs` | Qué lecturas de historial acepta la llave (solo GET). |
| `scripts/solo-lectura.mjs` | Los candados del modo producción, compartidos por los dos scripts. |
| `scripts/probar-cotizaciones.mjs` | Cotizaciones de conversión (API v4). **Solo para stage y nadie lo corre por ahora:** la prueba pasó a la fase 3 (3.11). |

## El modo producción solo lectura

`detectar-permisos.mjs` y `probar-permisos.mjs` aceptan `api.bitso.com` únicamente si se corren
con `--produccion-solo-lectura`. Con ese modo:

- Solo existen llamadas GET (en cualquier modo, no solo en este). El script se niega a mandar
  cualquier otro método, un GET con cuerpo o una ruta que no sea de la API, y no sigue
  redirecciones.
- Antes de empezar avisa que va a usar tu cuenta real y que la llave debe tener solo Ver saldos
  y Ver información de la cuenta. Solo sigue si escribes `si` en la terminal. Sin terminal para
  preguntar, no corre.
- No acepta otro servidor que no sea `https://api.bitso.com`.
- Guarda solo método, ruta, estado HTTP y código.

`correr-fase-0.sh` lo activa solo cuando eliges la opción 1. Como cada script pregunta por su
cuenta, vas a escribir `si` dos veces.

## Paso 1. Node

Necesitas Node 18 o más nuevo (`node --version`). No hay nada que instalar con npm.

## Paso 2. Una llave de solo lectura

En tu cuenta de Bitso crea **una** llave de API con **solo** estos dos permisos:

| Nombre | Permisos marcados |
|---|---|
| `lectura` | Ver saldos (View balances) y Ver información de la cuenta (View account information) |

No marques órdenes, retiros ni acciones de seguridad. Si puedes, limita la llave a tu IP. Ten el
secreto a la mano: Bitso lo muestra una sola vez.

## Paso 3. Correr la fase

```bash
cd fase-0
bash correr-fase-0.sh
```

El script:

1. Pregunta contra qué cuenta corre. Elige `1` (tu cuenta real, solo lectura).
2. Pide la llave y su secreto. No se ven al pegarlos.
3. Corre `detectar-permisos.mjs` y `probar-permisos.mjs` con esa llave. Cada uno te avisa y te
   pide escribir `si`.

Tarda menos de un minuto. Si un resultado trajera por error la llave o el secreto, el script lo
borra y te avisa.

Si algo falla:

- `0201`, `0207`, `0213` o `0215`: llave o secreto mal pegados, IP no permitida en la llave o
  nonce. Revisa y corre otra vez.
- Si `detectar-permisos.mjs` dice "Una lectura de órdenes o retiros pasó", puede que la llave
  tenga permisos de más. Si solo marcaste Ver saldos y Ver información de la cuenta, es un
  resultado: anótalo y mándalo. Todavía no se sabe qué permiso piden esas lecturas.

El permiso de acciones de seguridad no se prueba: la API no tiene lecturas para él.

## Paso 4. Mandar los resultados

1. Abre los archivos de `resultados/` (`permisos-llave-lectura.txt` y `historial-lectura.txt`) y
   revisa que solo tengan métodos, rutas, estados HTTP y códigos.
2. Mándalos en el chat del proyecto. Son texto y se pueden compartir.
3. Si no vas a usar esa llave para la prueba 1.7, bórrala en Bitso.

Con eso marco tus pruebas de la fase 0 en `PHASES.md` y ajusto el plan a lo que salga.
