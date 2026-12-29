---
title: Propiedades personalizadas
description: Define las propiedades personalizadas de una organización y da valores a los repositorios, sin que una escritura restablezca en silencio los campos que el fichero nunca mencionó.
---

Las propiedades personalizadas son una sola funcionalidad de GitHub con dos mitades que no se parecen
en nada en su comportamiento. La organización **define** una propiedad; un repositorio la **responde**.
La configuración las mantiene separadas, porque la API también lo hace.

| Mitad | Dónde se declara | Qué es |
| --- | --- | --- |
| Definición | `organization.properties.<name>` | La propiedad existe, qué clase de valor contiene y quién puede establecerlo |
| Valor | `properties.<name>` en cualquier capa de la política | Lo que responde un repositorio |

En el lado de la organización no se puede declarar nada que un repositorio pudiera
responder, y ningún repositorio puede responder a una propiedad que nadie ha definido.

## `organization.properties`

```yaml title="octoform.yml"
owner: example-org

organization:
  properties:
    tier:
      value_type: single_select
      description: How closely this repository is watched
      allowed_values: [bronze, silver, gold]
      default_value: bronze
      values_editable_by: org_actors
    public-api:
      value_type: true_false
      description: Whether this repository publishes a supported interface
```

**Forma:** un mapa indexado por el nombre de la propiedad. Cada valor es un objeto de definición, o
`null` para dejar de gestionar esa propiedad.

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `value_type` | Sí | `string`, `url`, `true_false`, `single_select` o `multi_select`. GitHub no permite cambiarlo, así que el plan lo bloquea. |
| `description` | No | Se muestra allí donde se ofrece la propiedad. |
| `required` | No | Si todos los repositorios deben llevar un valor para ella. |
| `default_value` | No | El valor que recibe un repositorio cuando no indica ninguno. |
| `allowed_values` | No | Lo que puede ofrecer una selección, hasta los 200 que guarda GitHub. |
| `values_editable_by` | No | `org_actors` u `org_and_repo_actors`. |
| `require_explicit_values` | No | Si un repositorio tiene que responder en lugar de heredar el valor predeterminado. |
| `mode` | No | `present` (el predeterminado) o `absent`. |

<a id="the-write-replaces-so-the-read-comes-first"></a>
### La escritura reemplaza, así que la lectura va primero

El endpoint de definiciones de GitHub no aplica parches. Con sus propias palabras, los valores
opcionales que falten «will fall back to default values, previous values will be
overwritten». Enviar solo el campo que menciona una política es, por tanto, la forma en que
corregir una descripción restablece en silencio quién puede editar los valores.

Octoform lee la definición actual, pone encima los campos declarados y
envía la unión. Eso incluye el `regex` que una propiedad `string` puede llevar en
GitHub: ninguna clave de este fichero lo declara, y una actualización lo devuelve tal como estaba
salvo que la propiedad deje de ser `string`.

Una propiedad para la que GitHub no devuelve editores cuenta como `org_actors`. Declarar
`values_editable_by: org_actors` en ella no es un cambio. `0.5.1` planificaba uno en
cada ejecución.

De ahí se siguen dos consecuencias, y ambas se ven en un plan:

- Una definición que **no** se ha podido leer es una definición que no se puede
  escribir. No habría nada que arrastrar, así que se bloquean todas las propiedades declaradas
  y no solo las que parecen distintas.
- Una propiedad definida por la empresa es visible para la organización y se niega
  a que esta la cambie. Se notifica como bloqueo, sin intentarlo.

```text
1 not applied:

  (example-org: the organization itself)
    organization.properties.tier: (unreadable) -> single_select; description=How closely this repository is watched; default_value=bronze; allowed_values=bronze|silver|gold; values_editable_by=org_actors  [skipped: could not read the current custom property definitions, and writing one replaces every field of it]
```

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` descartaba el `regex` de una propiedad de texto al actualizar la
> definición. No se restaura automáticamente: revisa las propiedades de texto que
> actualizó una versión anterior.

> [!WARNING]
> **Corregido en 0.5.0**
>
> Las versiones anteriores enviaban solo los valores permitidos. En una propiedad que ya
> existía, eso restablecía su descripción, su valor predeterminado y quién puede editarla,
> en cada ejecución y en silencio. Si ejecutaste `properties sync` con una versión `0.4` o
> anterior, revisa esos tres campos antes de dar por hecho que las definiciones
> están como las dejaste.

<a id="risk"></a>
### Riesgo

Un cambio de definición es `sensitive` cuando exige algo a todos los
repositorios que posee la organización, y `normal` en caso contrario:

| Cambio | Riesgo |
| --- | --- |
| `required: true` | `sensitive` |
| `require_explicit_values: true` | `sensitive` |
| Quitar un valor de `allowed_values` | `sensitive`: los repositorios que lo tienen conservan un valor que la definición ya no ofrece |
| Una descripción, una propiedad opcional nueva, un valor permitido nuevo | `normal` |
| `mode: absent` | `destructive` |

<a id="removing-a-definition"></a>
### Eliminar una definición

```yaml
organization:
  properties:
    legacy-tier:
      value_type: string
      mode: absent
```

Eliminar una definición elimina todos los valores que todos los repositorios tenían para ella. No
hay vuelta atrás: los valores no se guardan en ningún sitio donde Octoform pueda leerlos
después. Se notifica como `destructive`, y nunca ocurre porque se haya
quitado una línea del fichero: hay que escribir `mode: absent`.

<a id="repository-values"></a>
## Valores de los repositorios

```yaml
defaults:
  properties:
    tier: bronze

types:
  service:
    properties:
      tier: gold
      public-api: 'true'

repos:
  example-tool:
    properties:
      tier: silver
```

**Forma:** un mapa de nombre de propiedad a valor, en cualquier capa de la política. Los valores son
cadenas, o listas de cadenas en el caso de `multi_select`. Las capas se
[combinan por propiedad](document-composition.md#how-layers-combine): arriba,
`example-tool` conserva cualquier otra propiedad que herede.

| Declarado | Significado |
| --- | --- |
| Una cadena o una lista | Establece la propiedad en ese valor |
| `''` o `[]` | Quita el valor de la propiedad en este repositorio |
| `null` | Deja de gestionar esta propiedad en esta capa |
| Omitido | No introduce ningún valor en esta capa |

`''` y `null` son deliberadamente distintos. `null` ya significa «dejar de
gestionar» en toda la configuración, así que borrar un valor necesita su propia
palabra.

Los valores de propiedad se notifican como `sensitive`, porque un valor de propiedad puede
decidir qué [conjuntos de reglas de organización](organization-rulesets.md) gobiernan un
repositorio. Cambiar `tier` de `bronze` a `gold` puede ser un cambio en lo que
se impone en la rama predeterminada.

<a id="one-write-for-many-repositories"></a>
### Una escritura para muchos repositorios

Los repositorios que piden exactamente los mismos valores viajan juntos: el
endpoint de valores para toda la organización recibe una sola lista de propiedades para un grupo de
repositorios, así que una ejecución sobre cien repositorios del mismo tipo cuesta una
petición en lugar de cien.

El endpoint admite **treinta repositorios por petición**, y Octoform divide
los grupos mayores en lotes de treinta. Las definiciones se escriben primero, así que un valor
puede usar una propiedad que crea la misma ejecución. Un repositorio que la misma ejecución
desarchiva o archiva se escribe por separado, porque sus valores tienen que
esperar su turno.

## `properties sync`

[`octoform properties sync`](../commands/properties-sync.md) es un comando
aparte para una sola propiedad: la que nombra `classify.property`, que registra
el tipo de cada repositorio. Escribe esa definición, con las claves de `types` como
valores permitidos, y los valores explícitos de `repos.<name>.type`. No lee
`organization.properties` ni `properties`, y no pregunta antes de escribir.

<a id="recovery"></a>
## Recuperación

- Una definición: declara los campos que quieras y vuelve a ejecutar. Cada campo sobre el que la
  configuración calla conserva lo que la organización tenga ahora.
- Un valor: declara el valor anterior, o `''` para borrarlo.
- Una definición eliminada: no se puede recuperar. Volver a definir la propiedad recupera la
  definición sin valores, y cada repositorio tiene que responder otra vez.
