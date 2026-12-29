---
title: Notas para actualizar desde 0.x
description: Qué comprobar en cada versión de Octoform 0.x que se salta una actualización a 1.x.
---

Lee la sección de cada versión posterior a la tuya y después
[actualiza a `1.0.0`](updating.md#updating-to-100) y posteriores.

<a id="updating-to-091"></a>
## Actualizar a `0.9.1`

No hay que cambiar nada. Vuelve a generar los planes guardados.

<a id="updating-to-090"></a>
## Actualizar a `0.9.0`

Ejecuta una vez la versión nueva con `octoform config validate`. Si dice que la
configuración es válida, el fichero no necesita nada más.

| Si tú… | Entonces |
| --- | --- |
| Escribes un booleano como `yes`, `no`, `on`, `off` o entre comillas | Escribe `true` o `false` |
| Escribes un número entre comillas | Quita las comillas |
| Nombras una etiqueta, un hito u otra entrada con un número, como `name: 2024` | Ponlo entre comillas |
| Escribes un color formado por dígitos, como `000000` | Ponlo entre comillas |
| Das a una propiedad el valor `true` o un número | Ponlo entre comillas, porque GitHub guarda texto |
| Declaras un número que GitHub no acepta, como 12 aprobaciones obligatorias | Corrígelo. El mensaje indica el intervalo |
| Llamas a `getRepoDetail` con una política | Omite los ajustes de seguridad con endpoint propio que la política no declare |
| Usas planes guardados | Vuelve a generarlos |
| Quieres cambiar un ajuste con un comando | Consulta [`octoform edit`](../commands/edit.md) |

Antes, estos valores se enviaban a GitHub, que los rechazaba o cambiaba su
significado.

<a id="updating-to-080"></a>
## Actualizar a `0.8.0`

Los ficheros de configuración no necesitan cambios, y no se gestiona nada nuevo
hasta que lo declares.

| Si tú… | Entonces |
| --- | --- |
| Declaras varias cuentas y usas un comando `members` que escribe | Nombra una con `--owner` |
| Ejecutas `members remove` o `members convert` con `--yes` | Añade `--allow-destructive` |
| Llamas a `removeMember` o `convertMember` desde un programa | Pasa `allowDestructive` junto a `yes` |
| Usas planes guardados | Vuelve a generarlos |
| Quieres lanzar un workflow, eliminar un runner o limitar interacciones | Consulta las [operaciones](../commands/ops.md) |

<a id="updating-to-070"></a>
## Actualizar a `0.7.0`

Desde la `0.6`, no hay que cambiar nada en la configuración. Lo nuevo solo se
gestiona cuando lo declaras.

| Si tú | Entonces |
| --- | --- |
| Guardaste un plan con una versión anterior | Vuelve a planificar |
| Declaras un ajuste de secret scanning que tu plan de GitHub no incluye | El cambio se notifica como bloqueado y la ejecución termina con `4`. Antes se notificaba como aplicado y reaparecía en la siguiente ejecución |
| Cambias `deploy_from` de un entorno de `protected_branches` a `any` con `apply --yes` | Añade `--allow-destructive`. El cambio ahora es destructivo |
| Haces público un repositorio y le das un sitio de Pages en una misma ejecución | Nada. El sitio se crea después de que el repositorio sea público |
| Quieres gestionar secretos | Da al trabajo las variables `OCTOFORM_SECRET_*`, y al token el [permiso para secretos](../configuration/secrets.md#permissions) |
| Quieres gestionar los webhooks de una organización | Un token clásico necesita además [`admin:org_hook`](../configuration/webhooks.md#permissions) |

<a id="updating-to-060"></a>
## Actualizar a `0.6.0`

Los ficheros de configuración siguen funcionando. La automatización puede necesitar
cambios: revisa esta lista antes de actualizar un workflow o un trabajo programado.

| Si tú | Entonces |
| --- | --- |
| Usas Node.js 20 | Pasa antes a Node.js 22 o posterior. Octoform se detiene con salida `2` en una versión anterior |
| Usas `apply --yes` y puede eliminar algo | Añade [`--allow-destructive`](../commands/apply.md#destructive-changes). Sin ella no se aplica nada en esa cuenta y la ejecución termina con `4` |
| Haces público un repositorio privado con `apply --yes` | Añade `--allow-destructive`. El cambio ahora es destructivo |
| Importas un fichero que no termina en `.yml`, `.yaml` o `.json` | Renómbralo. De lo contrario no se lee |
| Siembras un fichero a través de un enlace que sale de la carpeta de la configuración, o desde `.git` | Copia el fichero junto a la configuración |
| Nombras el repositorio de un workflow obligatorio sin su propietario | Escribe `owner/name`. La configuración no carga sin él |
| Nombras un repositorio por un nombre que tuvo antes | Escribe su nombre actual. El plan dice cuál es |
| Ejecutas `classify --apply` o `properties sync` sin atención | Añade `--yes`. Ahora preguntan antes, y terminan con `1` cuando nadie responde |
| Lees `--format json` | Cambia el script como se muestra abajo |
| Escribes el nombre de un repositorio después de `plan`, `apply` o `audit` | Usa `--repo <name>`. La palabra se ignoraba y el comando se ejecutaba sobre todos los repositorios |
| Pasas una opción que un comando no usa | Quítala. Se ignoraba y ahora es un error de uso |
| Declaras un entorno sin `reviewers` para quitarlos | Escribe `reviewers: []`. Sin la clave, los revisores guardados permanecen |
| Nombras dos veces en una lista la misma etiqueta, miembro de equipo u otra entrada | Quita el duplicado. La configuración no carga con él |
| Declaras un solo `owner` | Ahora nada. Una nota recomienda [`config migrate`](../commands/config.md#config-migrate) |
| Guardaste un plan con una versión anterior | Vuelve a planificar |

También puedes sustituir el token personal de tu automatización por una
[GitHub App](../automation/github-app.md), que ya puede guardar y aplicar planes.

<a id="scripts-that-read-the-json-output"></a>
### Scripts que leen la salida JSON

| Versión 1 | Versión 2 |
| --- | --- |
| `data`, para una cuenta | `owners[0].result` |
| `data[]`, para varias cuentas | `owners[].result` |
| `data.owner` o `data[].owner` | `owners[].owner` |
| `data[].error`, un texto | `owners[].error.message`, junto a `owners[].error.code` |
| Ningún documento cuando la ejecución no podía arrancar | Un documento con `error` en el nivel superior |

Comprueba `schemaVersion` antes de leer el resto. El
[contrato de ejecución](../commands/execution-contract.md#json-output) describe cada
campo.

<a id="programs-that-call-the-library"></a>
### Programas que llaman a la librería

- `OutputEnvelope` ahora es `CliOutput`.
- `apply`, `classify` y `propertiesSync` admiten `yes`, y `apply` además
  `allowDestructive`.
- Dieciséis exportaciones que servían a la implementación interna de un plan están
  obsoletas. Siguen funcionando, y el editor muestra el reemplazo de cada una.
- El código que construye a mano la `structure` de un repositorio tiene que dar
  `seedFiles` para cada fichero que sembrar y, cuando un equipo pierde `admin`,
  `teamReach`. Sin ellos, esos cambios quedan bloqueados.

<a id="updating-to-052"></a>
## Actualizar a `0.5.2`

**Quién la necesita.** Actualiza si una configuración declara un
[rol de organización](../configuration/roles.md#authoritative-and-its-two-guards)
con `authoritative: true` y enumera solo `teams`. La `0.5.1` puede revocar ese rol
a la cuenta con la que está autenticada la ejecución. Para cualquier otra
configuración es una actualización correctiva normal. No cambió ninguna clave de
configuración.

**Si una configuración sin cambios puede planificar algo distinto.** Puede, en
estos casos:

| En la configuración | Qué cambia | Qué hacer |
| --- | --- | --- |
| Una pertenencia a equipo o un rol autoritativos que no nombran a nadie | Se notifica como bloqueado y la ejecución termina con `4`. La `0.5.1` lo ignoraba | Nombra a quien deba quedarse, o quita `authoritative` |
| Un rol autoritativo que enumera solo `teams`, y que la cuenta de la ejecución tiene hoy directamente | Todo el rol queda bloqueado y la ejecución termina con `4`. La `0.5.1` planificaba revocárselo a esa cuenta | Añade la cuenta a `users` |
| El mismo tipo de rol, planificado con [un token sin usuario](../getting-started/authentication.md#tokens-of-a-github-app) | Las revocaciones de equipos se bloquean, como ya ocurría con las de usuarios | Aplica con el token de un usuario |
| Un [conjunto de reglas](../configuration/ruleset-rules.md#rules), una [rama protegida](../configuration/branch-protection.md#what-an-update-keeps) o una [definición de propiedad](../configuration/custom-properties.md) con un valor escrito con su valor por defecto | Desaparece un cambio que reaparecía en cada ejecución | Nada |

Un trabajo programado que trate la salida `4` como un fallo puede empezar a fallar
por los tres primeros. El plan nombra el equipo o el rol.

Un plan guardado por la `0.5.1` se
[rechaza](../commands/apply.md#applying-a-saved-plan). Vuelve a planificar con la
versión nueva.

Si vienes de la `0.5.0`, lee antes
[qué cambió la `0.5.1`](#moving-from-050-to-051).

<a id="moving-from-050-to-051"></a>
## Pasar de `0.5.0` a `0.5.1`

Una configuración sin cambios puede planificar cambios nuevos. Antes del primer
cambio:

1. **Espera cambios de organización.** La `0.5.0` validaba un
   [bloque `organization`](../configuration/organization.md) y nunca lo aplicaba.
   La `0.5.1` lo planifica, así que pueden aparecer ahora ajustes declarados hace
   meses.
2. **Espera concesiones y valores heredados.** `access` y `properties` ahora se
   [combinan entre capas](../configuration/document-composition.md#how-layers-combine),
   y un bloque vacío ya no cancela lo que hereda. Si un repositorio dependía de
   ello para descartar una concesión, cancela la entrada con `null` o revócala con
   `none`.
3. **Descarta los planes guardados.** Se rechaza un fichero guardado por la
   `0.5.0`.
4. **Revisa los scripts que se ramifican según el código de salida o analizan
   JSON.** Un repositorio ilegible termina con `4`, un error inesperado termina con
   `5` y una ejecución sobre varios propietarios imprime un solo documento JSON.
   Consulta los [códigos de salida](../commands/execution-contract.md#exit-codes) y
   la [salida JSON](../commands/execution-contract.md#json-output).
5. **Comprueba los conjuntos de reglas que actualizó la `0.5.0`.** Se podían
   perder parámetros de reglas que Octoform no modela y la aplicación a la que
   estaba ligada una comprobación obligatoria. No se restauran automáticamente.

Después ejecuta `octoform plan` y lee cada cambio. El
[registro de cambios](changelog.md) enumera todas las correcciones.

<a id="moving-from-04-to-05"></a>
## Pasar de `0.4` a `0.5`

Los ficheros de configuración existentes siguen funcionando. Lee
[qué cambió en `0.5.0`](../reference/index.md#what-changed-in-050) además de la
sección anterior antes de aplicar por primera vez: dos formas exportadas cambiaron, y
varias correcciones cambian lo que una ejecución hace con un fichero que no has
editado.

Si alguna vez has ejecutado `properties sync`, comprueba la descripción, el valor
por defecto y el ajuste de editores de cada definición. Las versiones anteriores
restablecían los tres en cada ejecución.
