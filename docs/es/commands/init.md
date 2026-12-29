---
title: octoform init
description: Escribe una configuración a partir de lo que ya tiene una cuenta, de modo que el primer plan esté vacío.
nav: Init
---

> [!NOTE]
> **Disponible desde 1.1.0**
>

`init` lee una cuenta y escribe una configuración que declara lo que ya tiene. El
primer `plan` no propone nada, así que cada cambio posterior es uno que has decidido
tú.

Solo lee GitHub.

```console
octoform init --owner example-org
octoform init --owner example-org --repo example-service --out example-service.yml
octoform init --owner example-org --include labels --include milestones
```

| Opción | Qué hace |
| --- | --- |
| `--owner <login>` | La cuenta que se lee. Obligatoria, y solo una |
| `--repo <name>` | Lee solo este repositorio. Se puede repetir |
| `--out <path>` | Dónde escribir el fichero. `octoform.yml` cuando se omite |
| `--include <labels\|milestones>` | Escribe también etiquetas o hitos. Se puede repetir |
| `--format <text\|json>` | Cómo imprimir el resultado |

`init` nunca sobrescribe. Si el fichero existe, se detiene antes de pedir nada a
GitHub.

<a id="what-it-writes"></a>
## Qué escribe

```yaml title="octoform.yml"
version: 1
owners:
  example-org:
    organization:
      members:
        base_permission: read
    defaults:
      merge:
        delete_branch_on_merge: true
    repos:
      example-service:
        repo:
          description: Example service
          visibility: public
        rulesets:
          - name: protected-default-branch
            target_branches: [~DEFAULT_BRANCH]
            block_deletion: true
```

- Lo que todos los repositorios tienen en común va a `defaults`. **También se aplica a
  los repositorios que crees después.** Con `--repo`, o cuando no se ha podido leer
  algún repositorio, todo se queda bajo cada repositorio.
- Las descripciones, la visibilidad, los temas y las listas se quedan bajo cada
  repositorio.
- Los repositorios archivados se dejan fuera.
- Las [políticas de Actions](../configuration/actions-policies.md) se escriben desde
  la `1.2.0`. GitHub da las personas y apps de una política como números, así que
  una política que las nombra se escribe sin sus `allowed_actors`, y un comentario lo
  indica.
- Desde la `1.4.0` se escriben un runner de Dependabot con etiqueta y los análisis con IA activados, de los
  repositorios y de la organización.

Antes de escribir el fichero, `init` planifica con él. Lo que propondría un cambio se
quita y se nombra en un comentario.

<a id="what-it-leaves-out"></a>
## Qué deja fuera

El fichero empieza con un comentario que dice lo que `init` nunca escribe:

- secretos y variables, porque GitHub no devuelve sus valores;
- Pages, ficheros, claves de despliegue, Copilot, Dependabot, Codespaces y límites de
  interacción;
- configuraciones de seguridad, grupos de runners y los ajustes de Actions de una
  organización;
- la protección clásica de ramas distintas de la predeterminada.

Un comentario junto a cada repositorio, o junto a la cuenta, dice lo que no se ha
podido escribir y por qué. Los motivos más habituales son un token sin permiso, una
función que el plan de la cuenta no incluye y una regla que Octoform no modela. Lo que
se deja fuera [no se gestiona](../configuration/selection-and-precedence.md), así que
Octoform no lo toca.

> [!WARNING]
> **Lee el fichero antes de publicarlo**
>
> Contiene los nombres y ajustes de repositorios privados y los miembros de los
> equipos. `init` omite los webhooks cuya dirección pueda contener una credencial y
> los valores que parecen un token.

<a id="next-steps"></a>
## Siguientes pasos

1. Lee el fichero y borra lo que no quieras gestionar.
2. Ejecuta [`octoform plan`](plan.md). No propone nada.
3. Cambia un valor y vuelve a ejecutarlo.

<a id="exit-status"></a>
## Estado de salida

| Estado | Significado |
| --- | --- |
| `0` | Se escribió el fichero |
| `2` | Una opción es incorrecta o el fichero ya existe |
| `3` | GitHub no aceptó el token |
| `4` | Se escribió el fichero, pero no se pudo leer un repositorio y no está en él |
| `5` | GitHub falló, o no se pudo dejar vacío el plan del fichero. No se escribió nada |

Un token clásico necesita `repo`. Para una organización necesita además `read:org`, o
se dejan fuera algunos de sus ajustes. Consulta
[credenciales y permisos](../security/credentials-and-permissions.md).
