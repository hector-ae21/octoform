---
title: Protección de ramas clásica
description: Declara la protección de ramas clásica y entiende por qué una rama gobernada a la vez por la protección y por un conjunto de reglas se bloquea por ambos lados.
---

La protección de ramas clásica es el mecanismo más antiguo de GitHub, y sigue siendo el único
disponible en algunas situaciones. Octoform la modela porque esas situaciones
existen, no porque sea el mejor de los dos.

```yaml title="octoform.yml"
owner: example-org

repos:
  example-service:
    branch_protection:
      - branch: main
        enforce_admins: true
        require_pull_request: true
        required_approvals: 2
        require_code_owner_review: true
        required_checks: [verify]
        strict_required_checks: true
        require_conversation_resolution: true
        allow_force_pushes: false
        allow_deletions: false
```

**Forma:** una lista opcional de objetos de protección en cualquier capa de la política, uno por
rama. Una capa más específica sustituye la lista.

<a id="fields"></a>
## Campos

| Campo | Obligatorio | Tipo |
| --- | --- | --- |
| `branch` | Sí | El nombre exacto de la rama. Sin patrones. |
| `enforce_admins` | No | booleano |
| `require_pull_request` | No | booleano |
| `required_approvals` | No | número |
| `dismiss_stale_reviews` | No | booleano |
| `require_code_owner_review` | No | booleano |
| `require_last_push_approval` | No | booleano |
| `dismissal_restrictions` | No | `users`, `teams`, `apps` |
| `bypass_pull_request_allowances` | No | `users`, `teams`, `apps` |
| `restrict_pushes` | No | `users`, `teams`, `apps` |
| `required_checks` | No | lista de cadenas |
| `strict_required_checks` | No | booleano |
| `require_linear_history` | No | booleano |
| `allow_force_pushes` | No | booleano |
| `allow_deletions` | No | booleano |
| `block_creations` | No | booleano |
| `require_conversation_resolution` | No | booleano |
| `lock_branch` | No | booleano |
| `allow_fork_syncing` | No | booleano |
| `require_signatures` | No | booleano |

Cada uno de los tres objetos de restricción admite nombres simples:

```yaml
restrict_pushes:
  users: [example-lead]
  teams: [platform]
  apps: [release-bot]
```

El endpoint de protección de GitHub los recibe por nombre y no por identificador, a diferencia de
los actores con excepción de los conjuntos de reglas, así que aquí no hay que resolver nada antes de enviarlo.

<a id="one-branch-one-mechanism"></a>
## Una rama, un mecanismo

Una rama gobernada **a la vez** por la protección clásica y por un conjunto de reglas se bloquea por los dos
lados:

```text
2 not applied:

  example-service
    branch_protection.main: (unset) -> admins included  [skipped: the ruleset "protect-main" also governs "main"; GitHub applies both and the stricter wins per rule, so neither block describes what is enforced]
    rulesets.protect-main: (unset) -> branch: main; no deletion  [skipped: branch_protection also governs "main"; GitHub applies both and the stricter wins per rule, so neither block describes what is enforced]
```

GitHub aplica los dos mecanismos, y en cada regla gana el más estricto. La
protección efectiva de esa rama no es, por tanto, ninguna de las dos cosas que dice el
fichero, y cada ejecución daría por correcta la mitad que estuviera
mirando.

Un conjunto de reglas que está `disabled`, o que deja la rama fuera con `exclude`, no
la gobierna, así que no hay conflicto.

Se bloquean **los dos** lados y no uno, porque no hay base para
decidir a cuál de los dos se refería el autor. Elimina uno de ellos de la política.

El conflicto se notifica incluso cuando ninguno de los dos lados produciría ningún
cambio. Un conflicto que solo aflorase en las ejecuciones en las que algo resultara
diferir sería un conflicto del que nadie se habría enterado en las ejecuciones en las que más
importaba.

Ten en cuenta que este rechazo trata de **una sola política que declara ambos**. Un
[conjunto de reglas de organización](organization-rulesets.md) que alcanza una rama que un
repositorio también protege es una disposición distinta, y no se rechaza: es
la forma prevista de poner un mínimo por debajo a repositorios que se gestionan solos.

<a id="the-request-and-the-response-are-different-shapes"></a>
## La petición y la respuesta tienen formas distintas

GitHub recibe un booleano sin más para cada interruptor y responde con `{ enabled: true }`;
recibe una restricción como nombres de usuario simples y responde con objetos. Las dos mitades tienen
razón en su propio sentido, y Octoform hace de puente entre ellas, así que un valor declarado
se lee como el valor que se declaró.

<a id="what-an-update-keeps"></a>
## Qué conserva una actualización

GitHub interpreta la omisión de un miembro de este cuerpo como la instrucción de
eliminarlo, y por eso la petición lleva siempre todos los campos modelados: los
declarados, tal como se declaran, y los demás tal como están guardados. La línea del plan describe el
resultado, no solo lo que cambia.

- Una comprobación requerida que está ligada a una GitHub App sigue ligada a ella mientras
  su nombre siga siendo requerido. Una comprobación que añadas no está ligada a ninguna, así que cualquier app puede
  notificarla. La política no tiene ninguna clave para esa vinculación.
- `require_pull_request: false` elimina la regla de pull request junto con los
  ajustes de revisión que dependen de ella.
- `require_signatures` tiene su propio endpoint y solo se toca cuando se declara.

Un ajuste declarado que esta petición no envía no es un cambio:

- un ajuste de revisión, como `required_approvals`, junto a
  `require_pull_request: false`;
- `strict_required_checks` en una rama sin comprobaciones requeridas.

Tampoco lo es un `bypass_pull_request_allowances` que no nombra a nadie, en una rama
que exige revisiones y no deja que nadie se las salte.

> [!WARNING]
> **Corregido en 0.5.2**
>
> `0.5.1` planificaba el mismo cambio en cada ejecución en estos casos.

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` descartaba la app a la que estaba ligada una comprobación requerida, lo que permitía que cualquier app
> satisficiera la comprobación. No se restaura automáticamente: revisa las ramas que una
> versión anterior actualizó.

<a id="risk"></a>
## Riesgo

Todo cambio de `branch_protection` es `sensitive`.

<a id="observation-and-blocking"></a>
## Observación y bloqueo

- Una protección que no se ha podido leer bloquea en lugar de sobrescribirse.
- Una rama que no existe bloquea: no hay nada que proteger.
- La protección se aplica antes de sembrar ficheros y después de cualquier cambio de nombre de la rama
  predeterminada, para que un cambio de nombre no deje la protección apuntando al nombre antiguo.

<a id="recovery"></a>
## Recuperación

Declara los valores anteriores y vuelve a ejecutar. Eliminar la entrada del fichero
deja de gestionar la rama; no elimina la protección.

Para quitar la protección de una rama, elimínala en GitHub tras revisarlo. Octoform
modela la protección deseada, no su eliminación.

<a id="when-to-prefer-a-ruleset"></a>
## Cuándo preferir un conjunto de reglas

Los [conjuntos de reglas](branches-and-rulesets.md#rulesets) pueden apuntar a patrones en lugar de
a una rama exacta, pueden dirigirse a muchos repositorios a la vez desde la
[organización](organization-rulesets.md), llevan actores con excepción y sus modos, y
admiten `evaluate` para una prueba sin efectos. La protección clásica no hace nada de eso.

Modela la protección clásica cuando algo de lo que dependes todavía la lea, y
prefiere un conjunto de reglas en los demás casos.
