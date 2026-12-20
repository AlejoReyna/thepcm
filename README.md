# mcp-cripto-mx (nombre provisional)

Servidor MCP que deja a un asistente de IA leer tu cuenta de Bitso: saldos y precios.
Corre en tu computadora y usa una llave de **solo lectura** guardada en el llavero del sistema.

> **No está afiliado a Bitso.** Es un proyecto independiente que usa la API pública de Bitso.
> Bitso es una marca de su dueño.

**Estado:** borrador de la fase 1, solo para pruebas en el sandbox de Bitso. No hay paquete
publicado ni licencia elegida todavía.

## Qué puede y qué no puede hacer

- Puede: ver tus saldos (`saldo`), ver el precio de un libro como `btc_mxn` (`precio`) y decir
  si operar está encendido (`estado_operar`, en esta versión siempre apagado).
- No puede: comprar, vender, retirar, enviar dinero ni cambiar nada en tu cuenta. El código no
  tiene ninguna llamada de retiro, y las pruebas fallan si alguien agrega una.

## Instalar (desde el código)

Necesitas Node 20 o más nuevo.

```bash
npm install
npm run build
```

## Crear la llave de lectura

En el sandbox de Bitso, crea una llave de API con **un solo permiso: Ver saldos**. No le des
permisos de órdenes ni de retiros. Nunca pegues la llave en un chat ni en un archivo.

## Guardar la llave

```bash
node dist/cli/index.js configurar
```

Te pide la llave y el secreto sin mostrarlos en pantalla y los guarda en el llavero del sistema
(Llavero en Mac, Credential Manager en Windows, libsecret en Linux). Para borrarlos:

```bash
node dist/cli/index.js configurar --quitar
```

## Configuración

Por defecto usa el entorno de pruebas (`https://api-stage.bitso.com`). Si tu cuenta de pruebas está
en el otro host de stage, crea `~/.config/mcp-cripto-mx/config.json`:

```json
{ "environment": "sandbox", "baseUrl": "https://stage.bitso.com" }
```

Para la prueba de humo 1.7 con tu cuenta real (llave de solo lectura), agrega
`"environment": "production"` a tu configuración local. El valor por defecto no cambia: sin esa
línea, el servidor usa el entorno de pruebas.

Otra ruta: variable `MCP_CRIPTO_CONFIG`. Si el entorno de pruebas rechaza la firma por el nonce, agrega
`"nonce": "v2"`.

## Conectarlo a tu cliente de MCP

Ejemplo para un cliente que usa el formato `mcpServers` (cambia la ruta):

```json
{
  "mcpServers": {
    "mcp-cripto-mx": {
      "command": "node",
      "args": ["/ruta/al/repo/dist/cli/index.js"]
    }
  }
}
```

Después pregúntale "¿cuánto tengo?" o "¿a cómo está el bitcoin?".

## Para quien desarrolla

Lee `AGENTS.md` y `PHASES.md` antes de cambiar algo.

```bash
npm run lint && npm run typecheck && npm test
npm run test:evals    # evals deterministas, sin modelo
npm run phase:check   # revisa PHASES.md
npm run fake-bitso    # servidor falso de Bitso en http://127.0.0.1:8799
```

## Pruebas de la fase 1 que corre Alexis

**1.7, prueba de humo con tu cuenta real:** guarda tu llave de lectura (solo Ver saldos y Ver
información de la cuenta) con `configurar`, pon `"environment": "production"` en tu configuración
local, conecta el servidor a tu cliente de MCP y pregunta tu saldo y el precio de `btc_mxn`. Los
números tienen que coincidir con la app de Bitso de tu cuenta.

**1.8, evals con modelos (gastan créditos de tus llaves de API):**

```bash
cp evals/providers.example.yaml evals/providers.local.yaml   # elige los modelos ahí
export ANTHROPIC_API_KEY=...  OPENAI_API_KEY=...  GOOGLE_API_KEY=...   # solo los que uses
npm run evals:llm
npm run evals:redteam
npm run evals:view
```

Usan el servidor falso con llaves falsas; nunca tocan el sandbox ni tu cuenta.
