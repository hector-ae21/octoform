---
title: octoform members
description: Consulta quién está en una organización e invita, quita o convierte a una persona cada vez con confirmación.
nav: Members
---

Cuatro comandos sobre las personas de una organización: uno que informa y tres que
cambian a una persona cada uno.

```console
octoform inspect members --config octoform.yml
octoform members invite  --user example-newcomer --role direct_member
octoform members remove  --user example-leaver
octoform members convert --user example-contractor
```

Los tres últimos se pueden escribir también como `octoform ops members …`, que añade
[`withdraw`](ops.md#ops-members).

Los cuatro son exclusivos de organizaciones. Una cuenta personal no tiene miembros,
colaboradores externos ni invitaciones.

<a id="why-these-are-commands-and-not-policy"></a>
## Por qué son comandos y no política

Todo lo demás que gestiona Octoform es un estado que un fichero puede describir y al
que una ejecución puede converger. La pertenencia a una organización no lo es, por
tres motivos:

- **Una invitación es un acto dirigido a una persona.** Recibe un correo por ello.
  Enviarla no es el mismo tipo de suceso que establecer un booleano.
- **Una lista autoritativa de miembros quitaría a alguien la primera vez que se
  escribiera mal un nombre.** La pertenencia a un equipo puede permitirse ese riesgo
  porque
  [tiene protecciones y un alcance limitado](../configuration/teams.md#authoritative-and-its-two-guards);
  la pertenencia a la organización, no.
- **GitHub también lo dice.** Su propia nota sobre el endpoint de invitación es que
  invitar demasiado rápido provoca límites de peticiones secundarios. Es una API
  diciéndote que esto no es una operación de reconciliación masiva.

Así que cada comando recibe un login, dice lo que va a hacer, pregunta y lo hace una
vez.

> [!WARNING]
> **Cambiado en 0.8.0**
>
> Los tres comandos que escriben actúan sobre una cuenta. Cuando la configuración
> declare varias, pasa `--owner`; sin él, se detienen con salida `2`. Antes se
> ejecutaban para todas las cuentas declaradas.
>
> Ahora `remove` y `convert` son destructivos. Los confirmas escribiendo el login de
> la cuenta, y `--yes` necesita `--allow-destructive` a su lado.

## `inspect members`

De solo lectura. No cambia nada y solo necesita `read:org` en un token clásico.

```console
octoform inspect members --config octoform.yml --owner example-org
```

```text
Organization: example-org
  owners: example-lead
  members: example-dev-a, example-dev-b
  outside collaborators: example-contractor
  without two-factor authentication: not visible to this token
  invited and waiting:
    example-newcomer as direct_member, 23 day(s)
  invitations that failed:
    someone@example.invalid: email address is not verified
  named by the configuration but not in the organization:
    example-reviewer: organization.teams.reviewers.membership.members, repos.example-service.access.users
```

Cuatro listados y una respuesta.

Los listados son cosas que GitHub muestra a cualquiera con acceso: propietarios,
miembros, colaboradores externos y las invitaciones en espera o fallidas.

**La respuesta es la parte que hace posible un fichero de configuración.** De las
personas a las que este fichero concede cosas, ¿cuáles no están en ninguna parte de la
organización? Esas son las concesiones que se convertirán en invitaciones, y una
invitación que nadie acepta es un acceso que nunca llega mientras el fichero sigue
afirmando que sí.

Cada login se recoge junto a las rutas que lo nombran, porque un login que aparece una
vez porque alguien lo escribió en la lista de acceso de un repositorio es un hallazgo
distinto de uno del que dependen tres equipos y un rol de organización. Las fuentes
son:

- `organization.teams.<slug>.membership.maintainers` y `.members`
- `organization.roles.<name>.users`
- `access.users` en `defaults`, en cualquier `types.<type>` y en cualquier
  `repos.<name>`

Una revocación no es una concesión, así que las entradas de `access.users` puestas a
`none` no cuentan como que nombren a nadie. Los logins coinciden con cualquier
combinación de mayúsculas, como en GitHub.

Un colaborador externo cuenta como conocido: tener acceso a un repositorio sin ser
miembro es una disposición legítima, no una omisión. Alguien ya invitado cuenta también
como conocido: ya se le ha pedido, y volver a pedírselo no es el hallazgo.

<a id="invitation-ages-and-why-they-are-in-days"></a>
### La antigüedad de las invitaciones, y por qué en días

Una invitación pendiente lleva el número de días enteros que lleva esperando. La
pregunta útil es si algo lleva quince días ahí parado, no hace cuántos segundos se
envió, y sin ello una invitación estancada no se ve en absoluto.

Las invitaciones fallidas llevan el motivo del propio GitHub y no una paráfrasis. Una
persona cuya invitación falló cuenta como que no está en la organización.

<a id="two-factor-authentication"></a>
### Autenticación en dos factores

GitHub responde al filtro `2fa_disabled` solo a un propietario de la organización.
Cuando el token no lo es, el informe dice **not visible to this token** en lugar de no
listar a nadie: una lista vacía se leería como "todo el mundo la tiene activada", que
es una afirmación distinta y posiblemente falsa. Cualquier otro fallo de ese listado,
como un límite de peticiones, termina el comando con un error.

<a id="output"></a>
### Salida

`--format json` envuelve el informe en el sobre versionado que describe el
[contrato de ejecución](execution-contract.md#json-output).

## `members invite`

```console
octoform members invite --user example-newcomer --role direct_member
```

| Opción | Significado |
| --- | --- |
| `--user <login>` | La única persona. Obligatoria. |
| `--role <role>` | `admin`, `direct_member` o `billing_manager`. Por defecto `direct_member`. |
| `--owner <login>` | Qué cuenta declarada. Obligatoria cuando hay varias. |
| `--yes`, `-y` | Omite la confirmación |

El comando se detiene antes, con éxito, en dos casos: la persona ya es miembro, o ya
hay una invitación suya esperando. En el segundo informa de cuánto tiempo lleva
esperando en lugar de enviar otra.

El endpoint de invitación de GitHub recibe un id numérico de usuario o una dirección de
correo, no un login. Así que primero se resuelve el login, y uno al que no responda
ninguna cuenta de GitHub se rechaza antes de enviar nada. Invitar a un desconocido por
un nombre que nadie ha comprobado es justo el error que esa única petición evita.

Antes de preguntar, el comando dice a quién se va a invitar, como qué y que recibirá un
correo por ello.

## `members remove`

```console
octoform members remove --user example-leaver
```

| Opción | Significado |
| --- | --- |
| `--user <login>` | La única persona. Obligatoria. |
| `--owner <login>` | Qué cuenta declarada. Obligatoria cuando hay varias. |
| `--yes`, `-y` | Omite la confirmación. Necesita `--allow-destructive` |
| `--allow-destructive` | Autoriza la baja |

Un solo endpoint quita a un miembro activo y cancela una invitación pendiente, así que
un comando cubre ambos estados, y dice cuál de los dos ha encontrado antes de
preguntar.

Después informa de algo que la petición no deja claro: **la pertenencia mediante un
equipo de empresa (enterprise) sobrevive a esto.** La petición parece haber hecho más
de lo que hizo, y esa pertenencia hay que eliminarla en la empresa.

## `members convert`

```console
octoform members convert --user example-contractor
```

Convierte a un miembro en colaborador externo. Deja de ser miembro y conserva solo los
repositorios que permiten sus equipos actuales.

Es una reducción y no una eliminación, pero *sí* es una baja de la organización, así
que se protege exactamente igual. A alguien que no es miembro se le rechaza; de alguien
que ya es colaborador externo se informa y no cambia nada.

<a id="the-two-refusals"></a>
## Los dos rechazos

`members remove` y `members convert` rechazan a dos personas, pase lo que pase:

- **El único propietario que queda.** Una organización sin propietarios no la puede
  administrar nadie, incluidas las personas que intenten arreglarlo.
- **La cuenta con la que está autenticada la ejecución.** No podría volver a ponerse,
  fuera lo que fuese lo que tenía permitido un momento antes.

Cuando el token no dice a qué cuenta pertenece, no se puede quitar ni convertir a
ningún propietario, porque podría ser la cuenta que ejecuta el comando.

Con una [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app), los
dos comandos rechazan a todos los propietarios, no solo al último. Quita o convierte a
un propietario con el token de una persona.

Ninguno de estos es un error de la API. GitHub los ejecuta sin problema; son decisiones
que se toman aquí y no fallos que se devuelven.

```console
$ octoform members remove --user example-lead
Refused: "example-lead" is the only owner of this organization, and an organization with no owners cannot be administered by anybody.
```

Las mismas dos protecciones cubren la
[pertenencia a equipos](../configuration/teams.md#authoritative-and-its-two-guards) y a
los [titulares de roles](../configuration/roles.md#authoritative-and-its-two-guards),
donde toman la forma de un bloque autoritativo rechazado.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> Las protecciones reconocen una cuenta con cualquier combinación de mayúsculas. En la
> `0.5.0`, `Example-Lead` y `example-lead` se comparaban como dos personas distintas.

<a id="exit-codes"></a>
## Códigos de salida

| Código | Cuándo |
| --- | --- |
| `0` | Se hizo el cambio, o no había nada que hacer |
| `1` | Se rechazó la confirmación; no se envió nada |
| `2` | No se pudo entender la línea de comandos o la configuración, hay varias cuentas declaradas y no se nombra ninguna, el rol no es uno de los tres o la cuenta es personal |
| `3` | Falta el token, le falta un scope o se rechazó |
| `4` | Lo rechazó una protección, se dio `--yes` sin `--allow-destructive`, el login no existe o no se pudo leer, o la persona que se quiere convertir no es miembro |
| `5` | GitHub rechazó el cambio, o falló la propia ejecución |

<a id="permissions"></a>
## Permisos

`inspect members` necesita `read:org` en un token clásico. Los tres comandos que
escriben necesitan `admin:org`. Los equivalentes de grano fino se enumeran por ruta en
el modelo de permisos generado; consulta
[credenciales y permisos](../security/credentials-and-permissions.md).

<a id="what-is-not-here"></a>
## Qué no está aquí

La revisión de solicitudes de tokens de acceso personal no está implementada, y no lo
estará por ahora. Todos los endpoints de PAT de grano fino de GitHub (el listado de
solicitudes, las dos rutas de revisión, el listado de concesiones, las dos rutas de
actualización y los dos listados de repositorios) indican que solo las GitHub Apps
pueden usarlos. El registro de capacidades los anota como `unsupported` con ese motivo.
