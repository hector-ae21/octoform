---
title: "ADR-015: Comparar cada cambio con el contrato registrado"
description: Por qué los contratos públicos de 1.0 se registran como ficheros y una prueba falla cuando un cambio rompería alguno.
nav: ADR-015 Comparar el contrato
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `1.0.0` |
| Fecha de la decisión | 2026-12-25 |

<a id="context"></a>
## Contexto

`1.0.0` [promete](../../releases/compatibility.md) que la configuración, los
comandos, la salida y la biblioteca siguen funcionando en todas las `1.x`. Una
promesa que solo comprueban personas se rompe por accidente: un campo renombrado
o un tipo más estrecho parecen inofensivos en una revisión.

<a id="decision"></a>
## Decisión

Los contratos de `1.0.0` se registran como ficheros en el repositorio. Una prueba
los vuelve a construir a partir del código, compara ambos y falla cuando algo que
funcionaba dejaría de funcionar.

- **Compara el significado, no el texto.** Una clave opcional nueva pasa. Una
  obligatoria nueva, no.
- **La entrada y la salida se leen en sentidos opuestos.** Un ajuste puede aceptar
  más, y un resultado no puede omitir lo que tenía.
- **Un cambio aceptado se anota.** Necesita una entrada con su motivo y se sigue
  informando.

<a id="consequences"></a>
## Consecuencias

- Un cambio que rompe un contrato se ve en la pull request que lo hace.
- Un valor nuevo en un resultado también se informa, y alguien tiene que decidir
  si es seguro.
- El significado de un ajuste no está en estos ficheros. Las
  [pruebas de actualización](../requirements/supplementary-specification.md#compatibility)
  lo cubren planificando configuraciones antiguas.

<a id="alternatives-considered"></a>
## Alternativas consideradas

| Alternativa | Por qué no |
| --- | --- |
| Comparar los ficheros byte a byte | Cualquier añadido fallaría, y la gente aprendería a actualizar el fichero sin leer |
| Confiar en el número de versión del esquema | Dice que algo cambió después de que alguien se diera cuenta |
| Comprobar solo los tipos exportados | La configuración, los comandos y la salida no tienen un tipo contra el que compile un usuario |

<a id="evidence"></a>
## Evidencia

- [`docs/compatibility.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/docs/compatibility.md), la promesa en el repositorio
- [`test/contract.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/contract.test.ts), la comparación
- [`test/fixtures/contract/1.0/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/test/fixtures/contract/1.0), los contratos registrados
