---
title: octoform apply
description: Confirma y ejecuta un plan de Octoform, o aplica exactamente uno revisado antes.
nav: Apply
---

`apply` tiene dos modos. Por defecto llama a la misma implementación de planificación
que `plan`, muestra los cambios ejecutables resultantes, pide confirmación y aplica
solo ese conjunto de cambios. Con `--plan`, aplica exactamente un plan guardado
antes, tras comprobar que sigue siendo válido.

```console
octoform apply --config octoform.yml --repo example-org/octoform
octoform apply --plan plan.json
```

`--repo` y `--type` acotan la ejecución igual que en [`plan`](plan.md), y ninguna acompaña a `--plan`.

<a id="confirmation"></a>
## Confirmación

La ejecución interactiva pregunta antes de modificar y por defecto rechaza. Rechazar
devuelve el código de salida `1` y no escribe nada, igual que una pregunta cuya
entrada termina sin respuesta. `--yes` o `-y` omite la pregunta y está pensado para
una frontera de automatización protegida desde fuera, no para el primer uso.

Los cambios bloqueados se cuentan y se notifican, pero quedan excluidos de la
modificación. Un cambio que aparece solo como bloqueado no puede hacerse ejecutable
con la confirmación.

<a id="destructive-changes"></a>
## Cambios destructivos

Un cambio destructivo no se puede deshacer con otra ejecución. Elimina algo que
GitHub no conserva, como un equipo, una etiqueta o una variable, o hace público un
repositorio privado. Antes de la pregunta, `apply` cuenta los cambios por riesgo y
enumera juntos los destructivos. Después pide más que una `y`:

| Ejecución | Qué los autoriza |
| --- | --- |
| Interactiva | Escribir el login de la cuenta |
| Interactiva con `--allow-destructive` | La `y` habitual |
| Desatendida con `--yes` | Solo `--allow-destructive` a su lado |

Solo con `--yes`, una cuenta cuyo plan tiene un cambio destructivo no recibe
**ningún cambio**, y la ejecución termina con `4`. Un plan guardado que contiene uno
no aplica nada en ninguna cuenta.

```console
octoform apply --plan plan.json --yes --allow-destructive
```

Un cambio con coste se trata igual. Nada de lo que Octoform gestiona hoy lo tiene.

> [!WARNING]
> **Cambiado en 0.6.0**
>
> `--yes` autorizaba todo. Añade `--allow-destructive` solo a los trabajos que deban
> eliminar algo o publicar un repositorio.

<a id="applying-a-saved-plan"></a>
## Aplicar un plan guardado

```console
octoform plan  --config octoform.yml --out plan.json
octoform apply --plan plan.json
```

Este es el modo preferible en automatización, porque el trabajo que modifica aplica
exactamente lo que produjo el trabajo que revisó. Antes de tocar nada se vuelve a
comprobar cada afirmación del fichero, y la ejecución se niega con un motivo
concreto y distinto cuando:

| Motivo | Significado |
| --- | --- |
| `unsupported-schema-version` | El fichero usa un formato que esta versión de Octoform no puede leer. |
| `octoform-version-mismatch` | Otra versión de Octoform guardó el plan. |
| `expired` | El plan es más antiguo que la caducidad que registró. |
| `actor-mismatch` | El token actual se autentica como una cuenta distinta de la que produjo el plan. |
| `owner-identity-mismatch` | Una cuenta de destino resuelve ahora a otra identidad numérica: un cambio de nombre, o una cuenta distinta que reutiliza el login. |
| `source-digest-mismatch` | Un fichero de configuración que contribuyó al plan ha cambiado o ya no se puede leer. |
| `config-digest-mismatch` | La configuración sigue cargando, pero ya no resuelve a aquello contra lo que se generó el plan. |

<a id="github-is-read-again-before-writing"></a>
### GitHub se lee de nuevo antes de escribir

Los resúmenes anteriores demuestran que la configuración no ha cambiado. No dicen
nada sobre GitHub, así que una vez confirmado el plan, Octoform lee los repositorios
y la organización que toca el fichero y los planifica de nuevo. Si algún cambio
guardado ya no es exactamente lo que se planificaría ahora, no se aplica nada en
ninguna cuenta y se enumera cada diferencia:

```text
Refusing to apply plan.json: GitHub no longer matches what the plan recorded.
  example-org/example-service  features.wiki: is no longer part of a plan: GitHub already matches it, or what it applies to is gone
Nothing was changed. Run 'octoform plan' again and review the new plan.
```

El fichero se rechaza igualmente cuando un cambio suyo espera a otro que se
aplicaría y no está en el fichero.

Un plan obsoleto falla. Nunca se repara en silencio ni se sustituye por uno nuevo.
La verificación responde `2`, un error de uso, porque lo que estaba mal era la
entrada y no la operación. Un token rechazado responde `3` y un fallo de la API de
GitHub `5`, como en cualquier otro comando.

<a id="what-applies-with-plan"></a>
### Qué se aplica con `--plan`

El fichero decide el alcance, así que se aplica entero, incluidos los cambios de
organización. Para aplicar menos, guarda un plan más acotado. La configuración se lee
de la ruta que registró el fichero, que se muestra antes de la pregunta. `--config`,
`--yes`, `--allow-destructive`, `--concurrency` y `--format` pueden acompañar a
`--plan`; cualquier otra opción se rechaza con el código de salida `2`.

<a id="pin-the-configuration"></a>
### Fija la configuración

El fichero de plan dice con qué configuración se generó. Indica la ruta que esperas,
y un plan generado con cualquier otro fichero se rechaza con el código de salida `2`
antes de contactar con GitHub:

```console
octoform apply --plan plan.json --config octoform.yml
```

Hazlo en todos los trabajos que reciban el plan de otro.

> [!WARNING]
> **Corregido en 0.5.1**
>
> La `0.5.0` dejaba fuera de un plan guardado los cambios de organización y los
> valores de propiedades sin decirlo, hacía fallar todos los conjuntos de reglas
> (rulesets) de repositorio que contenía, no volvía a leer GitHub e ignoraba los
> selectores que ahora se rechazan. Un plan que guardó hay que volver a generarlo
> con la versión que ejecutas.

El plan guardado merece exactamente la misma confianza que el fichero de
configuración: ambos son ficheros normales en disco. Sus resúmenes detectan un plan
que ya no coincide con el mundo en el que se generó, no a un atacante que pueda
reescribir ficheros a voluntad.

<a id="one-setting-only"></a>
## Solo un ajuste

[`octoform edit`](edit.md) cambia un ajuste en el fichero y lo aplica, y deja todo lo
demás que esté pendiente.

<a id="accounts-and-concurrency"></a>
## Cuentas y concurrencia

`--owner` limita la ejecución a las cuentas nombradas y se puede repetir.
`--concurrency <n>` limita cuántos repositorios se procesan a la vez dentro de una
cuenta, con `4` por defecto. Un fallo en una cuenta no detiene otra; `--fail-fast`,
en cambio,
[se detiene tras la primera que falla](index.md#stopping-at-the-first-failure). Cada
ejecución termina con un resumen estable de los cambios aplicados, fallidos y
bloqueados, por cuenta y en toda la selección. Cada cambio planificado acaba siendo
exactamente una de las tres cosas.

<a id="operation-order"></a>
## Orden de las operaciones

La cuenta se pone de acuerdo con el fichero antes de tocar ningún repositorio:

1. Ajustes de la organización, en una sola petición.
2. Definiciones de propiedades personalizadas, de una en una, leyendo cada una antes
   de escribirla.
3. Ajustes de Actions, grupos de runners y variables de la organización.
4. Equipos, pertenencia a equipos y asignaciones de roles de organización,
   ordenados por sus dependencias y no por el orden en que esté escrito el fichero.
5. Conjuntos de reglas de organización, los últimos del trabajo de ámbito de
   propietario, porque son los que llegan más lejos.

A continuación vienen los valores de propiedad de repositorio que comparten varios
repositorios, en peticiones de hasta treinta repositorios.

Después, por cada repositorio:

1. Desarchivar, cuando está planificado. Todo lo demás lo espera.
2. Ajustes del repositorio, visibilidad privada y cambio de nombre del repositorio,
   agrupados en una petición, seguidos de los ajustes que necesitan GraphQL.
3. Temas y ajustes de seguridad.
4. Cambio de nombre de la rama por defecto y después las ramas que tienen que
   existir.
5. Acceso de usuarios y de equipos.
6. Etiquetas, hitos y los demás valores de propiedades.
7. Entornos, protección de ramas y conjuntos de reglas.
8. Ficheros.
9. Visibilidad pública, cuando está planificada, y solo si tuvieron éxito todos los
   cambios planificados de accesos, entornos, protección de ramas y conjuntos de
   reglas. Los ajustes que GitHub solo admite en un repositorio público van justo
   después.
10. Archivar, cuando está planificado, y solo si todo lo demás tuvo éxito.

La rama por defecto se renombra antes de las operaciones que pueden nombrar una rama,
y todo lo posterior al cambio de nombre de un repositorio usa el nombre nuevo. Si
falla una petición agrupada, todos sus campos reciben el mismo fallo, porque no se
puede establecer el éxito de cada uno.

<a id="order-comes-from-a-dependency-graph"></a>
## El orden sale de un grafo de dependencias

> [!NOTE]
> **Disponible desde 0.5.0**
>
> El orden de aplicación se deriva de lo que espera cada cambio, no del orden en
> que están escritos los pasos. Un cambio registra sus requisitos previos, y el
> grafo hace dos cosas con ellos: intenta primero el requisito previo y
> **bloquea**, en lugar de intentar, todo aquello cuyo requisito previo falló.
>
> Un equipo hijo no se envía a colgar de un padre cuya creación falló. No se añade
> un miembro a un equipo que no existe. No se escribe un ajuste de repositorio en
> un repositorio que sigue archivado.
>
> Consulta la
> [reconciliación del propietario](../architecture/behavior/owner-reconciliation.md)
> para ver el grafo.

<a id="partial-failure"></a>
## Fallo parcial

Un fallo en un grupo de endpoints no suprime grupos no relacionados, salvo que algo
dependiera de él; en ese caso, el dependiente se notifica como bloqueado con el
motivo, en lugar de intentarlo y que falle por segunda vez.

El comando deja en su sitio los grupos anteriores que tuvieron éxito. No hay
transacción ni reversión automática entre endpoints de GitHub.

<a id="exit-codes"></a>
## Códigos de salida

| Situación | Salida |
| --- | --- |
| Se aplicó todo lo solicitado, o no había nada que aplicar | `0` |
| Se rechazó en la confirmación | `1` |
| Error de configuración o de selector, o un plan guardado rechazado | `2` |
| Fallo de autenticación o de permisos | `3` |
| Nada falló, pero algo quedó bloqueado, no se pudo leer un repositorio o no se autorizó un cambio destructivo | `4` |
| Falló algún cambio intentado, o la propia ejecución | `5` |

Un repositorio que no se pudo leer se nombra y se cuenta, y nunca se toma por uno
que no necesitaba nada.

<a id="recovery"></a>
## Recuperación

1. Conserva la salida e identifica los grupos que tuvieron éxito y los que fallaron.
2. Ejecuta `plan` de nuevo para observar el estado real tras el fallo.
3. Corrige los permisos, la disponibilidad, la configuración o el estado del
   repositorio.
4. Aplica un plan acotado solo después de revisar las nuevas diferencias.

Para revertir un valor que se aplicó, declara su valor anterior y aplica otro plan
revisado. Quitar un campo deja de gestionarlo, pero no revierte un valor ya aplicado.

No hay comando de reversión, y hay cambios que una segunda ejecución no puede
deshacer. Consulta
[incidentes y recuperación](../security/incidents-and-recovery.md) para saber cuáles
y por qué.

Consulta la [guía de plan y apply](../guides/plan-and-apply.md) para ver un
procedimiento completo de operador.
