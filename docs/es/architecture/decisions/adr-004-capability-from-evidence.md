---
title: "ADR-004: Decidir la capacidad a partir de la evidencia"
description: Por qué Octoform pregunta a GitHub si una función está disponible en lugar de deducirlo del nombre del plan de la cuenta.
nav: ADR-004 La capacidad sale de la evidencia
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.3.1`, 2026-08-12 |
| Fecha de la decisión | No registrada |
| Documentado en | Registro de cambios y README |

<a id="context"></a>
## Contexto

Algunas funciones dependen del plan comercial de la cuenta. Antes de `0.3.1`,
Octoform bloqueaba los conjuntos de reglas en todos los repositorios privados de
una cuenta personal, solo porque allí no existen los conjuntos de reglas de
organización. Eso era erróneo para las cuentas cuyo plan o beneficio los incluye.

<a id="decision"></a>
## Decisión

La disponibilidad se decide por lo que GitHub responde para esta cuenta,
repositorio y token. Para los conjuntos de reglas de un repositorio privado,
Octoform lee un endpoint de protección de ramas con la misma disponibilidad. El
resultado lleva un estado, un motivo, el tipo de evidencia y la hora. Una
respuesta que no demuestra nada es `unknown`, y `unknown` nunca se trata como
disponible.

<a id="consequences"></a>
## Consecuencias

- Un plan o un beneficio nuevo no necesita una versión nueva.
- Los módulos de planificación no ven los nombres de planes: no importan el
  cliente de GitHub.
- Algunas decisiones cuestan una petición más.
- Una respuesta ambigua bloquea un cambio que quizá habría funcionado.
- El nombre de plan que informa GitHub se sigue mostrando a título informativo en
  `audit` e `inspect capabilities`.

<a id="evidence"></a>
## Evidencia

- [`github-client.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-client.test.ts): "an existing branch protection proves private rulesets are available"; "an opaque not-found response is reported as unknown, not guessed as unavailable"
- [`no-plan-names-in-planning.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/no-plan-names-in-planning.test.ts): "pure planning modules never import the GitHub transport"
- [`src/github/capabilities.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/capabilities.ts)
