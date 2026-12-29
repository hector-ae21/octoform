---
title: "ADR-003: Bloquear lo que no se puede demostrar"
description: Por qué Octoform informa de un cambio como bloqueado en lugar de intentarlo cuando su disponibilidad o su valor actual son inciertos.
nav: ADR-003 Bloquear lo que no se puede demostrar
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.1.0`, 2026-08-09 |
| Fecha de la decisión | No registrada |
| Documentado en | Registro de cambios y README |

<a id="context"></a>
## Contexto

GitHub no siempre responde. A un token le puede faltar un permiso, un endpoint
puede devolver un `404` sin explicación o un servicio puede no estar disponible.
Una herramienta que toma el silencio por "no existe" planifica cambios a partir
de una respuesta que nunca obtuvo.

<a id="decision"></a>
## Decisión

Un cambio solo se envía cuando se ha leído el valor actual y se sabe que la
operación está disponible. En caso contrario permanece en el plan como bloqueado,
con el motivo, y nunca se entrega al aplicador. Un valor ilegible es un valor
propio, que se mantiene separado de "ausente" en todas las capas. La misma regla
se aplica al escribir: no se intenta un cambio cuyo requisito previo ha fallado.

<a id="consequences"></a>
## Consecuencias

- Un plan muestra todo lo que pide la política, incluido lo que no va a ocurrir.
- Una ejecución con trabajo bloqueado o repositorios sin leer termina con la
  clase `4`, así que un pipeline lo detecta.
- Un fallo temporal al leer bloquea cambios que habrían sido correctos. Volver a
  planificar lo resuelve.
- La versión `0.5.1` corrigió varias lecturas que todavía tomaban un fallo por
  una ausencia.

<a id="evidence"></a>
## Evidencia

- [`adversarial.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/adversarial.test.ts): "an unreadable setting blocks rather than being read as absent"
- [`reads.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/reads.test.ts): "only a 404 means a file is absent"
- [`exit-contract.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/exit-contract.test.ts): "a repository that cannot be read is class 4 for plan and apply"
- [`src/config/sentinels.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/sentinels.ts)
- [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.1`
