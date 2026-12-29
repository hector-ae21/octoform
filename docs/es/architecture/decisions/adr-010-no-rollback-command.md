---
title: "ADR-010: No ofrecer un comando de reversión"
description: Por qué Octoform no tiene un comando que deshaga un apply y qué hacer en su lugar.
nav: ADR-010 Sin comando de rollback
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), por primera vez en `0.5.0`, 2026-08-16 |
| Fecha de la decisión | No registrada |
| Documentado en | README |

<a id="context"></a>
## Contexto

Después de un apply equivocado, un comando que restaure el estado anterior
resulta tentador. GitHub no conserva el valor anterior de la mayoría de los
ajustes, y algunas eliminaciones no se pueden revertir: borrar un equipo borra sus
hijos, y borrar una definición de propiedad borra los valores que tenían los
repositorios.

<a id="decision"></a>
## Decisión

No hay comando de reversión. El README llama a uno así "a lie": Octoform solo
podría restaurar lo que hubiera leído por casualidad un momento antes. El camino
de vuelta es corregir el fichero y aplicar de nuevo.

<a id="consequences"></a>
## Consecuencias

- La recuperación usa el mismo camino revisado que cualquier otro cambio.
- El historial de la configuración en el control de versiones es el registro de
  las intenciones anteriores. Los valores que nunca se gestionaron no están en él.
- Los borrados de equipos, definiciones de propiedades, etiquetas y milestones, y
  la pérdida de la pertenencia a un equipo o del acceso a un repositorio, se
  marcan como `destructive` en el plan. Revocar un rol de la organización y
  borrar un valor de propiedad no: son `sensitive`.
- Un plan guardado o un informe almacenado resultan útiles después de un
  incidente, porque contienen los valores de antes.

<a id="evidence"></a>
## Evidencia

- [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md)
- [`collection-boundaries.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/collection-boundaries.test.ts): "a change that removes something is always destructive, whatever the family", para las colecciones de un repositorio
- [`teams.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/teams.test.ts): "deleting a team is destructive, because its children go with it"
- [`src/core/organization.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/organization.ts), para la revocación de un rol
- [Incidentes y recuperación](../../security/incidents-and-recovery.md)
