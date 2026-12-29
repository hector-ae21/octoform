---
title: UC-07 savePlan()
description: Especificación del caso de uso que convierte un plan revisado en un artefacto verificable para poder separar la aprobación de la ejecución.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-07 |
| Nombre | `savePlan()` |
| Actor principal | Revisor de cambios |
| Objetivo | Convertir un plan en un artefacto que se pueda revisar ahora y llevar a cabo más tarde, sin cambios |
| Precondición | Se puede producir un plan para la selección |
| Postcondición de éxito | Existe en disco un artefacto que registra las operaciones y la identidad con la que se produjeron |
| Postcondición de fallo | No se escribe ningún artefacto, y se nombra la cuenta que no se pudo planificar |
| Comando | `octoform plan --out <path>` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de savePlan](../../../../_assets/diagrams/uc-save-plan.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-save-plan.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Revisor de cambios | Pide un plan que se pueda revisar ahora y llevar a cabo más tarde |
| 2 | Octoform | Planifica como siempre, y después registra la identidad con la que se produjo el plan |
| 3 | Octoform | Escribe el artefacto y le da una caducidad, una hora por defecto |
| 4 | Revisor de cambios | Revisa el fichero y lo entrega a quien, o a lo que, lo vaya a aplicar |

<a id="what-the-artifact-records"></a>
## Qué registra el artefacto

El artefacto es un fichero JSON. Además de los cambios y los cambios bloqueados de cada
cuenta, registra lo que [`applySavedPlan()`](apply-saved-plan.md) comprueba antes de
actuar:

- la **versión del esquema** del fichero y la **versión de Octoform** que lo escribió;
- el **actor autenticado** como el que se produjo el plan;
- la **identidad numérica** de cada cuenta, que es estable frente a los cambios de
  nombre;
- el **momento de la observación** y la **caducidad**;
- un **digest SHA-256 de cada fichero fuente de configuración** que contribuyó;
- un **digest SHA-256 de la propia configuración resuelta**, calculado sobre una forma
  canónica para que reordenar claves no se trate como un cambio.

Registrar los dos digests es deliberado. El de las fuentes detecta un fichero editado; el
estructural detecta un documento que significa otra cosa.

Para cada [fichero semilla](../../../configuration/files.md) que copia una política, el
plan registra la ruta, el tamaño y un digest, no el contenido. Un fichero semilla que
cambia después de la revisión deja obsoleto el plan guardado.

El fichero no está firmado ni cifrado, y no contiene ninguna clave. Los digests muestran
que la configuración cambió desde que se hizo el plan. No demuestran quién escribió el
fichero, y quien pueda reescribirlo puede también recalcularlos.

<a id="what-is-saved-and-when-nothing-is"></a>
## Qué se guarda, y cuándo no se guarda nada

| Situación | Resultado |
| --- | --- |
| Se planificaron todas las cuentas seleccionadas | Se escribe el artefacto |
| No se pudo planificar una cuenta | No se escribe nada, y se nombra la cuenta |
| No se pudo leer un repositorio | El artefacto se escribe sin cambios para él, y se nombra el repositorio |
| El token no expone ningún login | No se escribe nada: no hay actor al que ligar el plan |
| No se puede escribir en la ruta | No se guarda nada, y se notifica el error |

La ejecución termina en la clase del plan, con dos excepciones. Un token que no expone
ningún login la termina en `2`, y una ruta en la que no se puede escribir la termina en
`5`.

<a id="why-the-problem-is-worth-an-artifact"></a>
## Por qué el problema merece un artefacto

Planificar y aplicar por separado significa dos observaciones y dos planes, y nada les
obliga a coincidir. El hueco entre ellos es por donde entra un cambio sin revisar. El
artefacto lo cierra haciendo que el segundo comando rechace cualquier cosa que el primero
no haya descrito.

<a id="handling"></a>
## Manejo

El artefacto no lleva ninguna credencial. Se escribe entero o no se escribe, y solo su
propietario puede leerlo donde la plataforma admite modos de fichero, también cuando
sustituye a un fichero que permitía más. Octoform rechaza una ruta que contenga algo
distinto de un fichero normal. El artefacto sí nombra repositorios privados y sus
ajustes, así que merece el mismo cuidado que la configuración: no es un adjunto del log
de compilación.

La caducidad existe porque un plan describe una observación, y las observaciones quedan
obsoletas. `--expires-in <minutes>` estrecha la ventana.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingArtifact` | El revisor ha pedido un plan duradero | Aceptar un destino y una caducidad opcional |
| `Recording` | Se está capturando la identidad junto a las operaciones | Registrar lo suficiente para detectar más tarde que el mundo se ha movido, y ninguna credencial |
| `HandingOver` | Se ha escrito el artefacto | Hacer que el fichero se pueda revisar por sí solo |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `savePlan()` → `PLAN_SAVED`
- `CONFIGURATION_RESOLVED` → `savePlan()` → `CONFIGURATION_RESOLVED` cuando no se pudo
  escribir ningún artefacto

El trabajo puede continuar desde dos estados del contexto, `PLAN_PRESENTED` y
`PLAN_SAVED`. Solo `PLAN_SAVED` sobrevive a que el proceso termine.

<a id="vocabulary"></a>
## Vocabulario

El **revisor de cambios** pide, revisa, entrega.
**Octoform** planifica, registra, escribe. No firma el artefacto y no afirma que el
artefacto demuestre quién lo revisó.

<a id="references"></a>
## Referencias

- [`octoform plan`](../../../commands/plan.md)
- [`applySavedPlan()`](apply-saved-plan.md)
- [Confianza y fronteras de datos](../../../security/trust-and-data.md)
