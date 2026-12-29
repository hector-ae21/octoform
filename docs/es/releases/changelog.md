---
title: Registro de cambios de 1.x
description: Qué cambió en cada versión de Octoform 1.x y desde qué versión se aplica una página.
---

Cada entrada nombra la versión exacta que introdujo un cambio. Para una vista
resumida, consulta [qué aporta cada versión](index.md#what-each-version-brings).

Los [cambios de `0.x`](changelog-0.x.md) están en una página aparte.

<a id="161-2026-12-29"></a>
## 1.6.1 — 2026-12-29

**Se aplica desde:** `1.6.1`  
**Compatibilidad:** no hace falta cambiar configuraciones, comandos ni salida de `1.6`.

<a id="changed-161"></a>
### Cambiado

- La documentación se ha trasladado a <https://docs.harrechea.dev/octoform/>, en inglés y en español. Los enlaces del
  paquete apuntan allí.

La [Release 1.6.1 de la aplicación][release-161] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-161]: https://github.com/hector-ae21/octoform/releases/tag/v1.6.1

<a id="160-2026-12-29"></a>
## 1.6.0 — 2026-12-29

**Se aplica desde:** `1.6.0`  
**Compatibilidad:** no hace falta cambiar configuraciones ni salida de `1.5`. Ejecutar sin argumentos termina ahora con
`0` en lugar de `2`.

<a id="changed-160"></a>
### Cambiado

- Sin argumentos, `octoform` [muestra su ayuda](../commands/execution-contract.md#exit-codes) y sale con estado `0`.
  Antes salía con `2`, así que un script que dependiera de ese fallo debe comprobar sus argumentos.

La [Release 1.6.0 de la aplicación][release-160] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-160]: https://github.com/hector-ae21/octoform/releases/tag/v1.6.0

<a id="152-2026-12-29"></a>
## 1.5.2 — 2026-12-29

**Se aplica desde:** `1.5.2`  
**Compatibilidad:** no hace falta cambiar configuraciones ni salida de `1.5`. `config migrate --write` ahora se niega
donde no puede comprobar los ficheros con `git`.

<a id="fixed-152"></a>
### Corregido

- [`config migrate --write`](../commands/config.md#config-migrate) sobrescribía los ficheros sin comprobarlos cuando
  `git` no se podía ejecutar, como en la imagen de contenedor, o fallaba. Ahora se niega, no escribe nada y sale con
  estado `2`. Un fichero que `git` indica que está fuera de un árbol de trabajo se escribe como antes.

La [Release 1.5.2 de la aplicación][release-152] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-152]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.2

<a id="151-2026-12-29"></a>
## 1.5.1 — 2026-12-29

**Se aplica desde:** `1.5.1`  
**Compatibilidad:** no hace falta cambiar configuraciones, comandos ni salida de `1.5`.

<a id="fixed-151"></a>
### Corregido

- Los [ejecutables](../getting-started/installation.md#linux-executables) de Linux de `1.5.0` necesitaban `libatomic`,
  que muchos sistemas no tienen, y allí no arrancaban. Todos los ejecutables se compilan ahora con Node.js 24.24.0.

La [Release 1.5.1 de la aplicación][release-151] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-151]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.1

<a id="150-2026-12-29"></a>
## 1.5.0 — 2026-12-29

**Se aplica desde:** `1.5.0`  
**Compatibilidad:** no hace falta cambiar configuraciones, comandos ni salida de `1.4`.

<a id="added-150"></a>
### Añadido

- [Ejecutables](../getting-started/installation.md) únicos para Linux, macOS y Windows, en x64 y arm64, adjuntos a cada
  release de GitHub y recogidos en su `SHA256SUMS`. Funcionan sin Node.js. Ignoran `NODE_OPTIONS`, y los de Windows y
  macOS no están firmados con un certificado de pago.
- Una imagen de contenedor para `linux/amd64` y `linux/arm64`, publicada como `ghcr.io/hector-ae21/octoform` y
  `hectorarrechea/octoform` en Docker Hub. Se ejecuta como un usuario que no es root.

La [Release 1.5.0 de la aplicación][release-150] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-150]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.0

<a id="140-2026-12-29"></a>
## 1.4.0 — 2026-12-29

**Se aplica desde:** `1.4.0`  
**Compatibilidad:** no hace falta cambiar configuraciones, comandos ni salida de `1.3`.

<a id="added"></a>
### Añadido

- [`security.dependabot_runner`](../configuration/security-settings.md#dependabot-runner) fija dónde se ejecuta
  Dependabot en un repositorio: runners estándar, o runners con una etiqueta y un grupo opcional.
- [`security.ai_scan`](../configuration/security-settings.md#ai-scans) activa y desactiva los análisis con IA de las
  pull requests, del repositorio y programado. El programado lleva el aviso `ai-scan.credits`.
- [`organization.security.ai_scan`](../configuration/organization-security.md#ai-scans) fija los dos primeros para
  toda una organización, y se aplica antes que sus repositorios.
- [`init`](../commands/init.md) escribe el runner de Dependabot con etiqueta y los análisis con IA activados.

La [Release 1.4.0 de la aplicación][release-140] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-140]: https://github.com/hector-ae21/octoform/releases/tag/v1.4.0

<a id="132-2026-12-28"></a>
## 1.3.2 — 2026-12-28

**Se aplica desde:** `1.3.2`  
**Compatibilidad:** no hace falta cambiar configuraciones, comandos ni salida de `1.3`.

<a id="fixed"></a>
### Corregido

- `plan`, `apply`, `savePlan` y `applySavedPlan` rechazan con un `ConfigError` una `concurrency` que no sea un
  entero positivo, antes de pedir nada a GitHub. Con `NaN` no se examinaba nada y se informaba de que no había
  cambios. También se rechazan `Infinity` y las fracciones, como ya hacía `--concurrency`.
- La biblioteca exporta [`StoppedError` y `RateLimitError`](../reference/api.md#errors), que ya podía lanzar,
  para que un programa pueda distinguirlos.
- Las notas sobre los códigos de salida, en la ayuda y en la referencia, hablan de la línea `1.x` en lugar de
  `v0`.

La [Release 1.3.2 de la aplicación][release-132] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-132]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.2

<a id="131-2026-12-28"></a>
## 1.3.1 — 2026-12-28

**Se aplica desde:** `1.3.1`  
**Compatibilidad:** los comandos y la salida de `1.3` siguen funcionando, y también una configuración, salvo que
contenga un nombre o una ruta que ahora se rechaza.

<a id="security"></a>
### Seguridad

- Un nombre que sea `.` o `..`, como el de una etiqueta o un entorno, se rechaza antes de enviar nada. Antes se
  resolvía dentro de la ruta de la petición, de modo que esta actuaba sobre otro recurso. El cambio que lo
  contiene falla, o su lectura se notifica como fallida, indicando qué parte de la ruta es.
- Una configuración se [rechaza al cargarse](../configuration/index.md#names-and-paths), nombrando la clave, si
  contiene `.` o `..` como nombre de algo que una petición nombra por su dirección. Lo mismo ocurre con un
  `files[].path` o un `file_exists` que tenga un segmento `.` o `..`.

La [Release 1.3.1 de la aplicación][release-131] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-131]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.1

<a id="130-2026-12-25"></a>
## 1.3.0 — 2026-12-25

**Se aplica desde:** `1.3.0`
**Compatibilidad:** las configuraciones, los comandos y la salida de `1.2` siguen funcionando.

<a id="added_1"></a>
### Añadido

- La librería exporta
  [`savePlan` y `applySavedPlan`](../reference/index.md#what-changed-in-130), que
  guardan un plan y lo aplican después de que alguien lo apruebe.
- La [Octoform Action](../automation/octoform-action.md) muestra el plan de una
  política en la pull request que la cambia. Tiene repositorio y versiones propios.

La [Release 1.3.0 de la aplicación][release-130] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-130]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.0

<a id="120-2026-12-25"></a>
## 1.2.0 — 2026-12-25

**Se aplica desde:** `1.2.0`
**Compatibilidad:** las configuraciones, los comandos y la salida de `1.1` siguen funcionando.

<a id="added_2"></a>
### Añadido

- [`actions_policies`](../configuration/actions-policies.md), para repositorios y
  organizaciones: qué eventos y qué personas pueden ejecutar un workflow, y si
  necesita un fichero de bloqueo.

La [Release 1.2.0 de la aplicación][release-120] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-120]: https://github.com/hector-ae21/octoform/releases/tag/v1.2.0

<a id="110-2026-12-25"></a>
## 1.1.0 — 2026-12-25

**Se aplica desde:** `1.1.0`
**Compatibilidad:** las configuraciones, los comandos y la salida de `1.0` siguen funcionando.

<a id="added_3"></a>
### Añadido

- [`octoform init`](../commands/init.md) escribe una configuración que declara lo
  que una cuenta ya tiene. El plan de ese fichero está vacío.
- [`inspect config --repo`](../commands/inspect.md#where-each-value-comes-from)
  muestra la política de un repositorio, y la capa y el fichero que decidieron
  cada valor.
- La librería exporta `initConfig`.

La [Release 1.1.0 de la aplicación][release-110] contiene la evidencia del paquete
y las referencias legibles por máquina.

[release-110]: https://github.com/hector-ae21/octoform/releases/tag/v1.1.0

<a id="101-2026-12-25"></a>
## 1.0.1 — 2026-12-25

**Se aplica desde:** `1.0.1`
**Compatibilidad:** las configuraciones, los comandos y la salida de `1.0.0` siguen
funcionando. Algunas configuraciones que GitHub habría rechazado, o cambiado, ahora
se notifican antes de enviar nada.

La `1.0.1` corrige casos en los que un plan decía algo que GitHub no haría, y no
añade nada nuevo.

<a id="before-upgrading"></a>
### Antes de actualizar

- **Busca campos vacíos dentro de listas,** como `required_approvals:` o `bypass:`
  en un conjunto de reglas (ruleset). Ahora significan "no gestionado". Hasta que
  actualices, pueden
  [rebajar o quitar una protección](../configuration/document-composition.md#empty-is-not-null).

<a id="changed"></a>
### Cambiado

- `0.x` [no recibe más correcciones](compatibility.md#older-versions).

<a id="fixed_1"></a>
### Corregido

Planes que podían debilitar algo:

- Un [campo vacío en una entrada de una lista](../configuration/document-composition.md#empty-is-not-null)
  ya no se lee como cero, como una lista vacía ni como "quitar".
- Un [conjunto de reglas heredado de la organización](../configuration/branches-and-rulesets.md#comparison-boundary)
  ya no se toma por uno del repositorio que se llame igual.
- El cambio a repositorios `selected`, para Actions y grupos de runners, espera a
  su lista. Si la lista está bloqueada, el cambio también.

Planes que reaparecían en cada ejecución:

- Los [hitos](../configuration/collections.md#colors-and-dates) conservan el día
  que declaras.
- Los temas con mayúsculas y los nombres de ref completos de los conjuntos de
  reglas coinciden con lo que GitHub guarda.
- Los [equipos](../configuration/teams.md#the-slug-is-the-key) cuyo nombre lleva a
  otro slug, y un cambio del tipo de una propiedad personalizada, se bloquean con
  el motivo.
- `prevent_self_review` sin revisores no se vuelve a planificar. GitHub no lo
  guarda.
- Una [invitación caducada](../configuration/access.md#pending-invitations-are-read)
  se sustituye por una nueva.

Comandos:

- `edit` [conserva los comentarios](../commands/edit.md) de las entradas que no
  cambian, indica cuándo un cambio elimina alguno y ya no da por hecha una
  eliminación que no cambió nada.
- `inspect members` e `inspect capabilities` fallan cuando algo no se pudo leer.
- `config migrate` conserva los comentarios y los finales de línea, y nunca deja
  la mitad de los ficheros escritos.
- `properties sync` y `classify` no tocan lo que la configuración excluye ni los
  repositorios archivados.
- Las opciones aceptan `--option=value`.

La [Release 1.0.1 de la aplicación][release-101] contiene la evidencia del paquete
y el [manifiesto SHA-256][checksums-101].

<a id="100-2026-12-25"></a>
## 1.0.0 — 2026-12-25

**Se aplica desde:** `1.0.0`
**Compatibilidad:** las configuraciones, los comandos y la salida de `0.9` siguen
funcionando. Han desaparecido dieciséis exportaciones de la librería.

Desde esta versión,
[lo que funciona sigue funcionando](compatibility.md) en todas las `1.x`.

<a id="before-upgrading_1"></a>
### Antes de actualizar

- **Si usas la librería,** comprueba que no importas una función eliminada. La
  [guía de actualización](updating.md#updating-to-100) dice qué usar en su lugar.

<a id="added_4"></a>
### Añadido

- [Qué se mantiene en `1.x`](compatibility.md) y durante cuánto tiempo tienen
  soporte las versiones antiguas.
- `cli.json`, adjunto a cada release, enumera los valores que acepta una opción y
  su valor por defecto.

<a id="changed_1"></a>
### Cambiado

- `0.x` [no recibe más correcciones](compatibility.md#older-versions).

<a id="fixed_2"></a>
### Corregido

- **Un token que deja de funcionar durante una ejecución la detiene.** No se envía
  nada más, y el informe dice qué no se intentó. Consulta
  [cómo continuar](../security/incidents-and-recovery.md#a-token-that-stops-working-during-a-run).
- `edit` rechaza también en Linux y macOS un fichero de configuración de solo
  lectura. Antes lo sustituía.
- `inspect capabilities` falla cuando el token se rechaza o se agota el límite de
  peticiones mientras lee. Antes informaba como desconocido lo que no podía leer y
  terminaba con `0`.

<a id="removed"></a>
### Eliminado

- Las exportaciones de la librería que se marcaron como obsoletas en la `0.6.0`.

La [Release 1.0.0 de la aplicación][release-100] contiene la evidencia del paquete
y el [manifiesto SHA-256][checksums-100].

[release-101]: https://github.com/hector-ae21/octoform/releases/tag/v1.0.1
[checksums-101]: https://github.com/hector-ae21/octoform/releases/download/v1.0.1/SHA256SUMS
[release-100]: https://github.com/hector-ae21/octoform/releases/tag/v1.0.0
[checksums-100]: https://github.com/hector-ae21/octoform/releases/download/v1.0.0/SHA256SUMS
