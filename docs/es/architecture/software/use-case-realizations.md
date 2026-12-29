---
title: Realizaciones de casos de uso
description: Qué módulos de Octoform 1.x llevan a cabo la planificación, la aplicación, la aplicación de un plan guardado, la clasificación y la edición, y en qué orden.
---

Una especificación dice lo que promete un caso de uso. Una realización muestra qué
módulos cumplen la promesa y en qué orden trabajan. Esta página cubre los cinco
casos de uso que dan forma a la arquitectura; los demás combinan los mismos
módulos de maneras más sencillas, y la
[matriz de trazabilidad](../verification/traceability-matrix.md) los enumera.

Los nombres de los módulos son rutas bajo `src/` en la versión `1.0.0`.

## UC-06 `planChanges()`

![Diagrama de secuencia UML de la planificación: cargar la configuración, buscar repositorios, leer y planificar cada familia e imprimir el informe](../../../_assets/diagrams/realization-plan.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/realization-plan.puml)

| Módulo | Qué papel desempeña |
| --- | --- |
| [`cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts) | Interpreta las opciones, selecciona las cuentas, las ejecuta una cada vez y convierte los resultados en una clase de salida |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Carga y compone los ficheros y resuelve la política de cada repositorio |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Ordena el trabajo: descubrimiento, organización, repositorios; mantiene aparte lo que no se pudo examinar |
| [`github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) | Encuentra las cuentas y los repositorios y pide al motor que lea cada uno |
| [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Hace pasar cada familia de recursos por la lectura y la planificación, y da a cada cambio su identidad y sus requisitos previos |
| [`resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) | Cada adaptador lee su parte, marca lo que no se pudo leer y compara sin acceso a la red |
| [`core/dependencies.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/dependencies.ts) | Registra qué cambio espera a cuál |
| [`report/format.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/report/format.ts) | Imprime cada cambio, escapando lo que ha devuelto GitHub |

La comparación no puede llegar a la red. Eso es lo que hace que la misma entrada
produzca el mismo plan y lo que permite a las pruebas comprobar las decisiones sin
GitHub.

[Especificación](../requirements/use-cases/plan-changes.md)

## UC-08 `applyPlan()`

![Diagrama de secuencia UML de apply entre la CLI, los comandos, el motor de recursos y GitHub, de la carga de la configuración a un resultado por cambio](../../../_assets/diagrams/plan-apply-sequence.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/plan-apply-sequence.puml)

| Módulo | Qué papel desempeña |
| --- | --- |
| [`commands/apply.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply.ts) | Planifica, muestra los cambios, pregunta y pasa la misma lista que ha mostrado |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts) | Arranca el motor para una cuenta y convierte los resultados en una clase de salida |
| [`commands/confirmation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/confirmation.ts) | Cuenta los cambios por riesgo y decide qué autorizan la respuesta o las opciones |
| [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Entrega a cada familia sus cambios en orden de dependencia y bloquea lo que espera a un fallo |
| [`resources/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/resources) | Cada adaptador agrupa los cambios que comparten una petición y construye los cuerpos que conservan lo que la política no menciona |

La planificación y la aplicación comparten un mismo camino. `apply` no tiene una
comparación propia, así que no puede enviar algo que un plan no mostraría.

[Especificación](../requirements/use-cases/apply-plan.md) ·
[Orden de las escrituras](../behavior/plan-and-apply.md#order-of-the-writes)

## UC-09 `applySavedPlan()`

![Diagrama de secuencia UML al aplicar un plan guardado: leer y verificar el fichero, preguntar, planificar de nuevo, comparar y ejecutar los cambios](../../../_assets/diagrams/realization-apply-saved-plan.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/realization-apply-saved-plan.puml)

| Módulo | Qué papel desempeña |
| --- | --- |
| [`cli.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli.ts) | Rechaza las opciones que no combinan con `--plan` y pasa la ruta |
| [`commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts) | Ordena las comprobaciones, pregunta, compara el plan nuevo con el registrado y arranca la ejecución |
| [`config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts) | Lee el fichero, comprueba su forma y verifica la versión, la caducidad, el actor, las identidades y los resúmenes |
| [`config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts) | Calcula los resúmenes sobre una forma canónica |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Vuelve a planificar las cuentas y repositorios registrados, solo para comparar |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts), [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Envían los cambios registrados, como en UC-08 |

Las escrituras pasan por la misma ejecución que `apply`, así que un plan guardado
y un apply directo envían las mismas peticiones en el mismo orden.

[Especificación](../requirements/use-cases/apply-saved-plan.md)

## UC-10 `classifyRepositories()`

![Diagrama de secuencia UML de classify: leer los tipos registrados y los ficheros de cada regla, evaluar sin red y escribir solo con la opción apply](../../../_assets/diagrams/realization-classify.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/realization-classify.puml)

| Módulo | Qué papel desempeña |
| --- | --- |
| [`commands/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/classify.ts) | Lee lo registrado, selecciona lo que no tiene tipo, informa y escribe con `--apply` |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Dice qué repositorios están excluidos o ya tienen tipo en el fichero |
| [`core/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/classify.ts) | Enumera los ficheros que necesitan las reglas y evalúa las reglas sin acceso a la red |
| [`github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) | Lee valores y ficheros y escribe los valores por lotes |

Este caso de uso escribe sin un plan. Muestra los valores y pregunta antes de
escribirlos, y solo escribe la propiedad personalizada que nombra
`classify.property`.

[Especificación](../requirements/use-cases/classify-repositories.md)

## UC-18 `editConfiguration()`

![Diagrama de secuencia UML de edit: preparar el texto, comprobarlo en memoria, preguntar, sustituir el fichero y ejecutar solo sus cambios](../../../_assets/diagrams/realization-edit.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/realization-edit.puml)

| Módulo | Qué papel desempeña |
| --- | --- |
| [`commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts) | Ordena los pasos, separa lo que causa la edición de lo que estaba pendiente, pregunta y escribe |
| [`commands/edit-resources.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit-resources.ts) | Convierte los comandos de equipos, roles, accesos, propiedades y conjuntos de reglas en ediciones de claves |
| [`config/edit/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/src/config/edit) | Encuentra el fichero, edita su texto sin tocar las demás líneas y comprueba que el resultado significa solo lo que se pidió |
| [`config/resolve.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/resolve.ts) | Carga la configuración con el texto nuevo en lugar del fichero, sin guardarlo |
| [`commands/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/plan.ts) | Planifica las tres configuraciones. Comparten un mismo conjunto de respuestas de GitHub |
| [`commands/execute.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/execute.ts), [`resources/engine.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/engine.ts) | Envían los cambios, como en UC-08 |

La edición no tiene una manera propia de cambiar GitHub. Entrega los cambios a la
misma ejecución que `apply`.

[Especificación](../requirements/use-cases/edit-configuration.md)
