# Reporte: servidores MCP de la comunidad para Bitso

> **Proyecto cerrado el 19 de diciembre de 2026.** Se conserva este análisis como referencia privada. La [auditoría final](AUDITORIA.md) documenta la competencia y los motivos para detener el desarrollo.

Fecha: 2026-12-18. Solo se leyó el código: no se ejecutaron install, build, pruebas ni scripts de los repos, no se instalaron dependencias y no se usaron llaves de API.

Las referencias `archivo:línea` son relativas a cada carpeta clonada dentro de `bitso-mcp/`:

| Carpeta | Repo | Commit analizado |
|---|---|---|
| `frahman5-bitso-mcp/` | github.com/frahman5/bitso-mcp (rama por defecto `feature/bitso-mcp-server`) | `58d3e42` (2025-08-11) |
| `blaze-xyz-bitso-mcp/` | github.com/blaze-xyz/bitso-mcp (`main`) | `d8370de` (2025-09-15) |
| `codespar-mcp-dev-latam/` | github.com/codespar/mcp-dev-latam (`main`). Lo analizado vive en `packages/crypto/bitso/` | `d0a519a` (2026-09-27) |

---

## Paso 1: qué encontré

**Aviso inicial:** la carpeta `bitso-mcp/` estaba **vacía**. No contenía frahman5/bitso-mcp ni blaze-xyz/bitso-mcp, aunque las instrucciones decían que sí. Los cloné con `git clone --depth 1` junto con codespar, porque sin ellos no había nada que analizar.

### theluckystrike/bitso-latam-regulated-markets-mcp: **no hay código disponible**

Dónde busqué:
- `gh api repos/theluckystrike/bitso-latam-regulated-markets-mcp` → 404. `gh api users/theluckystrike` → 404: **la cuenta de GitHub ya no existe**. `git ls-remote` → "Repository not found".
- `gh search repos` con "bitso mcp", "bitso-latam", "regulated-markets-mcp" y "latam regulated markets" → nada del autor. `gh search code "bitso-latam-regulated-markets"` y `"mcpstamp-bitso"` → 0 resultados. También busqué en las cuentas relacionadas (`mcpstamp`, `zovo`, `zovo-one`, `lipmichal`) → no existen o no tienen nada de Bitso.
- npm: `bitso-latam-regulated-markets-mcp`, `@theluckystrike/bitso-latam-regulated-markets-mcp` y `@theluckystrike/mcp-bitso` → 404. El usuario `theluckystrike` sí publica en npm unos 50 paquetes `mcp-*` (facturas, nómina, etc.), pero ninguno de Bitso.
- PyPI: `bitso-latam-regulated-markets-mcp` → 404.
- Archivos: Wayback Machine (sin capturas) y Software Heritage (origen no encontrado).
- Web: la única fuente con contenido es la ficha de Glama, https://glama.ai/mcp/servers/theluckystrike/bitso-latam-regulated-markets-mcp, que reproduce el README. Según esa ficha (**no verificado en código**):
  - 5 herramientas de solo lectura sobre datos públicos: `get_bitso_ticker`, `list_bitso_available_books`, `get_bitso_orderbook`, `get_bitso_recent_trades` y `get_bitso_ohlc_candles`.
  - Sin llave de API. Consulta `api.bitso.com/v3` con el User-Agent `mcpstamp-bitso-latam-regulated-markets/1.0.1` y reintenta ante errores 5xx o de red.
  - Endpoint alojado en un Cloudflare Worker de un subdominio personal (`*.lipmichal.workers.dev/mcp`, Streamable HTTP), además de stdio local en Node 20 o superior.
  - Licencia MIT, mantenimiento "C" y "This server cannot be deployed".
  - El directorio que lo publica (MCPStamp/Zovo) vende auditorías y paquetes de pago.
- Otros candidatos que vi y **no** son ese repo: `mrfentmen/bitso-mcp` (paquete npm `bitso-mcp`, "Crypto prices from Bitso. No key required"). El paquete se creó el 2026-09-21, pero su repo da 404 y no hay relación demostrable con theluckystrike. También `eddocg/bitso-mcp` (datos de mercado, sin licencia). No los cloné porque no son los que se pidieron. Sirven como alternativa si se quiere un MCP de datos públicos.

**Resultado:** no se clonó. Todo lo que este reporte dice de theluckystrike viene de la ficha de Glama y **no de código**.

### codespar: **encontrado y clonado**

- Organización `codespar` en GitHub. El servidor de Bitso es el paquete `packages/crypto/bitso/` del monorepo `codespar/mcp-dev-latam` (MIT), publicado en npm como `@codespar/mcp-bitso` 0.2.2 (publicado el 2026-06-22).
- En el mismo monorepo está la integración de Nubank: `packages/payments/nubank/`. Su propio código la marca como **obsoleta**: "DEPRECATED (2026-09-27): no live endpoint. api.nubank.com.br does not resolve" (`packages/payments/nubank/src/index.ts:4-6`). No se analiza a fondo porque no es de Bitso. Hay que notar que expone herramientas de escritura como `initiate_pix`, `pay_boleto` y `pay_credit_card_bill` (`packages/payments/nubank/src/index.ts:159, 307, 331`).
- En PyPI existe `codespar`, pero es el SDK de Python de su plataforma, no el servidor de Bitso.

### Relación entre frahman5 y blaze-xyz

Son **casi el mismo código**. El historial de frahman5 incluye "Merge pull request #1 from blaze-xyz/feat/production-ready-template", y el último commit de blaze-xyz lo firma el mismo autor (Faiyam Rahman). Las diferencias reales son tres:
- frahman5 apunta por defecto a **stage** (`frahman5-bitso-mcp/src/config.ts:10`) y blaze-xyz a producción (`blaze-xyz-bitso-mcp/src/config.ts:10`).
- Cabeceras de autenticación distintas (ver punto 3).
- frahman5 responde en texto y blaze-xyz en JSON. Además, blaze-xyz tiene un archivo de prueba unitaria y frahman5 ninguno.

---

## Repo 1: blaze-xyz/bitso-mcp

### 1. Herramientas MCP

Todas se registran en `src/tools/bitso-tools.ts` y llaman a `src/client.ts`.

| Herramienta (línea) | Descripción | Parámetros | Endpoint de Bitso |
|---|---|---|---|
| `list_withdrawals` (:46) | Lista retiros con filtros | `currency, limit (1-100), marker, method, origin_id, status, wid` (:9-17) | `GET /api/v3/withdrawals` (`client.ts:120-128`) |
| `get_withdrawal` (:155) | Detalle de un retiro | `wid` (:19-21) | `GET /api/v3/withdrawals/{wid}` (`client.ts:149-156`) |
| `get_withdrawals_by_ids` (:224) | Varios retiros por ID | `wids` separado por comas (:23-25) | `GET /api/v3/withdrawals?wid=…` (:243, `client.ts:120`) |
| `get_withdrawals_by_origin_ids` (:305) | Retiros por `origin_id` | `origin_ids` (:27-29) | `GET /api/v3/withdrawals?origin_id=…` (:324) |
| `list_fundings` (:386) | Lista depósitos | `limit, marker, method, status, fids` (:31-37) | `GET /api/v3/fundings` (`client.ts:188-196`) |
| `get_funding` (:484) | Detalle de un depósito | `fid` (:39-41) | `GET /api/v3/fundings/{fid}` (`client.ts:217-224`) |

Al arrancar también se hace `GET /api/v3/withdrawals?limit=1` como prueba de conexión (`src/index.ts:86-98`, `client.ts:78-101`).

**Defecto de registro (probable):** cada herramienta se registra como `server.tool(nombre, { description, inputSchema: {JSON Schema} }, handler)` (p. ej. `bitso-tools.ts:45-85`). En el SDK instalado (`@modelcontextprotocol/sdk` 1.17.2, `package-lock.json:599-600`), `tool()` solo toma el segundo argumento como esquema de entrada si contiene tipos Zod. Si no, lo trata como *annotations* (`dist/esm/server/mcp.js:494-509` y `isZodRawShape` en :627-634 de esa versión, leído en unpkg). Las consecuencias:
- Las herramientas se publican **sin descripción y sin parámetros**.
- El handler recibe `extra` en lugar de los argumentos (`mcp.js:100-102`).
- Los filtros de las herramientas de lista se ignoran en silencio.
- `get_withdrawal` y `get_funding` fallarían siempre con "Withdrawal ID is required".

No lo verifiqué ejecutándolo.

### 2. ¿Lee o escribe?
**Solo lectura.** Únicamente hay llamadas `client.get(...)` (`client.ts:85, 125, 154, 193, 222`). Ninguna herramienta pone órdenes, convierte ni retira.

### 3. Autenticación
- La llave y el secreto se leen de variables de entorno `BITSO_API_KEY` y `BITSO_API_SECRET`, que también puede cargar `.env` vía `dotenv` (`src/config.ts:1-4, 8-9, 26-27`). Si faltan, la configuración falla (`config.ts:8-9`).
- Firma HMAC-SHA256 de `nonce + método + ruta + cuerpo` con cabecera `Authorization: Bitso key:nonce:firma` (`client.ts:26-38`).
- **Probable defecto de firma:** firma solo la ruta, sin el *query string* (`client.ts:120-121`), y luego envía `params` como query (`client.ts:125-128`). La documentación de Bitso pide firmar la ruta completa con el query, así que las listas con filtros, incluida la prueba de conexión con `limit=1` (`client.ts:82-88`), probablemente reciban error de autenticación. No verificado ejecutando.
- **Revisión de permisos de la llave:** no encontrado.

### 4. Seguridad
- Topes de monto: no aplica (solo lectura) y no encontrado.
- Confirmación humana: no encontrado.
- Registro de operaciones: hay un log de depuración en `mcp-debug.log` en la raíz del proyecto (`src/utils/logging.ts:52-55, 64-73`), no un registro de auditoría.
- Límites de llamadas de Bitso (429, reintentos, *backoff*): no encontrado. Hay caché en memoria de 300 s (`config.ts:13`, `client.ts:55-76`), que reduce las llamadas repetidas.
- **Riesgo: la llave en el log.** Los errores de axios se pasan enteros al logger (`client.ts:135, 168, 203, 236`; `index.ts:74`; `bitso-tools.ts:127` y siguientes). `logging.ts:70` hace `JSON.stringify(data)`, y `AxiosError.toJSON()` incluye `config.headers`. Así, la cabecera `Authorization` (llave de API, nonce y firma; **no** el secreto) puede quedar en `mcp-debug.log` y en stderr (`logging.ts:72`). Inferido del comportamiento de axios 1.x, no verificado ejecutando.
- **Riesgo en modo HTTP:**
  - `/mcp` no tiene autenticación y escucha en todas las interfaces (`index.ts:146-157`, `app.listen(port)` sin host).
  - Tiene `Access-Control-Allow-Origin: *` (`index.ts:135`): cualquier página web abierta en el navegador podría leer retiros y depósitos (CLABE, direcciones en `details`).
  - El ID de sesión es `Math.random()` (`index.ts:120`).
- Secretos en el repo: no encontrados. Solo `.env.example` con marcadores (`.env.example:2-3`), y `.env` y `mcp-debug.log` están en `.gitignore` (`.gitignore:3, 11, 79`).

### 5. Calidad
- TypeScript (ESM), `@modelcontextprotocol/sdk ^1.15.0`, resuelto a 1.17.2 en el lock (`package.json:39`, `package-lock.json:600`).
- Transporte: stdio por defecto o Streamable HTTP con `--transport http` (`index.ts:12-30, 106-179`).
- Pruebas: un solo test unitario de `testConnection` (`tests/unit/client.test.ts:21-26`), y el commit que lo agregó dice "[WIP] Fix MSW mocking". El test le pasa a `Config` un objeto sin `defaultLimit` ni `debug` (`tests/unit/client.test.ts:10-16`). El CI ejecuta `tests/integration` (`.github/workflows/ci.yml:57-58`), pero esa carpeta no existe.
- Licencia MIT, "Copyright (c) 2025 Blaze" (`LICENSE:1-3`).
- Último commit: 2025-09-15. Son 4 commits en total y ninguno en 15 meses: **no parece mantenido**.
- `CLAUDE.md` y `context/` vienen de una plantilla genérica de MCP.

### 6. Cálculos en pesos
No encontrado. Los montos se devuelven tal cual (`bitso-tools.ts:110-121`). No hay valuación en MXN, costo promedio, ganancia o pérdida, comisiones ni MXNB.

---

## Repo 2: frahman5/bitso-mcp

### 1. Herramientas MCP
Son las **mismas 6 herramientas** que blaze-xyz, con los mismos parámetros y endpoints: `list_withdrawals` (`src/tools/bitso-tools.ts:46`), `get_withdrawal` (:150), `get_withdrawals_by_ids` (:219), `get_withdrawals_by_origin_ids` (:297), `list_fundings` (:376) y `get_funding` (:471). Llaman a `GET /api/v3/withdrawals[/{wid}]` y `GET /api/v3/fundings[/{fid}]` en `src/client.ts`, que solo difiere de blaze-xyz en las cabeceras. Respuestas en texto (`bitso-tools.ts:103-117`).

Tiene el mismo patrón `server.tool(nombre, {description, inputSchema}, handler)` y el mismo SDK 1.17.2 (`package-lock.json:599-600`), así que aplica el **mismo defecto de registro** descrito en blaze-xyz.

### 2. ¿Lee o escribe?
**Solo lectura.** No encontré herramientas para poner órdenes, convertir ni retirar.

### 3. Autenticación
- Igual que blaze-xyz: variables de entorno y `dotenv` (`src/config.ts:1-9`).
- **Endpoint por defecto: `https://stage.bitso.com`** (`src/config.ts:10`; `.env.example:5-6`). Sin configurar `BITSO_API_ENDPOINT`, no consulta la cuenta real.
- **Cabeceras de autenticación que no siguen el formato de Bitso:** envía `key`, `signature` y `nonce` como cabeceras separadas (`src/client.ts:35-39`) en lugar de `Authorization: Bitso key:nonce:firma`. Con eso, toda llamada privada debería ser rechazada. Además tiene el mismo problema de firmar sin el query string.
- Revisión de permisos de la llave: no encontrado.

### 4. Seguridad
- Es igual que blaze-xyz: log a `mcp-debug.log` (`src/utils/logging.ts`), errores de axios enteros al log y modo HTTP con CORS `*`, sin autenticación y en todas las interfaces (`src/index.ts:120, 135, 157`).
- Aquí la llave viaja en la cabecera `key` (`client.ts:36`), así que también puede quedar en el log.
- Topes, confirmación, auditoría y manejo de 429: no encontrado.
- Secretos en el repo: no encontrados (`.env.example:2-3`).

### 5. Calidad
- TypeScript, SDK `^1.15.0` (1.17.2 en el lock) y stdio o HTTP (`package.json:39`, `src/index.ts`).
- **No tiene pruebas propias:** `tests/` solo trae *helpers* y *mocks* de la plantilla, que apuntan a `api.example.com` (`tests/mocks/handlers.ts:31-75`). El CI pide `tests/unit` y `tests/integration` (`.github/workflows/ci.yml:34, 58`) y ninguna de las dos existe.
- Licencia MIT, "Copyright (c) 2025 Blaze" (`LICENSE:1-3`).
- Último commit: 2025-08-12, de autor "Claude". Solo existe la rama `feature/bitso-mcp-server`: **abandonado**, y es una versión anterior de blaze-xyz.

### 6. Cálculos en pesos
No encontrado.

---

## Repo 3: codespar (`codespar/mcp-dev-latam`, `packages/crypto/bitso`)

Todas las rutas de esta sección son relativas a `codespar-mcp-dev-latam/packages/crypto/bitso/`.

### 1. Herramientas MCP (20)

Se definen en `src/index.ts:81-302` y se implementan en `:304-407`. Todas pasan por `bitsoRequest()` (`:54-69`), que llama a `BASE_URL + ruta`, con `BASE_URL = https://api.bitso.com/v3` (`:45`).

| Herramienta (def.) | Parámetros | Método y ruta (impl.) | L/E |
|---|---|---|---|
| `get_ticker` (:84) | `book`* | `GET /v3/ticker?book=` (:310) | L (público) |
| `list_orderbook` (:95) | `book`*, `aggregate` | `GET /v3/order_book` (:311-316) | L (público) |
| `create_order` (:107) | `book`*, `side`*, `type`*, `major`, `minor`, `price` | `POST /v3/orders` (:318) | **E: pone órdenes** |
| `get_order` (:123) | `oid`* | `GET /v3/orders/{oid}` (:320) | L |
| `cancel_order` (:134) | `oid`* | `DELETE /v3/orders/{oid}` (:322) | **E: cancela** |
| `list_orders` (:145) | `book`, `status`, `limit`, `marker`, `sort` | `GET /v3/open_orders` (:323-331). **Ojo:** llama a órdenes *abiertas* aunque ofrece filtrar por `completed` y `cancelled` | L |
| `get_balances` (:159) | — | `GET /v3/balance` (:333) | L |
| `list_trades` (:164) | `book`*, `limit`, `marker`, `sort` | `GET /v3/user_trades` (:334-341) | L |
| `list_funding_sources` (:178) | — | `GET /v3/funding_destination` sin `fund_currency` (:343) | L |
| `create_withdrawal` (:183) | `currency`*, `amount`*, `address`, `destination_tag`, `network` | `POST /v3/withdrawals` (:345) | **E: retira fondos** |
| `list_ledger` (:198) | `operation` (trade/fee/funding/withdrawal), `limit`, `marker`, `sort` | `GET /v3/ledger[/trades\|/fees\|/fundings\|/withdrawals]` (:346-354) | L |
| `list_open_orders` (:211) | `book`, `marker`, `sort`, `limit` | `GET /v3/open_orders` (:355-363) | L |
| `lookup_order` (:224) | `origin_ids`* | `GET /v3/orders/{origin_ids}` (:365). Usa los `origin_ids` como si fueran `oid`, lo que probablemente sea un error | L |
| `cancel_all_orders` (:235) | — | `DELETE /v3/orders/all` (:367) | **E: cancela todo** |
| `list_fundings` (:240) | `fids`, `status`, `method`, `limit`, `marker`, `sort` | `GET /v3/fundings[/{fids}]` (:368-378) | L |
| `list_withdrawals` (:255) | `wids`, `status`, `method`, `limit`, `marker`, `sort` | `GET /v3/withdrawals[/{wids}]` (:379-389) | L |
| `get_withdrawal` (:270) | `wid`* | `GET /v3/withdrawals/{wid}` (:391) | L |
| `list_fees` (:281) | — | `GET /v3/fees` (:393) | L |
| `get_account_status` (:286) | — | `GET /v3/account_status` (:395) | L |
| `list_funding_destinations` (:291) | `fund_currency`* | `GET /v3/funding_destination?fund_currency=` (:396-400) | L |

(*) = requerido en el esquema.

### 2. ¿Lee o escribe?
**Lee y escribe.** Marcadas:
- **`create_order`**: pone órdenes de compra o venta, incluidas órdenes de mercado. Manda `args` tal cual como cuerpo (`src/index.ts:318`).
- **`create_withdrawal`**: retira cripto o fiat a cualquier dirección. Manda `args` tal cual (`src/index.ts:345`).
- **`cancel_order`** (:322) y **`cancel_all_orders`** (:367): cancelan órdenes.
- Conversión: no hay una herramienta de "convert" específica (no encontrado), pero `create_order` con `type: market` cumple la misma función.

### 3. Autenticación
- La llave y el secreto se leen de `BITSO_API_KEY` y `BITSO_API_SECRET` (`src/index.ts:43-44`). Si faltan, usan `""` por defecto y no hay validación al arrancar.
- Firma `nonce + MÉTODO + /v3 + ruta con query + cuerpo` con `Authorization: Bitso key:nonce:firma` (`src/index.ts:47-52, 60`). A diferencia de frahman5 y blaze-xyz, aquí el query sí entra en la firma.
- Firma también las llamadas públicas (`get_ticker` y `list_orderbook`), porque todo pasa por `bitsoRequest` (:310, :315).
- `server.json:19-27` declara solo `BITSO_API_KEY` y omite `BITSO_API_SECRET`.
- **Revisión de permisos de la llave:** no encontrado. Nada impide usar una llave con permiso de retiro. `get_account_status` (:395) consulta el KYC de la cuenta, no los permisos de la llave.

### 4. Seguridad
- **Topes:** no encontrado. No hay monto máximo, lista blanca de direcciones ni límite por día.
- **Confirmación humana:** no encontrado. `create_withdrawal` y `create_order` se ejecutan directo (:318, :345).
- **Validación de entrada:** no encontrado. Los parámetros se interpolan en la ruta sin codificar (`/orders/${args?.oid}` :320, `/ticker?book=${args?.book}` :310, :365, :391), lo que permite alterar la ruta y la petición sale firmada igual.
- **Registro de operaciones:** no encontrado. No hay ningún log ni auditoría de órdenes o retiros. El README remite a "CodeSpar Enterprise" de pago para "budget limits, and audit trails" (`README.md:125`), y el mensaje `instructions` del servidor anuncia el plan administrado (`src/index.ts:71-78`).
- **Límites de llamadas de Bitso:** no encontrado. No hay reintentos, *backoff* ni manejo de 429. Los errores se devuelven con el cuerpo de la respuesta (`src/index.ts:64-67`).
- **Llaves en logs:** no encontrado. El servidor no tiene logger y el mensaje de error no incluye cabeceras.
- **Riesgo en modo HTTP** (`--http` o `MCP_HTTP=true`): `/mcp` no tiene autenticación y `app.listen(port)` escucha en todas las interfaces (`src/index.ts:410-431`). Cualquiera en la red podría llamar a `create_withdrawal` con la llave del servidor.
- Secretos en el repo: no encontrados. El README trae marcadores `your-key` y `your-secret` (`README.md:21-22`). El CI busca solo patrones de Stripe y AWS (`.github/workflows/ci.yml:50-60`, en la raíz del monorepo).

### 5. Calidad
- TypeScript, con la API de bajo nivel `Server` (`src/index.ts:33, 76-79`).
- SDK `^1.0.0` en el paquete (`package.json:14-16`), resuelto a 1.29.0 en el lock del monorepo (`package-lock.json:995-996`, raíz).
- `express` se importa (`src/index.ts:411`) pero **no está declarado** en `package.json:14-16`, así que depende de lo que traiga el SDK.
- Versión inconsistente: el código dice 0.2.1 (`src/index.ts:77`) y el paquete 0.2.2 (`package.json:3`).
- Transporte: stdio por defecto y Streamable HTTP opcional (`src/index.ts:409-436`). `server.json:16-18` declara solo stdio.
- Pruebas: 2 tests con `fetch` simulado, que cuentan 20 herramientas y revisan la URL de `get_ticker` (`src/__tests__/index.test.ts:36-49`). **Ninguna prueba cubre `create_order`, `create_withdrawal` ni la firma.** El CI corre `npm test` en el monorepo (`.github/workflows/ci.yml:17-19`, raíz).
- Licencia MIT, "Copyright (c) 2026 CodeSpar" (`LICENSE:1-3`, raíz).
- Último commit en `packages/crypto/bitso`: 2026-09-27. Último *push* al repo: 2026-11-13.
- Mantenido, pero en masa: los commits recientes son cambios de catálogo sobre más de 100 paquetes ("bump remaining 88 hint-carrying servers", "resync Tools tables across all 109 packages"). El último cambio funcional a Bitso fue "expand to 20 tools" (2026-04-24).

### 6. Cálculos en pesos
No encontrado. Las respuestas de Bitso se devuelven crudas con `JSON.stringify` (p. ej. `src/index.ts:333`). `get_balances` trae el saldo por moneda, `mxn` incluida, pero no valúa en MXN. `list_fees` (:393) y `list_ledger` con `operation: fee` (:351) traen las comisiones sin agregarlas. No hay costo promedio, ganancia o pérdida ni manejo de MXNB: MXNB solo se podría consultar como un `book` o una `currency` genérica, sin lógica propia.

---

## Tabla comparativa

| | blaze-xyz | frahman5 | codespar (`@codespar/mcp-bitso`) | theluckystrike (sin código; según Glama) |
|---|---|---|---|---|
| **Saldo en MXN** | No | No | Parcial: saldo crudo por moneda (`/balance`, `src/index.ts:333`), sin valuar en MXN | No (solo datos públicos) |
| **Operaciones (trades)** | No | No | Sí: `list_trades` → `/user_trades` (:334-341) y `list_ledger` trades (:346-354) | No (solo trades públicos) |
| **Depósitos y retiros** | Sí, lectura (`bitso-tools.ts:46-545`), pero probablemente rotos por el registro y la firma | Igual que blaze, más cabeceras inválidas y endpoint stage (`client.ts:35-39`, `config.ts:10`) | Sí, lectura (:368-391) y **creación de retiros** (:345) | No |
| **Comisiones** | No | No | Parcial: tabla de comisiones `/fees` (:393) y ledger de fees (:351), sin sumar | Según Glama, `available_books` incluye comisiones |
| **Ganancia o pérdida en pesos** | No | No | No | No |
| **Resumen para declaración** | No | No | No | No |
| **MXNB** | No | No | No (sin lógica; solo como moneda o libro genérico) | No mencionado |
| **Datos públicos de mercado** | No | No | Sí: ticker y order book (:310-316) | Sí (5 herramientas, según Glama) |
| **Escritura o trading** | No | No | **Sí: órdenes, cancelaciones y retiros** (:318, :322, :345, :367) | No (según Glama, *read-only*) |
| **Revisión de permisos de la llave** | No | No | No | No aplica (sin llave) |
| **Topes o confirmación** | No (no aplica, solo lectura) | No | **No**, pese a tener escritura | No aplica |
| **Pruebas** | 1 test unitario WIP; CI apunta a una carpeta inexistente | Ninguna propia | 2 tests (conteo y URL del ticker), nada de escritura | Desconocido |
| **Licencia** | MIT | MIT | MIT | MIT (según Glama) |
| **Mantenimiento** | Inactivo desde 2025-09-15 | Abandonado (2025-08-12, rama feature) | Activo en el monorepo (2026-09/11), cambios masivos | Repo y cuenta eliminados; Glama: mantenimiento C |

---

## Huecos que ninguno cubre

1. **Valuación del portafolio en MXN.** Ninguno cruza los saldos con los precios para dar el total en pesos. codespar tiene las dos piezas por separado (`/balance` y `/ticker`), pero no las une.
2. **Costo promedio, ganancia o pérdida en pesos.** Ninguno reconstruye el costo de adquisición a partir de trades, fondeos y comisiones.
3. **Resumen para la declaración anual (SAT).** Ninguno agrupa por ejercicio fiscal ni separa ganancias y pérdidas por enajenación, y ninguno exporta en un formato útil para el contador.
4. **Comisiones totales.** Solo codespar trae comisiones crudas. Nadie las suma por periodo o por libro, ni las convierte a MXN.
5. **MXNB.** No tiene tratamiento propio en ningún repo: ni saldos, ni libros, ni conversión 1:1 con MXN.
6. **Revisión de permisos de la llave.** Ninguno verifica al arrancar que la llave sea de solo lectura ni se niega a operar con permisos de trading o retiro.
7. **Controles para escritura.** El único con escritura (codespar) no tiene topes, confirmación humana, lista blanca de direcciones, modo de solo lectura ni registro de auditoría.
8. **Límites de llamadas de Bitso.** Nadie maneja 429 ni pagina automáticamente. Solo blaze y frahman5 tienen caché.
9. **Paginación completa del historial.** Todos exponen `marker` y `limit` (máx. 100), pero ninguno recorre el historial entero, que hace falta para calcular costos y declaraciones.
10. **Modo HTTP seguro.** Ningún repo autentica `/mcp` ni lo limita a `127.0.0.1`. blaze y frahman5 además abren CORS a `*`.
11. **Servidor de datos públicos verificable.** El único dedicado a datos públicos (theluckystrike) ya no tiene código disponible, solo un endpoint alojado por un tercero.
