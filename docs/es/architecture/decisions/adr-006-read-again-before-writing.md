---
title: "ADR-006: Volver a leer GitHub antes de aplicar un plan guardado"
description: Por qué aplicar un plan guardado de Octoform vuelve a planificar la misma selección y rechaza el fichero entero cuando algo ha cambiado.
nav: ADR-006 Releer antes de escribir
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.5.1`, 2026-12-24 |
| Fecha de la decisión | No registrada |
| Documentado en | Registro de cambios, que da el comportamiento y no el motivo |

<a id="context"></a>
## Contexto

Las comprobaciones de [ADR-005](adr-005-bind-a-saved-plan.md) cubren la
configuración y las identidades. No dicen nada de GitHub, que alguien puede
cambiar entre la revisión y la ejecución. Hasta `0.5.1`, un plan guardado podía
sobrescribir un cambio así.

<a id="decision"></a>
## Decisión

Tras la confirmación y antes de la primera escritura, Octoform vuelve a leer las
cuentas y los repositorios registrados y los planifica de nuevo. Cada cambio
registrado tiene que aparecer en el plan nuevo con el mismo contenido. Si alguno
no aparece, no se escribe nada en ninguna cuenta y la ejecución sale con `2`. El
plan nuevo se usa solo para comparar; lo que se envía son los cambios
registrados.

<a id="consequences"></a>
## Consecuencias

- Lo que se escribe es lo que se aprobó, contra el estado para el que se aprobó.
- Un solo valor que haya cambiado rechaza el plan entero, incluidos los cambios
  no relacionados. Una ejecución parcial sería un plan que nadie ha aprobado.
- Las diferencias nuevas que el plan no contiene ni lo bloquean ni se suman a él.
- Aplicar un plan guardado cuesta aproximadamente tantas lecturas como
  planificar.
- Queda un breve intervalo entre esta lectura y cada escritura.
- Una aplicación que use las funciones exportadas tiene que hacer esta lectura
  por su cuenta.

<a id="evidence"></a>
## Evidencia

- [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts): "a saved plan is refused whole when"; "nothing is written for the first owner when the second is stale"; "a change whose report reads the same is refused as sending something else"
- [`src/commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts)
