---
title: Actores y casos de uso
description: Los roles que interactúan con Octoform 1.x y los objetivos concretos que puede alcanzar cada uno.
---

Un actor es un rol, no una persona. Una misma persona puede ser autora de políticas
por la mañana y revisora de cambios por la tarde; separar los roles es lo que permite
decir qué autoridad necesita de verdad cada objetivo.

<a id="actor-catalog"></a>
## Catálogo de actores

| Actor | Qué hace el rol | Autoridad que necesita |
| --- | --- | --- |
| Autor de políticas | Escribe y compone la configuración, y demuestra que carga antes de que nadie gaste una credencial en ella. | Ninguna. Todos los objetivos de este rol son sin conexión. |
| Operador del repositorio | Elige el alcance, interpreta los planes y es responsable de la confirmación interactiva. | Un token cuyo alcance no sea más amplio que la operación. |
| Revisor de cambios | Revisa un plan concreto y lo entrega, de modo que la aprobación y la ejecución se puedan separar en el tiempo. | El plan y su aplicación necesitan la misma cuenta de GitHub; aplicar necesita acceso de escritura. |
| Workflow de automatización | Ejecuta un comando predefinido sin posibilidad de responder a una pregunta. | La que le conceda la plataforma, limitada por las protecciones de ramas y entornos. |
| Aplicación integradora | Llama directamente a las funciones TypeScript exportadas. | Se encarga ella misma de la autenticación, la invocación y el manejo de errores. |
| API de GitHub | Actor de apoyo, a través de REST y GraphQL. La autoridad sobre la identidad de las cuentas, los repositorios visibles, el estado actual, los permisos y el resultado de cada modificación. | No procede; es el sistema que se gobierna. |

La API de GitHub es un actor de apoyo y no uno principal: nunca inicia nada. Aparece
en el [contexto del sistema](system-context.md) y en las vistas estructurales, y se
omite en los diagramas de objetivos de más abajo para que estos sigan siendo
legibles. La página de [partes interesadas](stakeholders.md) relaciona estos roles
con las personas cuyas preocupaciones representan.

<a id="offline-configuration-work"></a>
## Trabajo de configuración sin conexión

Nada de esta vista contacta con GitHub ni lee un token, y eso hace que estas sean las
comprobaciones más baratas que se pueden poner delante de una pull request.

![Diagrama UML de casos de uso que une a un autor de políticas y a un operador con los objetivos de configuración de Octoform sin conexión](../../../_assets/diagrams/actors-and-use-cases.svg)

[Abrir el código fuente PlantUML](../../../_assets/diagrams/sources/actors-and-use-cases.puml)

`migrateConfiguration()` e `inspectConfiguration()` incluyen ambos
`validateConfiguration()`, porque ninguno puede convertir o explicar un documento que
no haya resuelto antes.

<a id="github-facing-governance"></a>
## Gobierno de cara a GitHub

Una flecha hacia un grupo significa que el actor llega a todos los casos de uso que
contiene.

![Diagrama UML de casos de uso de un operador y un revisor con cinco grupos de objetivos: lecturas, cambio planificado, tipado, pertenencia y operaciones](../../../_assets/diagrams/governance-use-cases.svg)

[Abrir el código fuente PlantUML](../../../_assets/diagrams/sources/governance-use-cases.puml)

`initConfiguration()` pertenece al grupo que solo lee, porque GitHub no cambia.
Escribe un fichero local, y planifica ese fichero antes de hacerlo.

Cuatro relaciones conectan la planificación y la aplicación:

- `applyPlan()` **incluye** `planChanges()`. Aplicar nunca es un camino de
  modificación aparte; vuelve a planificar y muestra primero el resultado.
- `savePlan()` **extiende** `planChanges()`. Guardar es un comportamiento opcional
  sobre la planificación.
- `applySavedPlan()` **incluye** `planChanges()`. Vuelve a planificar la selección
  registrada y compara, antes de escribir. Lee un fichero que `savePlan()` escribió
  antes, y nunca escribe ninguno.

- `editConfiguration()` **incluye** `planChanges()`. Planifica la configuración
  editada, y solo aplica lo que causa la edición.

El paquete de pertenencia queda aparte de ambos, y sus tres objetivos no llegan a
ningún caso de uso de planificación. Se argumenta en cada especificación y se resume
en [`octoform members`](../../commands/members.md): una invitación se dirige a una
persona a la que se le avisa por correo, y una lista de miembros autoritativa quitaría
a alguien la primera vez que se escribiera mal un nombre.

El paquete de tipado de repositorios también escribe sin plan: `syncProperties()`
siempre, y `classifyRepositories()` con `--apply`. Ambos llegan a una propiedad
personalizada, la que registra los tipos de repositorio.

El paquete de operaciones actúa una vez sobre algo que no es un estado, como la
ejecución de un workflow. Nunca forma parte de un plan.

Todos los casos de uso que escriben en GitHub piden una confirmación, que `--yes`
sustituye. Eliminar algo necesita además `--allow-destructive`.

Fíjate en lo que *no* está en el paquete de pertenencia. A todo lo que tiene la
organización (su perfil, sus políticas de miembros, sus propiedades personalizadas,
sus conjuntos de reglas, sus equipos y sus roles) se llega a través de
`planChanges()` como a cualquier ajuste de repositorio, porque un cambio que alcanza
a todos los repositorios de una cuenta nunca debería ser lo único de lo que nadie vio
un diff.

<a id="non-interactive-use"></a>
## Uso no interactivo

![Diagrama UML de casos de uso de un workflow y una aplicación con los once casos que se ejecutan sin preguntar y los ocho que necesitan --yes](../../../_assets/diagrams/automation-use-cases.svg)

[Abrir el código fuente PlantUML](../../../_assets/diagrams/sources/automation-use-cases.puml)

A un workflow de automatización no se le asigna un conjunto propio de objetivos,
porque no tiene ninguno. Llega a todos los casos de uso a los que llega un operador,
menos la capacidad de responder a una pregunta. Los que escriben necesitan `--yes`,
que sustituye a la confirmación, y `--allow-destructive` cuando el job debe eliminar
algo. `classifyRepositories()` solo lo necesita con `--apply`. La revisión que
representaba la confirmación tiene que existir entonces en otro sitio: una revisión
revisada del workflow, un entorno protegido y un acceso restringido al repositorio.
Consulta los [patrones de automatización](../delivery/automation-patterns.md).

<a id="embedding-is-a-route-not-a-goal"></a>
## Integrarlo es una vía, no un objetivo

Una aplicación integradora persigue los mismos objetivos mediante las funciones
exportadas del paquete `@hector21/octoform`. Lo que cambia es quién responde de las
partes que proporciona la línea de comandos:

- **La autenticación, la confirmación y el manejo de la salida** corresponden a la
  aplicación. Un `apply` exportado acepta `yes`; todo lo que lo rodea es cosa de quien
  llama.
- **Los planes guardados** están disponibles como piezas: `buildPlanArtifact`,
  `readPlanArtifact` y `verifyPlanArtifact`. El comando `apply --plan` completo no se
  exporta. Una aplicación que aplica un plan guardado tiene que volver a leer GitHub
  ella misma, como hace [UC-09](use-cases/apply-saved-plan.md).

<a id="tokens-of-a-github-app"></a>
## Tokens de una GitHub App

El token de una GitHub App, y el que proporciona GitHub Actions, actúan en nombre de
una instalación. Octoform trata la cuenta de bot de la App como el actor, así que
todos los casos de uso funcionan con un token así, dentro de sus permisos. La única
excepción es quitar o convertir a un propietario de la organización, que necesita una
persona.

<a id="where-each-goal-is-specified"></a>
## Dónde se especifica cada objetivo

Cada caso de uso anterior tiene una especificación que detalla su conversación y los
estados en los que puede terminar. Empieza por el
[catálogo de especificaciones](use-cases/index.md), o por el
[contexto del operador](operator-context.md) si prefieres navegar según lo que
tienes.
