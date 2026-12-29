---
title: Versiones
description: Qué aporta cada versión de Octoform y cuáles tienen soporte.
nav: Introducción a las versiones
---

Esta documentación abarca todas las `1.x` de Octoform. Un ajuste o un comando que
llegó después de la `1.0.0` lo indica con **Disponible desde**, seguido de la versión.
Lo que no lleva ese aviso funciona en toda la `1.x`.

<a id="what-each-version-brings"></a>
## Qué aporta cada versión

| Versión | En una frase | Novedades |
| --- | --- | --- |
| [`1.6.1`](changelog.md#161-2026-12-29) | Documentación trasladada | La documentación está en <https://docs.harrechea.dev/octoform/>, en inglés y en español |
| [`1.6.0`](changelog.md#160-2026-12-29) | Ayuda por defecto | Sin argumentos, `octoform` [muestra su ayuda](../commands/execution-contract.md#exit-codes) y sale con `0` |
| [`1.5.2`](changelog.md#152-2026-12-29) | Migración más segura | Corrección. [`config migrate --write`](../commands/config.md#config-migrate) no escribe nada cuando no puede comprobar los ficheros con `git` |
| [`1.5.1`](changelog.md#151-2026-12-29) | Ejecutables de Linux | Corrección. Los de la `1.5.0` necesitaban `libatomic`, que muchos sistemas no tienen, y [allí no arrancaban](../getting-started/installation.md#linux-executables) |
| [`1.5.0`](changelog.md#150-2026-12-29) | Sin Node.js | [Ejecutables e imagen de contenedor](../getting-started/installation.md). Los ejecutables de Linux necesitaban `libatomic` |
| [`1.4.0`](changelog.md#140-2026-12-29) | Análisis con IA y runners de Dependabot | Los [análisis con IA](../configuration/security-settings.md#ai-scans) de repositorios y organizaciones, y el [runner de Dependabot](../configuration/security-settings.md#dependabot-runner) |
| [`1.3.2`](changelog.md#132-2026-12-28) | Llamadas a la biblioteca más seguras | Corrección. La biblioteca rechaza una [`concurrency`](../reference/index.md#what-changed-in-132) que no sea un entero positivo y exporta `StoppedError` y `RateLimitError` |
| [`1.3.1`](changelog.md#131-2026-12-28) | Peticiones más seguras | Corrección de seguridad. Se rechaza una petición que llegaría a [otra dirección](../configuration/index.md#names-and-paths) |
| [`1.3.0`](changelog.md#130-2026-12-25) | Automatizar | La [Octoform Action](../automation/octoform-action.md) y los [planes guardados](../reference/index.md#what-changed-in-130) desde la librería |
| [`1.2.0`](changelog.md#120-2026-12-25) | Quién puede ejecutar workflows | [Políticas de Actions](../configuration/actions-policies.md) para repositorios y organizaciones |
| [`1.1.0`](changelog.md#110-2026-12-25) | Empezar y entender | [`init`](../commands/init.md) escribe una configuración a partir de una cuenta. [`inspect config --repo`](../commands/inspect.md#where-each-value-comes-from) indica de dónde sale cada valor |
| [`1.0.1`](changelog.md#101-2026-12-25) | Planes correctos | Solo correcciones. Actualiza a ella desde la `1.0.0` |
| [`1.0.0`](changelog.md#100-2026-12-25) | Un contrato estable | [Lo que funciona sigue funcionando](compatibility.md) en todas las `1.x` |
| [`0.x`](changelog-0.x.md) | Cómo se construyó Octoform | [Sin soporte](compatibility.md#older-versions) |

Ejecuta `octoform --version` para ver cuál tienes.

<a id="find-what-you-need"></a>
## Encuentra lo que necesitas

<!-- cards -->

- **[Hacer coincidir una versión](versioning.md)**

  <a id="match-a-version"></a>
  Consulta cómo sigue la documentación las versiones de Octoform y dónde se
  publica.

  [Leer sobre versionado y URL](versioning.md)

- **[Saber qué no va a cambiar](compatibility.md)**

  <a id="know-what-will-not-change"></a>
  Consulta qué partes de Octoform siguen funcionando en todas las `1.x` y durante
  cuánto tiempo tienen soporte las versiones antiguas.

  [Leer la promesa de compatibilidad](compatibility.md)

- **[Revisar los cambios de parche](changelog.md)**

  <a id="review-patch-changes"></a>
  Identifica el parche exacto que introdujo una corrección, una frontera de
  compatibilidad o una aclaración de la documentación.

  [Leer el registro de cambios](changelog.md)

- **[Actualizar con seguridad](updating.md)**

  <a id="update-safely"></a>
  Revisa el registro de cambios, valida la
  configuración, genera un plan acotado y conserva una vía de recuperación.

  [Seguir el procedimiento de actualización](updating.md)

- **[Verificar la publicación](publication.md)**

  <a id="verify-publication"></a>
  Consulta dónde está la documentación, cómo se comprueba y dónde se publica.

  [Leer sobre la publicación](publication.md)

<!-- /cards -->

<a id="documentation-of-older-versions"></a>
## Documentación de versiones antiguas

La documentación de las versiones anteriores ya no se publica. Esto es lo que aportó cada una:

| Versión | Último parche | Aportó | Node.js |
| --- | --- | --- | --- |
| `1.0` | `1.0.0` | La primera versión estable. Esta documentación la sustituye | 22 o posterior |
| `0.9` | `0.9.1` | Comandos que editan la configuración | 22 o posterior |
| `0.8` | `0.8.1` | Operaciones, Codespaces y Copilot | 22 o posterior |
| `0.7` | `0.7.0` | Secretos, ajustes de seguridad, webhooks y Pages | 22 o posterior |
| `0.6` | `0.6.0` | GitHub Actions y entornos | 22 o posterior |
| `0.5` | `0.5.2` | Organizaciones, equipos y roles | 20 o posterior |
| `0.4` | `0.4.1` | Varias cuentas en una configuración | 20 o posterior |
| `0.3` | `0.3.2` | Repositorios de una cuenta | 20 o posterior |

<a id="release-records"></a>
## Registros de las versiones

- El [registro de cambios de la aplicación](https://github.com/hector-ae21/octoform/blob/v1.x/CHANGELOG.md)
  recoge los cambios de comportamiento de Octoform y las notas de actualización.
- Las [versiones del paquete npm](https://www.npmjs.com/package/@hector21/octoform?activeTab=versions)
  identifican los artefactos inmutables publicados de la aplicación.
- El [manifiesto SHA-256 de la 1.6.1][checksums] verifica las referencias generadas
  que se adjuntan a la última Release de la aplicación.

[checksums]: https://github.com/hector-ae21/octoform/releases/download/v1.6.1/SHA256SUMS
