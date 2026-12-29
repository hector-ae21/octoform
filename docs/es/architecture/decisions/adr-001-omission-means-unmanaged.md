---
title: "ADR-001: Lo que se omite no se gestiona"
description: Por qué un ajuste que una política de Octoform no menciona se deja como está en lugar de restablecerse o eliminarse.
nav: ADR-001 Lo omitido no se gestiona
---

<!-- cspell:words unmodelled -->

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.1.0`, 2026-08-09 |
| Fecha de la decisión | No registrada |
| Documentado en | README y comentarios del código |

<a id="context"></a>
## Contexto

Un reconciliador tiene que dar un significado a lo que su fichero no dice. Si el
silencio significa "desactivado" o "borrar", cada ajuste cambiado a mano se
convierte en un error que corregir, y una línea olvidada en un borrado.

<a id="decision"></a>
## Decisión

Un valor que la política no declara no se compara ni se cambia. Un ajuste
gestionado está activado, desactivado o es un valor; `null` anula un valor
heredado. Eliminar un recurso requiere una palabra explícita: `none` para una
concesión de acceso, `mode: absent` para una etiqueta, un milestone, un equipo o
una definición de propiedad, y `authoritative: true` para una lista de personas.
GitHub borra los equipos hijos de un equipo que se elimina, declarados o no:
consulta [LIM-13](../verification/risks-and-limits.md#limits).

<a id="consequences"></a>
## Consecuencias

- Una configuración vacía no planifica nada.
- Una política se puede adoptar ajuste a ajuste.
- Borrar una línea deja de gestionar algo. No lo deshace, lo que sorprende a
  quien espera que el fichero sea un inventario.
- `audit` informa de lo que buscan sus reglas, no de todos los ajustes. Hay una
  regla que se aplica sin declararla: un repositorio sin tipo es un hallazgo,
  salvo que `audit.require_type` sea `false`.
- Donde GitHub sustituye un recurso entero, Octoform tiene que leer y devolver lo
  que la política no menciona.

<a id="evidence"></a>
## Evidencia

- [`plan.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/plan.test.ts): "an unmanaged setting is never a change, however different"
- [`collection-boundaries.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/collection-boundaries.test.ts): "an entry the policy does not name is left alone"
- [`preserve-unmodelled.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/preserve-unmodelled.test.ts): "keeps them through a write, on a repository and ..."
- [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), "Why Octoform"
