---
title: Composición del documento
description: Declara cuentas, indica la versión del contrato, reutiliza políticas con nombre, compón importaciones y excluye repositorios en Octoform 1.0.
nav: Composición de documentos
---

El documento raíz establece qué cuentas se gobiernan y puede componer
ajustes preestablecidos que no dependen del propietario. La composición termina antes del descubrimiento de repositorios o de la
planificación.

## `version`

**Forma:** número entero opcional en la raíz del documento. `1` es el único valor
admitido.

```yaml
version: 1
```

Indica contra qué contrato de configuración está escrito el fichero, para que un
contrato futuro se pueda distinguir de este en lugar de adivinarlo. Es
opcional en un fichero de una sola cuenta y **obligatorio siempre que se use `owners`**:
un fichero que declara `owners` sin él se rechaza, porque la forma es nueva y
aceptarla en silencio haría que una errata pareciera un documento válido del estilo antiguo.

## `owners`

**Forma:** mapa opcional en la raíz del documento, indexado por el nombre de usuario de GitHub.

```yaml
version: 1

defaults:
  features: { issues: true }

owners:
  example-org:
    types:
      npm-package:
        merge: { allow_squash: true }
  example-personal:
    defaults:
      features: { issues: false }
```

Cada clave es una cuenta. Todo lo que está en la raíz (`defaults`, `types`,
`policies`, `classify`, `audit`, `exclude`, `organization`) lo comparten todas
ellas, y el bloque de cada cuenta indica solo lo que difiere. La capa propia de la cuenta
gana clave a clave, así que `example-personal`, arriba, conserva todos los valores predeterminados de la raíz salvo
`issues`. Una cuenta sin nada debajo es válida y toma solo lo que
comparte la raíz.

Las cuentas se resuelven, planifican y aplican en el orden en que están declaradas,
de una en una, así que sus informes nunca se entremezclan. Un fallo en una no
detiene a otra; consulta [plan](../commands/plan.md#determinism-and-concurrency).

Cada nombre de usuario se comprueba contra el formato de nombres de cuenta de GitHub al cargar
el fichero. Uno que lleve un separador de ruta, un carácter de control, un guion al principio o
al final, o un carácter que GitHub no emite se rechaza indicando el
motivo, en lugar de convertirse en un `404` opaco varias peticiones después de empezar la ejecución.

Declarar a la vez `owner` y `owners` falla: con ambos no hay una única
respuesta a qué cuentas gobierna el fichero. Declarar `repos` en la raíz
junto a `owners` falla por la misma razón: un nombre de repositorio suelto ya
no identifica un solo repositorio.

## `owner`

**Forma:** cadena opcional en la raíz del documento, y la alternativa a
`owners` para un fichero que gobierna exactamente una cuenta.

```yaml
owner: your-account
```

Un fichero de una sola cuenta conserva exactamente su significado: el mismo documento produce los
mismos planes que producía antes de que existiera `owners`. Sigue
funcionando en todas las `1.x`, y no hay que migrar nada.
Todos los comandos imprimen una nota sobre él en la salida de error estándar.
[`octoform config migrate`](../commands/config.md) convierte uno a la
forma de varias cuentas cuando quieras, con vista previa por defecto y conservando
los comentarios.

Octoform pregunta a GitHub si el nombre de usuario identifica una organización o un usuario.
La configuración no declara el tipo de propietario porque GitHub es la
autoridad sobre ese dato. [`inspect capabilities`](../commands/inspect.md)
imprime lo que ha resuelto, junto con la identidad numérica que hay tras el nombre de usuario.

| Aspecto | Organización | Cuenta personal |
| --- | --- | --- |
| Descubrimiento de repositorios | Repositorios de la organización visibles para el token | Repositorios privados solo cuando se inspecciona la cuenta del propio usuario autenticado; en caso contrario, repositorios públicos |
| Propiedades personalizadas | Disponibles cuando los permisos y GitHub las exponen | No disponibles |
| Conjuntos de reglas de repositorio | Se comprueban por repositorio y credencial | Se comprueban por repositorio y credencial |

Cambiar `owner` redirige todas las lecturas y las posibles modificaciones. Trata esa edición
como un despliegue nuevo: ejecuta `audit`, acota un `plan` y revisa el conjunto completo de
repositorios antes de aplicar.

## `policies`

**Forma:** mapa opcional en la raíz del documento, indexado por el nombre de la política.

```yaml
version: 1

policies:
  strict-merges:
    merge:
      allow_merge_commit: true
      allow_rebase: false
  protected-default:
    rulesets:
      - name: protected-branches
        target_branches: ['~DEFAULT_BRANCH']
        block_force_push: true

owners:
  example-org:
    defaults:
      policies: [strict-merges, protected-default]
      merge: { allow_rebase: true }
```

Una política es un fragmento reutilizable de política corriente y nada más. No tiene
significado propio y no puede expresar nada que una capa no pueda escribir en línea.
Cualquier capa las incorpora mediante su propia lista `policies`, en el orden indicado,
**antes** de las claves propias de la capa, así que la capa que referencia una política siempre
gana sobre ella. En el ejemplo, `allow_rebase` se resuelve como `true`, porque la
capa lo indica ella misma.

Una política puede referenciar otras políticas. Una referencia a un nombre que nunca se
declaró falla y enumera los que sí; un ciclo falla mostrando la cadena que
lo produjo, en lugar de con un desbordamiento de pila.

La configuración resuelta nunca arrastra las referencias: cuando se
planifica algo, los fragmentos ya se han incorporado y `policies` ha desaparecido.
[`inspect config`](../commands/inspect.md) muestra esa forma resuelta.

## `imports`

**Forma:** lista de cadenas opcional en la raíz del documento.

```yaml
imports:
  - presets/security-baseline.yml
  - presets/npm-library.yml
```

Las rutas se resuelven respecto al fichero que las declara. Los ficheros importados pueden
importar más ficheros, lo que permite que un directorio de ajustes preestablecidos siga siendo portable.

Un fichero importado tiene que terminar en `.yml`, `.yaml` o `.json`, también tras seguir un enlace. Cualquier
otro fichero se rechaza sin leerlo.

<a id="resolution-order"></a>
### Orden de resolución

1. La primera importación aporta la base más amplia.
2. Cada importación posterior anula los valores coincidentes de las anteriores.
3. El fichero que importa anula todos los valores importados.
4. La precedencia de políticas de los repositorios se ejecuta después de la composición de documentos.

Cada paso combina los dos documentos como se [describe más abajo](#how-layers-combine):
los bloques clave a clave, las listas como un todo.

Un ajuste preestablecido importado puede omitir por completo `owner` y `owners`, que es lo que lo hace
portable: un directorio de ajustes preestablecidos lo pueden compartir cuentas sin relación porque no
nombra ninguna. Una importación también puede declarar `owners` para un fichero que no
declara ninguno, y una cuenta declarada en dos ficheros tiene sus bloques fusionados
en lugar de sustituidos.

Reagrupar las importaciones sin reordenarlas no cambia el resultado:
importar `a` y después `b` se resuelve igual que importar un fichero que a su vez
importa `a` y después `b`. Las importaciones circulares fallan mostrando la cadena completa de importación.

<a id="plan-and-apply-effect"></a>
### Efecto en plan y apply

`imports` no tiene ningún endpoint de GitHub. Su efecto es indirecto: los campos importados
pasan a formar parte de la configuración resuelta que usan `audit`, `plan` y
`apply`. Vuelve a generar los planes de cada raíz que lo consuma tras cambiar un ajuste
preestablecido compartido.

<a id="recovery"></a>
### Recuperación

Quita la importación o cancela campos escalares heredados concretos con `null` en
una capa más específica. Quitar una importación deja de gestionar los valores que solo venían de
ese fichero; no revierte los ajustes ya aplicados a GitHub.

<a id="how-layers-combine"></a>
## Cómo se combinan las capas

Las importaciones, las políticas con nombre, los valores predeterminados de la raíz, los propios de una cuenta, los tipos y
las entradas de repositorio se combinan según las mismas reglas. Lo que decide es la clase de
campo, no la capa:

| Clase de campo | Cómo se combina una capa más específica | Ejemplos |
| --- | --- | --- |
| Valor único | Sustituye el valor más amplio | `features.wiki`, `merge.allow_squash`, un nivel en `access.teams` |
| Bloque o mapa | Se combina clave a clave | `features`, `merge`, `access`, `properties`, `organization`, `owners`, `repos` |
| Lista | Sustituye la lista entera | `rulesets`, `environments`, `files`, `labels`, `milestones`, `branch_protection`, `repo.topics`, `ensure_branches` |
| `exclude.repos` | Se suma a los nombres ya excluidos | |
| `classify.rules` | Conserva todas las reglas y prueba primero las de la capa más específica | |

`audit.require_description` y `audit.require_topics` son bloques que se
sustituyen como un todo.

```yaml
version: 1

defaults:
  access:
    teams:
      platform: maintain

types:
  service:
    access:
      users:
        example-dev: write
    properties:
      tier: gold

owners:
  example-org:
    repos:
      example-service:
        type: service
        access:
          teams:
            docs: read
```

`example-service` da `maintain` a `platform`, `read` a `docs` y `write`
a `example-dev`, y pone `tier` a `gold`. Nombrar un equipo no descarta las
concesiones que venían de las capas más amplias.

> [!WARNING]
> **Corregido en 0.5.1**
>
> En `0.5.0`, la capa más específica sustituía `access` y `properties`
> en lugar de combinarse con ellos, así que un repositorio que añadía una concesión perdía
> todas las que heredaba. Por eso las concesiones y los valores heredados pueden aparecer
> en el primer plan con `0.5.1` de un fichero que nadie ha editado.

<a id="a-list-names-each-thing-once"></a>
### Una lista nombra cada cosa una vez

Dos entradas de una misma lista que nombran la misma etiqueta, hito, entorno, conjunto de reglas,
rama protegida, fichero o persona se rechazan al cargar el fichero. El mensaje contiene la
ruta y el nombre. Dos capas que nombran la misma entrada no son un duplicado: la lista
más específica sustituye a la más amplia.

> [!NOTE]
> **Cambiado en 0.6.0**
>
> Un fichero así se cargaba antes, y podía planificar el mismo cambio dos veces.

<a id="empty-is-not-null"></a>
### Vacío no es null

Un bloque vacío no dice nada, así que lo que hereda se mantiene. Da lo mismo
que esté escrito `access:`, `access: {}` o `access: null`. Lo mismo vale
para `exclude.repos` y `classify.rules`.

`null` cancela una de estas tres cosas, y nada más amplio:

- un valor único: `features.wiki: null`;
- una lista que se sustituye como un todo: `rulesets: null`;
- una entrada de un mapa: `access.users.example-dev: null`.

Para cancelar todo lo que hereda un bloque, cancela cada entrada. Cancelar una concesión
deja de gestionarla; no quita el acceso, que se escribe
[`none`](access.md).

Un campo sin valor dentro de una entrada de una lista, como `required_approvals:`
en un conjunto de reglas, significa que el campo no se gestiona.

> [!WARNING]
> **Corregido en 1.0.1**
>
> Las versiones anteriores podían leer un campo así como cero, como una lista vacía o como
> «eliminar». Un `required_approvals:` vacío bajaba las aprobaciones a 0, y un
> `bypass:` vacío quitaba todas las excepciones. Si tus listas contienen campos vacíos,
> actualiza antes de ejecutar `apply`.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> En `0.5.0` un bloque vacío cancelaba todo lo que heredaba, y una cuenta
> declarada sin nada debajo terminaba la ejecución con un error.

## `exclude.repos`

**Forma:** lista de cadenas opcional anidada bajo `exclude`.

```yaml
exclude:
  repos:
    - scratch
    - retired-prototype
```

Los repositorios excluidos se dejan fuera de los hallazgos, planes, aplicaciones y recuentos.
`audit` los nombra en una línea y no dice nada más sobre ellos. Los nombres coinciden
con nombres de repositorio completos sin distinguir mayúsculas, y una exclusión pertenece a la
cuenta que la declara: excluir `scratch` en una cuenta nunca oculta un
repositorio con el mismo nombre en otra. Los nombres excluidos en la raíz se aplican a
todas las cuentas.

Usa [`manage: false`](selection-and-precedence.md#manage) cuando el repositorio
deba seguir visible en la salida de la auditoría pero no recibir cambios de estado deseado.

<a id="recovery_1"></a>
### Recuperación

Quitar un nombre restaura el descubrimiento normal en la siguiente ejecución. La exclusión en sí
nunca cambia el estado de GitHub, así que no hay nada que deshacer en remoto.
