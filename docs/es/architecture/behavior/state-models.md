---
title: Modelos de estados
description: Sigue el procesamiento de la configuración y los cambios planificados a lo largo de los ciclos de vida completos de Octoform 1.x.
---

Tres máquinas de estados describen cómo se procesa una configuración, cómo
termina una diferencia respecto al estado deseado y cómo una persona entra en una
organización y sale de ella.

<a id="configuration-lifecycle"></a>
## Ciclo de vida de la configuración

![Diagrama de estados UML de una configuración, desde sin cargar, pasando por la carga, resolución y observación, hasta planificada, omitida o sin examinar](../../../_assets/diagrams/configuration-lifecycle.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/configuration-lifecycle.puml)

Una configuración solo queda normalizada tras la composición y la validación. La
resolución se repite para cada repositorio. Un repositorio con `manage: false` se
lee y sigue visible, y no se planifica nada para él. Un repositorio archivado se
omite y se nombra, salvo que su política lo desarchive. La observación puede
conservar un valor explícitamente ilegible dentro de un plan válido: eso bloquea
el cambio al que pertenece. Un repositorio que no se puede leer en absoluto se
informa como no examinado, y el resto de la ejecución continúa.

<a id="change-lifecycle"></a>
## Ciclo de vida de un cambio

![Diagrama de estados UML de un cambio: candidato, sin desviación, bloqueado, planificado, rechazado, caducado, aceptado, aplicado y fallido](../../../_assets/diagrams/change-lifecycle.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/change-lifecycle.puml)

Un candidato solo pasa a ser ejecutable cuando el estado actual se puede leer,
hay desviación y la evidencia de capacidad respalda la operación. Los cambios
bloqueados terminan como evidencia que solo se informa. Un cambio planificado
puede terminar tras una planificación de solo lectura, tras una confirmación
rechazada o porque su plan guardado ha quedado obsoleto: falló una comprobación
sobre el fichero o GitHub ha cambiado. Una vez aceptado, termina exactamente con
un resultado.

Por eso "bloqueado" aparece dos veces, con el mismo significado en dos momentos:
al planificar, porque no se puede demostrar que el cambio sea seguro, y al
aplicar, porque ha fallado algo de lo que depende. En ninguno de los dos casos se
envía una petición.

No existe ninguna transición directa de bloqueado a aceptado. La causa tiene que
cambiar, y una nueva invocación tiene que observar y planificar de nuevo.

<a id="membership-lifecycle"></a>
## Ciclo de vida de la pertenencia

![Diagrama de estados UML de cómo una persona pasa de desconocida a invitada, miembro, propietaria o colaboradora externa, y qué comando provoca cada paso](../../../_assets/diagrams/membership-lifecycle.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/membership-lifecycle.puml)

Los tres comandos de miembros provocan algunos de estos pasos; los demás los
provocan la persona o GitHub. Cada comando pregunta antes, salvo que `--yes`
sustituya la pregunta. Tras una invitación fallida, `members invite` puede enviar
una nueva. Octoform no guarda ninguna copia de este estado y lo lee de nuevo cada
vez. `inspect members` lo informa, con la antigüedad de cada invitación
pendiente. Una persona ya invitada no se vuelve a invitar.

`members remove` informa de que un colaborador externo no es miembro y no cambia
nada.
