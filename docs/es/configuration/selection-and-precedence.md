---
title: Selección y precedencia
description: Resuelve los valores predeterminados, los tipos de repositorio, las anulaciones con nombre y los límites de gestión en Octoform 1.0.
---

Octoform resuelve la política desde la capa más amplia hasta la más específica, campo
a campo. Una política específica puede anular un valor sin copiar los que lo acompañan.
[Cómo se combinan las capas](document-composition.md#how-layers-combine) indica la regla
para cada clase de campo.

La cadena completa, de la más amplia a la más específica:

```text
imported files, in declaration order
  root policies referenced by the layer being resolved
    root defaults
      owner defaults
        types.<type>
          repos.<name>
```

Cada paso se superpone al anterior campo a campo. Una capa que no dice
nada sobre un ajuste deja en pie la respuesta anterior, que es lo que
permite que una cuenta, o un repositorio, indiquen solo lo que difiere.

```yaml
version: 1

defaults:
  features:
    wiki: false

owners:
  example-org:
    types:
      library:
        merge:
          delete_branch_on_merge: true
    repos:
      exceptional-library:
        type: library
        features:
          wiki: null
```

Un fichero de una sola cuenta omite `owners` y declara `defaults`, `types` y
`repos` en la raíz. La cadena es la misma, sin la capa del propietario.

Los dos primeros pasos se describen en
[composición del documento](document-composition.md): las importaciones componen el documento,
y la lista `policies` de una capa incorpora los fragmentos con nombre antes de las claves propias de esa
capa, así que la capa que referencia una política siempre gana sobre ella.

## `defaults`

**Forma:** conjunto de políticas opcional que se aplica a todo repositorio descubierto que no
esté excluido.

- Los campos omitidos quedan sin gestionar salvo que los aporte otra capa aplicable.
- `plan` compara solo los valores resueltos.
- `apply` usa el endpoint asociado a cada cambio resultante; no hay ninguna
  operación de GitHub que corresponda a `defaults` en sí.

## `types`

**Forma:** mapa opcional de un nombre de tipo definido por el operador a un conjunto de políticas.

```yaml
types:
  npm-package:
    environments:
      - name: npm
```

Los nombres de tipo no tienen ningún significado incorporado. Un repositorio recibe como máximo un tipo,
de `repos.<name>.type` o de la propiedad personalizada de organización configurada. La
política del tipo se inserta entre `defaults` y la anulación del repositorio con nombre.

## `repos`

**Forma:** mapa opcional de nombre de repositorio a un conjunto de políticas más una cadena
`type` opcional.

```yaml
repos:
  octoform:
    type: npm-package
    repo:
      description: Declarative GitHub repository governance
```

`repos.<name>.type` anula un valor de propiedad personalizada y es la única fuente explícita
de tipo disponible para las cuentas personales. Referenciar un tipo no declarado
en `types` hace fallar la carga de la configuración.

Las entradas con nombre no crean repositorios. Solo afinan la política cuando se descubre un
repositorio con ese nombre.

<a id="effective-precedence"></a>
## Precedencia efectiva

Para cada campo escalar gestionado:

```text
defaults -> resolved type -> named repository
```

- Un valor concreto más específico sustituye al más amplio.
- `null` cancela un valor escalar más amplio.
- Un campo específico omitido deja intacto el valor más amplio, y lo mismo hace un
  [bloque vacío](document-composition.md#empty-is-not-null).

`access` y `properties` se combinan entrada a entrada, así que un repositorio puede añadir una
concesión y conservar el resto. Las listas de recursos se resuelven como valores completos en
su capa. Octoform no fusiona campo a campo dos conjuntos de reglas con el mismo nombre de distintas
capas durante la resolución de la configuración.

<a id="names-and-letter-case"></a>
## Nombres y mayúsculas

GitHub trata algunos nombres como iguales sean cuales sean sus mayúsculas, y Octoform
también:

| Coinciden sin distinguir mayúsculas | Hay que escribirlos exactamente |
| --- | --- |
| Nombres de cuenta, nombres de repositorio, personas, slugs de equipos | Tipos, nombres de conjuntos de reglas, nombres de entornos, nombres de roles, nombres de propiedades |

Dos claves de un mapa que GitHub toma por el mismo nombre son un error, porque
nada dice a cuál se refería:

```text
octoform.yml: "owners" declares both "Acme" and "acme", which are one name to GitHub. Keep one of them.
```

La comprobación abarca `owners`, `repos`, `access.users`, `access.teams` y
`organization.teams` dentro de un mismo fichero. El mismo nombre escrito de dos formas en
capas distintas es una sola entrada, que se combina como cualquier otra.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> `0.5.0` comparaba estos nombres de forma exacta. Un miembro de un equipo escrito con otras mayúsculas
> se planificaba como un alta y una baja, y las salvaguardas que impiden que una
> cuenta pierda su propio acceso no lo reconocían.

## `manage`

**Forma:** booleano opcional que se admite en `defaults`, en la política de un tipo o en la de un repositorio
con nombre.

```yaml
repos:
  legacy-service:
    manage: false
```

`manage: false` mantiene el repositorio en el inventario y en la salida de la auditoría, pero deja
sus cambios de estado deseado fuera de la aplicación. Es distinto de
`exclude`, que deja el repositorio fuera de todo.

<a id="plan-and-apply-effect"></a>
### Efecto en plan y apply

Un repositorio que se resuelve como no gestionado no produce cambios de política. Los hallazgos de
auditoría se siguen notificando. Restaurar `manage: true` o quitar el valor false
específico vuelve a dar efecto a los demás bloques de política resueltos; genera siempre
un plan nuevo antes de aplicar.

<a id="safe-rollout-pattern"></a>
## Patrón de despliegue seguro

1. Declara un valor predeterminado acotado o la política de un tipo.
2. Ejecuta `plan --type <type>` o `plan --repo <name>`.
3. Usa `null`, una anulación de repositorio o `manage: false` para las excepciones conocidas.
4. Amplía la selección solo cuando hayas entendido el plan acotado.
