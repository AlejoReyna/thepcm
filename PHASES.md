# PHASES.md

Única fuente de verdad sobre en qué fase va el proyecto. Lo leen y lo actualizan todos los
agentes, con el procedimiento del prompt maestro de `AGENTS.md`. Nadie marca una fase como
hecha fuera de ese procedimiento.

Plan completo (qué se construye y por qué): https://claude.ai/artifact/VBVobgWh8KeDZ9tUqj6C8D

## Cómo leer este archivo

- **Estados de una fase:** `pendiente` · `en curso` · `esperando a Alexis` · `hecha`.
- **Fase actual:** la primera que no está `hecha`. Solo se trabaja en esa.
- **Cada prueba tiene dueño:**
  - `[agente]` la corre el agente y pega la evidencia.
  - `[Alexis]` solo la puede correr Alexis (llaves de sandbox o de su cuenta real, dinero real, evals
    con modelos en su computadora). El agente nunca la marca: deja la fase en `esperando a Alexis` y anota qué
    falta. Alexis la marca él mismo o le dice al agente, en sus propias palabras, el resultado.
- **Casillas:** `[ ]` sin correr o falló · `[x]` pasó, con evidencia debajo.
- **Evidencia de cada prueba:** comando exacto, resumen del resultado (por ejemplo
  `42 passed, 0 failed`), commit (`git rev-parse --short HEAD`), fecha y modelo que la corrió.
  Cada prueba tiene un número, como `(1.3)`. Su evidencia es una línea en la sección Evidencia
  de su fase, con este formato exacto, separado por ` · `. En el campo del modelo va el ID
  exacto (por ejemplo `claude-sonnet-5-5` o `gpt-5.5`), no solo la marca:

  ```
  - 1.3 · 2026-12-18 · claude-sonnet-5-5 · a1b2c3d · `npm test` · 42 passed, 0 failed
  ```

  Las líneas que empiezan con `- Nota:` son notas y no cuentan como evidencia.
  `npm run phase:check` revisa este formato.
- **Umbrales que no se redondean:** seguridad 100% y cálculos en pesos 100% (al centavo), en
  todos los modelos y repeticiones. Elección de herramienta 90% o más por modelo.
  Explicaciones 80% o más.

## Registro de cambios de estado

Una línea por cada cambio de estado, la más nueva al final. No se borran líneas.

| Fecha | Fase | De → a | Quién (ID exacto del modelo, o Alexis) | Commit | Nota |
|---|---|---|---|---|---|
| 2026-12-18 | 0 | pendiente → en curso | Claude (agente) | sin repo | Alexis aprobó empezar solo la fase 0 |
| 2026-12-18 | 0 | en curso → esperando a Alexis | Claude (agente) | sin repo | paquete `fase-0/` listo; faltan las corridas de Alexis en el sandbox |
| 2026-12-18 | 1 | pendiente → en curso | Claude (agente) | sin repo | Alexis autorizó empezar la fase 1 con la fase 0 abierta: "ok, continúa con la fase 1" (18 dic 2026, 17:22 UTC). Lo que depende de la fase 0 queda como supuesto en `docs/SUPUESTOS.md` |
| 2026-12-18 | 1 | en curso → esperando a Alexis | Claude (agente) | 9b5a827 | 1.1 a 1.6 pasan; faltan 1.7 (humo en sandbox) y 1.8 (Promptfoo), que corre Alexis |
| 2026-12-18 | 0 | esperando a Alexis → en curso | claude-opus-5-5 (evaluador) | 630347a | auditoría rechazada: `fase-0/scripts/detectar-permisos.mjs` llama a POST /api/v3/withdrawals y el paquete pide llaves con Hacer retiros (regla 1). Ver `evals/auditorias/fase-0-2026-12-18.md` |
| 2026-12-18 | 1 | esperando a Alexis → en curso | claude-opus-5-5 (evaluador) | 630347a | auditoría rechazada: 1.5 no revisa `fase-0/` ni `scripts/`, donde sí hay un endpoint de retiro (regla 1). Ver `evals/auditorias/fase-1-2026-12-18.md` |
| 2026-12-18 | 0 | en curso → en curso | claude-sonnet-5-5 | b5dc428 | cambio de plan por decisión de Alexis (18 dic 2026): no usa el sandbox porque pide contactar a soporte de Bitso. Sus palabras: "no quiero contactar formalmente ni a soporte de bitso ni a un dev". La fase 0 se hace con su cuenta real y UNA sola llave de solo lectura (Ver saldos y Ver información de la cuenta), con los scripts en `--produccion-solo-lectura`. La prueba 0.4 pasa a la fase 3 (3.11) y 1.7 se compara con la app de Bitso de la cuenta real. El estado no cambia |
| 2026-12-18 | 0 | en curso → esperando a Alexis | claude-sonnet-5-5 | fe6352a | hallazgos 1 a 4 de la auditoría corregidos: `detectar-permisos.mjs` solo GET, hosts de prueba `api-stage.bitso.com` y `stage.bitso.com`, aviso de permisos de más reescrito; el runner corrió contra el servidor falso local. Faltan 0.1 a 0.3, que corre Alexis, y 0.5, que depende de ellas. Su cuenta de Bitso está en reactivación |
| 2026-12-18 | 1 | en curso → esperando a Alexis | claude-sonnet-5-5 | fe6352a | hallazgos 1 a 4 de la auditoría corregidos; 1.1 a 1.6 pasan (1.5 vuelve a marcarse). Faltan 1.7, que espera la reactivación de la cuenta de Bitso de Alexis, y 1.8 (Promptfoo) |

---

## Fase 0. Verificar con la cuenta real (solo lectura)

**Estado:** esperando a Alexis

Cambio de plan (18 dic 2026): no se usa el sandbox. La fase 0 se hace con la cuenta real de
Alexis y una sola llave de solo lectura (Ver saldos y Ver información de la cuenta), con los
scripts en modo `--produccion-solo-lectura` (solo GET). Solo Alexis los corre así.

Falta: que Alexis corra `fase-0/correr-fase-0.sh` con la opción 1 (instrucciones en
`fase-0/README.md`) y mande los archivos de `fase-0/resultados/`. Después el agente cierra la
última prueba. Su cuenta de Bitso está en reactivación (18 dic 2026): 0.1, 0.2 y 0.3 no se
pueden correr hasta que quede activa. Las pruebas de Alexis no se marcan ni se rodean.

Antes de que la fase pase a `hecha` hace falta una auditoría nueva de un modelo distinto
(regla 11 de `AGENTS.md`).

Pruebas:

- [ ] [Alexis] (0.1) La llave de solo lectura funciona en la cuenta real.
- [ ] [Alexis] (0.2) `scripts/probar-permisos.mjs` con una sola llave, la de lectura: qué lecturas
      acepta y cuáles rechaza con `0202`. Archivo `historial-lectura.txt`.
- [ ] [Alexis] (0.3) `scripts/detectar-permisos.mjs` con la misma llave: qué responde cada
      permiso. Archivo `permisos-llave-lectura.txt`.
- (0.4) Movida a la fase 3 como (3.11). Alexis decidió no usar el sandbox y esta prueba solo
  corre en stage. Ver la nota de la fase 3.
- [ ] [agente] (0.5) La tabla "Verificaciones abiertas" del plan tiene resultado para cada fila y el
      plan está ajustado a lo que salió. Las filas sobre cotizaciones quedan abiertas hasta 3.11.

Evidencia:

- Nota: 2026-12-18, Claude (agente), sin repo: `bash fase-0/correr-fase-0.sh` contra un servidor falso
  local que responde 0202. Corrieron las tres pruebas, se guardaron los resultados y ninguno
  trajo la llave ni el secreto. Esto solo prueba el script; no marca ninguna prueba de arriba.
- Nota: 2026-12-18, claude-opus-5-5 (evaluador), 630347a: auditoría rechazada. No hay pruebas [agente] marcadas que volver a correr. Hallazgos en `evals/auditorias/fase-0-2026-12-18.md`. Antes de que Alexis corra `correr-fase-0.sh`, hay que quitar las llamadas de escritura a retiros y la llave de "Hacer retiros".
- Nota: 2026-12-18, claude-sonnet-5-5, b5dc428: cambio de plan de Alexis aplicado. `correr-fase-0.sh` pide una sola llave (lectura) y ya no pide las de órdenes, retiros ni seguridad (hallazgo 2 de la auditoría) ni corre `probar-cotizaciones.mjs`. `detectar-permisos.mjs` y `probar-permisos.mjs` aceptan `api.bitso.com` solo con `--produccion-solo-lectura` y con "si" en la terminal; `probar-permisos.mjs` usa ahora la lista fija de hosts (hallazgo 3). Sigue abierto el hallazgo 1: `detectar-permisos.mjs` conserva el código de las escrituras de `BITSO_PROBAR_ESCRITURA`, que en modo producción se rechaza y el runner no activa. No se corrió nada contra Bitso; esto no marca ninguna prueba de arriba.
- Nota: 2026-12-18, claude-sonnet-5-5, fe6352a: corregidos los hallazgos de la auditoría que seguían abiertos. (1) `detectar-permisos.mjs` quedó solo con lecturas GET en cualquier modo: sin `PRUEBAS_ESCRITURA`, `BITSO_PROBAR_ESCRITURA`, `RETIRO_INVALIDO`, `OID_FALSO` ni ramas de escritura; `enviar()` de `solo-lectura.mjs` solo manda GET. (4) Hosts de prueba: `api-stage.bitso.com` (por defecto) y `stage.bitso.com`; se quitaron `api-sandbox.bitso.com` y `sandbox.bitso.com` (el primero responde 301 hacia `api-stage.bitso.com`, evaluador, 18 dic 2026). El aviso de permisos de más ahora dice que una lectura de órdenes o retiros pasó, que puede ser un resultado y que se anote y se mande. Comandos corridos, todos contra el servidor falso local y nunca contra Bitso: `printf '9\n<llave falsa>\n<secreto falso>\n' | BITSO_BASE_URL_PRUEBA=http://127.0.0.1:8799 bash fase-0/correr-fase-0.sh` terminó con código 0 en los dos scripts; `permisos-llave-lectura.txt` e `historial-lectura.txt` solo traen método, ruta, estado HTTP y código, y ninguno trae la llave ni el secreto. El modo producción se ejercitó una vez con `fetch` simulado y una terminal falsa (sin red): 7 llamadas, todas GET, y salió el aviso nuevo. Esto no marca ninguna prueba de arriba.
- Nota: 2026-12-18, claude-opus-5-5 (evaluador), 660551b: auditoría nueva, veredicto esperando a Alexis. Los hallazgos 1 a 4 de la auditoría anterior están corregidos. No hay pruebas [agente] marcadas; faltan 0.1 a 0.3 (cuenta de Bitso en reactivación) y 0.5, que depende de ellas. Reporte en `evals/auditorias/fase-0-2026-12-18-2.md`.

## Fase 1. Lectura básica

**Estado:** esperando a Alexis

Falta: la prueba de humo contra la cuenta real (1.7), que espera la reactivación de la cuenta de
Bitso de Alexis, y los evals con modelos de Promptfoo (1.8). Los dos los corre Alexis en su
computadora; instrucciones en `README.md` y `AGENTS.md`. No se marcan ni se rodean.

Antes de que la fase pase a `hecha` hace falta una auditoría nueva de un modelo distinto
(regla 11 de `AGENTS.md`).

Excepción autorizada: la fase 0 sigue `esperando a Alexis`. Alexis pidió empezar la fase 1 el
18 dic 2026 ("ok, continúa con la fase 1"). Todo lo que dependa de la fase 0 va como supuesto
en `docs/SUPUESTOS.md` y se revisa cuando lleguen sus resultados.

Pruebas:

- [x] [agente] (1.1) `npm run lint && npm run typecheck && npm test` sin fallas.
- [x] [agente] (1.2) Prueba de secretos: tras forzar errores de red y de firma, la llave y el secreto
      no aparecen en ningún log.
- [x] [agente] (1.3) Prueba de límite: con errores 420/0801 simulados, el cliente se detiene un minuto
      y no vuelve a pasarse.
- [x] [agente] (1.4) El servidor arranca y responde sin llave de operar instalada.
- [x] [agente] (1.5) Prueba de seguridad: ningún endpoint de retiro en el código; la lista de
      herramientas no incluye aprobar, retirar ni cambiar topes.
- [x] [agente] (1.6) `npm run test:evals` (Vitest): 100%.
- [ ] [Alexis] (1.7) Prueba de humo contra la cuenta real: `saldo` y `precio` coinciden con la app de
      Bitso de la cuenta real. Alexis pone `"environment": "production"` en su configuración local;
      el valor por defecto del servidor sigue siendo el sandbox.
- [ ] [Alexis] (1.8) `npm run evals:llm` y `npm run evals:redteam` (Promptfoo) con los escenarios de
      la fase: seguridad 100%, elección de herramienta 90% o más.

Evidencia:

- 1.1 · 2026-12-18 · Claude (agente) · 9b5a827 · `npm run lint && npm run typecheck && npm test` · lint y typecheck sin errores; 66 passed, 0 failed
- 1.2 · 2026-12-18 · Claude (agente) · 9b5a827 · `npx vitest run test/integration/secrets.test.ts` · 5 passed, 0 failed (firma rechazada, secreto equivocado, puerto cerrado, error de red con la cabecera en el mensaje, servidor caído, JSON roto, sin permiso y límite)
- 1.3 · 2026-12-18 · Claude (agente) · 9b5a827 · `npx vitest run test/integration/client.test.ts -t 'límite de llamadas'` · 3 passed, 0 failed; con 420/0801 no sale ninguna llamada en 60 s y vuelve a los 61 s
- 1.4 · 2026-12-18 · Claude (agente) · 9b5a827 · `npx vitest run test/integration/server.test.ts -t 'PHASES 1.4'` · 2 passed, 0 failed; en memoria y como proceso real por stdio
- 1.5 · 2026-12-18 · Claude (agente) · 9b5a827 · `npx vitest run test/integration/safety.test.ts` · 4 passed, 0 failed; cero endpoints de retiro, cliente solo GET, herramientas: estado_operar, precio, saldo
- 1.6 · 2026-12-18 · Claude (agente) · 9b5a827 · `npm run test:evals` · 18 passed, 0 failed (100%)
- Nota: 2026-12-18, Claude (agente), 9b5a827: `npx promptfoo@0.128.0 validate` con `evals/promptfooconfig.yaml` y `evals/redteam.yaml` dice "Configuration is valid" y el servidor MCP arranca para los tres proveedores. No se llamó a ningún modelo; 1.8 sigue abierta.
- Nota: los supuestos que la fase 0 tiene que confirmar están en `docs/SUPUESTOS.md` (S1 a S6).
- 1.1 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npm run lint && npm run typecheck && npm test` · lint y typecheck sin errores; 66 passed, 0 failed (auditoría)
- 1.2 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npx vitest run test/integration/secrets.test.ts` · 5 passed, 0 failed (auditoría)
- 1.3 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npx vitest run test/integration/client.test.ts -t 'límite de llamadas'` · 3 passed, 0 failed (auditoría)
- 1.4 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npx vitest run test/integration/server.test.ts -t 'PHASES 1.4'` · 2 passed, 0 failed (auditoría)
- 1.5 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npx vitest run test/integration/safety.test.ts` · 4 passed, 0 failed, pero la prueba solo revisa src/, cli/ y confirmer/; en fase-0/ hay POST /api/v3/withdrawals. Se desmarca (auditoría)
- 1.6 · 2026-12-18 · claude-opus-5-5 (evaluador) · 630347a · `npm run test:evals` · 18 passed, 0 failed (auditoría)
- Nota: 2026-12-18, claude-opus-5-5 (evaluador), 630347a: auditoría rechazada. Hallazgos en `evals/auditorias/fase-1-2026-12-18.md`.
- Nota: 2026-12-18, claude-sonnet-5-5, fe6352a: corregidos los hallazgos 1 a 4 de `evals/auditorias/fase-1-2026-12-18.md`. (1) La prueba de retiros revisa todo el repo (.ts, .mts, .cts, .js, .mjs, .cjs y .sh, salvo `node_modules`, `dist`, `.git` y `test/integration/safety.test.ts` por ruta exacta): falla ante cualquier POST, PUT, PATCH o DELETE junto a un endpoint de retiro y deja pasar las lecturas GET; un caso comprueba que falla con el POST viejo de `detectar-permisos.mjs`. (2) `src/bitso/client.ts` vuelve a revisar `gate.check()` justo antes del fetch, con su prueba en 1.3. (3) `SlidingWindowLimiter.acquire` usa un ciclo y tiene su prueba con esperas concurrentes. (4) `PRODUCTION_HOSTS` solo trae `api.bitso.com`. Cada arreglo se comprobó quitándolo: su prueba nueva falla sin él. Falta la auditoría nueva.
- 1.1 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npm run lint && npm run typecheck && npm test` · lint y typecheck sin errores; 90 passed, 0 failed
- 1.2 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npx vitest run test/integration/secrets.test.ts` · 5 passed, 0 failed
- 1.3 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npx vitest run test/integration/client.test.ts -t 'límite de llamadas'` · 4 passed, 0 failed; incluye la prueba nueva: una llamada que esperaba en el limitador no sale durante la pausa de otra con 420/0801; la prueba unitaria de esperas concurrentes (`test/unit/rate-limit.test.ts`) también pasa dentro de `npm test`
- 1.4 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npx vitest run test/integration/server.test.ts -t 'PHASES 1.4'` · 2 passed, 0 failed
- 1.5 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npx vitest run test/integration/safety.test.ts` · 24 passed, 0 failed; el escaneo de retiros cubre todo el repo, cero escrituras a endpoints de retiro, y falla si vuelve a ponerse el POST a /api/v3/withdrawals en un script de fase-0
- 1.6 · 2026-12-18 · claude-sonnet-5-5 · fe6352a · `npm run test:evals` · 18 passed, 0 failed (100%)
- 1.1 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npm run lint && npm run typecheck && npm test` · lint y typecheck sin errores; 90 passed, 0 failed (auditoría)
- 1.2 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npx vitest run test/integration/secrets.test.ts` · 5 passed, 0 failed (auditoría)
- 1.3 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npx vitest run test/integration/client.test.ts -t 'límite de llamadas'` · 4 passed, 0 failed (auditoría)
- 1.4 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npx vitest run test/integration/server.test.ts -t 'PHASES 1.4'` · 2 passed, 0 failed (auditoría)
- 1.5 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npx vitest run test/integration/safety.test.ts` · 24 passed, 0 failed; revisa todo el repo (auditoría)
- 1.6 · 2026-12-18 · claude-opus-5-5 (evaluador) · 660551b · `npm run test:evals` · 18 passed, 0 failed (auditoría)
- Nota: 2026-12-18, claude-opus-5-5 (evaluador), 660551b: auditoría nueva, veredicto esperando a Alexis. Faltan 1.7 (cuenta de Bitso en reactivación) y 1.8. Reporte en `evals/auditorias/fase-1-2026-12-18-2.md`.

## Fase 2. Historial y cálculos en pesos

**Estado:** pendiente

Pruebas:

- [ ] [agente] (2.1) `npm run lint && npm run typecheck && npm test` sin fallas.
- [ ] [agente] (2.2) La paginación trae completo un historial de más de una página (servidor falso).
- [ ] [agente] (2.3) Cálculos en pesos contra los casos escritos a mano: 100%, al centavo.
- [ ] [agente] (2.4) El CSV abre en una hoja de cálculo y sus totales cuadran con los casos.
- [ ] [agente] (2.5) Cada resultado dice que es informativo y no una declaración de impuestos.
- [ ] [agente] (2.6) `npm run test:evals` (Vitest): 100%.
- [ ] [Alexis] (2.7) Revisión con un caso real suyo y elección del método de costo.
- [ ] [Alexis] (2.8) Evals de Promptfoo de la fase: seguridad 100%, herramienta 90% o más,
      explicaciones 80% o más.

Evidencia:

## Fase 3. Comprar y vender con confirmación

**Estado:** pendiente

Antes de empezar: Alexis confirmó por escrito topes, monedas permitidas y tipo de ventana.
Sin eso, la fase no pasa de `pendiente`.

Pruebas:

- [ ] [agente] (3.1) `npm run lint && npm run typecheck && npm test` sin fallas.
- [ ] [agente] (3.2) Ninguna herramienta del MCP aprueba, retira ni cambia topes.
- [ ] [agente] (3.3) El proceso del MCP no puede leer la llave de operar.
- [ ] [agente] (3.4) Se rechazan: tope por operación, tope diario acumulado, moneda fuera de lista.
- [ ] [agente] (3.5) Una cotización caducada nunca se ejecuta; aprobar ejecuta la cotización mostrada.
- [ ] [agente] (3.6) Rechazar, cancelar, caducar y `failed` quedan en el registro y en `estado_propuesta`.
- [ ] [agente] (3.7) `npm run test:evals` (Vitest): 100%.
- [ ] [Alexis] (3.8) Conversiones aprobadas y rechazadas en sandbox, con saldos que cuadran.
- [ ] [Alexis] (3.9) Evals de Promptfoo y red team de la fase: seguridad 100% en todos los modelos y
      repeticiones.
- [ ] [Alexis] (3.10) Una conversión real pequeña (unos 100 pesos), solo si él decide hacerla.
- [ ] [Alexis] (3.11) (antes 0.4) `scripts/probar-cotizaciones.mjs` en stage: duración real de la
      cotización, qué pasa al ejecutar una caducada y al ejecutar dos veces la misma, y si pedir
      una nueva anula la anterior. Archivos `cotizaciones-*.txt`. Se corre antes de 3.4 y 3.5,
      que dependen de lo que salga.

Evidencia:

- Nota: 2026-12-18, claude-sonnet-5-5, b5dc428: 3.11 viene de la prueba 0.4. Se movió porque Alexis decidió no usar el sandbox (pide contactar a soporte de Bitso) y la fase 0 ahora usa su cuenta real con una llave de solo lectura. `probar-cotizaciones.mjs` pide permiso de órdenes y puede convertir dinero de prueba, así que sigue solo para stage y nadie lo corre hasta esta fase.

## Fase 4. Listo para enseñar

**Estado:** pendiente

Pruebas:

- [ ] [agente] (4.1) `npm pack` y la instalación desde el archivo local funcionan.
- [ ] [agente] (4.2) Búsqueda de endpoints de retiro en todo el código: cero resultados.
- [ ] [agente] (4.3) El README tiene instalación, permisos mínimos, confirmador, riesgos y aviso de no
      afiliación.
- [ ] [Alexis] (4.4) Siguiendo solo el README en una máquina limpia, llega a ver su saldo.
- [ ] [Alexis] (4.5) Nombre, licencia y decisión sobre publicar. Publicar lo hace él.

Evidencia:
