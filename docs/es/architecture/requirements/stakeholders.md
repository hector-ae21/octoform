---
title: Partes interesadas
description: Quién tiene interés en Octoform 1.x, qué le preocupa y qué requisito responde a cada preocupación.
---

Una parte interesada tiene interés en el resultado. Un [actor](actors-and-use-cases.md)
intercambia algo con el sistema. Algunas partes interesadas son además actores; otras
nunca ejecutan un comando y aun así dependen de lo que hace.

<a id="stakeholders-and-concerns"></a>
## Partes interesadas y preocupaciones

| Parte interesada | Actúa como | Preocupación principal | Respondida por |
| --- | --- | --- | --- |
| Mantenedor de varios repositorios | Autor de políticas, operador del repositorio | Una sola política para todos, sin pelearse con los ajustes cambiados a propósito | [BR-01](supplementary-specification.md#business-rules), [BR-03](supplementary-specification.md#business-rules) |
| Propietario de la organización | Autor de políticas, operador del repositorio, revisor de cambios | Que un cambio que alcanza a toda la organización se vea antes de hacerse, y no deje a todo el mundo fuera | [SAF-06, SAF-08](supplementary-specification.md#safety) |
| Revisor de un cambio | Revisor de cambios | Que lo que se ejecuta sea lo que se aprobó | [SAF-05](supplementary-specification.md#safety) |
| Ingeniero de plataforma o de CI | Workflow de automatización | Clases de salida y resultados en los que un job pueda confiar, sin preguntas interactivas | [USA-01, USA-02](supplementary-specification.md#usability) |
| Equipo de seguridad | Ninguno | Mínimo privilegio, ninguna credencial en ficheros ni en la salida, y evidencia de lo ocurrido | [Requisitos de seguridad](supplementary-specification.md#security), [confianza y flujo de datos](../trust/trust-and-data-flow.md) |
| Colaborador de un repositorio | Ninguno | Que los ajustes, el acceso y las reglas de rama no cambien sin un motivo que alguien pueda señalar | [BR-04](supplementary-specification.md#business-rules), [UC-06](use-cases/plan-changes.md) |
| Miembro de la organización, o persona invitada | Ninguno | Que los cambios de pertenencia sean deliberados, no el efecto secundario de una línea en un fichero | [BR-13](supplementary-specification.md#business-rules), [ADR-007](../decisions/adr-007-membership-outside-the-plan.md) |
| Desarrollador de una aplicación que lo integra | Aplicación integradora | Una interfaz tipada, documentada y estable en todas las `1.x`, cuyas partes obsoletas nombren su sustituto | [SUP-05](supplementary-specification.md#supportability) para la documentación, [COM-07](supplementary-specification.md#compatibility) para la estabilidad. |
| Mantenedor y colaboradores de Octoform | Ninguno | Que el código siga sin casos especiales y que un cambio en la API de GitHub se detecte | [SUP-01, SUP-04](supplementary-specification.md#supportability) |

GitHub no es aquí una parte interesada. Es el sistema gobernado y el actor de apoyo
detrás de todos los casos de uso que necesitan la red.

<a id="where-concerns-pull-apart"></a>
## Dónde chocan las preocupaciones

| Tensión | Cómo la resuelve el producto |
| --- | --- |
| El operador quiere que la ejecución termine; el propietario de la organización quiere certeza | Un cambio que no se puede demostrar que es seguro se bloquea, y el resto continúa |
| La automatización no puede responder a una pregunta; el revisor quiere una decisión | `--yes` sustituye a la pregunta, `--allow-destructive` autoriza las eliminaciones, y un plan guardado lleva consigo la decisión |
| El autor quiere ficheros cortos; el lector quiere saber qué se aplica | Las capas y las políticas con nombre mantienen cortos los ficheros; `inspect config` imprime el resultado, sin decir de qué capa procede cada valor |
| El equipo de seguridad quiere tokens restringidos; el operador quiere uno que funcione siempre | Los scopes clásicos que faltan se nombran antes de la ejecución. Para otros tokens, la evidencia es la propia negativa de GitHub. |
