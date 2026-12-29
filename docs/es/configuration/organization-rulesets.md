---
title: Conjuntos de reglas de organización
description: Dirige un conjunto de reglas a repositorios seleccionados por nombre o por el valor de una propiedad personalizada, y entiende por qué todos se notifican como sensibles.
nav: Rulesets de organización
---

Un conjunto de reglas de repositorio gobierna el repositorio en el que está. Un conjunto de reglas de organización
gobierna todo lo que cumpla su condición, lo que puede incluir repositorios que ninguna
configuración nombra y cuyo plan nadie estaba leyendo.

Esa diferencia es toda la página. Las reglas en sí son las mismas; consulta
[las reglas de los conjuntos](ruleset-rules.md) para ver cada destino, regla y actor con excepción.

```yaml title="octoform.yml"
owner: example-org

organization:
  rulesets:
    - name: no-force-push-anywhere
      enforcement: active
      target_branches: ['~DEFAULT_BRANCH']
      block_force_push: true
      block_deletion: true
      repositories:
        include: ['~ALL']
        exclude: [example-sandbox]
```

**Forma:** una lista opcional bajo `organization.rulesets`. Cada entrada es un
[conjunto de reglas](ruleset-rules.md) más una clave adicional: `repositories`.

GitHub ofrece conjuntos de reglas de organización en los planes de organización de pago.
[`inspect capabilities`](../commands/inspect.md#inspect-capabilities) muestra
si están disponibles para una cuenta y un token.

## `repositories`

A qué repositorios llega el conjunto de reglas. Es lo único que tiene un conjunto de reglas
de organización y que uno de repositorio no puede tener.

```yaml
repositories:
  properties:
    - name: tier
      values: [gold, silver]
  exclude_properties:
    - name: retired
      values: ['true']
```

| Campo | Tipo | Significado |
| --- | --- | --- |
| `include` | lista de cadenas | Nombres o patrones. `~ALL` es la palabra de GitHub para todos los repositorios. |
| `exclude` | lista de cadenas | Nombres o patrones a los que el conjunto no llega, coincida lo que coincida además. |
| `properties` | lista de objetos | Repositorios que tienen **todos** estos valores de propiedad |
| `exclude_properties` | lista de objetos | Los repositorios que tengan **cualquiera** de estos quedan exentos |
| `protected` | booleano | Impide que se cambie el nombre de los repositorios a los que llega |

Una coincidencia de propiedad es:

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `name` | Sí | El nombre de la propiedad |
| `values` | Sí | Cualquiera de estos coincide |
| `source` | No | `custom` (el predeterminado) o `system` |

`source` distingue una propiedad definida por la organización de una que GitHub
mantiene por sí mismo. `custom` es la única clase que el resto de esta configuración
puede declarar; consulta [propiedades personalizadas](custom-properties.md).

<a id="by-name-or-by-property-never-both"></a>
### Por nombre o por propiedad, nunca ambos

Las condiciones de los conjuntos de reglas de GitHub admiten una sola forma de repositorio junto a las referencias. Un conjunto
que declare a la vez una condición de nombre y una de propiedad es una pregunta que la API
ya ha contestado rechazándola, así que Octoform lo rechaza al planificar
y dice qué dos claves se contradicen.

`protected` es un campo de la condición de *nombre*, y por eso no se puede pedir
junto a la selección por propiedad.

<a id="targeting-by-property-is-the-interesting-one"></a>
### La selección por propiedad es la interesante

Seleccionar por nombre significa que el conjunto abarca lo que alguien se acordó de poner en la lista.
Seleccionar por propiedad significa que abarca lo que en este momento responde `tier: gold`,
incluido un repositorio creado mañana que responda lo mismo.

Esa es la gracia, y también el peligro. El valor de propiedad de un repositorio se
notifica como `sensitive` justo por esta razón: cambiar `tier` de `bronze`
a `gold` puede cambiar lo que se impone en la rama predeterminada de ese repositorio
sin que cambie ningún conjunto de reglas.

<a id="every-one-of-these-is-sensitive"></a>
## Todos ellos son sensibles

Un conjunto de reglas de repositorio llega al repositorio en el que está, y quien mire
ese repositorio puede verlo. Un conjunto de reglas de organización llega a todo lo que coincida.

Por eso todo cambio de un conjunto de reglas de organización (crear uno, actualizar uno, ampliar uno)
se notifica como `sensitive`, sean cuales sean las reglas que contenga.

```text
1 change(s) across 0 repositories:

  (example-org: the organization itself)
    organization.rulesets.no-force-push-anywhere: (unset) -> branch: ~DEFAULT_BRANCH; no force-push; no deletion; repositories ~ALL, except example-sandbox
```

La línea indica el destino, cada regla activada y a qué repositorios
llega. Una aplicación distinta de `active` se indica después del destino.

<a id="what-an-organization-ruleset-cannot-carry"></a>
## Qué no puede llevar un conjunto de reglas de organización

`merge_queue` no está entre las reglas que puede contener un conjunto de reglas de organización. La
unión de reglas de organización de GitHub no la incluye, así que una política que la declare se
bloquea con ese motivo en lugar de enviarse y ser rechazada.

Todo lo demás de [las reglas de los conjuntos](ruleset-rules.md) se aplica sin cambios,
incluidos los actores con excepción, los workflows requeridos y las reglas de patrón.

<a id="observation-and-blocking"></a>
## Observación y bloqueo

- Los conjuntos de reglas que no se han podido leer bloquean, en lugar de crearse una segunda
  vez con el mismo nombre.
- Un actor con excepción o un workflow requerido cuyo nombre no se resuelve a nada bloquea
  el conjunto entero. Enviar el resto crearía un conjunto de reglas que impone
  todo lo que se le pidió y no deja pasar a nadie.
- Una selección que no nombra nada en absoluto se rechaza al planificar.
- Los conjuntos de reglas de organización son lo último que se aplica del trabajo a nivel de propietario, después de los equipos,
  la pertenencia y los roles, porque son los que más lejos llegan.
- Una cuenta personal no tiene conjuntos de reglas propios que dirigir a repositorios, y una
  declaración en una es un cambio bloqueado.

Una actualización conserva las partes del conjunto guardado que la política no
menciona, igual que [en un conjunto de reglas de repositorio](ruleset-rules.md#what-an-update-keeps).
`repositories` es la excepción que hay que tener presente: cuando se declara,
sustituye la condición guardada como un todo.

<a id="interaction-with-repository-rulesets"></a>
## Interacción con los conjuntos de reglas de repositorio

Los dos pueden gobernar la misma rama, y GitHub aplica ambos. Octoform no
rechaza esa combinación: un conjunto de reglas de organización que un repositorio no ve
es la disposición prevista, y un repositorio no puede ni debilitarlo ni quitarlo.

Lo que *sí* se rechaza es gobernar una rama a la vez con un conjunto de reglas y con la
[protección de ramas clásica](branch-protection.md) en la misma política, que es
un problema distinto con una respuesta distinta.

<a id="recovery"></a>
## Recuperación

Declara las reglas anteriores y vuelve a ejecutar. Octoform nunca elimina un
conjunto de reglas de organización que la configuración no nombre, así que uno que no quieras hay
que borrarlo en GitHub tras revisarlo.

Como llegan a repositorios que el fichero quizá no enumere, es preferible usar `enforcement:
evaluate` durante una ejecución antes de `active`. Informa de lo que se habría bloqueado
sin bloquearlo, que es la única forma de averiguar lo que abarca de verdad una condición
`~ALL`.
