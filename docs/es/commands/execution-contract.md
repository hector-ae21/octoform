---
title: Autenticación y códigos de salida
description: Entiende las credenciales de Octoform, las categorías de fallo, los códigos de salida fijos, la salida JSON y el uso programático.
---

La salida de los comandos debe tratarse como información de repositorios
potencialmente sensible, aunque nunca se imprima ningún token.

<a id="where-a-token-comes-from"></a>
## De dónde sale un token

Octoform busca exactamente en tres sitios, en este orden, y en ningún otro:

1. un token que pase un llamante programático, directamente o a través de una función
   proveedora de tokens;
2. `GITHUB_TOKEN`;
3. `GH_TOKEN`.

La configuración no tiene ningún campo de credenciales, y un secreto nunca se acepta
como opción de la línea de comandos: los argumentos de un proceso son legibles por
otros procesos de la misma máquina.

Un valor de configuración con forma de token emitido por GitHub (`ghp_`, `gho_`,
`ghu_`, `ghs_`, `ghr_` o `github_pat_`) se rechaza al cargar el fichero. El error
nombra la ruta YAML y nunca repite el valor, así que se puede pegar sin riesgo en un
informe de fallo. También se comprueban las claves de los mapas: un token pegado
donde va un login o el nombre de un repositorio se notifica contra su elemento padre.

<a id="token-behavior"></a>
## Comportamiento de los tokens

Los tokens clásicos informan de sus scopes en las cabeceras de respuesta. Octoform
comprueba los scopes que necesita realmente el comando que se le ha dado, y un scope
declarado que falte provoca un fallo temprano con un mensaje de corrección, en lugar
de fallar a mitad de una ejecución:

| Comando | Scopes clásicos |
| --- | --- |
| `audit`, `plan`, `apply`, `classify` | `repo` |
| `classify --apply`, `properties sync` | `repo`, `admin:org` |
| `edit` con `--repo` | `repo` |
| `edit` sin `--repo` | `repo`, `admin:org` |
| `inspect members` | `read:org` |
| `inspect apps`, `members`, `ops members` | `admin:org` |
| `ops` sobre un repositorio | `repo` |
| `ops runners`, `ops interactions` sobre una organización | `admin:org` |
| `ops webhooks` sobre una organización | `admin:org_hook` |

`apply --plan` hace la misma comprobación que `apply`, antes de comparar nada con
GitHub. `inspect capabilities` necesita `repo` para ver los repositorios privados,
pero un scope que falte no lo detiene: informa de lo que responda GitHub.

Todos los comandos que contactan con GitHub avisan además cuando al empezar queda
menos de una décima parte del límite de peticiones.

Una configuración con un [bloque `organization`](../configuration/organization.md)
necesita además `admin:org` para aplicarlo. No se comprueba antes de la ejecución:
`plan` y `apply` piden `repo`, y GitHub rechaza cada escritura que un token no tiene
permitido hacer.

Los tokens de grano fino no informan de cabeceras de scopes clásicos. Su ausencia se
trata como desconocida y no como que falten; las respuestas de los endpoints de GitHub
siguen siendo la autoridad sobre los repositorios y operaciones permitidos.

El token de una GitHub App no tiene usuario ni scopes. Con él, Octoform se ejecuta
como la cuenta bot de la App; consulta los
[tokens de una GitHub App](../getting-started/authentication.md#tokens-of-a-github-app).

Los conjuntos de reglas (rulesets) de repositorio y los ajustes administrativos
requieren un permiso de administración de repositorio adecuado. Las comprobaciones de
capacidad no conceden permisos ni deducen la autorización del nombre de un plan
comercial. Usa [`inspect capabilities`](inspect.md) para ver lo que admiten realmente
un token y una cuenta, con la evidencia que respalda cada respuesta.

<a id="exit-codes"></a>
## Códigos de salida

Estas clases conservan su significado en
[todas las `1.x`](../releases/compatibility.md). Un script puede ramificarse según
ellas.

| Código | Contrato |
| --- | --- |
| `0` | Éxito. No había que cambiar nada, o se aplicó todo lo solicitado. |
| `1` | Se encontró desviación y no se aplicó. `audit` notificó hallazgos, `plan` encontró cambios ejecutables o se rechazó una pregunta. |
| `2` | Error de uso o de configuración: comando u opción desconocidos, valor de opción ausente, subcomando no válido, un `--owner` no declarado, un `--repo` o `--type` que no nombra nada conocido, una opción que el comando no usa, una versión de Node.js no admitida o una configuración que no carga, incluido un YAML no válido. También un plan guardado que no superó la verificación y un comando exclusivo de organizaciones ejecutado contra una cuenta personal. |
| `3` | Fallo de autenticación o de permisos: falta el token, falta un scope o GitHub respondió `401` o `403` antes de que se enviara nada para escribir. |
| `4` | Una o más operaciones quedaron bloqueadas o rechazadas, o no se pudo leer algo que necesitaba la ejecución. No se intentó nada de lo bloqueado. También cambios destructivos que no se autorizaron. |
| `5` | Una o más operaciones fallaron, o falló la propia ejecución. Aquí entran un límite de peticiones agotado, un token rechazado después de enviar algo para escribir y cualquier error inesperado. |

`--help` termina con `0`. Desde `1.6.0`, invocar la CLI sin ningún argumento imprime la
misma ayuda y termina con `0`; antes terminaba con `2`. Las opciones sin un comando
siguen siendo un error de uso, con salida `2`.

<a id="when-accounts-end-differently"></a>
### Cuando las cuentas terminan de forma distinta

Una ejecución que alcanza varias cuentas termina con el estado más grave que haya
producido alguna de ellas. De más a menos grave:

`5` (fallo), `3` (autenticación), `2` (uso), `4` (bloqueado o no leído), `1` (cambios
pendientes), `0` (éxito).

El orden no es numérico: una cuenta para la que se rechaza el token prevalece sobre
una que solo tiene cambios bloqueados.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> El significado de cada clase es el mismo, y ahora hay más situaciones que la
> siguen. En la `0.5.0`, un error inesperado terminaba con `1`, un repositorio que no
> se podía leer terminaba con `5` en `plan` y podía terminar con `0` en `apply`, y
> los valores de propiedades ilegibles no cambiaban el código de salida de `audit`
> ni de `classify`.

Para más detalle del que da el código de salida, usa los
[códigos](../reference/codes.md) de la salida JSON. Nunca compares con el texto de un
mensaje: puede cambiar en cualquier versión.

<a id="json-output"></a>
## Salida JSON

Todos los comandos admiten `--format json`. Una ejecución escribe exactamente un
documento JSON en la salida estándar, también cuando falla. Todo lo destinado a
personas va a la salida de error estándar, incluidas las preguntas.

```json
{
  "schemaVersion": 2,
  "octoformVersion": "1.6.1",
  "command": "plan",
  "exitCode": 5,
  "owners": [
    {
      "owner": "example-org",
      "exitCode": 0,
      "result": { "changes": [], "blocked": [], "errors": [], "scanned": 12 }
    },
    {
      "owner": "example-personal",
      "exitCode": 5,
      "error": { "code": "github.unavailable", "message": "Service unavailable" }
    }
  ]
}
```

| Campo | Significado |
| --- | --- |
| `schemaVersion` | Versión de este formato, independiente de la versión del paquete |
| `octoformVersion` | La versión que escribió el documento |
| `command` | El comando, con su subcomando |
| `exitCode` | El código de salida del proceso |
| `owners` | Una entrada por cada cuenta, en el orden de la ejecución. Siempre una lista |
| `result` | En el nivel superior, para un comando que no trabaja con ninguna cuenta, como `config validate` |
| `error` | En el nivel superior, cuando la ejecución terminó antes de llegar a ninguna cuenta |
| `warnings` | Notas que imprime la salida en texto, cada una con un `code`. Ausente cuando no hay ninguna |

Una cuenta tiene un `result`, un `error` o ambos: `apply` puede fallar a medias e
informar igualmente de lo que hizo. Una cuenta que `--fail-fast` no ejecutó tiene el
código `run.not-attempted`.

Los errores, avisos y cambios bloqueados llevan un código estable. La
[lista de códigos](../reference/codes.md) explica cada uno.

Añadir un campo es un cambio compatible. Eliminar o reutilizar uno incrementa
`schemaVersion`. El documento nunca contiene un token, una cabecera de autorización ni
el contenido de ficheros privados. Su JSON Schema es `cli-output.schema.json`, adjunto
a cada [release](https://github.com/hector-ae21/octoform/releases).

> [!WARNING]
> **Cambiado en 0.6.0**
>
> La versión 1 del documento solo existía para `plan` e `inspect`. Su `data` es ahora
> `owners[].result`, y una sola cuenta es una lista de una. Consulta
> [cómo adaptar un script](../releases/updating-0.x.md#scripts-that-read-the-json-output).

<a id="reading-terminal-output-safely"></a>
## Leer con seguridad la salida del terminal

Los nombres de repositorios, las descripciones, los temas y los valores de propiedades
personalizadas puede escribirlos cualquiera con acceso a la cuenta auditada, que no
siempre es quien ejecuta Octoform. Los caracteres de control de cualquiera de ellos se
escapan antes de imprimirse, así que un valor manipulado no puede emitir secuencias de
escape que reescriban líneas ya mostradas, oculten un cambio bloqueado o imiten la
petición de confirmación.

<a id="automation-considerations"></a>
## Consideraciones para la automatización

- Usa `audit` o `plan` para pull requests y observación programada.
- Protege cualquier trabajo con `apply --yes` con entradas revisadas, aprobación de
  entorno y permisos mínimos del token. Es preferible `plan --out` en el trabajo que
  revisa y `apply --plan` en el protegido, de modo que el trabajo que modifica aplique
  exactamente lo revisado. Añade `--allow-destructive` solo si debe eliminar cosas.
- Captura la salida como evidencia operativa, pero oculta los detalles de los
  repositorios antes de compartir logs fuera de su público previsto.
- No trates la salida en texto para personas como un contrato estable para máquinas.
  Usa `--format json`.

<a id="programmatic-api"></a>
## API programática

La raíz del paquete exporta las piezas de configuración, observación, planificación,
clasificación, aplicación e informes que usa la CLI. Es preferible la CLI salvo que una
integración asuma la autenticación, la observación completa, la confirmación, el
formato del resultado y la gestión de errores. Consulta el
[resumen de la referencia](../reference/index.md#programmatic-api) para conocer la
superficie exportada.
