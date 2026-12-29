---
title: Confianza y flujo de datos
description: Identifica las fronteras de confianza de Octoform en credenciales, configuración, proceso, red, GitHub y registros.
---

La vista de flujo de datos se centra en la información que cruza las fronteras
controladas por el operador, la red y GitHub.

![Diagrama de flujo de datos UML: configuración, semillas, secretos, proceso de Octoform, planes guardados, registros, API de GitHub y repositorios](../../../_assets/diagrams/trust-and-data-flow.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/trust-and-data-flow.puml)

<a id="sensitive-inputs-and-outputs"></a>
## Entradas y salidas sensibles

| Flujo | Control |
| --- | --- |
| Token → proceso | Se lee de `GITHUB_TOKEN` y después de `GH_TOKEN`; quien usa la biblioteca puede pasar uno. Usa inyección por el entorno, permisos mínimos, almacenamiento protegido de secretos y rotación. |
| Valores secretos → proceso | Solo los lee `apply`, y solo de las variables llamadas `OCTOFORM_SECRET_*` que nombre la configuración. Pásalos solo al paso que aplica. |
| Configuración → proceso | Exige que se revise el repositorio, porque selecciona propietarios, repositorios, valores deseados y contenido local. |
| Ficheros semilla → proceso | Octoform rechaza una ruta de semilla fuera del directorio del fichero que la declara. Revisa el contenido antes de permitir que se cree. |
| Proceso ↔ plan guardado | Guarda el fichero donde solo puedan leerlo o sustituirlo las personas y los jobs que lo aplican. Sus comprobaciones muestran que la configuración, el token, una cuenta o GitHub han cambiado; no demuestran quién lo escribió. |
| Proceso ↔ GitHub | Usa HTTPS autenticado; trata los campos de respuesta y los códigos de estado como evidencia de estado y de capacidad. Una petición cuya ruta resuelta difiere de la escrita no se envía. |
| Valores secretos → GitHub | Cada uno se cifra con la clave pública de su repositorio, entorno u organización antes de enviarse. GitHub toma el secreto de un webhook como texto, bajo HTTPS. |
| Proceso → terminal | Los nombres, valores y el mensaje de cada cambio se escapan en hallazgos, planes y resultados, así que no pueden llevar secuencias de control de terminal. La clave de un cambio se imprime como la escribe la configuración. El error que termina una ejecución o una cuenta, y los errores de `properties sync`, se imprimen tal como se reciben. |
| Proceso → registros | Restringe la retención y la audiencia, porque los nombres, la topología privada, los ajustes actuales y los errores de la API pueden ser sensibles. |

Octoform `1.x` no tiene un campo de configuración para el token y rechaza un valor
con forma de credencial escrito en uno. Sí persiste un plan cuando se le pide:
`plan --out` escribe un plan guardado. Crea el fichero con permisos solo para su
propietario donde la plataforma lo admite; un fichero que ya existe conserva los
permisos que tenía. Un plan guardado no lleva ninguna credencial, pero sí nombra
repositorios privados y sus ajustes, y no está firmado ni cifrado. Pertenece a la
misma frontera de confidencialidad que la configuración y la salida de la
consola, ninguna de las cuales es segura para publicar.

[Riesgos y límites](../verification/risks-and-limits.md) enumera lo que queda a
cargo del operador.

Usa [Seguridad y confianza](../../security/index.md) para elegir la credencial,
rotarla, responder a incidentes y controlar la automatización.
