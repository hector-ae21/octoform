---
title: Decisiones de arquitectura
description: Las decisiones que dan forma a Octoform 1.x, con sus consecuencias y su evidencia.
nav: Introducción a las decisiones
---

Estos registros explican las decisiones que, de otro modo, quien lee el código
tendría que adivinar. Cada uno dice cuál era la situación, qué se decidió, qué se
deriva de ello, bueno y malo, y dónde está la evidencia.

| Registro | Decisión | En pocas palabras |
| --- | --- | --- |
| [ADR-001](adr-001-omission-means-unmanaged.md) | Lo que se omite no se gestiona | El silencio en una política no cambia nada |
| [ADR-002](adr-002-no-local-state.md) | No guardar estado local | GitHub se lee en cada ejecución |
| [ADR-003](adr-003-block-what-cannot-be-proven.md) | Bloquear lo que no se puede demostrar | La incertidumbre se informa, no se intenta |
| [ADR-004](adr-004-capability-from-evidence.md) | Decidir la capacidad a partir de la evidencia | Responde GitHub, no los nombres de planes |
| [ADR-005](adr-005-bind-a-saved-plan.md) | Vincular un plan guardado a resúmenes e identidad | Un fichero caducado se rechaza; no está firmado |
| [ADR-006](adr-006-read-again-before-writing.md) | Volver a leer GitHub antes de aplicar un plan guardado | Un solo valor que haya cambiado rechaza el plan entero |
| [ADR-007](adr-007-membership-outside-the-plan.md) | Dejar la pertenencia a la organización fuera del plan | Una persona por comando, nunca desde un fichero |
| [ADR-008](adr-008-order-from-prerequisites.md) | Derivar el orden de apply de los requisitos previos | Los dependientes de un fallo se bloquean |
| [ADR-009](adr-009-graphql-only-where-needed.md) | Usar GraphQL solo donde REST no sirve | Cinco ajustes, un vocabulario compartido |
| [ADR-010](adr-010-no-rollback-command.md) | No ofrecer un comando de reversión | El camino de vuelta es un plan nuevo |
| [ADR-011](adr-011-no-ecosystem-special-cases.md) | Dejar el conocimiento del ecosistema fuera del código | Los tipos los define la configuración |
| [ADR-012](adr-012-one-adapter-per-resource.md) | Un adaptador para cada familia de recursos | Leer, comparar y escribir un recurso viven juntos |
| [ADR-013](adr-013-operations-outside-the-plan.md) | Dejar las operaciones fuera del plan | Un evento es un comando, nunca una línea de una política |
| [ADR-014](adr-014-edit-the-file-first.md) | Editar primero la configuración y después GitHub | Lo que queda tras un fallo es una desviación que un plan muestra |
| [ADR-015](adr-015-compare-the-contract.md) | Comparar cada cambio con el contrato registrado | Una prueba falla cuando `1.x` rompería algo |

<a id="how-these-records-were-made"></a>
## Cómo se hicieron estos registros

De ADR-001 a ADR-011 recogen decisiones anteriores a estos registros:

- **En lugar de una fecha**, cada uno da la primera versión o documento público que
  muestra la decisión.
- **El motivo** es el que dan el código, el registro de cambios o la documentación.
  Si no dan ninguno, el registro lo dice y describe el problema.
- **Las alternativas** no se enumeran.

Una decisión nueva toma el siguiente número. Una decisión que se sustituye
conserva su registro y su número, con un enlace a la que la sustituye.
