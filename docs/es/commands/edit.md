---
title: octoform edit
description: Cambia un ajuste en el fichero de configuración y en GitHub con un solo comando de Octoform.
nav: Edit
---

`edit` hace un cambio en dos sitios: escribe el ajuste en tu fichero de configuración
y después lo aplica en GitHub. Ves ambas cosas antes de confirmar.

> [!NOTE]
> **Disponible desde 0.9.0**
>

```console
octoform edit set features.wiki false --repo example-service
octoform edit unset repo.homepage --repo example-service
octoform edit team add --team platform --user example-person
octoform edit access grant --repo example-service --team platform --permission write
```

<a id="what-happens"></a>
## Qué ocurre

1. Octoform busca el fichero que contiene el ajuste y prepara la edición sin
   guardarla.
2. Comprueba que la configuración editada es válida y la planifica.
3. Muestra las líneas del fichero que cambian y lo que cambia en GitHub. Pregunta una
   vez.
4. Escribe el fichero.
5. Aplica los cambios en GitHub.

```text
File: octoform.yml
@@ -11,4 +11,7 @@
     labels:
       - { name: bug, color: "d73a4a" }
+    access:
+      teams:
+        platform: write

1 change(s) to apply:
Risk: 0 normal, 1 sensitive, 0 destructive.

  example-service
    [sensitive] access.teams.platform: (unset) -> write
```

Solo cambian las líneas de ese ajuste. Tus comentarios, el orden y las comillas se
mantienen. Cuando el cambio reemplaza algo que contiene comentarios, Octoform dice
cuántos se pierden antes de preguntar.

**Solo se aplica lo que provoca la edición.** Si el fichero y GitHub ya diferían en
otra cosa, Octoform cuenta esos cambios y los deja para [`apply`](apply.md). Cuando
GitHub recibe ambas cosas en una sola petición, como ocurre con los ajustes de un
equipo o de un conjunto de reglas (ruleset), la edición se rechaza: aplica antes lo
pendiente.

<a id="choose-a-command"></a>
## Elige un comando

| Quieres | Comando |
| --- | --- |
| Establecer o dejar de gestionar cualquier ajuste | [`edit set`, `edit unset`](#edit-set-and-edit-unset) |
| Cambiar un equipo o quién está en él | [`edit team`](#edit-team) |
| Dar o quitar un rol de organización | [`edit role`](#edit-role) |
| Dar o quitar acceso a un repositorio | [`edit access`](#edit-access) |
| Establecer una propiedad personalizada, o definirla | [`edit property`](#edit-property) |
| Añadir o cambiar un conjunto de reglas | [`edit ruleset`](#edit-ruleset) |
| Cambiar `defaults`, `types` o `policies` | El fichero, a mano, y después [`apply`](apply.md) |

El comando actúa sobre una cuenta. Si la configuración declara varias, nombra una con
`--owner`.

<a id="edit-set-and-edit-unset"></a>
## `edit set` y `edit unset`

Con `--repo`, la clave es de ese repositorio. Sin él, la clave es de la organización.

```console
octoform edit set merge.squash true --repo example-service
octoform edit set 'labels[good first issue].color' 7057ff --repo example-service
octoform edit set members.base_permission read --owner example-org
octoform edit set rulesets --from rulesets.yml --repo example-service
```

- **La clave** es la ruta en el fichero, con puntos. Escribe entre corchetes el
  nombre de una entrada de lista, o un nombre que contenga un punto.
- **El valor** se lee como YAML: `true` es un booleano y `'true'` es texto. Entrecomilla
  el texto que YAML lea como otra cosa, como un color formado por dígitos:
  `"'000000'"`. Un texto con `#` o `&` que YAML cortaría se rechaza hasta que lo
  entrecomilles.
- **`--from`** toma un valor largo de un fichero `.yml`, `.yaml` o `.json`.

`edit unset` elimina la clave del fichero. GitHub conserva el valor que tiene, salvo
que `defaults` o el tipo del repositorio declaren otro.

## `edit team`

| Comando | Qué hace |
| --- | --- |
| `create --team <slug>` | Declara un equipo y lo crea. Admite `--name`, `--description`, `--privacy` y `--parent` |
| `update --team <slug>` | Cambia esos campos. Un `--description` vacío la borra, y un `--parent` vacío sube el equipo al nivel superior |
| `delete --team <slug>` | Declara el equipo como `absent`, lo que lo borra |
| `add --team <slug> --user <login>` | Mete a una persona en el equipo, como miembro o con `--role maintainer` |
| `remove --team <slug> --user <login>` | Saca a una persona |

`add` sin `--role` nunca convierte en miembro a un maintainer. Para eso, escribe
`--role member`.

## `edit role`

```console
octoform edit role grant --role security_manager --team platform --owner example-org
octoform edit role revoke --role security_manager --user example-person --owner example-org
```

Nombra un `--user` o un `--team`.

> [!NOTE]
> **Sacar a alguien necesita una lista autoritativa**
>
> `team remove` y `role revoke` se rechazan cuando la lista no es
> [`authoritative`](../configuration/teams.md). Sin ello, el nombre saldría del
> fichero y la persona conservaría el acceso. La ejecución termina con `4` y el
> fichero queda como estaba.

## `edit access`

| Comando | Qué hace |
| --- | --- |
| `grant --repo <name> --permission <level>` | Da ese nivel a un `--user` o `--team` |
| `revoke --repo <name>` | Declara `none` para un `--user` o `--team`, lo que quita el acceso |

## `edit property`

| Comando | Qué hace |
| --- | --- |
| `set --repo <name> --property <name> --value <value>` | Establece el valor de un repositorio. Repite `--value` en una propiedad que admite varios |
| `unset --repo <name> --property <name>` | Deja de gestionarla. GitHub conserva el valor |
| `define --property <name> --from <file>` | Define la propiedad para la organización |
| `delete --property <name>` | La declara `absent`, lo que la borra con todos sus valores |

## `edit ruleset`

```console
octoform edit ruleset create --ruleset "Protect main" --from ruleset.yml --repo example-service
```

`create` añade un conjunto de reglas y `update` sustituye uno que está declarado. Sin
`--repo` es uno de la organización, que requiere el scope `admin:org`. El fichero
contiene los campos de [un conjunto de reglas](../configuration/ruleset-rules.md):

```yaml
target_branches: [~DEFAULT_BRANCH]
block_deletion: true
block_force_push: true
```

No hay `delete`, porque la configuración no tiene forma de decirlo. Quita la entrada
del fichero y borra el conjunto de reglas en GitHub.

<a id="without-a-prompt"></a>
## Sin preguntas

`--yes` sustituye a la pregunta. Eliminar algo necesita además `--allow-destructive`;
sin `--yes`, lo confirmas escribiendo el login de la cuenta.

Un trabajo que usa `edit` cambia el fichero en su propia copia del repositorio. Haz
commit de ese cambio, o el siguiente `apply` partirá de un fichero que no lo tiene.
Para cambios que necesitan revisión, abre una pull request con el fichero y
[aplica el plan revisado](../automation/reviewed-apply.md) en su lugar.

<a id="leave-the-file-alone"></a>
## No tocar el fichero

`--no-yaml-sync` aplica el cambio y no escribe el fichero. El siguiente `apply` puede
deshacerlo, y el comando lo dice. Úsalo para algo temporal.

<a id="when-it-refuses"></a>
## Cuándo se niega

No se escribe nada, ni en el fichero ni en GitHub, cuando:

| Situación | Qué hacer |
| --- | --- |
| La configuración editada no cargaría | Corrige el valor |
| Otro fichero, o una capa más amplia, decide el valor | Edita el sitio que nombra el mensaje |
| Una lista del repositorio ocultaría la que hereda | Establece la lista entera |
| El ajuste está en un fichero fuera de la carpeta de la configuración | Edita ese fichero a mano |
| El valor pasa por un ancla, un alias o una clave de merge | Edita el fichero a mano |
| El ajuste está declarado en varios ficheros | Edítalos a mano |
| Un cambio está [bloqueado](../reference/codes.md) | Lee el motivo, como en un plan |
| El fichero es de solo lectura | Dale permiso de escritura |
| El fichero cambió mientras la pregunta estaba abierta | Vuelve a ejecutar el comando |
| GitHub cambió mientras la pregunta estaba abierta | Vuelve a ejecutar el comando |

Un fichero importado puede usarlo la configuración de otra cuenta. Cuando la edición
está en uno, el comando lo dice. Valida también las demás configuraciones.

<a id="when-something-fails-half-way"></a>
## Cuando algo falla a medias

El fichero se escribe primero, así que siempre dice lo que querías.

- **No se puede escribir el fichero.** No se envió nada a GitHub.
- **GitHub rechaza el cambio, o se interrumpe el comando.** El fichero tiene el valor
  nuevo. Ejecuta [`plan`](plan.md) para ver qué falta y [`apply`](apply.md) para
  terminarlo, o deshaz el cambio en el fichero.

Volver a ejecutar el mismo comando es seguro: lo que ya está hecho no se repite.

<a id="exit-codes"></a>
## Códigos de salida

| Código | Cuándo |
| --- | --- |
| `0` | Se hizo, o no había nada que hacer |
| `1` | Rechazaste, o nadie respondió; no se escribió nada |
| `2` | La línea de comandos, el valor o la configuración editada no son válidos |
| `3` | Falta el token, le falta un scope o se rechazó |
| `4` | La edición se rechazó o quedó bloqueada; no se escribió nada |
| `5` | Algo falló. El mensaje dice si se escribió el fichero |

Con `--format json`, el resultado tiene la clave, las líneas que cambiaron en el
fichero y el resultado de cada cambio, con un
[código estable](../reference/codes.md) cuando algo lo detuvo.

<a id="permissions"></a>
## Permisos

El token necesita lo que [`apply`](../security/credentials-and-permissions.md)
necesita para el mismo ajuste. Un token clásico necesita `repo`, y además
`admin:org` para la organización.
