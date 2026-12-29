---
title: Actualizar Octoform
description: Actualiza Octoform con la documentación correspondiente, validación de la configuración, planificación acotada y evidencia para la recuperación.
---

Trata una actualización de Octoform como un cambio en una herramienta de
gobernanza: revisa primero el comportamiento, valida la configuración contra el
paquete exacto y observa un alcance acotado antes de permitir modificaciones.

<a id="before-updating"></a>
## Antes de actualizar

1. Anota la versión instalada con tu gestor de paquetes.
2. Lee el [registro de cambios de la documentación](changelog.md) y las notas de
   las Releases de la aplicación entre el parche instalado y el de destino.
3. Consulta [qué aporta cada versión](index.md#what-each-version-brings).
4. Revisa los cambios de configuración, CLI, permisos, limitaciones y
   automatización.
5. Conserva el fichero de bloqueo y la revisión de la configuración actuales como
   punto de recuperación.

<a id="validate-the-target"></a>
## Valida el destino

Instala una versión exacta en una rama revisada o en un espacio de trabajo aislado:

```console
npm install --save-exact @hector21/octoform@1.6.1
```

Es la versión con la que se comprobó esta documentación.

Ejecuta las pruebas del proyecto y carga todas las configuraciones raíz que usas en
producción. Si un ajuste predefinido compartido sirve a varios propietarios, valida
cada raíz que lo consume y no solo el fichero del ajuste.

<a id="observe-before-mutation"></a>
## Observa antes de modificar

1. Ejecuta `audit` para confirmar el descubrimiento del propietario y de los
   repositorios.
2. Ejecuta `plan --repo <name>` sobre un repositorio representativo.
3. Inspecciona las entradas ejecutables, con aviso y bloqueadas.
4. Amplía a `--type <type>` antes de revisar el propietario completo.
5. Ejecuta `plan` sin `--repo` ni `--type` y revisa el propietario completo. Una
   ejecución acotada deja fuera los
   [cambios de organización](../configuration/organization.md), así que este es el
   único paso que los muestra.
6. Descarta cualquier fichero de plan guardado por la versión anterior.
   `apply --plan` rechaza un plan que guardó otra versión de Octoform.
7. Actualiza la automatización protegida solo después de validar de forma
   interactiva o aislada.

No te limites a comparar el formato de la consola. Confirma los repositorios
seleccionados, la política resuelta, las decisiones de capacidad, los efectos en los
endpoints y el comportamiento de recuperación.

<a id="apply-and-recover"></a>
## Aplica y recupérate

Usa la confirmación normal en la primera aplicación. Tras un fallo parcial, ejecuta un
plan nuevo porque los grupos de endpoints que tuvieron éxito no se revierten
automáticamente.

Si la versión de destino no es adecuada, restaura el paquete y el fichero de bloqueo
anteriores y vuelve a planificar. Bajar de versión el ejecutable no revierte los
valores de GitHub ya aplicados; restáuralos declarando sus valores anteriores y
revisando otro plan.

<a id="updating-to-161"></a>
## Actualizar a `1.6.1`

Desde `1.6.0`, instálala. No hace falta cambiar configuraciones, comandos ni salida.

<a id="updating-to-160"></a>
## Actualizar a `1.6.0`

Desde `1.5.x`, instálala. No hace falta cambiar configuraciones ni salida. Sin argumentos, `octoform` muestra ahora su
ayuda y sale con estado `0`; antes salía con `2`, así que un script que dependiera de ese fallo debe comprobar sus
argumentos.

<a id="updating-to-152"></a>
## Actualizar a `1.5.2`

Desde `1.5.1`, instálala. No hace falta cambiar configuraciones ni salida. `config migrate --write` ahora se niega,
con estado de salida `2`, cuando `git` no está, como en la imagen de contenedor, o falla.

<a id="updating-to-151"></a>
## Actualizar a `1.5.1`

Desde `1.5.0`, instálala. No hace falta cambiar configuraciones, comandos ni salida. En Linux, el ejecutable de la
`1.5.0` necesitaba `libatomic`; este no.

<a id="updating-to-150"></a>
## Actualizar a `1.5.0`

Desde `1.4.x`, instálala. No hace falta cambiar configuraciones, comandos ni salida.

<a id="updating-to-140"></a>
## Actualizar a `1.4.0`

Desde la `1.3.x`, instálala. No hace falta cambiar configuraciones, comandos ni salida. Un token de grano fino que
planifique `security.ai_scan` necesita además Code scanning alerts (lectura).

<a id="updating-to-132"></a>
## Actualizar a `1.3.2`

Desde la `1.3.1`, instálala. No hace falta cambiar configuraciones, comandos ni salida. Si tu programa usa la
biblioteca, da a `concurrency` un entero positivo o no la indiques.

<a id="updating-to-131"></a>
## Actualizar a `1.3.1`

Desde la `1.3.0`, instálala y ejecuta `config validate`. Ahora se rechaza una
configuración que contenga `.` o `..` como
[nombre o segmento de una ruta](../configuration/index.md#names-and-paths). Cambia
el nombre de la entrada o escribe la ruta sin él.

<a id="updating-to-101"></a>
## Actualizar a `1.0.1`

Desde la `1.0.0`, instálala y ejecuta `plan`. Dos cosas pueden verse distintas:

- Un campo vacío dentro de una lista, como `required_approvals:` en un conjunto de
  reglas, ahora significa "no gestionado". Si una ejecución de la `1.0.0` ya bajó o
  quitó algo por ello, declara el valor que quieres.
- Un nombre de equipo, una fecha `due`, una descripción o un tipo de propiedad que
  GitHub rechazaría, o cambiaría, ahora se bloquea antes de enviar nada. El mensaje
  dice qué escribir.

Vuelve a generar los planes guardados.

<a id="updating-to-100"></a>
## Actualizar a `1.0.0`

Desde la `0.9`, la configuración, los comandos y la salida no necesitan ningún
cambio. Desde una versión anterior, lee primero, en orden,
[las notas de cada versión que te saltes](updating-0.x.md).

| Si tú… | Entonces |
| --- | --- |
| Solo usas la línea de comandos | Nada. Consulta las dos filas siguientes |
| Usas planes guardados | Vuelve a generarlos |
| Ejecutas `edit` sobre un fichero de configuración de solo lectura | Dale permiso de escritura. Ahora se rechaza, con `config.not-written` |
| Decides qué hacer según el estado de salida cuando caduca un token | Un token rechazado después de haber enviado algo termina la ejecución con `5`. Si se rechaza antes, sigue terminando con `3` |
| Importas Octoform desde un programa | Consulta la tabla siguiente |
| Te quedas en `0.9` | No recibe [más correcciones](compatibility.md#older-versions). Actualiza |

Estas exportaciones se marcaron como obsoletas en la `0.6.0` y han desaparecido,
junto con los tipos que solo usaban ellas:

| Eliminada | Usa en su lugar |
| --- | --- |
| `APPLICABILITY` | `notApplicable`, que responde para una cuenta |
| `PRECEDENCE`, `collectionSemantics`, `configModel` | [`config-model.json`](https://github.com/hector-ae21/octoform/releases/download/v1.6.1/config-model.json), adjunto a cada release |
| `findCredentialShapedValue` | `loadConfig`, que rechaza una configuración que contenga una credencial |
| `parseRepoSelector`, `narrowToQualifiedRepo` | `selectOwners` y `PlanSelector` |
| `detectLimits` | `inspectCapabilities` |
| `readOrganizationRulesets`, `readPropertyDefinitions`, `readOrganizationRoles`, `resolveOwnerNames`, `readTeamMembers` | `plan`, que lee lo que declara su política |
| `setPropertyValues` | `applyPropertyValues` con los cambios de un plan |
| `putPropertySchema`, `deletePropertySchema` | `applyOrganizationChanges` con los cambios de un plan |

<a id="updating-between-versions-of-0x"></a>
## Actualizar entre versiones de `0.x`

Actualiza directamente a la `1.x` más reciente. Lee
[las notas de cada versión `0.x`](updating-0.x.md) que te saltes.
