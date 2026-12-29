---
title: "ADR-009: Usar GraphQL solo donde REST no sirve"
description: Por qué Octoform tiene un segundo transporte a GitHub, a qué se limita y cómo se normalizan sus fallos.
nav: ADR-009 GraphQL solo donde hace falta
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.0`, 2026-08-16 |
| Fecha de la decisión | No registrada |
| Documentado en | Comentarios del código, salvo por qué REST sigue siendo el predeterminado |

<a id="context"></a>
## Contexto

Cuatro ajustes de repositorio solo se pueden leer y cambiar mediante GraphQL, y
uno más, `features.discussions`, solo se puede cambiar ahí. Una respuesta de
GraphQL puede traer datos y errores juntos con HTTP `200`, que un cliente REST
tomaría por un éxito.

<a id="decision"></a>
## Decisión

REST lleva todo lo que puede. GraphQL se usa para esos cinco ajustes, y solo
cuando la política gestiona alguno de ellos. Un transporte aparte convierte los
fallos de GraphQL al vocabulario que ya tienen los fallos de REST, de modo que el
planificador bloquea un valor por el mismo motivo sea cual sea el transporte que
no pudo leerlo. Una lectura se repite como mucho dos veces, solo ante fallos
temporales y solo cuando no ha llegado nada. Una mutación nunca se repite.

<a id="consequences"></a>
## Consecuencias

- Una configuración que no gestiona ninguno de los cinco no envía ninguna
  petición GraphQL.
- Los ajustes de un repositorio viajan en una sola mutación y comparten su
  resultado.
- Hay dos contratos cuyos cambios vigilar en lugar de uno.
- Una mutación que termina en duda se informa como fallida, aunque puede haber
  ocurrido. Volver a planificar muestra la verdad.

<a id="evidence"></a>
## Evidencia

- [`github-client.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-client.test.ts): "a policy managing none of them never asks GraphQL at all"
- [`graphql.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/graphql.test.ts): "a partial response surfaces both halves instead of passing as success"; "a mutation is never retried, however transient the failure looks"
- [`apply.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/apply.test.ts): "every GraphQL-only setting travels in a single mutation"
- [`src/transports/graphql.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/transports/graphql.ts)
