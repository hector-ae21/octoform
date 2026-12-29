---
title: Referencia de la línea de comandos
description: Elige y usa cada comando que expone Octoform 1.x.
nav: Introducción a los comandos
---

Octoform separa la observación, la planificación, la confirmación y la
modificación en comandos explícitos. Empieza con un comando de solo lectura y
acota la cuenta y el conjunto de repositorios antes de introducir escrituras.

```text
octoform init       --owner <login> [--repo <name>]... [--out <path>] [--include <labels|milestones>]...
octoform audit      [--config <path>] [--owner <login>]... [--repo <name>] [--strict] [--fail-fast]
octoform plan       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--strict]
                    [--concurrency <n>] [--fail-fast] [--out <path>] [--expires-in <minutes>]
octoform apply      [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--yes]
                    [--allow-destructive] [--strict] [--concurrency <n>] [--fail-fast]
octoform apply      --plan <path> [--config <path>] [--yes] [--allow-destructive] [--concurrency <n>]
octoform edit set   <key> [<value>] [--from <file>] [--repo <name>]
octoform edit unset <key> [--repo <name>]
octoform edit team     <create|update|delete|add|remove> --team <slug>
octoform edit role     <grant|revoke> --role <role> (--user <login> | --team <slug>)
octoform edit access   <grant|revoke> --repo <name> (--user <login> | --team <slug>)
octoform edit property <set|unset|define|delete> --property <name>
octoform edit ruleset  <create|update> --ruleset <name> --from <file> [--repo <name>]
octoform classify   [--config <path>] [--owner <login>]... [--apply] [--yes] [--strict] [--fail-fast]
octoform properties sync [--config <path>] [--owner <login>]... [--yes] [--strict] [--fail-fast]
octoform config validate [--config <path>]
octoform config migrate  [--config <path>] [--write]
octoform inspect config       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>]
octoform inspect capabilities [--config <path>] [--owner <login>]... [--repo <name>] [--strict] [--fail-fast]
octoform inspect members      [--config <path>] [--owner <login>]... [--strict] [--fail-fast]
octoform inspect apps         [--config <path>] [--owner <login>]... [--strict] [--fail-fast]
octoform members invite  --user <login> [--role <role>] [--config <path>] [--owner <login>] [--yes] [--strict]
octoform members remove  --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive]
                         [--strict]
octoform members convert --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive]
                         [--strict]
octoform ops members   <invite|remove|convert|withdraw> --user <login>
octoform ops workflow  <dispatch|enable|disable> --repo <name> --workflow <file|id> [--ref <ref>]
                       [--input <name=value>]...
octoform ops run       <cancel|rerun> --repo <name> --run <id> [--failed]
octoform ops runners   <list|remove> [--repo <name>] [--runner <name>]
octoform ops webhooks  <deliveries|redeliver> --url <address> [--repo <name>] [--delivery <id>]
octoform ops interactions <show|limit|clear> [--repo <name>] [--to <group>] [--for <duration>]
```

Todos los comandos admiten además `--format <text|json>`. Las operaciones de `ops`
admiten también `--config`, `--owner`, `--strict` y, cuando escriben, `--yes`. Los
comandos `edit` admiten también `--config`, `--owner`, `--yes`,
`--allow-destructive` y `--no-yaml-sync`; [su página](edit.md) enumera el resto.

`octoform --version` imprime la versión instalada.

<a id="choose-a-command"></a>
## Elige un comando

| Comando | Propósito principal | Escribe en GitHub |
| --- | --- | --- |
| [`init`](init.md) | Escribir una configuración a partir de lo que ya tiene una cuenta | Nunca |
| [`audit`](audit.md) | Hacer inventario de repositorios e informar de hallazgos de cumplimiento | Nunca |
| [`plan`](plan.md) | Comparar la política resuelta con el estado observado y, opcionalmente, guardar el resultado | Nunca |
| [`apply`](apply.md) | Mostrar, confirmar y ejecutar un plan | Sí, después de preguntar |
| [`edit`](edit.md) | Cambiar un ajuste en el fichero de configuración y en GitHub | Sí, después de preguntar |
| [`classify`](classify.md) | Proponer los tipos de repositorio que faltan | Solo con `--apply`, después de preguntar |
| [`properties sync`](properties-sync.md) | Sincronizar la propiedad de tipo de la organización y los valores declarados | Sí, después de preguntar |
| [`config validate`](config.md) | Cargar e informar de una configuración sin conexión | Nunca |
| [`config migrate`](config.md) | Convertir un fichero de un solo propietario a la forma de varios propietarios | Nunca |
| [`inspect config`](inspect.md) | Imprimir la configuración totalmente resuelta, o de dónde sale cada valor de un repositorio | Nunca |
| [`inspect capabilities`](inspect.md) | Imprimir lo que admite cada cuenta seleccionada, y por qué | Nunca |
| [`inspect members`](members.md) | Imprimir quién está en la organización y qué personas nombradas no están | Nunca |
| [`inspect apps`](inspect.md#inspect-apps) | Imprimir qué GitHub Apps están instaladas en la organización | Nunca |
| [`members invite`](members.md) | Invitar a una persona, que recibe un correo | Sí, después de preguntar |
| [`members remove`](members.md) | Quitar a una persona o retirar su invitación sin responder | Sí, después de preguntar |
| [`members convert`](members.md) | Convertir a un miembro en colaborador externo | Sí, después de preguntar |
| [`ops`](ops.md) | Actuar una vez sobre un workflow, una ejecución, un runner, una entrega de webhook, un límite de interacción o un miembro | Sí, después de preguntar. Sus listados, nunca |

`config validate`, `config migrate` e `inspect config` no contactan con GitHub en
ningún caso. No necesitan token.

Los comandos `members` y `ops` escriben fuera de un plan, y `apply` nunca hace lo
que ellos hacen. La pertenencia a la organización no es declarativa a propósito;
consulta
[por qué son comandos y no política](members.md#why-these-are-commands-and-not-policy).

<a id="common-options"></a>
## Opciones comunes

Escribe el valor de una opción después de un espacio o, desde la `1.0.1`, después
de `=`: `--format json` o `--format=json`.

| Opción | Comandos | Significado |
| --- | --- | --- |
| `--config <path>` | Todos | Configuración raíz; por defecto `octoform.yml` en el directorio de trabajo. |
| `--owner <login>` | Todos los comandos que hablan con GitHub, `inspect config` | Limita la ejecución a la cuenta nombrada. Se puede repetir. Un login que la configuración no declara es un error, nunca una operación vacía en silencio. |
| `--repo <name>` | `audit`, `plan`, `apply`, `inspect capabilities`, `edit`, `ops` | Limita a un repositorio. Admite un nombre cualificado `owner/name`. |
| `--type <type>` | `plan`, `apply` | Limita la evaluación de la política a los repositorios de un tipo resuelto. |
| `--user <login>` | `members`, `ops members` | La única persona a la que se refiere el comando. Obligatoria. |
| `--role <role>` | `members invite` | `admin`, `direct_member` o `billing_manager`. Por defecto `direct_member`. |
| `--concurrency <n>` | `plan`, `apply` | Repositorios que se procesan a la vez dentro de una cuenta. Por defecto `4`. |
| `--fail-fast` | Comandos que hablan con GitHub y pueden abarcar varias cuentas | [Se detiene en la primera cuenta que falla](#stopping-at-the-first-failure) en lugar de continuar con las demás. |
| `--format <text\|json>` | Todos | Formato de salida. `json` escribe [un documento](execution-contract.md#json-output). Por defecto `text`. |
| `--out <path>` | `plan` | Guarda el plan revisado para un `apply --plan` posterior. |
| `--expires-in <minutes>` | `plan --out` | Cuánto tiempo sigue siendo válido el plan guardado. Por defecto `60`. |
| `--plan <path>` | `apply` | Aplica exactamente un plan guardado antes. `--config` [fija su configuración](apply.md#pin-the-configuration). Además, solo pueden acompañarlo `--yes`, `--allow-destructive`, `--concurrency` y `--format`. |
| `--strict` | Todos los comandos que hablan con GitHub | Hace fallar la ejecución cuando se [declara `classify.property` para una cuenta personal](inspect.md#declarations-that-do-not-apply). |
| `--no-yaml-sync` | `edit` | Aplica sin escribir el fichero de configuración. El siguiente `apply` puede deshacerlo. |
| `--write` | `config migrate` | Actualiza el fichero en su sitio en lugar de mostrar una vista previa. |
| `--yes`, `-y` | `apply`, `classify --apply`, `edit`, `properties sync`, `members`, `ops` | Escribe sin preguntar. No autoriza cambios destructivos. |
| `--allow-destructive` | `apply`, `edit`, `members remove`, `members convert`, `ops runners remove` | [Autoriza cambios destructivos](apply.md#destructive-changes). |
| `--apply` | `classify` | Guarda las propuestas en lugar de solo imprimirlas. |
| `--help`, `-h` | Todos | Imprime el uso y termina con éxito. |
| `--version`, `-v` | Ninguno | Imprime la versión y termina. |

<a id="selecting-accounts"></a>
## Seleccionar cuentas

Una configuración puede describir varias cuentas. Sin `--owner` se incluyen todas
las declaradas, en el orden de declaración. Con ella, solo las nombradas, y una
ejecución que toca más de una cuenta, o que se ha acotado con un selector, imprime
antes de hacer nada un resumen del alcance con las cuentas seleccionadas y las
excluidas.

`--repo` admite un nombre simple o un `owner/name` cualificado. Un nombre simple que
coincide con repositorios de más de una cuenta seleccionada se rechaza, y el error
enumera las formas cualificadas que lo resolverían. Un selector cualificado que
contradice un `--owner` explícito se rechaza en lugar de preferir en silencio uno de
los dos.

Los logins de cuenta y los nombres de repositorio coinciden con cualquier
combinación de mayúsculas, como en GitHub. Los tipos son exactos.

<a id="narrowing-a-run"></a>
## Acotar una ejecución

`--repo` tiene que nombrar un repositorio que tenga una cuenta seleccionada, y
`--type`, un tipo que la configuración declare o use. Cualquier otra cosa es un
error de uso. Cuando el repositorio existe pero está excluido o archivado, la
ejecución lo dice.

Una ejecución acotada con `--repo` o `--type` abarca solo repositorios. Los cambios
de la propia organización se dejan fuera, y la ejecución lo dice:

```text
Note: organization changes are left out of a run narrowed by --repo or --type.
```

Para verlos, ejecuta `plan` sin ninguna de las dos opciones. Sin ellas, una
organización se planifica aunque ningún repositorio coincida.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> La `0.5.0` aceptaba un `--repo` o un `--type` que no coincidía con nada e
> informaba de un resultado vacío, y `audit` ignoraba `--repo`.

<a id="stopping-at-the-first-failure"></a>
## Detenerse en el primer fallo

Por defecto, una cuenta que falla se notifica y el resto de la selección continúa.
Con `--fail-fast`, la ejecución se detiene tras la primera cuenta que termina con
estado `5` (algo falló) o `3` (se rechazó el token), y nombra las cuentas que no
ejecutó. Una cuenta que solo tiene cambios bloqueados, estado `4`, no la detiene.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> La `0.5.0` solo se detenía tras una cuenta a la que no se podía llegar, no tras
> una cuyos cambios habían fallado.

<a id="usage-errors"></a>
## Errores de uso

Las opciones desconocidas, los valores de opción que faltan y las formas no válidas
de comando o subcomando son errores de uso, igual que una opción que el comando no
usa. Consulta el [contrato de ejecución](execution-contract.md) para la
autenticación, los códigos de salida, las categorías de fallo, la salida JSON y las
alternativas programáticas.
