---
title: "ADR-008: Derivar el orden de apply de los requisitos previos"
description: Por qué los cambios de Octoform llevan aquello a lo que esperan y por qué se bloquea lo que depende de un cambio fallido.
nav: ADR-008 El orden sale de los requisitos previos
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.0`, 2026-08-16 |
| Fecha de la decisión | No registrada |
| Documentado en | Registro de cambios y comentarios del código |

<a id="context"></a>
## Contexto

Algunos cambios solo tienen sentido después de otros: un equipo hijo después de
su padre, un conjunto de reglas después de renombrar la rama que nombra. Una
secuencia fija de pasos da un orden, pero continúa tras un fallo y entonces
protege una rama que no existe.

<a id="decision"></a>
## Decisión

Cada cambio registra los cambios de la misma ejecución a los que espera. El
aplicador ordena según esos requisitos previos y no intenta un cambio cuyo
requisito previo ha fallado; su resultado es `blocked`. Desarchivar un
repositorio va antes que todo lo demás en él, y archivar va al final.

<a id="consequences"></a>
## Consecuencias

- El orden depende de lo que contiene la ejecución, no de cómo esté escrito el
  fichero.
- Un fallo se informa una vez, y sus consecuencias como consecuencias.
- Solo están protegidos los requisitos previos que registra el planificador.
  [Dónde termina el grafo](../behavior/owner-reconciliation.md#where-the-graph-stops)
  los enumera todos.
- Un cambio que espera a una creación que el plan ha bloqueado también queda
  bloqueado en el plan.

<a id="evidence"></a>
## Evidencia

- [`dependencies.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/dependencies.test.ts): "ordering puts a prerequisite before what needs it, whatever order it was planned in"; "a failed rename stops the ruleset that was going to name the new branch"
- [`teams.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/teams.test.ts): "a child waits for a parent the same run is creating, and only then"
- [`src/core/dependencies.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/core/dependencies.ts)
