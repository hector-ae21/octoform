---
title: octoform ops
description: Actúa una sola vez sobre un workflow, una ejecución, un runner, una entrega de webhook, un límite de interacción o un miembro con Octoform.
nav: Operaciones
---

`ops` hace una cosa, una vez, sobre un destino que tú nombras. Es para sucesos, como
volver a ejecutar un workflow, que ningún fichero de configuración puede describir.

> [!NOTE]
> **Disponible desde 0.8.0**
>

```console
octoform ops workflow dispatch --repo example-service --workflow deploy.yml --ref main
octoform ops run rerun --repo example-service --run 123456789 --failed
octoform ops runners list --owner example-org
octoform ops webhooks deliveries --repo example-service --url https://ci.example.com/github
octoform ops interactions limit --repo example-service --to contributors_only --for one_week
octoform ops members withdraw --owner example-org --user example-newcomer
```

<a id="the-rules-every-operation-follows"></a>
## Las reglas que sigue toda operación

- **Nunca forma parte de un plan.** `plan` no muestra operaciones y `apply` no puede
  hacer ninguna.
- **Una cuenta.** Si la configuración declara varias, nombra una con `--owner`.
- **Solo lo que gestiona la configuración.** La cuenta tiene que estar declarada. Un
  repositorio excluido, o con `manage: false`, se rechaza. También uno que se haya
  renombrado: usa su nombre actual.
- **Primero mira.** La operación lee el destino, dice lo que va a hacer y pregunta.
  Cuando no hay nada que hacer, lo dice y no envía nada.
- **Se envía una vez.** Si GitHub no responde, puede que el cambio haya surtido efecto.
  El mensaje dice dónde mirar antes de volver a intentarlo.

`--yes` sustituye a la pregunta. Eliminar algo necesita además `--allow-destructive`;
sin `--yes`, lo confirmas escribiendo el login de la cuenta.

Sin `--repo`, `runners`, `webhooks` e `interactions` actúan sobre la organización.

## `ops workflow`

| Comando | Qué hace |
| --- | --- |
| `dispatch` | Inicia una ejecución en una rama o etiqueta de Git, `--ref`. Sin ella, en la rama por defecto |
| `enable` | Permite que un workflow desactivado vuelva a arrancar |
| `disable` | Impide que el workflow arranque hasta que se active |

`--workflow` admite el nombre del fichero, como `deploy.yml`, o el id numérico. Solo se
puede lanzar un workflow activo que declare `workflow_dispatch`.

Repite `--input name=value` para cada entrada:

```console
octoform ops workflow dispatch --repo example-service --workflow deploy.yml \
  --input environment=staging --input dry_run=true
```

> [!WARNING]
> **Una entrada no es lugar para un secreto**
>
> GitHub muestra las entradas de una ejecución a quien pueda leer el repositorio. Una
> entrada que parece un token de GitHub se rechaza, y Octoform no puede reconocer otras
> credenciales.

## `ops run`

| Comando | Qué hace |
| --- | --- |
| `cancel` | Pide a GitHub que detenga una ejecución que no ha terminado |
| `rerun` | Vuelve a lanzar una ejecución terminada. Con `--failed`, solo sus trabajos fallidos |

`--run` es el número que aparece en la dirección de la ejecución. Antes de confirmar,
comprueba de dónde viene la ejecución: la pregunta nombra la rama y el evento, y el
repositorio cuando es un fork.

## `ops runners`

`list` muestra los runners autoalojados: nombre, sistema, estado, etiquetas y si cada
uno está ocupado.

`remove` quita un runner por su nombre exacto con `--runner`. Se rechaza mientras el
runner tenga un trabajo, o cuando varios tengan ese nombre. Para que vuelva hay que
registrar de nuevo la máquina. Octoform no registra runners y nunca pide a GitHub un
token de registro.

## `ops webhooks`

`deliveries` enumera las últimas 30 entregas del webhook con esa `--url`. `redeliver`
vuelve a enviar una de ellas:

```console
octoform ops webhooks redeliver --repo example-service \
  --url https://ci.example.com/github --delivery 12345678901
```

El contenido de una entrega, sus cabeceras y la respuesta del receptor nunca se
imprimen. Las direcciones que se imprimen omiten la consulta y cualquier credencial.

## `ops interactions`

Un límite decide durante un tiempo quién puede comentar, abrir issues o abrir pull
requests en un repositorio público.

| Comando | Qué hace |
| --- | --- |
| `show` | Imprime el límite en vigor y cuándo termina |
| `limit` | Establece uno. Necesita `--to` y `--for` |
| `clear` | Lo quita |

| Opción | Valores |
| --- | --- |
| `--to` | `existing_users`, `contributors_only`, `collaborators_only` |
| `--for` | `one_day`, `three_days`, `one_week`, `one_month`, `six_months` |

Un límite en la organización sustituye a los de sus repositorios y alcanza a todos sus
repositorios públicos, también los que excluye la configuración. Mientras dura, un
repositorio no puede tener el suyo.

Para limitar de forma permanente cuántas pull requests puede tener abiertas una persona,
usa el [límite de pull requests](../configuration/interactions.md) de la configuración.

## `ops members`

`invite`, `remove` y `convert` son los comandos [`members`](members.md) con otro nombre. `invite` admite también `--role`.

`withdraw` cancela la invitación de un login. Una invitación enviada a una dirección de
correo no tiene login: cancélala en GitHub.

<a id="exit-codes"></a>
## Códigos de salida

| Código | Cuándo |
| --- | --- |
| `0` | Se hizo, o no había nada que hacer |
| `1` | Rechazaste, o nadie respondió; no se envió nada |
| `2` | La línea de comandos o la configuración no son válidas, o hay varias cuentas declaradas y no se nombra ninguna |
| `3` | Falta el token, le falta un scope o se rechazó |
| `4` | Se rechazó la operación, o no se encontró el destino |
| `5` | GitHub rechazó el cambio, o no respondió |

Con `--format json`, el resultado dice qué se pidió y qué se encontró, con un
[código estable](../reference/codes.md) cuando algo lo detuvo.

<a id="permissions"></a>
## Permisos

| Operación | Permiso del token |
| --- | --- |
| `workflow`, `run` | Actions, en el repositorio |
| `runners` | Administration en el repositorio, o Self-hosted runners en la organización |
| `webhooks` | Webhooks, en el repositorio o la organización |
| `interactions` | Administration, en el repositorio o la organización |
| `members` | Members, en la organización |

Un token clásico necesita `repo` para un repositorio. Para una organización necesita
`admin:org`, y `admin:org_hook` para sus webhooks.
