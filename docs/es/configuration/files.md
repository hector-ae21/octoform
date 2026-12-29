---
title: Ficheros del repositorio
description: Siembra los ficheros que faltan en un repositorio sin sobrescribir el contenido existente en Octoform 1.0.
nav: Ficheros
---

La política de ficheros copia un origen local revisado solo cuando la ruta de destino no
existe. Octoform no tiene, a propósito, ningún modo de sobrescritura ni de eliminación.

## `files`

**Forma:** lista opcional dentro de cualquier capa de la política.

```yaml
files:
  - path: .github/dependabot.yml
    from: files/dependabot/npm.yml
    mode: create-if-missing
```

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `path` | Sí | Ruta de destino relativa al repositorio, sin segmentos `.` ni `..` ([desde 1.3.1](index.md#names-and-paths)). |
| `from` | Sí | Ruta local de origen, relativa al fichero de configuración que declara esta entrada. |
| `mode` | Sí | Tiene que ser `create-if-missing`. |
| `message` | No | Mensaje del commit que crea el fichero. Por defecto `chore: add <path>`. |
| `branch` | No | Rama en la que crear el fichero. Por defecto, la rama predeterminada del repositorio. |

Resolver `from` respecto al fichero que lo declara mantiene portables los ajustes preestablecidos importados. Tiene
que quedar dentro del directorio de ese fichero, y tiene que poder leerse cuando se carga la
configuración: un origen que falta es un error de configuración, no un cambio
fallido. El origen se lee en local; el destino se comprueba a través de GitHub
solo en los repositorios cuya política efectiva incluye la entrada, y en la
rama en la que se crearía el fichero.

La siembra copia un fichero de esta máquina a un repositorio, así que se rechazan estos orígenes:

- una ruta que sale del directorio, también a través de un enlace;
- cualquier cosa dentro de una carpeta `.git`, que puede contener un token;
- cualquier cosa que no sea un fichero normal.

Un enlace que se queda dentro del directorio se sigue, y el plan muestra la ruta real.

Define `message` donde las reglas del propio repositorio restrinjan los mensajes de commit, y
`branch` donde la rama predeterminada rechace los pushes directos.

<a id="plan-behavior"></a>
## Comportamiento del plan

- Un destino que ya existe no produce ningún cambio, sea cual sea su contenido.
- Un destino que falta produce un cambio de creación. Muestra el tamaño y el SHA-256 del
  origen, no su texto.
- Cambiar el origen después deja obsoleto un [plan guardado](../commands/apply.md#applying-a-saved-plan),
  y `apply` no escribe un fichero que difiera del que planificó.
- Un fichero en una rama que crea la misma ejecución espera a esa rama.
- Un estado del destino que no se puede leer bloquea la creación en lugar de suponer que no existe.
- Octoform no compara ni muestra una diferencia de sustitución porque la sustitución
  no se admite.

<a id="apply-safety"></a>
## Seguridad al aplicar

La petición de creación omite el `sha` del blob. Por eso GitHub rechaza la petición si
el fichero aparece entre la observación y la modificación. Esa carrera se convierte en un cambio
fallido en lugar de en una sobrescritura.

<a id="appropriate-files"></a>
## Ficheros adecuados

Usa esta política para ficheros propios del repositorio que GitHub no hereda de un
repositorio especial `.github`, como workflows, `CODEOWNERS` o
`dependabot.yml`.

`SECURITY.md`, `CONTRIBUTING.md` y `CODE_OF_CONDUCT.md` pueden heredarse de un
repositorio `.github`. Sembrar una copia local detiene la herencia, así que hazlo solo
cuando el repositorio necesite a propósito su propia versión.

<a id="recovery"></a>
## Recuperación

Quitar la entrada detiene las futuras comprobaciones de creación, pero no elimina un fichero
ya creado. Revierte o elimina el contenido que no quieras mediante un cambio
revisado en el repositorio. Octoform no guarda ninguna copia del estado anterior del fichero ni tiene
ninguna operación para eliminar ficheros.
