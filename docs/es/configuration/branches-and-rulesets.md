---
title: Ramas y conjuntos de reglas
description: Cambia el nombre de las ramas predeterminadas, asegura que existan ramas y gestiona los conjuntos de reglas de un repositorio de forma segura con Octoform 1.0.
nav: Ramas y rulesets
---

Los cambios de ramas pueden afectar a la automatización y a los flujos de trabajo de quienes contribuyen. Por eso Octoform
muestra en el plan las consecuencias previstas y los bloqueos por capacidad.

## `default_branch`

```yaml
default_branch:
  name: main
  rename_from: [master]
```

| Campo | Tipo | Omisión |
| --- | --- | --- |
| `name` | cadena o `null` | Sin política de cambio de nombre. |
| `rename_from` | lista de cadenas o `null` | Cambia el nombre de cualquier rama predeterminada actual cuando `name` es distinto. |

`rename_from` es una condición de seguridad. Cuando está declarado y la rama
predeterminada actual no figura en él, el plan notifica un cambio de nombre bloqueado en lugar de filtrar
el repositorio en silencio o cambiar el nombre de una rama imprevista.

Antes de planificar un cambio de nombre, Octoform inspecciona los ficheros de workflow que nombran la
rama predeterminada actual. GitHub redirige las referencias a la rama y cambia el destino de los pull
requests abiertos, pero no reescribe los desencadenadores de los workflows. Las rutas de los workflows
que coinciden aparecen como aviso; Octoform nunca los edita automáticamente.

Un repositorio vacío sin rama predeterminada produce una operación bloqueada.
Los cambios de nombre ejecutables usan el endpoint de GitHub para renombrar ramas y ocurren antes de las operaciones
de conjuntos de reglas, ramas o ficheros que puedan depender del nombre nuevo.

<a id="recovery"></a>
### Recuperación

Actualiza las referencias de los workflows antes de aplicar. Para deshacer un cambio de nombre ya hecho,
declara el nombre anterior e incluye el actual en `rename_from`, y después
revisa otro plan. Eliminar la política no devuelve a la rama su nombre.

## `ensure_branches`

**Forma:** lista de cadenas opcional dentro de cualquier capa de la política.

```yaml
ensure_branches: [main, stable]
```

Cada rama que falta se crea desde el último commit de la rama predeterminada actual. Las ramas
existentes se dejan como están: Octoform ni las mueve ni las elimina. Si la
rama predeterminada de origen no está disponible, la creación se bloquea o falla sin
inventar un commit.

La recuperación consiste en borrarla a mano en GitHub, tras revisar los pull requests abiertos y
la automatización que dependa de ella; Octoform `1.x` no modela la eliminación de ramas.

## `rulesets`

**Forma:** lista opcional de objetos de conjuntos de reglas del repositorio.

```yaml
rulesets:
  - name: version-branches
    target_branches: ['v*.x']
    enforcement: active
    required_approvals: 1
    required_checks: [verify]
    block_force_push: true
    block_deletion: true
    bypass:
      - users: [release-bot]
```

`name` es la identidad con la que se busca un conjunto de reglas existente, así que cambiar el nombre de un
conjunto declarado crea un segundo y deja el primero intacto.

Cada regla, cada destino y cada actor con excepción que puede llevar un conjunto de reglas se
documentan en una sola página, porque un conjunto de reglas de repositorio y uno de
[organización](organization-rulesets.md) los comparten todos:

**[Reglas de los conjuntos →](ruleset-rules.md)**

`0.5.0` completó esa superficie. Las versiones anteriores modelaban destinos de rama,
aprobaciones, comprobaciones y dos restricciones; ahora un conjunto de reglas puede declarar etiquetas de Git, pushes,
la cola de fusión, reglas de patrón, restricciones de ficheros, workflows requeridos, umbrales de
análisis de código y actores con excepción.

<a id="comparison-boundary"></a>
### Límite de la comparación

Octoform compara solo los campos que declara una política. Una regla que no modela,
y una regla que la política no menciona, sobreviven intactas a una actualización:
antes de enviar, lee el conjunto de reglas existente y
[conserva aquello sobre lo que la política calla](ruleset-rules.md#what-an-update-keeps).

> [!WARNING]
> **Corregido en 0.5.0**
>
> Las versiones anteriores no conservaban esas reglas. El endpoint de actualización de GitHub
> reemplaza la lista entera de reglas, y lo que no se devolvía se eliminaba sin
> que nada en el plan lo dijera. Consulta
> [qué conserva una actualización](ruleset-rules.md#what-an-update-keeps).

Los conjuntos de reglas no declarados nunca se eliminan.

Solo se comparan los conjuntos de reglas del propio repositorio. Uno que hereda de
la organización no se toca, aunque tenga el mismo nombre.

> [!NOTE]
> **Corregido en 1.0.1**
>
> Un conjunto de reglas heredado con el nombre de uno declarado se tomaba por este. Un
> nombre de referencia completo, como `refs/heads/main`, se volvía a planificar en cada ejecución.

<a id="one-branch-one-mechanism"></a>
### Una rama, un mecanismo

Una rama gobernada a la vez por un conjunto de reglas y por la
[protección de ramas clásica](branch-protection.md) en la misma política se bloquea
por los dos lados. GitHub aplica ambos y en cada regla gana el más estricto, así que ninguno de los dos
bloques describe lo que se aplica de verdad.

<a id="private-repository-capability"></a>
### Capacidad de los repositorios privados

> [!NOTE]
> **Disponible desde 0.3.1**
>
> La comprobación de capacidad repositorio a repositorio para los repositorios privados de
> cuentas personales llegó en `0.3.1` y está presente en todas las líneas `0.4`
> y `0.5`. Desde `0.4.0` la respuesta incluye además su evidencia
> (estado, motivo, origen y cuándo se observó), que
> [`inspect capabilities`](../commands/inspect.md) imprime por cuenta. Desde
> `0.5.0`, `inspect capabilities --repo <name>` responde a la misma pregunta para
> un repositorio concreto.

GitHub aplica los conjuntos de reglas de repositorios privados solo cuando el contexto del propietario y la
credencial exponen la capacidad. Octoform comprueba la protección de la rama
predeterminada, que sigue el mismo límite de disponibilidad:

- Una protección existente demuestra la disponibilidad.
- La respuesta explícita de GitHub «branch not protected» también demuestra la disponibilidad.
- Las respuestas de acceso prohibido o los «no encontrado» opacos no demuestran la disponibilidad.
- Un repositorio vacío no tiene rama que comprobar y sigue bloqueado.

La comprobación es de solo lectura y se aplica igual a propietarios de organización y personales,
incluido el acceso concedido mediante GitHub Education. Octoform no
codifica los nombres de los planes.

<a id="recovery_1"></a>
### Recuperación

Declara los valores modelados anteriores para corregir un conjunto de reglas existente con ese nombre.
Elimina los conjuntos de reglas reemplazados que no quieras directamente en GitHub tras revisarlos; la eliminación
queda fuera del contrato.
