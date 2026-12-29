---
title: Vista de despliegue
description: Dónde se ejecuta Octoform 1.x, con qué máquinas y servicios habla y qué ficheros, credenciales y protocolos usa cada conexión.
---

Octoform es un paquete de Node.js, que se compila también como ejecutables únicos
y como imagen de contenedor. Se instala donde se ejecuta, en una estación de
trabajo o en un runner de CI, y solo se ejecuta mientras dura un comando. No se
despliega nada en un servidor.

![Diagrama de despliegue UML de una estación de trabajo y un runner de CI que obtienen Octoform de npm, las releases de GitHub o un registro de contenedores y llaman a las API de GitHub por HTTPS](../../../_assets/diagrams/deployment-view.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/deployment-view.puml)

<a id="nodes"></a>
## Nodos

| Nodo | Qué se ejecuta o se guarda allí | Lo proporciona |
| --- | --- | --- |
| Estación de trabajo del operador | Un proceso de Octoform por comando: el paquete de npm en Node.js 22 o posterior, un ejecutable o la imagen de contenedor | El operador |
| Runner de CI | El mismo proceso, lanzado por un workflow. Lo habitual es un runner de GitHub Actions; nada en Octoform depende de ello. | El servicio de CI |
| Registro de npm | El paquete publicado `@hector21/octoform`, con procedencia | npm |
| Releases de GitHub | Los ejecutables y sus sumas de comprobación | GitHub |
| Registros de contenedores | La imagen de contenedor | GitHub Container Registry y Docker Hub |
| GitHub.com | El estado que se gobierna, detrás de sus API REST y GraphQL | GitHub |

<a id="connections"></a>
## Conexiones

| Origen | Destino | Protocolo | Transporta |
| --- | --- | --- | --- |
| Estación de trabajo o runner | Registro de npm | HTTPS, solo durante la instalación | El paquete y sus dependencias |
| Estación de trabajo o runner | Releases de GitHub | HTTPS, solo durante la instalación | Un ejecutable y `SHA256SUMS` |
| Estación de trabajo o runner | Registro de contenedores | HTTPS, al descargar la imagen | La imagen |
| Octoform | `api.github.com` | HTTPS, REST, versión de la API `2026-03-10` | El token, las lecturas y las escrituras aprobadas |
| Octoform | `api.github.com/graphql` | HTTPS, GraphQL | El token y los ajustes de repositorio que REST no puede leer ni escribir |
| Octoform | Ficheros locales | Sistema de ficheros | Configuración, importaciones, ficheros semilla, planes guardados |

Octoform no abre ningún puerto ni acepta ninguna conexión. No contacta con ningún
otro servicio y no envía datos de uso. Cuando se ejecuta
`config migrate --write`, además lanza el comando local `git` para buscar cambios
sin confirmar, y no escribe nada si falta o falla. La imagen de contenedor no lo tiene.

<a id="files-and-credentials"></a>
## Ficheros y credenciales

| Elemento | Se lee o se escribe | Dónde debería estar |
| --- | --- | --- |
| Configuración e importaciones | Se leen; solo las escribe `config migrate --write` | Un repositorio revisado |
| Ficheros semilla | Se leen | Junto al fichero que los declara |
| Plan guardado | Lo escribe `plan --out`, lo lee `apply --plan` | Almacenamiento privado. Nombra repositorios privados y sus ajustes. |
| Token | Se lee de `GITHUB_TOKEN` y después de `GH_TOKEN` | El entorno del proceso, rellenado desde un almacén de secretos |

<a id="moving-a-saved-plan-between-machines"></a>
## Mover un plan guardado entre máquinas

Un plan guardado registra la ruta absoluta de su configuración y de cada fichero
de origen. La máquina que lo aplica necesita los mismos ficheros en las mismas
rutas, la misma versión de Octoform y un token de la misma cuenta de GitHub. En un
pipeline, eso significa extraer la misma revisión en el mismo directorio en ambos
jobs.

<a id="evidence"></a>
## Evidencia

[`src/github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts), [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts),
[`src/commands/config.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/config.ts), [`package.json`](https://github.com/hector-ae21/octoform/blob/v1.0.0/package.json) y
[`.github/workflows/release.yml`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/workflows/release.yml).
