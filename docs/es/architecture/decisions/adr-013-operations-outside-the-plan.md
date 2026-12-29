---
title: "ADR-013: Dejar las operaciones fuera del plan"
description: Por qué ejecutar un workflow, eliminar un runner y acciones parecidas son comandos a los que apply nunca puede llegar.
nav: ADR-013 Operaciones fuera del plan
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.8.0` |
| Fecha de la decisión | 2026-12-25 |

<a id="context"></a>
## Contexto

Una política describe cómo debería estar GitHub. `apply` puede volver a
ejecutarla en cualquier momento, porque un estado que ya es correcto no necesita
ningún cambio. Algunas acciones útiles no son así. Lanzar un workflow, volver a
enviar una entrega de un webhook o eliminar un runner ocurre cada vez que se
pide. En un fichero, cada ejecución la repetiría.

<a id="decision"></a>
## Decisión

Estas acciones son comandos, bajo `octoform ops`. Cada una actúa una vez sobre un
objetivo concreto y con nombre, después de preguntar. Respetan las exclusiones de
la configuración y no toman nada más de ella.

El código de las operaciones está separado del código que planifica y aplica, y
una comprobación del código fuente rechaza cualquier importación del segundo al
primero. Así, `apply` no puede hacer una operación, diga lo que diga una
configuración o un plan guardado.

<a id="consequences"></a>
## Consecuencias

- Nadie puede lanzar un workflow editando una política.
- Una operación no tiene un plan que revisar. La pregunta que hace es la
  revisión, y en un job, lo es la revisión del fichero del workflow.
- Una operación no se repite tras una petición sin respuesta, porque eso podría
  hacerla dos veces.
- Hacer lo mismo a muchos objetivos requiere un comando por cada uno.

<a id="evidence"></a>
## Evidencia

- [`src/operations/operation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/operation.ts), que pregunta y envía la única petición
- [`scripts/verify-source-policy.mjs`](https://github.com/hector-ae21/octoform/blob/v1.0.0/scripts/verify-source-policy.mjs), la comprobación de las importaciones
- [`operations.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/operations.test.ts)
