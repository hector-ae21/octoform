---
title: Componentes en ejecución
description: Sigue las responsabilidades y dependencias dentro del proceso Node.js de Octoform 1.x.
---

La vista de componentes separa los adaptadores de interfaz, la orquestación de la
aplicación, la lógica de dominio, la configuración y la infraestructura de
GitHub. Así queda explícito el camino que comparten la CLI y una aplicación que
integre Octoform.

![Diagrama de componentes UML: interfaces, servicios de aplicación, de dominio y de configuración, infraestructura de GitHub e informes](../../../_assets/diagrams/runtime-components.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/runtime-components.puml)

El diagrama omite algunas dependencias para que siga siendo legible. La CLI
además carga la configuración, abre el cliente de GitHub y comprueba el token
antes de llamar a un servicio de comando. Las exportaciones públicas también
llegan directamente a la configuración, al artefacto de plan, al observador y al
aplicador.

<a id="interface-adapters"></a>
## Adaptadores de interfaz

- El **analizador y despachador de la CLI** valida los argumentos, selecciona un
  comando, comprueba los requisitos de autenticación y traduce la finalización a
  un código de salida.
- Las **exportaciones ESM públicas** exponen los bloques admitidos de
  configuración, observación, clasificación, planificación, apply, informes y
  tipos.
- Los **informes** convierten hallazgos, cambios, bloqueos, advertencias y
  resultados en texto para personas o en el documento JSON. Ambos escapan o
  codifican lo que viene de fuera.

<a id="application-services"></a>
## Servicios de aplicación

El componente de servicios de comandos expone las operaciones de configuración,
auditoría, clasificación, sincronización de propiedades, inspección, pertenencia,
plan y apply, y es dueño del orden de su workflow. `apply` depende de la
planificación y conserva el `Change[]` mostrado; no construye de forma
independiente otra diferencia del estado deseado.

Aplicar un plan guardado es un servicio aparte. Verifica el fichero, vuelve a
planificar la selección registrada para compararla y después entrega el
`Change[]` registrado al mismo paso de ejecución que usa `apply`.

<a id="operations"></a>
## Operaciones

Una operación hace algo una sola vez, como invitar a una persona o ejecutar un
workflow. Todas comparten una secuencia: encontrar un objetivo, rechazar lo que
la configuración deja fuera, decir lo que va a ocurrir, preguntar y enviar una
petición. No producen ningún `Change` ni pasan por ningún plan.

Viven separadas del resto, en `src/operations/`. Una comprobación de compilación
rechaza cualquier importación que permitiera al plan llegar a ellas. Consulta
[`octoform ops`](../../commands/ops.md) y
[ADR-013](../decisions/adr-013-operations-outside-the-plan.md).

<a id="domain-and-configuration"></a>
## Dominio y configuración

- El cargador compone las importaciones y valida un `Config` normalizado. Una
  única descripción de la configuración dirige su validación, cómo se combinan sus
  capas y el esquema publicado.
- El selector establece el conjunto de repositorios y los filtros.
- El resolutor produce un `PolicySet` efectivo para un repositorio.
- El módulo del artefacto de plan construye, lee y verifica un plan guardado.
  Compara resúmenes e identidades; no contacta con GitHub.

<a id="resource-engine"></a>
## Motor de recursos

Todo lo que una política puede gestionar pertenece a una **familia de recursos**:
ajustes, etiquetas, equipos, conjuntos de reglas, Actions, etc. Un adaptador
contiene todo lo relativo a una familia:

| Parte del adaptador | Qué hace | Contacta con GitHub |
| --- | --- | --- |
| Claves | Nombra los cambios que son suyos | No |
| Declarado | Toma su parte de la política o dice que no hay ninguna | No |
| Observar | Lee lo que tiene GitHub | Sí, solo cuando la política declara algo |
| Planificar | Compara y decide qué se planifica, se advierte o se bloquea | No |
| Aplicar | Envía sus cambios y responde con un resultado por cada uno | Sí |
| Orden | Dice qué familias y qué cambios van primero | No |

El registro enumera las familias en orden. Se niega a arrancar cuando dos de ellas
reclaman la misma clave o el orden es imposible. El motor hace pasar las familias
por la lectura, la planificación y la aplicación, y es el único sitio que conoce:

- la identidad de un cambio, su riesgo y sus requisitos previos;
- el orden de las escrituras y
  [qué bloquea un fallo](../behavior/owner-reconciliation.md);
- el motivo por el que falló una lectura, que añade al cambio que necesitaba el
  valor;
- la regla de que cada cambio termina con exactamente un resultado.

[ADR-012](../decisions/adr-012-one-adapter-per-resource.md) explica por qué está
construido así.

<a id="github-transports"></a>
## Transportes de GitHub

Dos transportes llegan a GitHub. El cliente Octokit se encarga de REST. Un
transporte GraphQL aparte lleva lo que REST no puede, como cuatro ajustes de
repositorio y la cuenta bot de una GitHub App. Convierte sus fallos al
vocabulario de un estado REST, así que nada por encima puede saber qué transporte
no pudo leer un valor.

Ambos comparten una política ante los fallos. Una lectura se repite tras un error
de red o de servidor, y se espera a que pase un límite de peticiones breve. Una
escritura nunca se repite tras un fallo que puede haber ocurrido después de que
GitHub la aceptara.

<a id="where-each-component-lives"></a>
## Dónde vive cada componente

| Componente | Código |
| --- | --- |
| Analizador y despachador de la CLI | [`src/cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts), [`src/cli/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/cli), [`src/cli-contract.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli-contract.ts), [`src/exit-status.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/exit-status.ts) |
| Exportaciones ESM públicas | [`src/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/index.ts) |
| Informes | [`src/report/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/report), [`src/types/output.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/types/output.ts) |
| Servicios de comandos | [`src/commands/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/commands) |
| Operaciones | [`src/operations/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/operations) |
| Configuración | [`src/config/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/config) |
| Artefacto de plan | [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts), [`src/config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts) |
| Motor y registro de recursos | [`src/resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts), [`src/resources/registry.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/registry.ts), [`src/resources/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/index.ts) |
| Adaptadores de recursos | Una carpeta por familia en [`src/resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) |
| Grafo de dependencias | [`src/core/dependencies.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/dependencies.ts) |
| Descubrimiento y sondeos de capacidad | [`src/github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts), [`src/github/capabilities.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/capabilities.ts) |
| Transportes | [`src/transports/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/transports) |

Las [realizaciones de casos de uso](use-case-realizations.md) muestran estos
módulos en acción.
