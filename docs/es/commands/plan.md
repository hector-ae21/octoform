---
title: octoform plan
description: Genera una comparación determinista y de solo lectura entre el estado deseado y el observado en GitHub y, opcionalmente, guárdala.
nav: Plan
---

`plan` carga la configuración, descubre los repositorios, resuelve la política
efectiva, observa el estado solicitado e informa de las diferencias ejecutables y
bloqueadas. Nunca modifica GitHub.

```console
octoform plan --config octoform.yml
octoform plan --config octoform.yml --owner example-org
octoform plan --config octoform.yml --repo example-org/octoform
octoform plan --config octoform.yml --type npm-package
octoform plan --config octoform.yml --format json
octoform plan --config octoform.yml --out plan.json --expires-in 30
```

<a id="selection"></a>
## Selección

`--owner` limita la ejecución a las cuentas nombradas y se puede repetir. `--repo`
selecciona un repositorio descubierto y admite un nombre cualificado `owner/name`
cuando el mismo nombre de repositorio existe en más de una cuenta seleccionada.
`--type` selecciona todos los repositorios de un tipo resuelto. Si no indicas
ninguno, se evalúa el conjunto gestionado completo tras las exclusiones. Usa un
selector acotado en el despliegue inicial y en el diagnóstico de incidentes.

Una ejecución acotada con `--repo` o `--type`
[deja fuera los cambios de organización](index.md#narrowing-a-run) y lo indica.

Los repositorios archivados se notifican por su nombre como omitidos, y no se leen
ni cuentan como analizados. La excepción es uno cuya política declara
[`repo.archived: false`](../configuration/repository-settings.md#the-four-guarded-changes),
que se planifica para poder desarchivarlo.

<a id="what-a-plan-covers"></a>
## Qué abarca un plan

Un plan abarca los repositorios seleccionados **y la cuenta que está por encima de
ellos**. Un [bloque `organization`](../configuration/organization.md) produce
cambios en el mismo plan, confirmados de la misma forma y agrupados bajo un
encabezado que no se puede confundir con el nombre de un repositorio; un
repositorio puede llamarse igual que la organización que lo posee:

```text
3 change(s) across 1 repositories:

  (example-org: the organization itself)
    organization.members.base_permission: write -> read
    organization.teams.platform-on-call: (unset) -> platform-on-call (Platform on-call); closed; under platform

  example-service
    access.teams.platform: (unset) -> maintain
```

El encabezado solo cuenta repositorios, así que el grupo de la organización no se
incluye en ese número.

El trabajo de ámbito de propietario se planifica y aplica antes que cualquier
repositorio, de modo que un cambio en el mínimo bajo todos los repositorios nunca
es, ni por un momento, más amplio de lo que pide el fichero.

> [!WARNING]
> **Corregido en 0.5.1**
>
> La `0.5.0` aceptaba un bloque `organization` y no planificaba nada a partir de
> él. Por eso, el primer plan con `0.5.1` de una configuración sin cambios puede
> mostrar cambios de organización que nunca se aplicaron.

<a id="operation-identity"></a>
## Identidad de las operaciones

Cada operación lleva:

- un identificador estable, que no cambia entre dos ejecuciones que planifican el
  mismo cambio, para correlacionar resultados entre ejecuciones y entre formatos de
  salida;
- la cuenta a la que pertenece y, cuando pertenece a uno, el repositorio;
- un tipo de operación: `create`, `update`, `attach`, `detach` o `delete`;
- un nivel de riesgo: `normal`, `sensitive`, `destructive` o `cost`;
- sus requisitos previos y sus valores anterior y posterior.

Los identificadores señalan un cambio en el modelo propio de Octoform. Nunca son la
identidad de un objeto de GitHub.

> [!NOTE]
> **Cambiado en 0.5.0**
>
> Un cambio que pertenece a la propia cuenta **no** tiene ningún repositorio:
> `Change.repo` es opcional, e inventarle un valor haría que el cambio se agrupara
> y contara como si perteneciera a un repositorio. Los llamantes programáticos que
> leen `change.repo` como cadena tienen que gestionar su ausencia.

<a id="risk-levels"></a>
### Niveles de riesgo

| Nivel | Qué significa | Ejemplos |
| --- | --- | --- |
| `normal` | Metadatos | Una descripción, el color de una etiqueta, el ajuste de notificaciones de un equipo |
| `sensitive` | Afecta al acceso o a la seguridad de los merges, o llega más allá de lo que nombra el fichero | `base_permission`, un conjunto de reglas (ruleset) de organización, un rol de organización, cualquier concesión `access`, la protección de ramas, hacer privado un repositorio, desactivar un ajuste de seguridad, un valor de propiedad de un repositorio |
| `destructive` | Otra ejecución no puede deshacerlo | Un equipo borrado, una definición de propiedad borrada, una concesión revocada, una etiqueta borrada, hacer público un repositorio |
| `cost` | Puede usar licencias de pago | Activar `code_security` o `advanced_security` donde son de pago, en un repositorio o en una configuración de seguridad, o hacer privado un repositorio mientras uno está activo |

El riesgo acompaña a cada cambio en `--format json` y en un plan guardado. `apply`
cuenta los cambios por riesgo, marca los sensibles y destructivos y pide una
[autorización](apply.md#destructive-changes) aparte para los destructivos.

<a id="determinism-and-concurrency"></a>
## Determinismo y concurrencia

Dos ejecuciones contra un estado sin cambios producen las mismas operaciones en el
mismo orden, con independencia del orden en que respondiera la API. El orden forma
parte del contrato, no es un accidente de la paginación.

`--concurrency <n>` limita cuántos repositorios se procesan a la vez dentro de una
cuenta; por defecto `4`. Las cuentas se ejecutan de una en una, en el orden en que
las declara la configuración, así que sus informes nunca se entremezclan.

Un fallo dentro de una cuenta no detiene otra: por defecto la ejecución continúa e
informa del resultado de cada cuenta. `--fail-fast`, en cambio,
[se detiene tras la primera cuenta que falla](index.md#stopping-at-the-first-failure).
Un repositorio que no se puede leer se nombra y se cuenta como fallido en el
resumen, y nunca se trata como "sin cambios".

<a id="plan-categories"></a>
## Categorías del plan

| Resultado | Significado |
| --- | --- |
| Cambio ejecutable | El estado actual es legible, difiere de la política y la operación está disponible. |
| Aviso | El cambio se puede ejecutar, pero tiene una consecuencia que requiere atención, como las referencias en workflows al renombrar una rama. |
| Cambio bloqueado | El estado deseado y el actual no se pueden reconciliar con seguridad, o la capacidad no está disponible. Nunca llegará al aplicador. |
| Sin cambios | El campo coincide o no se gestiona. |

Los cambios bloqueados siguen visibles con su motivo. Un estado ilegible no se
convierte en un valor actual supuesto.

> [!NOTE]
> **Disponible desde 0.4.1**
>
> Un motivo se explica a partir de lo observado. Cuando la visibilidad del
> repositorio resuelve la cuestión (GitHub oculta los ajustes de scanning fuera de
> un repositorio público sin Advanced Security), el informe lo nombra; cuando no,
> solo dice que no se pudo leer el valor, en lugar de suponer un plan comercial.

<a id="reading-the-summary"></a>
## Leer el resumen

Los recuentos por cuenta colocan cada repositorio exactamente en una categoría, así
que suman el número de analizados. Los repositorios archivados que se omitieron se
cuentan aparte. Un repositorio que tiene a la vez un cambio ejecutable y uno
bloqueado se cuenta por tanto como cambiado.

> [!NOTE]
> **Disponible desde 0.4.1**
>
> Como eso subestimaría la parte de una ejecución que no se puede aplicar, el
> número de repositorios con trabajo bloqueado se indica junto a los totales
> siempre que sea mayor:
>
> ```text
> Total — scanned: 49, changed: 18, blocked: 9, failed: 0, unchanged: 22
> 16 repositories carry blocked work; 7 of them are counted above as
> changed because they also have changes to apply.
> ```
>
> `PlanSummary` expone ese mismo número como `blockedRepositories`.

<a id="saving-a-plan"></a>
## Guardar un plan

`--out <path>` escribe el plan revisado en un fichero JSON versionado, con permisos
solo para su propietario cuando la plataforma lo admite. El fichero registra la
versión del esquema, la versión de Octoform que lo produjo, el actor autenticado, la
identidad numérica de cada cuenta de destino, un resumen de la configuración
resuelta y de cada fichero de origen que contribuyó a ella, el momento de la
observación, una caducidad y las propias operaciones.

`--expires-in <minutes>` fija esa caducidad; por defecto `60`.
[`apply --plan`](apply.md#applying-a-saved-plan) vuelve a comprobar cada una de esas
afirmaciones, y lee GitHub de nuevo, antes de tocar nada.

No se guarda nada cuando una cuenta no se puede planificar: un fichero que dejara
una fuera en silencio parecería una revisión completa. La ejecución nombra la cuenta
en su lugar. Un repositorio que no se pudo leer no impide guardar; la ejecución lo
nombra y dice que el fichero no tiene cambios para él.

El fichero registra rutas absolutas, así que aplícalo en una máquina donde la
configuración esté en la misma ruta. También registra quién lo planificó, por lo que
guardar un plan necesita un token cuya cuenta pueda identificar Octoform, y la misma
cuenta tiene que aplicarlo. Una
[GitHub App](../getting-started/authentication.md#tokens-of-a-github-app) es una sola
cuenta para todos sus tokens.

> [!WARNING]
> **Corregido en 0.5.1**
>
> La `0.5.0` podía guardar un fichero al que le faltaba una cuenta que no había
> podido planificar, y un fichero que `apply --plan` no podía aplicar entero.

El fichero se escribe completo o no se escribe, y solo su propietario puede leerlo,
incluso cuando sustituye a uno que permitía más. Octoform rechaza una ruta cuya
carpeta no existe, o que contiene algo que no es un fichero normal, como un enlace
simbólico. El código de ese rechazo es `plan.unwritable`.

El fichero de plan es exactamente tan sensible como la configuración de la que
procede: nombra repositorios privados y sus ajustes. No contiene ninguna credencial.

<a id="exit-and-output"></a>
## Salida

| Situación | Salida |
| --- | --- |
| Nada que hacer | `0` |
| Se encontraron cambios ejecutables | `1` |
| Uno o más cambios bloqueados, o no se pudo leer un repositorio | `4` |
| Error de configuración o de selector | `2` |
| Fallo de autenticación o de permisos | `3` |
| Fallo de la API de GitHub o inesperado | `5` |

Lo bloqueado o no leído tiene prioridad sobre los cambios ejecutables, así que un
plan con ambos termina con `4`.

La salida en texto está pensada para personas; no dependas de su presentación como
si fuera una API estable para máquinas. Usa en su lugar `--format json` para obtener
un sobre versionado, descrito en el
[contrato de ejecución](execution-contract.md#json-output).
