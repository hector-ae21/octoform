---
title: "ADR-005: Vincular un plan guardado a resúmenes e identidad"
description: Por qué un plan guardado de Octoform registra resúmenes, identidades, una versión y una caducidad, y por qué no está firmado.
nav: ADR-005 Vincular un plan guardado
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.4.0`, 2026-08-15 |
| Fecha de la decisión | No registrada |
| Documentado en | Comentarios del código, salvo por qué el plan no está firmado |

<a id="context"></a>
## Contexto

Planificar y aplicar en dos pasos supone dos observaciones. Lo que aprobó un
revisor puede diferir de lo que haría una ejecución posterior: el fichero puede
haber cambiado, puede estar autenticada otra cuenta o un login puede pertenecer
ahora a otra persona.

<a id="decision"></a>
## Decisión

`plan --out` escribe los cambios junto con el actor, la identidad numérica de
cada cuenta, un resumen de cada fichero de origen y de la configuración resuelta,
la hora de la observación y una caducidad de una hora por defecto. `apply --plan`
comprueba cada uno de ellos y rechaza el fichero en la primera discrepancia,
nombrándola. Desde `0.5.1` se comprueba también la versión de Octoform.

El fichero es JSON sin formato especial. No está firmado ni cifrado.

<a id="consequences"></a>
## Consecuencias

- La revisión y la ejecución pueden ocurrir en momentos y procesos distintos.
- Un plan rechazado nunca se repara. La solución es volver a planificar.
- Las comprobaciones detectan que algo ha cambiado. No demuestran quién escribió
  el fichero, así que su protección es la del lugar donde se guarda.
- La misma cuenta de GitHub tiene que planificar y aplicar.
- Las rutas se registran como absolutas, así que ambas máquinas necesitan la
  misma estructura.
- El contenido de los ficheros semilla no está cubierto por los resúmenes.

<a id="evidence"></a>
## Evidencia

- [`plan-artifact.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/plan-artifact.test.ts): "a plan produced by another actor is refused, naming both identities"; "a configuration that no longer resolves the same way is refused"
- [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts): "a saved plan from another octoform version is refused"
- [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts)
- [`src/config/digest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/digest.ts)
