---
title: Referencia
description: Comportamiento auditado, exportaciones programáticas públicas y cobertura de la API de GitHub de Octoform 1.x.
nav: Introducción a la referencia
---

Las páginas de referencia describen el contrato de Octoform `1.x`. Las guías
explican cómo usarlo; esta sección registra el contrato, la disponibilidad por
parche y la evidencia.

<a id="product-contract"></a>
## Contrato del producto

<!-- cards -->

- **[Configuración](../configuration/index.md)**

  <a id="configuration"></a>
  Todos los campos admitidos, reglas de precedencia, límites de la observación,
  resultados de plan, correspondencias con endpoints, caminos de recuperación y
  casos no admitidos.

  [Explorar la configuración](../configuration/index.md)

- **[Línea de comandos](../commands/index.md)**

  <a id="command-line"></a>
  Límites de lectura y escritura, opciones, selección, confirmación, salida, fallos
  parciales, autenticación y códigos de salida.

  [Explorar los comandos de la CLI](../commands/index.md)

- **[Evidencia auditada](v0.3.1-baseline.md)**

  <a id="audited-evidence"></a>
  Contenido del paquete publicado, comportamiento de la implementación confirmado,
  permisos, limitaciones y el registro revisado de disposición de la API de GitHub.

  [Abrir la línea base 0.3.1](v0.3.1-baseline.md)

<!-- /cards -->

El [registro de la superficie de la API de GitHub](github-api-surface.md) recoge
las operaciones REST y GraphQL relevantes. Su
[fuente legible por máquina](../../_assets/reference/github-api-surface.json) contiene todos los datos
generados de las operaciones.

<a id="programmatic-api"></a>
## API programática

La raíz del paquete exporta los mismos bloques que usa la CLI:

| Área | Exportaciones |
| --- | --- |
| Configuración | `loadConfig`, `resolvePolicy`, `repoType`, `isManaged`, `UNREADABLE` |
| Observación | `createClient`, `listRepos`, `getRepoDetail`, `readRepoFile` |
| Organización | `getOrganizationDetail`, `readTeams`, `readOrganizationPeople` |
| Planificación | `planRepo`, `planOrganization`, `plan`, `summarizePlan` |
| Clasificación | `classifyRepo`, `pathsUsedBy`, `classify` |
| Apply | `applyRepoChanges`, `applyOrganizationChanges`, `applyPropertyValues`, `propertiesSync` |
| Pertenencia | `inviteMember`, `removeMember`, `convertMember` |
| Inspección | `inspectConfig`, `inspectCapabilities`, `inspectMembers` |
| Configuración inicial | `initConfig` |
| Planes guardados | `savePlan`, `applySavedPlan`, `buildPlanArtifact`, `readPlanArtifact`, `verifyPlanArtifact` |
| Informes | `formatChange`, `groupByRepo`, `printable`, `audit` |
| Tipos | Tipos de configuración, organización, repositorio, cambio y clase de propietario |

Esa tabla nombra el punto de entrada de cada área, no todas las exportaciones.
[API de la biblioteca](api.md) describe todas las funciones, clases y constantes,
y la [referencia TypeDoc en JSON][typedoc] publicada con cada versión incluye
todos los tipos.

Usa la CLI salvo que tu integración ya se encargue de la autenticación, de la
observación completa de los repositorios, de la salida y de los errores. La
última versión `1.x` verificada publica esa referencia y los manifiestos de
configuración, CLI, capacidades, permisos y API con sus sumas de comprobación.

<a id="compatibility-notes"></a>
## Notas de compatibilidad

- Entorno de ejecución: Node.js `22` o posterior.
- Formato del paquete: ESM.
- Salida de la CLI legible por máquina: `--format json` en todos los comandos, con
  `schemaVersion: 2` y [códigos estables](codes.md).
- Códigos de salida: seis clases congeladas, documentadas en el
  [contrato de ejecución](../commands/execution-contract.md#exit-codes).
- Cabecera de versión de la API REST: `2026-03-10`, enviada en todas las
  peticiones.
- Transporte GraphQL: se usa para leer y escribir cuatro ajustes de repositorio y
  para escribir `features.discussions`; solo se pide cuando una política gestiona
  alguno de ellos.
- Edición de la documentación: `1.x`; comprobada con Octoform `1.6.1`.

<a id="what-changed-in-161"></a>
## Qué cambió en `1.6.1`

Solo cambiaron los enlaces: apuntan a la documentación en <https://docs.harrechea.dev/octoform/>. La librería es la misma.

<a id="what-changed-in-160"></a>
## Qué cambió en `1.6.0`

Solo cambió la línea de comandos: sin argumentos [muestra su ayuda](../commands/execution-contract.md#exit-codes) y sale
con `0`. La librería es la misma.

<a id="what-changed-in-152"></a>
## Qué cambió en `1.5.2`

Con `write`, `migrateConfig` lanza ahora `ConfigError` con `run.refused`, y no escribe nada, cuando `git` no se puede
ejecutar o falla. Consulta [`config migrate`](../commands/config.md#config-migrate).

<a id="what-changed-in-151"></a>
## Qué cambió en `1.5.1`

Solo cambiaron los [ejecutables](../getting-started/installation.md#linux-executables): los de Linux ya no necesitan
`libatomic`. La biblioteca es la misma.

<a id="what-changed-in-150"></a>
## Qué cambió en `1.5.0`

La biblioteca no cambió. Octoform se puede [ejecutar también sin Node.js](../getting-started/installation.md).

<a id="what-changed-in-140"></a>
## Qué cambió en `1.4.0`

La configuración admite [`security.dependabot_runner`](../configuration/security-settings.md#dependabot-runner),
[`security.ai_scan`](../configuration/security-settings.md#ai-scans) y
[`organization.security.ai_scan`](../configuration/organization-security.md#ai-scans). El paquete exporta sus
tipos, y el aviso `ai-scan.credits` es nuevo.

<a id="what-changed-in-132"></a>
## Qué cambió en `1.3.2`

`plan`, `apply`, `savePlan` y `applySavedPlan` lanzan `ConfigError` si `concurrency` no es un entero positivo,
antes de pedir nada a GitHub. El paquete exporta ahora [`StoppedError` y
`RateLimitError`](api.md#errors).

<a id="what-changed-in-131"></a>
## Qué cambió en `1.3.1`

Un cliente de `createClient` rechaza, sin enviarla, una petición cuya ruta resuelta difiere de la escrita, como
ocurre con un nombre que sea `..`. Consulta [nombres y rutas](../configuration/index.md#names-and-paths).

<a id="what-changed-in-130"></a>
## Qué cambió en `1.3.0`

`savePlan` y `applySavedPlan` hacen lo que hacen
[`plan --out`](../commands/plan.md#saving-a-plan) y
[`apply --plan`](../commands/apply.md), con las mismas comprobaciones:

```ts
import { applySavedPlan, createClient, savePlan } from '@hector21/octoform';

const client = createClient(token);
const { owners } = await savePlan(client, 'octoform.yml', 'plan.json');

// After somebody approved plan.json:
const result = await applySavedPlan(client, 'plan.json', { yes: true });
```

- No imprimen nada ni preguntan nada, salvo que pases `io`.
- Sin `yes` ni `io`, `applySavedPlan` no aplica nada. Los cambios destructivos
  necesitan además `allowDestructive`.
- `result.status` es el código de salida con el que terminaría `apply --plan`.

<a id="what-changed-in-110"></a>
## Qué cambió en `1.1.0`

- **Init.** `initConfig` escribe una configuración a partir de lo que una cuenta
  ya tiene.

<a id="what-changed-in-100"></a>
## Qué cambió en `1.0.0`

Para quien usa la biblioteca:

- **Eliminado.** Las dieciséis exportaciones que se marcaron como obsoletas en
  `0.6.0` y los tipos `Applicability`, `MergeSemantics`, `PlanLimits`,
  `RepoSelector` y `SemanticsEntry`. El
  [procedimiento de actualización](../releases/updating.md#updating-to-100) dice
  qué usar en su lugar.
- **Token rechazado.** Cuando GitHub rechaza un token que funcionaba, el cliente
  no envía nada más. Crea un cliente nuevo con un token válido.
- **Estable.** La raíz del paquete conserva sus nombres y argumentos en todas las
  `1.x`. Consulta [qué se mantiene igual](../releases/compatibility.md).

<a id="what-changed-in-090"></a>
## Qué cambió en `0.9.0`

Para quien usa la biblioteca:

- **Edit.** `edit` cambia una clave de un fichero de configuración y aplica los
  cambios que eso causa. Recibe la ruta del fichero, la cuenta y la petición, y
  pregunta salvo que se indique `yes`.
- **Lectura.** `getRepoDetail`, cuando recibe una política, omite los ajustes de
  seguridad con endpoint propio que la política no declara.
- **Validación.** La carga de una configuración rechaza un valor del tipo
  incorrecto.

<a id="what-changed-in-080"></a>
## Qué cambió en `0.8.0`

Para quien usa la biblioteca:

- **Miembros.** `removeMember` y `convertMember` necesitan `allowDestructive`
  junto a `yes`.
- **Tipos.** El paquete exporta los tipos de las operaciones, de la revisión de
  código de Copilot y del límite de pull requests.

<a id="what-changed-in-070"></a>
## Qué cambió en `0.7.0`

Ninguna función exportada cambió sus argumentos. Para quien usa la biblioteca:

- **Riesgo.** Un cambio puede tener el riesgo `cost`. Se autoriza como uno
  destructivo.
- **Bloqueado al aplicar.** `apply` puede bloquear un cambio que el plan no
  bloqueó, con el código `secret.unavailable`, cuando falta la variable de un
  secreto.
- **Tipos.** El paquete exporta los tipos de secretos, webhooks, autolinks, claves
  de despliegue, Pages, acceso de Dependabot, análisis de código y seguridad de la
  organización.

<a id="what-changed-in-060"></a>
## Qué cambió en `0.6.0`

Estos son los cambios para quien usa la biblioteca. El
[procedimiento de actualización](../releases/updating-0.x.md#updating-to-060)
cubre la línea de comandos.

- **Salida.** `OutputEnvelope` es ahora `CliOutput`, y se exportan los tipos de
  cada resultado. `ERROR_CODES`, `BLOCKED_CODES` y `WARNING_CODES` enumeran los
  códigos.
- **Cambios.** Un cambio bloqueado siempre tiene `blockedCode`, y uno con
  advertencia, `warningCode`.
- **Autorización.** `apply`, `classify` y `propertiesSync` reciben `yes`; `apply`
  recibe además `allowDestructive` y devuelve `outcomes`, `declined` y `refused`.
- **Cliente.** `createClient` recibe `ClientOptions`. Repite las lecturas fallidas
  y espera a que pasen los límites de peticiones breves.
- **Identidad.** `authenticatedLogin` devuelve la cuenta bot de una GitHub App.
- **Estructura construida a mano.** `planRepo` bloquea un fichero sin `seedFiles`
  y un equipo que pierde `admin` sin `teamReach`.
- **Obsoleto.** Dieciséis exportaciones que servían a las entrañas de un plan.
  Siguen funcionando, y la [referencia TypeDoc][typedoc] nombra qué sustituye a
  cada una.

<a id="what-changed-in-052"></a>
## Qué cambió en `0.5.2`

`0.5.2` es una versión correctiva. Ninguna función exportada cambió sus
argumentos ni cambió ningún tipo exportado. Estos son los cambios para quien usa
la biblioteca:

- **Roles y pertenencias bloqueados.** `planOrganization` puede devolver un cambio
  bloqueado para un rol entero o una pertenencia de equipo entera, con la clave
  `organization.roles.<role>` u `organization.membership.<team>` y `to` con el
  valor `nobody`. Antes, estas claves siempre terminaban en el nombre de un
  titular o de un miembro.
- **Menos cambios.** `planRepo` y `planOrganization` ya no devuelven un cambio
  para algunos valores declarados con su valor por defecto. El
  [registro de cambios](../releases/changelog-0.x.md#052-2026-12-24) los enumera.

<a id="what-changed-in-051"></a>
## Qué cambió en `0.5.1`

`0.5.1` es una versión correctiva, y una configuración sin modificar puede
planificar cambios nuevos.
[Pasar de `0.5.0` a `0.5.1`](../releases/updating-0.x.md#moving-from-050-to-051)
dice qué comprobar antes. Estos son los cambios para quien usa la biblioteca:

- **Conjuntos de reglas.** La tabla de consulta que un cambio de conjunto de
  reglas lleva en `payload.context` es un objeto sencillo en lugar de un `Map`,
  así que sobrevive al guardarse como JSON.
- **Selección.** `PlanSelector` acepta `repos`, una lista de nombres, y
  `organization`.
- **Planes guardados.** `PlanIdentity` acepta `octoformVersion`, y un plan se
  puede rechazar con `octoform-version-mismatch`.
- **Lecturas que fallan.** `readPropertyValues` devuelve `undefined` cuando se
  deniegan los valores. `readRepoFile` y `authenticatedLogin` lanzan un error ante
  un fallo que no es una respuesta. Los niveles de acceso y los resultados de
  clasificación pueden ser `UNREADABLE`, y `orgRulesets` puede ser `null`, que
  significa desconocido.
- **Resultados.** `ExistingEnvironment` lleva `protection`. Los resultados de plan
  y apply pueden llevar `skipped` y `unread`. `classify` y `propertiesSync`
  devuelven los
  [códigos de salida](../commands/execution-contract.md#exit-codes) de la línea de
  comandos en lugar de `0` o `1`.

<a id="what-changed-in-050"></a>
## Qué cambió en `0.5.0`

Todos los ficheros de configuración existentes siguen funcionando y producen los
planes que producían en `0.4.x`, con la excepción que se describe en
[comportamiento corregido](#fixed-behavior).

Se movieron dos formas exportadas, lo que hace de esta una subida menor y no un
parche:

- **`Change.repo` es opcional.** Un cambio en la propia cuenta no tiene
  repositorio que nombrar, e inventarse uno haría que se agrupara y contara como
  si lo tuviera. Quien use la biblioteca y lea `change.repo` como cadena tiene que
  contemplar su ausencia.
- **`planOrganization`, `setPropertyValues` y `putPropertySchema` reciben
  argumentos distintos.** La primera recibe ahora la organización tal como está en
  lugar de solo sus ajustes; las otras dos reciben una lista de repositorios y un
  cuerpo construido por quien llama, porque una definición hay que leerla antes de
  escribirla.

Los tipos de `Change` ya tenían las clases de operación `attach`, `detach` y
`delete`, el nivel de riesgo `destructive` y `prerequisites`. `0.5.0` es la
primera versión que los produce, así que el caso a comprobar es el de quien nunca
los haya tratado.

<a id="fixed-behavior"></a>
### Comportamiento corregido

Varias correcciones cambian lo que hace una ejecución con una configuración que no
has editado; el [registro de cambios](../releases/changelog.md) las enumera todas.
Estas tres conviene conocerlas antes del primer apply con `0.5`:

- **Las actualizaciones de conjuntos de reglas ya no borran las reglas que
  Octoform no modela, ni las que la política no menciona.** Las reglas perdidas
  con una versión anterior no se restauran automáticamente; decláralas o vuelve a
  añadirlas en GitHub.
- **Una clave de conjunto de reglas no declarada ya no se trata como una petición
  del valor por defecto de GitHub**, así que las ejecuciones dejan de ofrecer
  quitar aprobaciones y protecciones por las que nadie preguntó.
- **`properties sync` ya no borra los campos sobre los que no dice nada.** En
  versiones anteriores restablecía en cada ejecución la descripción, el valor por
  defecto y el ajuste de editor de una propiedad. Comprueba esos tres campos antes
  de dar por hecho que las definiciones están como las dejaste.

La [línea base de comportamiento 0.3.1](v0.3.1-baseline.md) sigue siendo la
evidencia auditada de la implementación para la línea `0.3`, que sigue publicada.
Consulta el [registro de cambios](../releases/changelog.md) para ver la
disponibilidad por parche.

[typedoc]: https://github.com/hector-ae21/octoform/releases/download/v1.6.1/api.json
