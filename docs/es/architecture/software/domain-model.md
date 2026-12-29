---
title: Modelo de dominio
description: Define todos los conceptos declarados, observados, de capacidad, planificados y aplicados de Octoform 1.0.
---

El dominio separa la configuración deseada del estado observado en GitHub. La
planificación produce un `Change` explícito; la aplicación produce un resultado
ligado a ese cambio en lugar de mutar en el sitio los modelos deseado u observado.

![Diagrama de clases UML: política, observación de cuentas y repositorios, evidencia de capacidad, cambios, planes guardados y resultados](../../../_assets/diagrams/domain-model.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/domain-model.puml)

<a id="declared-state-concepts"></a>
## Conceptos del estado declarado

| Concepto | Definición |
| --- | --- |
| `Config` | Un documento YAML: uno o varios propietarios, políticas con nombre, capas de precedencia, clasificación, auditoría y exclusiones. La carga lo compone en un `ResolvedConfig` con un `OwnerScope` por cuenta. |
| `OrganizationPolicy` | Estado deseado de la propia cuenta: perfil, políticas de miembros, definiciones de propiedades, conjuntos de reglas de la organización, ajustes de Actions, equipos y asignaciones de roles. |
| `PolicySet` | Campos deseados aplicables en el ámbito de los valores por defecto, del tipo o del repositorio con nombre, o compartidos como política con nombre. |
| `RulesetPolicy` | Un conjunto de reglas reducido a los campos que gestiona Octoform, con su destino, reglas y actores que pueden saltárselo. |
| `BranchProtectionPolicy` | La protección clásica de una rama. |
| `AccessPolicy` | Quién puede llegar a un repositorio: colaboradores por login, equipos por slug. |
| `LabelPolicy`, `MilestonePolicy` | Una entrada de colección, emparejada por nombre y opcionalmente renombrada o eliminada. |
| `EnvironmentPolicy` | Un entorno con nombre: quién aprueba, cuánto espera, qué puede desplegar y sus variables. |
| `ActionsPolicy` | Cómo funciona GitHub Actions en un repositorio, con sus variables. |
| `OrganizationActionsPolicy` | Lo mismo para toda la cuenta, con sus grupos de runners. |
| `FilePolicy` | Una declaración `create-if-missing` de un fichero, de local al repositorio. |

Las partes de un `PolicySet` que son recursos por sí mismas tienen estos campos:

![Diagrama de clases UML de un conjunto de políticas: acceso, rulesets, protección de ramas, labels, milestones, entornos, Actions y ficheros](../../../_assets/diagrams/policy-set-model.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/policy-set-model.puml)

El modelo de la organización tiene sus propios diagramas, en
[el modelo de la organización](#the-organization-model).

<a id="observed-state-concepts"></a>
## Conceptos del estado observado

| Concepto | Definición |
| --- | --- |
| `OrganizationState` | La cuenta tal como está: sus ajustes, definiciones de propiedades, equipos, roles y conjuntos de reglas, cada uno legible o no de forma independiente. |
| `RepoState` | Identidad del repositorio a nivel de inventario, visibilidad, estado de archivado, rama por defecto, metadatos y tipo resuelto. |
| `RepoDetail` | `RepoState` más los ajustes actuales solicitados y los recursos estructurales opcionales que necesita la planificación. |
| `RepoStructure` | Observaciones, dictadas por la política, de conjuntos de reglas, protección, colaboradores, invitaciones, acceso de equipos, etiquetas, milestones, valores de propiedades, entornos, existencia de ramas y ficheros y workflows que nombran la rama por defecto. |
| `CapabilityResult` | Si una operación es `supported`, `unsupported`, `forbidden`, `unknown`, `not-applicable` o `temporarily-unavailable`, con el motivo, el tipo de evidencia y cuándo se observó. |

Un ajuste ilegible es distinto de `null`. `null` puede ser un valor real de
GitHub, mientras que ilegible significa que Octoform no puede establecer con
seguridad el estado actual. La distinción la lleva un único centinela, y da igual
qué transporte no pudo producir el valor: una lectura GraphQL fallida se reduce a
exactamente el mismo estado ilegible que una lectura REST.

<a id="planning-and-execution-concepts"></a>
## Conceptos de planificación y ejecución

| Concepto | Definición |
| --- | --- |
| `Change` | Una diferencia: la cuenta, opcionalmente un repositorio, una clave, un tipo de operación, un nivel de riesgo, sus requisitos previos, los valores actual y deseado, más un bloqueo o una advertencia opcionales, cada uno con un texto y un [código](../../reference/codes.md), y la carga útil del endpoint. |
| `AppliedChange` | El mismo cambio con su resultado: `applied`, `failed` o `blocked` cuando un requisito previo falló y no se envió nada. |
| `PlanArtifact` | Un plan guardado, con la ruta de la configuración, el actor, los resúmenes, la versión y la caducidad que necesitan las comprobaciones posteriores. |
| `PlanArtifactOwner` | Una cuenta en un plan guardado: su login, su identidad numérica, sus cambios y sus cambios bloqueados. |

Un cambio bloqueado durante la planificación sigue siendo un `Change` con un
motivo, así que los informes conservan la intención. No tiene `AppliedChange`
porque el aplicador nunca lo recibe. Un cambio aceptado siempre termina con
exactamente un `AppliedChange`; uno del que nadie ha informado cuenta como
fallido.

El `risk` de un cambio es `normal`, `sensitive` o `destructive`. El tipo define
además `cost`, que ningún cambio usa en esta versión.

Consulta los [modelos de estados](../behavior/state-models.md) para ver el ciclo
de vida.

<a id="a-change-need-not-belong-to-a-repository"></a>
### Un cambio no tiene por qué pertenecer a un repositorio

`Change.repo` es opcional. Un cambio en la propia cuenta no tiene repositorio que
nombrar, e inventarse uno haría que se agrupara y contara como si lo tuviera, lo
que importa, porque un repositorio puede llamarse realmente igual que la
organización que lo posee.

<a id="changes-refer-to-each-other"></a>
### Los cambios se refieren unos a otros

`prerequisites` nombra los cambios a los que espera un cambio. Es lo que hace que
el orden de apply sea una propiedad del modelo y no del orden en que el código
llame a las cosas, y es lo que permite **bloquear** un dependiente cuando su
requisito previo ha fallado, en lugar de intentarlo contra un recurso que no
existe. Consulta la
[reconciliación del propietario](../behavior/owner-reconciliation.md).

<a id="the-organization-model"></a>
## El modelo de la organización

![Diagrama de clases UML de una política de organización: perfil, políticas de miembros, propiedades y rulesets con sus repositorios](../../../_assets/diagrams/organization-domain-model.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/organization-domain-model.puml)

Los equipos, los roles y el acceso a repositorios se refieren unos a otros, así
que tienen su propio diagrama:

![Diagrama de clases UML de equipos con padre y miembros, roles concedidos a equipos y la política de acceso de un repositorio que concede a equipos](../../../_assets/diagrams/organization-people-model.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/organization-people-model.puml)

Tres relaciones de estos diagramas encierran decisiones que merece la pena
exponer.

**Un equipo nombra a su padre por su slug**, y por eso los equipos son un mapa
indexado por slug y no una lista. Una lista haría que la referencia apuntara a una
posición en lugar de a un nombre.

**Una definición de propiedad y un valor de propiedad son clases distintas.** La
organización define; un repositorio responde. Ninguna mitad puede sustituir a la
otra, y que la misma palabra aparezca dos veces es cosa de GitHub.

**El acceso de un equipo a un repositorio cuelga del repositorio, no del equipo.**
Un equipo se declara bajo la organización y recibe acceso bajo `access.teams` en
una capa de políticas. Dos sitios donde declarar una concesión serían dos sitios
para que se contradijeran.
