---
title: Autenticarse de forma segura
description: Elige la credencial de GitHub más restringida que sirva y mantenla fuera de la configuración, de la salida y del historial del repositorio.
---

Octoform lee el estado de GitHub antes de planificar nada. La credencial
determina qué repositorios son visibles, qué ajustes se pueden observar y qué
operaciones declara GitHub como disponibles.

<a id="choose-the-credential"></a>
## Elige la credencial

| Contexto | Credencial preferida | Por qué |
| --- | --- | --- |
| Primer plan interactivo | Token de acceso personal de grano fino | La selección de repositorios y los permisos se pueden mantener acotados |
| Automatización | Token de instalación de una [GitHub App](../automation/github-app.md) | Dura una hora y no depende de la cuenta de una persona |
| Automatización de un solo repositorio | El token que proporciona GitHub Actions | No hay nada que almacenar, pero no puede cambiar los ajustes del repositorio |
| Uso local con GitHub CLI | Credencial de `gh` exportada como `GH_TOKEN`, cuando su acceso es adecuado | Octoform no lee la credencial que guarda `gh` |

Empieza con acceso de lectura a los repositorios. Añade permisos de escritura
solo cuando un plan muestre una operación que quieras aplicar y la página de
referencia correspondiente nombre el permiso necesario.

<a id="expose-the-token-to-the-process"></a>
## Expón el token al proceso

Octoform lee `GITHUB_TOKEN` y después `GH_TOKEN`.

<!-- tabs -->

#### macOS y Linux

```bash
export GITHUB_TOKEN="your-token"
```

#### PowerShell

```powershell
$env:GITHUB_TOKEN = "your-token"
```

<!-- /tabs -->

Los espacios y saltos de línea alrededor del token se ignoran. Un token que
contiene alguno en su interior se rechaza con el código de salida `3` y no se
muestra.

Para usar la credencial de GitHub CLI, pásala para una sesión de shell con
`export GH_TOKEN="$(gh auth token)"`.

No pongas un token en `octoform.yml`, en un workflow incluido en el repositorio,
en un ejemplo, en el historial de comandos, en una issue ni en la salida copiada
de un plan.

<a id="tokens-of-a-github-app"></a>
## Tokens de una GitHub App

El token de instalación de una GitHub App, y el que proporciona GitHub Actions,
no pertenecen a una persona. Con ellos, Octoform se ejecuta como la cuenta bot de
la App, por ejemplo `my-app[bot]`. Todos los comandos los aceptan, dentro de los
permisos de la instalación.

Hay cuatro diferencias respecto a un token personal:

- Un plan guardado registra la cuenta bot. Un token posterior de la misma App
  puede aplicarlo; un token de otra App, no.
- De una cuenta personal, Octoform ve los repositorios que cubre la instalación.
- `members remove` y `members convert` se niegan a tocar a un propietario de la
  organización.
- Un bot no puede pertenecer a un equipo ni tener un rol de organización. Las
  protecciones que evitan que te quedes sin acceso protegen a la cuenta que
  ejecuta Octoform, así que con una App no protegen a ninguna persona. Revisa con
  cuidado las bajas de personas.

> [!NOTE]
> **Disponible desde 0.6.0**
>
> Antes, estos tokens podían leer, pero no escribir ni guardar un plan.

<a id="understand-incomplete-evidence"></a>
## Entiende la evidencia incompleta

Un token puede descubrir un repositorio y aun así carecer de permiso para leer
alguno de sus ajustes. Octoform trata ese valor como ilegible y bloquea cualquier
modificación que dependa de él. No interpreta una lectura fallida como una
función desactivada.

Del mismo modo, la disponibilidad comercial se detecta a partir de la evidencia
de GitHub sobre el propietario, la visibilidad del repositorio, la operación y la
credencial actual. Los nombres de los planes del producto no sustituyen a esa
evidencia.

<a id="remove-the-interactive-token"></a>
## Elimina el token interactivo

Cuando termines la sesión, borra la variable de ese shell.

<!-- tabs -->

#### macOS y Linux

```bash
unset GITHUB_TOKEN
```

#### PowerShell

```powershell
Remove-Item Env:GITHUB_TOKEN
```

<!-- /tabs -->

<a id="next-step"></a>
## Siguiente paso

[Escribe una política deliberadamente pequeña](first-policy.md).
