---
title: octoform audit
description: Haz inventario de los repositorios e informa de hallazgos de cumplimiento de solo lectura con Octoform 1.0.
nav: Audit
---

`audit` hace inventario de los repositorios y evalúa las expectativas de
[`audit`](../configuration/classification-and-audit.md#audit) de la raíz. Nunca
cambia el estado de GitHub.

```console
octoform audit --config octoform.yml
octoform audit --config octoform.yml --repo example-org/octoform
```

`--repo` limita el inventario y los hallazgos a un repositorio y admite un nombre
cualificado `owner/name`. `--fail-fast` se detiene tras la primera cuenta que
falla. Consulta [cómo acotar una ejecución](index.md#narrowing-a-run).

<a id="reads"></a>
## Lecturas

- Los repositorios visibles para el propietario configurado y el token.
- Nombre del repositorio, visibilidad, si está archivado, descripción y temas.
- El tipo resuelto, incluidos los valores de propiedades personalizadas de la
  organización cuando están disponibles.

No recopila todos los ajustes detallados que requiere `plan`; la auditoría sigue
siendo una operación de inventario más ligera.

<a id="output"></a>
## Salida

El informe enumera los repositorios descubiertos, las exclusiones, el contexto del
propietario y los hallazgos, como descripciones, temas o tipos ausentes. Los
repositorios archivados no producen hallazgos; se listan por su nombre como
omitidos.

`audit` no tiene `--format json` en esta versión, y pedirlo es un error de uso. Una
comprobación que necesite detalle estructurado, y no solo aprobado o suspenso, debe
usar [`plan --format json`](plan.md).

<a id="exit-codes"></a>
## Códigos de salida

| Situación | Salida |
| --- | --- |
| Sin hallazgos | `0` |
| Hallazgos notificados | `1` |
| Error de configuración o de selector | `2` |
| Fallo de autenticación o de permisos | `3` |
| Hacían falta los tipos de repositorio y no se pudieron leer | `4` |
| Fallo de la API de GitHub o inesperado | `5` |

Por tanto, un trabajo programado falla ante una desviación sin tener que interpretar
su salida. Un pipeline que trate la desviación como informativa debe comprobar el
código exacto y no el éxito. En la línea `0.3`, los hallazgos seguían terminando con
`0`.

Cuando no se pueden leer los tipos registrados, `audit` lo dice en lugar de informar
de que ningún repositorio tiene tipo.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> La `0.5.0` ignoraba `--repo`, no mencionaba los repositorios archivados como
> omitidos e informaba de los tipos ilegibles como tipos ausentes.

<a id="permissions"></a>
## Permisos

El comando requiere un token aceptado para leer repositorios. La falta de un token
nunca se suple con credenciales incluidas en la configuración, porque no se admiten
campos de token. Desde la `0.5.1` basta con un
[token sin usuario](../getting-started/authentication.md#tokens-of-a-github-app),
como el que proporciona GitHub Actions.

Usa el [ejemplo de auditoría programada](../examples/scheduled-audit.md) y la
[guía de CI/CD](../automation/index.md) para disponer de una frontera de
automatización de solo lectura.
