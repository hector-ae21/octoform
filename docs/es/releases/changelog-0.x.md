---
title: Registro de cambios de 0.x
description: Qué cambió en cada versión de Octoform 0.x, desde la 0.3.0 hasta la 0.9.1. Estas versiones no reciben más correcciones.
---

Estas versiones [no reciben más correcciones](compatibility.md#older-versions). Las entradas se mantienen aquí para ayudarte a actualizar desde ellas.
Los cambios más recientes están en el [registro de cambios de `1.x`](changelog.md).

<a id="091-2026-12-25"></a>
## 0.9.1 — 2026-12-25

**Se aplica desde:** `0.9.1`
**Compatibilidad:** la configuración, los comandos y la salida son los mismos que en `0.9.0`.

Una corrección de seguridad para Windows y otra para listados que podían leerse como vacíos. Actualiza a ella
desde cualquier versión anterior.

<a id="security"></a>
### Seguridad

- **En Windows, [`config migrate --write`](../commands/config.md#config-migrate) ejecuta el `git` que encuentra
  en `PATH`.** Antes, un `git.exe` en la carpeta de la configuración podía ejecutarse en su lugar. Si lanzaste
  el comando sobre ficheros que te dio otra persona, comprueba que no tuvieran junto a ellos un programa así.

<a id="fixed"></a>
### Corregido

- **Una página que GitHub envía vacía nunca es una lista vacía.** Una lectura cuya respuesta llega sin cuerpo
  se repite y después falla. Antes, en un plan podían faltar repositorios o valores de propiedades sin decir
  nada.

La [Release 0.9.1 de la aplicación][release-091] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-091].

<a id="090-2026-12-25"></a>
## 0.9.0 — 2026-12-25

**Se aplica desde:** `0.9.0`
**Compatibilidad:** una configuración con un valor de tipo incorrecto deja de cargar. Cualquier otra conserva
su significado.

Un comando que cambia un ajuste en el fichero de configuración y en GitHub.

<a id="before-upgrading"></a>
### Antes de actualizar

- **Comprueba la configuración.** Ejecuta `octoform config validate` con la versión nueva. Se rechazan los
  valores de tipo incorrecto, como `'true'` o `yes` para un booleano, y los números que GitHub no acepta. La
  [guía de actualización](updating-0.x.md#updating-to-090) los enumera.

<a id="added"></a>
### Añadido

- [`octoform edit`](../commands/edit.md) establece un ajuste de un repositorio o una organización, o deja de
  gestionarlo. Tiene comandos propios para equipos, roles, accesos, propiedades y conjuntos de reglas.
- `octoform --version` imprime la versión.

<a id="changed"></a>
### Cambiado

- **Menos peticiones.** Una ejecución pregunta a GitHub hasta 11 veces por cada repositorio. Eran 16.
- **Agotar el límite de peticiones detiene la ejecución.** `plan` nombra los repositorios que no pudo leer, y
  `apply` no escribe nada más. Antes, cada petición restante fallaba por su cuenta.

<a id="fixed_1"></a>
### Corregido

- Renombrar la rama por defecto a un nombre que aparece en `ensure_branches` ya no planifica además crear esa
  rama.
- Lo que necesita una rama bloqueada, como su protección o su sitio de Pages, se bloquea con ella.
- Un valor de repositorio para una propiedad declarada `absent` se notifica como bloqueado.

La [Release 0.9.0 de la aplicación][release-090] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-090].

<a id="081-2026-12-25"></a>
## 0.8.1 — 2026-12-25

**Se aplica desde:** `0.8.1`
**Compatibilidad:** una configuración válida significa lo mismo que en `0.8.0`.

Una corrección de seguridad. Actualiza a ella desde cualquier versión anterior.

<a id="security_1"></a>
### Seguridad

- **Ningún mensaje repite el texto de un fichero de configuración.** Cuando un fichero YAML tenía un error, el
  error o el aviso podían mostrar la línea entera: un token escrito en ella por accidente, o caracteres que
  cambian lo que muestra el terminal. Si eso ocurrió en un trabajo cuyo log pueden leer otras personas, revoca
  el token.
- Se escapan al imprimirse más caracteres que no se ven.

<a id="fixed_2"></a>
### Corregido

- Una etiqueta YAML desconocida se notifica como un aviso de la ejecución, con el código
  [`config.yaml-warning`](../reference/codes.md).

La [Release 0.8.1 de la aplicación][release-081] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-081].

<a id="080-2026-12-25"></a>
## 0.8.0 — 2026-12-25

**Se aplica desde:** `0.8.0`
**Compatibilidad:** los ficheros de configuración de `0.7` siguen funcionando y planifican los mismos cambios.
Los scripts que usan los comandos `members` pueden necesitar una opción más.

Acciones que ocurren una vez, como lanzar un workflow, y los ajustes de la revisión de código de Copilot.

<a id="before-upgrading_1"></a>
### Antes de actualizar

- **Los comandos `members` actúan sobre una cuenta.** Nómbrala con `--owner` cuando la configuración declare
  varias.
- **`members remove` y `members convert` son destructivos.** Los confirmas con el login de la cuenta, y `--yes`
  necesita `--allow-destructive`.

<a id="added_1"></a>
### Añadido

- [Operaciones](../commands/ops.md): `octoform ops` actúa una sola vez sobre un workflow, una ejecución, un
  runner, una entrega de webhook, un límite de interacción o un miembro. Nunca forman parte de un plan.
- [`octoform inspect apps`](../commands/inspect.md#inspect-apps): las GitHub Apps instaladas en la
  organización.
- [Secretos de Codespaces](../configuration/secrets.md) de un repositorio y de una organización.
- Ajustes de la [revisión de código de Copilot](../configuration/copilot.md) de un repositorio y de una
  organización.
- El [límite de pull requests](../configuration/interactions.md): cuántas pull requests abiertas puede tener
  una persona.

<a id="fixed_3"></a>
### Corregido

- Una opción desconocida se notifica sin el valor escrito tras su `=`.
- Los caracteres que cambian la dirección del texto, o que no se ven, se escapan al imprimirse.
- En una configuración se reconocen más formas de token de GitHub, y entonces no carga.

La [Release 0.8.0 de la aplicación][release-080] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-080].

<a id="070-2026-12-25"></a>
## 0.7.0 — 2026-12-25

**Se aplica desde:** `0.7.0`
**Compatibilidad:** los ficheros de configuración de `0.6` siguen funcionando y planifican los mismos cambios.
Solo hay que volver a generar un plan guardado por `0.6`.

Secretos, webhooks, GitHub Pages y los ajustes de seguridad de una organización entera.

<a id="added_2"></a>
### Añadido

- [Secretos](../configuration/secrets.md) de repositorios, entornos, organizaciones y Dependabot. La
  configuración nombra una variable de entorno, nunca el valor, y `updated_since` vuelve a enviar el valor.
- [Acceso de Dependabot](../configuration/dependabot.md): qué repositorios privados de una organización puede
  leer.
- [Webhooks](../configuration/webhooks.md) de un repositorio y de una organización.
- [Autolinks](../configuration/autolinks.md) y [claves de despliegue](../configuration/deploy-keys.md).
- [GitHub Pages](../configuration/pages.md): cómo se compila el sitio, su dominio y HTTPS.
- [Opciones de la configuración por defecto de CodeQL](../configuration/security-settings.md#options-of-the-codeql-default-setup),
  más ajustes de secret scanning y quién aprueba un bypass de la protección de push.
- [Ajustes de seguridad de la organización](../configuration/organization-security.md): configuraciones de
  seguridad, releases inmutables y patrones de protección de push.
- El nivel de riesgo [`cost`](../commands/plan.md), para un cambio que puede usar licencias de pago. Aplicarlo
  requiere la misma autorización que un cambio destructivo.

<a id="changed_1"></a>
### Cambiado

- **Incompatible:** abrir un entorno de `deploy_from: protected_branches` a `any` es destructivo, como ya lo
  era abrirlo desde una lista de ramas.
- Hacer privado un repositorio público es `cost` cuando `code_security` o `advanced_security` está activado o
  declarado.
- [Hacer público un repositorio](../configuration/repository-settings.md#visibility) ya no espera a las
  variables de sus entornos. Su sitio de Pages y más ajustes de seguridad van después.

La [Release 0.7.0 de la aplicación][release-070] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-070].

<a id="060-2026-12-25"></a>
## 0.6.0 — 2026-12-25

**Se aplica desde:** `0.6.0`
**Compatibilidad:** los ficheros de configuración siguen funcionando. Node.js 22, la salida JSON y las
ejecuciones desatendidas que eliminan algo requieren atención: lee antes **Antes de actualizar**.

Ajustes de GitHub Actions, entornos completos, tokens de GitHub App y una salida JSON estable para todos los
comandos.

<a id="before-upgrading_2"></a>
### Antes de actualizar

- **Se requiere Node.js 22 o posterior.**
- **`--yes` ya no autoriza cambios destructivos.** Añade
  [`--allow-destructive`](../commands/apply.md#destructive-changes) donde sean intencionados.
- **Hacer público un repositorio es un [cambio destructivo](../configuration/repository-settings.md#visibility).**
  Una ejecución desatendida necesita `--allow-destructive` para ello.
- **`imports` solo lee ficheros `.yml`, `.yaml` y `.json`.**
- **`classify --apply` y `properties sync` preguntan antes.** Las ejecuciones desatendidas necesitan `--yes`.
- **La salida JSON tiene una forma nueva.** Consulta
  [cómo adaptar un script](updating-0.x.md#scripts-that-read-the-json-output).
- **Un entorno sin `reviewers` conserva los guardados.** `reviewers: []` los quita.
- **Una opción o una palabra que un comando no usa es un error**, igual que una lista que nombra dos veces una
  entrada.

El [procedimiento de actualización](updating-0.x.md#updating-to-060) tiene la lista completa.

<a id="added_3"></a>
### Añadido

- [Ajustes de Actions de un repositorio](../configuration/actions.md) y
  [de una organización](../configuration/organization-actions.md): qué se puede ejecutar, el token de workflow,
  los forks, la retención, el sujeto de OpenID Connect, los grupos de runners y las variables.
- [Entornos](../configuration/environments.md): revisores de equipo, tiempo de espera, ramas y etiquetas de
  Git de despliegue, apps de protección, variables y eliminación.
- Todos los comandos funcionan con el token de una [GitHub App](../automation/github-app.md).
- `--format json` funciona con [todos los comandos](../commands/execution-contract.md#json-output), con un
  [código](../reference/codes.md) estable en cada error, aviso y cambio bloqueado.
- `apply` cuenta los cambios por riesgo y marca los que importan.
- Las lecturas se repiten tras un fallo de red, y se espera a que pase un límite de peticiones corto. Un cambio
  nunca se vuelve a enviar tras un fallo así, porque puede haber surtido efecto.

<a id="changed_2"></a>
### Cambiado

- Un cambio bloqueado dice por qué algo no se pudo leer.
- Un fichero planificado muestra su tamaño y su resumen, y un plan guardado se rechaza si el fichero cambia.
- Un plan guardado se escribe completo, y solo su propietario puede leerlo.
- Quitar un equipo, un rol o una concesión `admin` se bloquea cuando dejaría fuera a la cuenta que ejecuta
  Octoform, también cuando esa cuenta tiene el acceso a través de un equipo.
- Las peticiones usan la versión `2026-03-10` de la API REST de GitHub.
- Un repositorio se hace público solo después de sus conjuntos de reglas, protección de ramas, accesos y
  entornos planificados. Si uno de ellos falla, sigue siendo privado.
- Desactivar un [ajuste de seguridad](../configuration/security-settings.md) es `sensitive`.

<a id="fixed_4"></a>
### Corregido

- El texto que procede de GitHub o de la configuración no puede actuar sobre el terminal.
- Un rol de organización que se tiene solo a través de un equipo ya no se planifica para revocarlo a la
  persona.
- `apply <name>` ya no se aplica a todos los repositorios. Una palabra que un comando no admite es un error.
  Usa [`--repo`](../commands/index.md#narrowing-a-run) para un solo repositorio.
- Un equipo que llega a un repositorio mediante un rol de organización ya no se planifica para quitarlo en cada
  ejecución. El cambio se
  [bloquea con el motivo](../configuration/access.md#access-that-does-not-come-from-the-repository).
- Una etiqueta, un entorno o un rol que solo difiere en mayúsculas es el mismo, como en GitHub.
- Los conjuntos de reglas, el acceso de equipos, los ficheros y la protección de ramas esperan a la propiedad,
  el equipo o la rama que crea la misma ejecución.
- `permissions.json` declara los permisos que enumeran los propios datos de GitHub. Los tokens creados a partir
  del fichero anterior se rechazaban en algunas operaciones.
- `apply --plan` comprueba los scopes clásicos del token antes de empezar, como hace `apply`. Este e
  `inspect capabilities` avisan además cuando quedan pocas peticiones a la API.

<a id="security_2"></a>
### Seguridad

- Un [fichero semilla](../configuration/files.md) tiene que ser un fichero normal dentro de la carpeta de su
  configuración, también siguiendo enlaces, y fuera de `.git`. Antes, un enlace podía publicar cualquier
  fichero que la ejecución pudiera leer.
- `apply --plan` rechaza un fichero del que se ha quitado un cambio que otro espera, o que contiene dos veces
  un cambio o una cuenta.
- `apply --plan` muestra qué configuración usa el plan, y
  [`--config`](../commands/apply.md#pin-the-configuration) rechaza cualquier otra.
- Un token con un espacio, un salto de línea o un carácter de control en su interior se rechaza y nunca se
  imprime.
- El nombre de un repositorio renombrado o transferido se bloquea en lugar de seguirlo hasta el otro
  repositorio.
- El `repository` de un [workflow obligatorio](../configuration/ruleset-rules.md) tiene que ser `owner/name`.
  Un nombre a secas podía llegar al repositorio de otra persona.

La [Release 0.6.0 de la aplicación][release-060] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-060].

<a id="052-2026-12-24"></a>
## 0.5.2 — 2026-12-24

**Se aplica desde:** `0.5.2`
**Compatibilidad:** los ficheros de configuración existentes siguen funcionando. Una ejecución que no nombra a
nadie en una lista autoritativa termina con `4` en lugar de ignorarla: lee antes **Antes de actualizar**.

Una versión correctiva para organizaciones. Actualiza si una configuración da un rol de organización a equipos
con `authoritative: true`.

<a id="before-upgrading_3"></a>
### Antes de actualizar

- **Una lista autoritativa que no nombra a nadie ahora se bloquea**, en un
  [equipo](../configuration/teams.md#authoritative-and-its-two-guards) y en un
  [rol](../configuration/roles.md#authoritative-and-its-two-guards). Un trabajo que terminaba con `0` puede
  terminar con `4`.
- **Un rol autoritativo que enumera solo `teams` ahora puede bloquearse.** Añade a `users` la cuenta que usa la
  ejecución si tiene el rol directamente.
- **Un plan guardado por `0.5.1` se
  [rechaza](../commands/apply.md#applying-a-saved-plan).** Vuelve a planificar con la versión nueva.

El [procedimiento de actualización](updating-0.x.md#updating-to-052) indica quién necesita esta versión y cómo
puede diferir un plan sin cambios.

<a id="fixed-authoritative-teams-and-roles"></a>
### Corregido: equipos y roles autoritativos

- Un [rol autoritativo](../configuration/roles.md#authoritative-and-its-two-guards) que enumera solo `teams` ya
  no revoca el rol a la cuenta con la que está autenticada la ejecución. Cuando esa cuenta tiene el rol
  directamente, el rol se notifica como bloqueado. Añade la cuenta a `users` para aplicar el resto.
- Corrección sobre `0.5.1`: con la cuenta del token desconocida, un rol autoritativo aún podía revocarse a
  equipos. Esas revocaciones ahora se bloquean, como ya ocurría con las de usuarios.
- Un rol o una pertenencia a equipo autoritativos que no nombran a nadie se notifican como bloqueados, y la
  ejecución termina con `4`. Antes se ignoraban sin decir nada.

<a id="fixed-planning"></a>
### Corregido: planificación

- Un valor declarado con su valor por defecto ya no planifica un cambio en cada ejecución. En los
  [conjuntos de reglas](../configuration/ruleset-rules.md#rules), eso es una regla de patrón con
  `negate: false` o un `name` vacío, una clave de una regla desactivada y un `copilot_code_review` declarado en
  parte.
- Lo mismo ocurre con un ajuste de la
  [protección de ramas clásica](../configuration/branch-protection.md#what-an-update-keeps) que la escritura no
  envía, con un `bypass_pull_request_allowances` vacío y con `values_editable_by: org_actors` en una
  [propiedad personalizada](../configuration/custom-properties.md) que no guarda editores.
- Un conjunto de reglas bloqueado por un
  [actor con excepción](../configuration/ruleset-rules.md#names-are-resolved-while-reading) nombra los actores que
  declaró la política en lugar de solo sus tipos.

La [Release 0.5.2 de la aplicación][release-052] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-052].

<a id="051-2026-12-24"></a>
## 0.5.1 — 2026-12-24

**Se aplica desde:** `0.5.1`
**Compatibilidad:** los ficheros de configuración existentes siguen funcionando, salvo que dos entradas del
mismo mapa solo difieran en mayúsculas, lo que ahora es un error. Un fichero sin cambios puede planificar
cambios que antes no planificaba, y cambiaron algunos códigos de salida y formas del JSON: lee antes
**Antes de actualizar**.

Una versión correctiva. Lo que `0.5.0` anunció para organizaciones ya surte efecto, un plan guardado aplica
exactamente lo que registró y una actualización ya no pierde ajustes que la política no menciona.

<a id="before-upgrading_4"></a>
### Antes de actualizar

- **El [bloque `organization`](../configuration/organization.md) ahora surte efecto.** `0.5.0` lo validaba y
  después lo descartaba antes de planificar, estuviera donde estuviera. Una configuración que ya declare uno
  puede planificar cambios de organización por primera vez.
- **Los `access` y `properties` heredados ahora se
  [combinan clave a clave](../configuration/document-composition.md#how-layers-combine)** entre `defaults`,
  `types`, `repos`, políticas con nombre e importaciones. Un repositorio que añadía una concesión perdía todas
  las que heredaba, así que pueden aparecer concesiones y valores heredados en el siguiente plan.
- **Un [bloque vacío](../configuration/document-composition.md#empty-is-not-null) no dice nada** en lugar de
  cancelar lo que hereda, lo que también puede devolver ajustes heredados al plan.
- **Un plan guardado por `0.5.0` se [rechaza](../commands/apply.md#applying-a-saved-plan).** Vuelve a planificar
  con la versión nueva.

Ejecuta `octoform plan` y lee cada cambio antes de aplicar por primera vez. El
[procedimiento de actualización](updating.md) tiene los pasos.

<a id="fixed-configuration"></a>
### Corregido: configuración

- Un propietario declarado sin nada debajo ya no termina la ejecución con un `TypeError`, y una clave como
  `constructor` se notifica como desconocida.
- Los
  [logins, propietarios, slugs de equipos y nombres de repositorios](../configuration/selection-and-precedence.md#names-and-letter-case)
  coinciden con cualquier combinación de mayúsculas, como en GitHub. Un miembro de equipo escrito con otras
  mayúsculas se planificaba como un alta y una baja.
- [`config migrate`](../commands/config.md#config-migrate) mueve `organization` bajo su propietario con las
  demás claves de ámbito de propietario.

<a id="fixed-what-an-update-keeps"></a>
### Corregido: lo que conserva una actualización

- [Actualizar un conjunto de reglas](../configuration/ruleset-rules.md#what-an-update-keeps) conserva su
  `enforcement` guardado y sus exclusiones de refs cuando la política no declara ninguno, y los parámetros de
  reglas que Octoform no modela. Podía activar un conjunto de reglas desactivado.
- Una comprobación de estado obligatoria conserva la aplicación a la que está ligada, en conjuntos de reglas y
  en la [protección de ramas clásica](../configuration/branch-protection.md).
- Escribir una [propiedad personalizada](../configuration/custom-properties.md) de texto conserva su `regex`.
- Cambiar los revisores de un [entorno](../configuration/environments.md) conserva su temporizador de espera,
  su ajuste de autorrevisión y su política de ramas. El cambio se bloquea cuando no se pueden leer.
- Una actualización planificada de un conjunto de reglas o de una rama protegida describe lo que se guardará.
  Los ajustes conservados parecían eliminados.

<a id="fixed-planning-and-applying"></a>
### Corregido: planificación y aplicación

- [`apply --plan`](../commands/apply.md#applying-a-saved-plan) aplica el fichero completo. Los cambios de
  organización y los valores de propiedades se quedaban fuera sin decir nada, y los conjuntos de reglas de
  repositorio fallaban.
- `apply --plan` lee GitHub de nuevo antes de escribir. Cuando un cambio guardado ya no es lo que produciría un
  plan nuevo, no se aplica nada a ningún propietario. También rechaza un fichero que nombra un propietario que
  la configuración no declara.
- [`plan --out`](../commands/plan.md#saving-a-plan) no guarda nada cuando un propietario no se puede
  planificar, y nombra los repositorios que no pudo leer.
- Cada cambio planificado termina con un resultado, y un conjunto de reglas que nombra a alguien cuyo id se
  desconoce falla en lugar de enviarse sin él.
- Tras
  [renombrar un repositorio](../configuration/repository-settings.md#the-four-guarded-changes), el resto de sus
  cambios usa el nombre nuevo. Un equipo declarado con `rename_from` lee sus miembros bajo el slug que aún
  tiene.
- Los conjuntos de reglas y los entornos de repositorio se leen en todas las páginas. Uno que estuviera más
  allá de la primera se planificaba como nuevo.
- Una lectura fallida ya no se toma por una ausente: se notifica como que no se pudo leer, y no se planifica
  nada a partir de ella.
- [`classify --apply`](../commands/classify.md) no escribe nada cuando no se pueden leer los valores de
  propiedad actuales, y omite un repositorio cuando no se puede leer un fichero que sus reglas necesitan.

<a id="fixed-running-the-command-line"></a>
### Corregido: ejecución de la línea de comandos

- Los [códigos de salida](../commands/execution-contract.md#exit-codes) siguen su significado publicado. Un
  error inesperado termina con `5` en lugar de `1`, un YAML no válido termina con `2` y `apply` ya no termina
  con `0` cuando no pudo leer un repositorio.
- Con [`--format json`](../commands/execution-contract.md#json-output), la salida estándar es exactamente un
  documento JSON. Para varios propietarios, `data` es una lista con una entrada por cada uno, incluidos los que
  fallaron.
- [`--fail-fast`](../commands/index.md#stopping-at-the-first-failure) se detiene tras un propietario cuyos
  cambios fallaron, no solo tras uno al que no se pudo llegar, y nombra los propietarios que no ejecutó.
- [`audit`](../commands/audit.md) respeta `--repo`.
- `audit`, `plan`, `classify` sin `--apply` e `inspect members` se ejecutan con
  [un token sin usuario detrás](../getting-started/authentication.md#tokens-of-a-github-app), como el que
  proporciona GitHub Actions.
- Una petición de confirmación cuya entrada termina sin respuesta cuenta como un no, en lugar de esperar para
  siempre.

<a id="changed_3"></a>
### Cambiado

- `--owner`, `--repo` y `--type` se rechazan junto a `apply --plan`, donde antes se ignoraban.
- Una ejecución [acotada con `--repo` o `--type`](../commands/index.md#narrowing-a-run) deja fuera los cambios
  de organización y lo indica. Una organización se planifica aunque ningún repositorio coincida.
- Lo que no se pudo leer termina con `4` en `plan`, `apply`, `audit` y `classify`. Un token rechazado para un
  propietario termina con `3`. Cuando los propietarios terminan de forma distinta, gana el estado más grave:
  `5`, `3`, `2`, `4`, `1`, `0`.
- Un `--repo` que no existe, un `--type` que la configuración nunca menciona y `--format json` en un comando sin
  salida JSON terminan con `2`.
- `plan`, `apply` y `audit` notifican los repositorios archivados como omitidos. `plan` ya no lee uno salvo que
  su política lo desarchive.
- Dos entradas del mismo mapa que solo difieren en mayúsculas, como los propietarios `Acme` y `acme`, son un
  error de configuración que nombra ambas.
- Cuando la cuenta del token es desconocida, Octoform bloquea
  [todo lo que pudiera eliminar la última vía de vuelta](../security/index.md). Rebajar el acceso de
  administración de la cuenta con la que se ejecuta se bloquea, como ya ocurría al quitarlo.
- Cambiaron varios [tipos y valores de retorno de la librería](../reference/index.md#what-changed-in-051).
- La [superficie de la API de GitHub](../reference/github-api-surface.md) revisada pasa a la descripción REST
  del 2026-12-22 y a las mutaciones GraphQL del 2026-12-24: 1,428 operaciones, 91 de ellas nuevas. No se
  eliminó nada que llame Octoform.

La [Release 0.5.1 de la aplicación][release-051] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-051].

<a id="050-2026-08-16"></a>
## 0.5.0 — 2026-08-16

**Se aplica desde:** `0.5.0`
**Compatibilidad:** todos los ficheros de configuración existentes siguen funcionando. Cambiaron dos formas
exportadas, y varias correcciones cambian lo que una ejecución hace con un fichero que no has editado: consulta
**Cambiado** y **Corregido**.

Octoform ahora gobierna la cuenta que está por encima de los repositorios además de los propios repositorios, y
completa la superficie de repositorio que había empezado.

<a id="added-the-organization-itself"></a>
### Añadido: la propia organización

- Un [bloque `organization`](../configuration/organization.md), que se planifica y aplica como cualquier otro
  cambio en lugar de mediante un comando propio. Su perfil, y lo que pueden hacer los miembros sin pedir
  permiso: el permiso base, lo que pueden crear, los forks, Pages, la firma de commits desde la web, las claves
  de despliegue y los proyectos.
- El permiso base y los interruptores de creación se notifican como `sensitive`, porque llegan a todos los
  repositorios de la organización, incluidos los que ninguna política nombra. La organización se aplica antes
  que cualquier repositorio, de modo que un mínimo rebajado nunca es, ni por un momento, más amplio de lo que
  pide el fichero.
- [Definiciones de propiedades personalizadas](../configuration/custom-properties.md) bajo
  `organization.properties`. El endpoint de escritura reemplaza en lugar de parchear, así que primero se lee la
  definición actual y se conservan todos los campos sobre los que la configuración no dice nada.
- [Conjuntos de reglas de organización](../configuration/organization-rulesets.md) bajo
  `organization.rulesets`: las mismas reglas que puede llevar un repositorio, apuntadas a repositorios
  seleccionados por nombre o por valor de propiedad personalizada. Todos son `sensitive`.
- [Equipos](../configuration/teams.md) bajo `organization.teams`, con el slug como clave y con anidamiento. Un
  equipo hijo espera a un padre que crea la misma ejecución, y se bloquea en lugar de intentarse cuando esa
  creación falla.
- Pertenencia a equipos bajo `organization.teams.<slug>.membership`: aditiva salvo que el bloque diga
  `authoritative`, y una invitación pendiente cuenta como alguien a quien ya se ha pedido.
- [Asignación de roles de organización](../configuration/roles.md) bajo `organization.roles`, que concede y
  revoca un rol a usuarios y equipos.
- [`octoform inspect members`](../commands/members.md): propietarios, miembros, colaboradores externos,
  invitaciones en espera y fallidas, y qué personas que nombra la configuración no están en ninguna parte de la
  organización.
- [`octoform members invite`, `remove` y `convert`](../commands/members.md): un login por invocación, y cada
  uno dice lo que va a hacer y pregunta antes.

<a id="added-the-repository-surface-completed"></a>
### Añadido: la superficie de repositorio, completada

- Todos los [tipos de regla, destinos y condiciones de los conjuntos de reglas](../configuration/ruleset-rules.md),
  modelados en una sola tabla de la que derivan la lectura, la escritura y la comparación.
- [Actores con excepción de los conjuntos de reglas](../configuration/ruleset-rules.md#bypass-actors) (usuarios,
  equipos, apps, roles de repositorio, claves de despliegue y administradores de la organización), resueltos por
  nombre al leer, de modo que un nombre desconocido es una línea bloqueada en el plan y no una excepción lanzada
  a mitad de la aplicación.
- [Protección de ramas clásica](../configuration/branch-protection.md) bajo `branch_protection`. Una rama
  gobernada a la vez por la protección y por un conjunto de reglas queda bloqueada en ambos lados.
- [`access.users` y `access.teams`](../configuration/access.md), leyendo las invitaciones pendientes para que
  una concesión a alguien que aún no es colaborador no se reenvíe en cada ejecución. La revocación se escribe
  `none`.
- [Etiquetas, hitos](../configuration/collections.md) y valores de propiedades personalizadas de repositorio,
  con `rename_from` y `mode: absent`.
- [`repo.visibility`, `repo.archived`, `repo.template` y el cambio de nombre de repositorios](../configuration/repository-settings.md#the-four-guarded-changes).
  Desarchivar se envía primero y todo lo espera; archivar se envía al final y solo si todo lo demás tuvo éxito.
- Los [cuatro ajustes de repositorio que solo expone GraphQL](../configuration/repository-settings.md#settings-that-only-graphql-exposes).
  `features.discussions` ahora se puede cambiar en lugar de estar siempre bloqueado.
- Valores por defecto de los mensajes de merge y `security.immutable_releases`.
- Un [aviso](../configuration/security-settings.md#codeql-setup-boundary) cuando
  `security.code_scanning_default_setup` desactivaría un workflow que sube resultados de code scanning, algo que
  GitHub rechaza sin que ninguna de las dos partes informe de un fallo.
- Un [grafo de dependencias de recursos](../architecture/behavior/owner-reconciliation.md): el orden de
  aplicación sale del grafo y no del orden en que estén escritos los pasos, y un dependiente cuyo requisito
  previo falló se bloquea en lugar de intentarse.
- [`octoform inspect capabilities --repo <name>`](../commands/inspect.md#one-repository-at-a-time).
- Un [transporte GraphQL](../architecture/software/container-view.md#two-transports-one-vocabulary),
  normalizado respecto al de REST.

<a id="changed_4"></a>
### Cambiado

- **`Change.repo` ahora es opcional.** Un ajuste de organización no tiene ningún repositorio que nombrar. Los
  llamantes programáticos que leen `change.repo` como cadena tienen que gestionar su ausencia.
- **`planOrganization`, `setPropertyValues` y `putPropertySchema` admiten argumentos distintos.**
- `classify --apply` y `properties sync` envían treinta repositorios por petición. Ninguno lo hacía, y superar
  ese límite es el caso habitual en una organización lo bastante grande para querer alguno de los dos comandos.

<a id="fixed_5"></a>
### Corregido

- **`properties sync` ya no borra los campos sobre los que no dice nada.** Enviaba solo los valores permitidos,
  lo que en una propiedad ya existente restablecía su descripción, su valor por defecto y quién puede editarla:
  en cada ejecución y en silencio.
- **Actualizar un conjunto de reglas ya no borra las reglas que Octoform no modela, ni las que la política no
  menciona.** La actualización reemplaza la lista completa de reglas, y lo que no se devolvía se eliminaba sin
  que nada en el plan lo dijera.
- **Una clave de conjunto de reglas no declarada ya no se trata como una petición del valor por defecto de
  GitHub**, lo que hacía que cada ejecución ofreciera quitar aprobaciones y protecciones que nadie había pedido.
- Dos listas distintas de objetos de la misma longitud ya no se comparan como idénticas al comparar un conjunto
  de reglas.
- Un fichero sembrado se lee como bytes, así que un fichero que no sea texto UTF-8 válido ya no se corrompe, y
  su existencia se comprueba en la rama donde se crearía y no en la rama por defecto.
- Los pasos de temas, de interruptores PUT/DELETE, de code scanning y de cambio de nombre de rama registran sus
  fallos, así que lo que depende de ellos se bloquea en lugar de intentarse.
- [`config migrate`](../commands/config.md) mueve un bloque `repos` de la raíz de un fichero importado bajo la
  cuenta que declara el fichero raíz, en lugar de rechazar toda la migración.

La [Release 0.5.0 de la aplicación][release-050] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-050].

<a id="041-2026-08-15"></a>
## 0.4.1 — 2026-08-15

**Se aplica desde:** `0.4.1`
**Compatibilidad:** no cambió ninguna clase de salida, esquema ni firma exportada. Todos los cambios corrigen lo
que un comando notifica o rechaza.

Surgieron de ejecutar `0.4.0` contra configuraciones reales de varias cuentas y no contra datos de prueba.

<a id="fixed_6"></a>
### Corregido

- [`config migrate`](../commands/config.md) ya no produce una configuración que no carga. Convertía el `owner`
  del fichero raíz en `owners` dejando un bloque `repos` en la raíz de un fichero importado, que se acepta junto
  a `owner` y se rechaza junto a `owners`. Ahora se detiene, nombra los ficheros que hay que mover primero y no
  escribe nada.
- Un ajuste cuyo valor actual no se pudo leer se explica a partir de lo observado y no de un plan comercial
  supuesto. Cuando la visibilidad del repositorio resuelve la cuestión, el motivo la nombra.
- Un [plan](../commands/plan.md#reading-the-summary) indica cuántos repositorios tienen trabajo bloqueado, en
  lugar de dejar contados solo como cambiados los que además tienen cambios.

<a id="added_4"></a>
### Añadido

- `PlanSummary` gana `blockedRepositories`: los repositorios con al menos un cambio bloqueado, hayan cambiado
  además o no.

<a id="040-2026-08-15"></a>
## 0.4.0 — 2026-08-15

**Se aplica desde:** `0.4.0`
**Compatibilidad:** todos los ficheros de configuración existentes conservan exactamente su significado y
producen los mismos planes. Cambiaron dos contratos: consulta **Cambiado** más abajo.

<a id="added_5"></a>
### Añadido

- Una configuración puede describir varias cuentas de GitHub. Un mapa `owners` en la raíz, con el login como
  clave, sustituye a un fichero por cuenta, y la raíz del fichero contiene lo que esas cuentas comparten.
- Un campo `version` en la raíz indica contra qué contrato de configuración está escrito un fichero. `1` es el
  único valor aceptado, y es obligatorio siempre que se usa `owners`.
- Un mapa `policies` en la raíz declara fragmentos de política con nombre y reutilizables que cualquier capa
  incorpora antes de sus propias claves.
- `--owner <login>`, que se puede repetir, acota una ejecución a las cuentas nombradas y rechaza un login que la
  configuración no declara. `--repo` admite un nombre cualificado `owner/name`.
- `--strict` hace fallar una ejecución cuando una declaración no se aplica a la cuenta que la declaró.
- [`octoform config validate`](../commands/config.md) y
  [`octoform config migrate`](../commands/config.md), ambos sin conexión.
- [`octoform inspect config`](../commands/inspect.md) y
  [`octoform inspect capabilities`](../commands/inspect.md).
- Las respuestas sobre capacidades incluyen estado, motivo, origen y momento de la observación en lugar de un
  simple booleano, así que un `404` opaco ya no se lee igual que una denegación confirmada.
- El descubrimiento de propietarios resuelve el tipo de cada cuenta y la identidad numérica que GitHub le
  asigna, que es la identidad que sobrevive a un cambio de nombre.
- `--concurrency <n>` limita los repositorios que se procesan a la vez por cuenta, y un fallo en una cuenta ya
  no aborta las demás; `--fail-fast` recupera la detención en el primer fallo.
- [`plan --out`](../commands/plan.md#saving-a-plan) guarda un plan versionado y
  [`apply --plan`](../commands/apply.md#applying-a-saved-plan) realiza exactamente ese plan o lo rechaza con un
  motivo concreto.
- `--format json` envuelve la salida en un sobre versionado en `plan` y en los dos comandos `inspect`.
- La versión fijada de la API REST se envía ahora en todas las peticiones.

<a id="changed_5"></a>
### Cambiado

- **Los códigos de salida son un conjunto cerrado de seis clases.** `audit` ahora termina con `1` cuando informa
  de hallazgos, en lugar de `0`, y `apply` sigue las mismas clases. Un pipeline que comprobara el éxito sin
  inspeccionar el código fallará ahora ante una desviación, que es el comportamiento previsto. Consulta el
  [contrato de ejecución](../commands/execution-contract.md#exit-codes).
- **La API programática cambió.** `loadConfig` devuelve una configuración resuelta con un ámbito por
  propietario, así que `config.owner` pasa a ser `config.owners[n].owner`; `planRepo` recibe la cuenta como
  primer argumento; y `PlanOptions.rulesetCapability` sustituye a `rulesetsEnforcedOnPrivate`. Los ficheros de
  configuración no se ven afectados.

<a id="security_3"></a>
### Seguridad

- Las credenciales proceden de un token o proveedor de tokens explícito, después de `GITHUB_TOKEN`, después de
  `GH_TOKEN` y de ningún otro sitio. Un valor con forma de credencial en un fichero de configuración se rechaza
  al cargarlo, nombrando la ruta YAML sin repetir el valor.
- Un propietario declarado se comprueba contra el formato de login de GitHub, así que uno que lleve un separador
  de ruta, un carácter de control o un homoglifo falla con el motivo en lugar de con un `404` opaco a mitad de
  la ejecución.
- Los caracteres de control de todo lo que se lee de GitHub (nombres de repositorios, descripciones, temas,
  valores de propiedades, errores de la API) se escapan antes de imprimirse, así que un valor manipulado no
  puede reescribir el informe ni imitar la petición de confirmación.

<a id="032-2026-08-14"></a>
## 0.3.2 — 2026-08-14

**Se aplica desde:** `0.3.2`
**Compatibilidad:** solo mantenimiento; no requiere ninguna migración de configuración, CLI, API pública,
capacidades, permisos ni plan/apply.

<a id="changed_6"></a>
### Cambiado

- Se unificaron las comprobaciones deterministas de formato, verificación, referencia generada, pruebas,
  compilación y paquete empaquetado.
- Se endurecieron los workflows de pull request y de publicación con actions fijadas, permisos explícitos,
  tiempos límite, concurrencia y cobertura de Node.js 20, 22 y 24.
- Se añadieron la revisión de dependencias, CodeQL, la verificación de secret scanning y una detección
  programada de solo lectura de la desviación de los contratos REST y GraphQL.
- Se impuso TSDoc válido en los comentarios de producción y de herramientas escritos a mano.
- Se publicaron artefactos de release deterministas de TypeDoc, esquema de configuración, CLI, capacidades,
  permisos, API de GitHub y SHA-256.
- La guía de producto que se mantiene pasó a este sitio de documentación dedicado.

La [Release 0.3.2 de la aplicación][release-032] contiene la evidencia del paquete y el
[manifiesto SHA-256][checksums-032].

<a id="031-2026-08-12"></a>
## 0.3.1 — 2026-08-12

**Se aplica desde:** `0.3.1`

<a id="fixed_7"></a>
### Corregido

- Los repositorios privados de cuentas personales ya no tienen sus conjuntos de reglas de repositorio
  bloqueados solo porque los conjuntos de reglas de ámbito de organización no estén disponibles. La
  planificación sondea la capacidad para el repositorio y el token actual sin fijar nombres de planes
  comerciales.

Consulta [ramas y conjuntos de reglas](../configuration/branches-and-rulesets.md) para conocer la frontera
operativa y [la Release 0.3.1][release-031] para el registro inmutable de la aplicación.

<a id="030-2026-08-10"></a>
## 0.3.0 — 2026-08-10

**Se aplica desde:** `0.3.0`

<a id="added_6"></a>
### Añadido

- Se pueden reconciliar los revisores de entornos existentes; un revisor que sea un equipo sigue siendo una
  operación bloqueada porque el modelo de `0.3` resuelve los revisores declarados como usuarios.
- El modelo de dominio documenta la política declarada, el estado observado del repositorio y los cambios
  planificados.

<a id="changed_7"></a>
### Cambiado

- `RepoStructure.environments` pasó de `string[]` a `ExistingEnvironment[]`. Afecta a los consumidores
  programáticos directos de `getRepoDetail`; la CLI y la configuración YAML siguen siendo compatibles.

Consulta [la Release 0.3.0][release-030] para el registro inmutable de la aplicación.

[checksums-032]: https://github.com/hector-ae21/octoform/releases/download/v0.3.2/SHA256SUMS
[checksums-052]: https://github.com/hector-ae21/octoform/releases/download/v0.5.2/SHA256SUMS
[checksums-090]: https://github.com/hector-ae21/octoform/releases/download/v0.9.0/SHA256SUMS
[checksums-081]: https://github.com/hector-ae21/octoform/releases/download/v0.8.1/SHA256SUMS
[release-081]: https://github.com/hector-ae21/octoform/releases/tag/v0.8.1
[checksums-080]: https://github.com/hector-ae21/octoform/releases/download/v0.8.0/SHA256SUMS
[checksums-070]: https://github.com/hector-ae21/octoform/releases/download/v0.7.0/SHA256SUMS
[checksums-060]: https://github.com/hector-ae21/octoform/releases/download/v0.6.0/SHA256SUMS
[release-091]: https://github.com/hector-ae21/octoform/releases/tag/v0.9.1
[checksums-091]: https://github.com/hector-ae21/octoform/releases/download/v0.9.1/SHA256SUMS
[release-090]: https://github.com/hector-ae21/octoform/releases/tag/v0.9.0
[release-080]: https://github.com/hector-ae21/octoform/releases/tag/v0.8.0
[release-070]: https://github.com/hector-ae21/octoform/releases/tag/v0.7.0
[release-060]: https://github.com/hector-ae21/octoform/releases/tag/v0.6.0
[release-052]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.2
[checksums-051]: https://github.com/hector-ae21/octoform/releases/download/v0.5.1/SHA256SUMS
[release-051]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.1
[checksums-050]: https://github.com/hector-ae21/octoform/releases/download/v0.5.0/SHA256SUMS
[release-050]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.0
[release-030]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.0
[release-031]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.1
[release-032]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.2
