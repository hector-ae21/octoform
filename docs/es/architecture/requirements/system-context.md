---
title: Contexto del sistema
description: Cómo interactúan las personas, la automatización, las aplicaciones, las interfaces de Octoform y GitHub.
---

La vista de contexto trata Octoform como un único sistema de software y expone sus
dos interfaces de entrada admitidas. Distingue la intención de quien llama del motor
de gobierno y de la autoridad externa de GitHub.

![Contexto del sistema en UML: operadores y workflows usan la CLI y las aplicaciones la API ESM de un motor que llama a las API REST y GraphQL de GitHub](../../../_assets/diagrams/system-context.svg)

[Abrir el código fuente PlantUML](../../../_assets/diagrams/sources/system-context.puml)

<a id="interaction-paths"></a>
## Rutas de interacción

| Ruta | Petición | Respuesta |
| --- | --- | --- |
| Operador del repositorio → CLI | Comando, ruta de la configuración, filtros y confirmación opcional | Hallazgos, plan y resultados legibles, y código de salida del proceso |
| Workflow de automatización → CLI | Checkout revisado, opciones del comando, token del entorno y aprobación externa | Log del job y código de salida |
| Aplicación integradora → API ESM | Configuración tipada, servicios o entradas del dominio | Resultados, cambios y errores tipados |
| Motor de gobierno → API REST de GitHub | Lecturas autenticadas del estado y modificaciones permitidas | Estado, cabeceras de respuesta, códigos de estado y errores usados como evidencia |
| Motor de gobierno → API GraphQL de GitHub | Los ajustes de repositorio que REST no expone, y solo cuando una política gestiona alguno | Datos y errores, reducidos al mismo vocabulario que una respuesta REST |

<a id="system-boundary"></a>
## Frontera del sistema

A Octoform le corresponden la composición de la configuración, la selección de
repositorios, la resolución de políticas, la orquestación de la observación, la
comparación determinista, la confirmación, las modificaciones agrupadas y los
informes. No le corresponden la autorización de GitHub, los derechos de cada plan de
suscripción, el historial de los repositorios, la política de aprobación de CI ni las
transacciones de reversión.

Una configuración raíz puede declarar varias cuentas bajo `owners`, que se ejecutan
una a una en el orden de declaración. Una configuración con un único `owner` en la
raíz conserva su significado. Octoform habla con GitHub.com; no hay ningún ajuste
para otra dirección de API.

La [vista de despliegue](../software/deployment-view.md) sitúa estos elementos en
máquinas, y la [vista de contenedores](../software/container-view.md) nombra los
procesos y los ficheros.
