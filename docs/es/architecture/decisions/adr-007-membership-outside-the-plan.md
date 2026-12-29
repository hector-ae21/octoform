---
title: "ADR-007: Dejar la pertenencia a la organización fuera del plan"
description: Por qué invitar, eliminar y convertir miembros de una organización son comandos de Octoform y no configuración.
nav: ADR-007 La membresía fuera del plan
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.0`, 2026-08-16 |
| Fecha de la decisión | No registrada |
| Documentado en | README, registro de cambios y comentarios del código |

<a id="context"></a>
## Contexto

Los equipos, los roles y los ajustes son estados que un fichero puede describir.
Pertenecer a una organización es distinto: una invitación va dirigida a una
persona, que recibe un correo sobre ella. Un fichero que enumerara los miembros
como la verdad completa eliminaría a alguien la primera vez que se escribiera mal
un nombre.

<a id="decision"></a>
## Decisión

`members invite`, `members remove` y `members convert` toman un login de una
cuenta, dicen lo que van a hacer, preguntan salvo que se indique `--yes`, y lo
hacen una vez. No producen ningún cambio y no pertenecen a ningún plan. Desde
`0.8.0`, eliminar y convertir se confirman con el login de la cuenta, y `--yes`
necesita `--allow-destructive` a su lado. Se rechaza eliminar o convertir al
único propietario o a la cuenta que ejecuta el comando. `inspect members` informa
de quién está en la organización y a quién nombra la configuración sin que esté
en ella.

<a id="consequences"></a>
## Consecuencias

- Nada escrito en un fichero de configuración puede invitar a alguien
  directamente a la organización ni sacarlo de ella.
- Una persona sigue teniendo que elegir el login, pero no estar presente:
  `--yes` sustituye la pregunta, así que un job programado puede ejecutar estos
  comandos.
- Incorporar a muchas personas es un comando por cada una.
- Un plan puede tener igualmente un efecto sobre las personas. Añadir a alguien a
  un equipo o darle acceso a un repositorio puede hacer que GitHub envíe una
  invitación, y un equipo autoritativo saca de ese equipo a quien no nombre.
- [ADR-013](adr-013-operations-outside-the-plan.md) extiende el mismo
  razonamiento a cualquier otra acción que ocurre una sola vez.

<a id="evidence"></a>
## Evidencia

- [`members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/members.test.ts): "the only owner cannot be removed, since nobody could administer what is left"; "the account the run is authenticated as cannot remove itself"
- [`name-identity.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/name-identity.test.ts): "members remove refuses an owner when the actor is unknown"
- [`src/operations/members.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/members.ts)
