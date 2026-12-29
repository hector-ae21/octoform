---
title: UC-09 applySavedPlan()
description: Especificación del caso de uso que verifica un plan guardado, vuelve a leer GitHub y realiza exactamente las operaciones que registra el plan.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-09 |
| Nombre | `applySavedPlan()` |
| Actor principal | Revisor de cambios |
| Objetivo | Llevar a cabo exactamente el plan que se aprobó, o negarse y decir por qué |
| Precondición | Existe un plan guardado; la configuración con la que se hizo sigue en la ruta registrada; hay disponible un token del mismo actor, con permisos suficientes |
| Postcondición de éxito | Cada cambio registrado terminó con exactamente un resultado notificado |
| Postcondición de fallo | No se escribe nada en ninguna cuenta cuando falla una comprobación o GitHub se ha movido: se nombra el motivo y la ejecución termina con `2`. Declinar termina con `1`; un token rechazado, con `3`; una cuenta cuyo login ya no existe, con `5`. |
| Comando | `octoform apply --plan <path> [--config <path>]` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de applySavedPlan](../../../../_assets/diagrams/uc-apply-saved-plan.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-apply-saved-plan.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Revisor de cambios | Entrega un plan guardado y pide exactamente las operaciones que registra |
| 2 | Octoform | Comprueba lo que afirma el fichero, y se niega en la primera comprobación que no se cumpla |
| 3 | Octoform | Muestra los cambios registrados, enumera juntos los destructivos y pide confirmación |
| 4 | Revisor de cambios | Autoriza la ejecución, o declina. La [confirmación](apply-plan.md#confirmation-is-scoped-to-the-run) sigue las mismas reglas que sin un plan guardado |
| 5 | Octoform | Vuelve a leer GitHub para cada cuenta con cambios registrados, y rechaza el plan entero si alguno de ellos ya no se enviaría sin cambios |
| 6 | Octoform | Realiza exactamente las operaciones registradas, cuenta a cuenta |
| 7 | Revisor de cambios | Recibe un resultado por cada cambio del plan que aprobó |

<a id="the-checks-on-the-file"></a>
## Las comprobaciones del fichero

Un fichero que no se puede leer, que no tiene la forma de un plan guardado o que
contiene dos veces un cambio o una cuenta se rechaza antes de contactar con GitHub.
También un fichero hecho con una configuración distinta de la que se indica con
`--config`. Después, Octoform pregunta a GitHub a quién pertenece el token, y rechaza
con la salida `3` un token clásico sin el scope `repo`. A continuación pregunta qué
identidad numérica tiene cada cuenta. Un login que ya no existe termina ahí la
ejecución, con la salida `5`, porque no hay identidad que comparar. Después se
ejecutan en orden estas comprobaciones:

| Comprobación | Motivo notificado | Qué significa un fallo |
| --- | --- | --- |
| Versión del esquema | `unsupported-schema-version` | El fichero tiene una disposición que esta versión no lee |
| Versión de Octoform | `octoform-version-mismatch` | El plan lo hizo otra versión, que puede haber decidido de otro modo |
| Caducidad | `expired` | La observación que hay detrás del plan es demasiado antigua para actuar |
| Actor autenticado | `actor-mismatch` | Aplica una identidad distinta de la que planificó, o el token no expone ninguna identidad |
| Identidad de la cuenta | `owner-identity-mismatch` | El login pertenece ahora a una cuenta distinta de aquella contra la que se planificó |
| Fuentes de la configuración | `source-digest-mismatch` | Un fichero que contribuye cambió después de hacerse el plan, ya no se puede cargar o no se registró |
| Configuración resuelta | `config-digest-mismatch` | La configuración significa ahora otra cosa, esté escrita como esté |

> [!NOTE]
> **Esto cambió en 0.5.1**
>
> La versión de Octoform es ahora una de las comprobaciones. Antes, un plan hecho
> por una versión lo podía aplicar otra.

<a id="the-check-against-github"></a>
## La comprobación contra GitHub

Después de la confirmación y antes de la primera escritura, Octoform vuelve a leer las
cuentas y los repositorios registrados y los planifica otra vez. Ese plan nuevo se usa
solo para comparar. La ejecución se rechaza, para todas las cuentas, cuando un cambio
registrado:

- se enviaría ahora con un contenido distinto;
- copiaría ahora un fichero semilla cuyo contenido cambió después de la revisión;
- ya no forma parte de un plan, porque GitHub ya coincide con él o aquello a lo que se
  aplicaba ha desaparecido;
- ya no se puede aplicar, porque ahora está bloqueado;
- espera a otro cambio que se aplicaría y no está en el fichero;
- pertenece a un repositorio que no se pudo leer, o a una cuenta que la configuración
  ya no declara.

Una diferencia nueva que el plan guardado no contiene no es motivo de rechazo, y
tampoco se aplica: el plan se realiza tal como se aprobó, y el siguiente plan muestra
el resto.

> [!NOTE]
> **Disponible desde 0.5.1**
>
> Las versiones anteriores comprobaban el fichero pero no volvían a leer GitHub.

Queda un breve intervalo entre esta lectura y cada escritura. Un cambio hecho por otra
persona en ese intervalo no se detecta. Consulta los
[riesgos y límites](../../verification/risks-and-limits.md).

<a id="the-selection-is-the-file"></a>
## La selección es el fichero

`--owner`, `--repo` y `--type` se rechazan junto con `--plan`: el plan se aprobó como
un todo, y aplicar una parte sería un plan distinto.

<a id="why-refusing-is-the-feature"></a>
## Por qué negarse es la funcionalidad

El propósito del artefacto es que el segundo comando no pueda exceder al primero. Si
una comprobación se pudiera dispensar, la aprobación dejaría de acotar la ejecución y
la separación de funciones sería decorativa. La negativa es, por tanto, el resultado
correcto, no una molestia: significa que el mundo se ha movido y la aprobación ya no
lo describe.

El remedio es siempre el mismo. Volver a planificar, revisar el plan nuevo, entregar el
artefacto nuevo.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `PresentingArtifact` | Se ha aportado el fichero del plan | Leerlo sin fiarse de él |
| `Verifying` | Se están comprobando las afirmaciones del fichero | Negarse en la primera que no se cumpla, y nombrarla |
| `Confirming` | Se están mostrando los cambios registrados | Pedir más cuando se elimina algo, y tratar cualquier otra respuesta como una negativa |
| `Rereading` | Se está leyendo GitHub de nuevo | Comparar, y rechazar el plan entero si un cambio registrado se ha movido |
| `Executing` | Se están intentando las operaciones registradas | Realizar exactamente lo registrado, nada más |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `PLAN_SAVED` → `applySavedPlan()` → `CHANGES_APPLIED`
- `PLAN_SAVED` → `applySavedPlan()` → `CONFIGURATION_RESOLVED` cuando una
  comprobación no se cumple, GitHub se ha movido o se declina la confirmación

Es la única transición del contexto que cruza invocaciones, y el artefacto es lo que
la hace posible.

| Salida | Significado |
| --- | --- |
| `0` | Se aplicaron todos los cambios registrados, o el plan no tenía ninguno |
| `1` | Declinado en la pregunta |
| `2` | El plan se rechazó y no se escribió nada. Un token sin login se rechaza aquí, porque el actor registrado no coincide. |
| `3` | No hay token, o GitHub lo ha rechazado |
| `4` | El plan contiene cambios bloqueados, no se intentó un cambio porque falló su requisito previo, o no se autorizó un cambio destructivo, y entonces no se escribió nada en ninguna cuenta |
| `5` | Falló un cambio; o una cuenta ya no existe o no se pudo leer, y no se escribió nada |

<a id="vocabulary"></a>
## Vocabulario

El **revisor de cambios** entrega, recibe.
**Octoform** verifica, pregunta, vuelve a leer, se niega, realiza, informa. Nunca
sustituye el plan aprobado por uno nuevo, y no negocia una comprobación fallida.

<a id="references"></a>
## Referencias

- [`octoform apply`](../../../commands/apply.md)
- [`savePlan()`](save-plan.md), que escribe el fichero que lee este caso de uso
- [`planChanges()`](plan-changes.md), que este caso de uso incluye para comparar
- [Aplicar y verificar](../../../getting-started/safe-apply.md)
