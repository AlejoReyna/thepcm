# Supuestos de la fase 1

Alexis autorizó empezar la fase 1 el 18 dic 2026 con la fase 0 todavía `esperando a Alexis`.
Todo lo que la fase 0 tiene que confirmar quedó como supuesto aquí. Cada uno
tiene un `TODO(verify fase 0)` en el código donde se usa. Cuando lleguen los resultados de
`fase-0/resultados/`, el agente revisa cada fila, corrige el código si hace falta y la marca.

| Id | Supuesto | Dónde se usa | Qué lo confirma | Estado |
|---|---|---|---|---|
| S1 | El entorno de pruebas responde en `https://api-stage.bitso.com` (alternativa permitida: `https://stage.bitso.com`). `https://api-sandbox.bitso.com` responde 301 hacia `api-stage.bitso.com`, por eso ya no se acepta. | `src/config/config.ts` (URL por defecto y hosts permitidos) | Evaluador, 18 dic 2026: `api-stage.bitso.com` y `stage.bitso.com` responden y el host viejo redirige. Falta que Alexis pruebe cuál usa su cuenta de pruebas | parcial: hosts confirmados por el evaluador, cuenta sin confirmar |
| S2 | `GET /api/v3/balance/` solo pide el permiso "Ver saldos". | `src/tools/read/saldo.ts` | `permisos-llave-lectura.txt` | sin confirmar |
| S3 | `GET /api/v3/ticker/` es público y no pide llave. | `src/tools/read/precio.ts` | Evaluador, 18 dic 2026: el ticker de stage responde sin llave. En producción lo verá la prueba 1.7 | confirmado en stage |
| S4 | El entorno de pruebas acepta el nonce de la API v1 (milisegundos, 13 dígitos). Si no, `"nonce": "v2"` en la configuración. | `src/bitso/sign.ts`, `src/config/config.ts` | Cualquier llamada privada que pase en la fase 0 | sin confirmar |
| S5 | Una llave sin el permiso responde `0202` con HTTP 401, y el servidor lo explica como falta de permiso. | `src/bitso/errors.ts` | `permisos-llave-lectura.txt` | sin confirmar |
| S6 | El límite se pasa con HTTP 420 y código `0801`, y el bloqueo dura un minuto. El cliente se detiene 61 segundos y usa como tope el 80% de 300 por minuto (privadas) y 60 por minuto (públicas). | `src/bitso/rate-limit.ts`, `src/bitso/client.ts` | Documentación de Bitso; no se fuerza en el sandbox para no arriesgar un bloqueo de 24 horas | sin confirmar |

Cambio de plan del 18 dic 2026: la fase 0 ya no usa el sandbox; se hace con la cuenta real de
Alexis y una llave de solo lectura. S1 (la cuenta de pruebas) no se confirma en la fase 0, solo
cuando Alexis pruebe stage. S4 y S5 se confirman, en todo caso, contra `api.bitso.com`: no
demuestran cómo se porta stage.

Lo que se dejó para después a propósito:

- Revisar al arrancar qué permisos tiene la llave de lectura (por ejemplo, avisar si trae el
  permiso de retiros). Depende de lo que responda cada permiso en la fase 0.
