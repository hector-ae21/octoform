---
title: UC-14 removeMember()
description: Especificación del caso de uso de escritura confirmada que quita a una persona de una organización, o retira la invitación que nunca respondió.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-14 |
| Nombre | `removeMember()` |
| Actor principal | Operador del repositorio |
| Objetivo | Sacar de la organización a una persona nombrada |
| Precondición | Hay una organización seleccionada; el token puede administrar su pertenencia |
| Postcondición de éxito | Se eliminó exactamente una pertenencia o se retiró una invitación, y se indicó qué sobrevive a ello |
| Postcondición de fallo | No se eliminó nada, y el motivo es una salvaguarda o la negativa de GitHub |
| Comando | `octoform members remove --user <login>` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de removeMember](../../../../_assets/diagrams/uc-remove-member.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-remove-member.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Nombra un login |
| 2 | Octoform | Se niega con el único propietario que queda, y se niega con la cuenta con la que está autenticada esta ejecución |
| 3 | Octoform | Indica cuál de los dos estados ha encontrado (una pertenencia activa o una invitación sin responder) y qué se perderá |
| 4 | Operador del repositorio | Teclea el login de la cuenta, o ya lo ha autorizado con `--yes --allow-destructive` |
| 5 | Octoform | La quita, e indica que no se ve afectada ninguna pertenencia obtenida a través de un equipo de empresa |

<a id="the-two-guards"></a>
## Las dos salvaguardas

Las dos tratan de no dejar a nadie sin poder deshacer el cambio.

**El único propietario que queda.** Una organización sin propietarios no la puede
administrar nadie, incluidas las personas que intentan arreglarlo.

**La cuenta con la que está autenticada esta ejecución.** No podría volver a incluirse,
fuera lo que fuese lo que se le permitía un momento antes. Con el token de una
[GitHub App](../../../getting-started/authentication.md#tokens-of-a-github-app),
Octoform se niega a quitar a ningún propietario: para eso hace falta el token de una
persona.

Ninguna de las dos es un error de la API. GitHub realiza ambas sin problema, y por eso
mismo son decisiones que se toman aquí y no fallos que se notifican de vuelta.

Solo la segunda salvaguarda tiene equivalente en el plan: una
[pertenencia a un equipo](../../../configuration/teams.md) o un
[rol](../../../configuration/roles.md) autoritativos que dejarían fuera a la cuenta que
ejecuta se bloquean. También una lista autoritativa que no nombra a nadie. Ninguno mira
quién es propietario de la organización.
[La cuenta que usa la ejecución](../../behavior/owner-reconciliation.md#the-account-the-run-uses)
enumera lo que está protegido.

<a id="one-endpoint-two-states"></a>
## Un endpoint, dos estados

GitHub quita a un miembro activo y cancela una invitación pendiente con la misma
petición, y avisa a la persona por correo en ambos casos. Así que el comando no necesita
saber en qué caso está; el operador sí, y por eso se lo dice antes de preguntar.

<a id="what-the-request-does-not-do"></a>
## Lo que la petición no hace

La pertenencia obtenida a través de un equipo de empresa sobrevive a esto. La petición
parece haber hecho más de lo que hizo, así que eso se indica después en lugar de dejar
que alguien lo descubra.

<a id="how-it-ends"></a>
## Cómo termina

| Salida | Significado |
| --- | --- |
| `0` | Quitada o retirada, o la persona no era miembro ni estaba invitada |
| `1` | Declinado en la pregunta |
| `2` | La cuenta es personal |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `4` | Una salvaguarda lo rechazó |
| `5` | GitHub rechazó la petición |

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `NamingOnePerson` | Se ha aportado un login | Establecer que la cuenta es una organización |
| `Guarding` | Se están comprobando las dos negativas | Negarse antes de anunciar nada como a punto de ocurrir |
| `Asking` | Se ha indicado la consecuencia | Distinguir una eliminación de una retirada, y decir qué se pierde |
| `Removing` | Se está enviando la petición | Notificar el resultado, y a qué no llegó |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `removeMember()` → `MEMBERSHIP_CHANGED`
- `CONFIGURATION_RESOLVED` → `removeMember()` → `CONFIGURATION_RESOLVED` cuando una
  salvaguarda lo rechaza, se declina la confirmación, GitHub rechaza la petición o la
  persona no es miembro ni está invitada

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** nombra, confirma.
**Octoform** se niega, indica, pregunta, quita, informa. Nunca quita a más de una
persona, y nunca a una cuya salida dejaría a la organización sin nadie capaz de
administrarla.

<a id="references"></a>
## Referencias

- [`octoform members`](../../../commands/members.md)
- [`convertMember()`](convert-member.md)
- [Incidentes y recuperación](../../../security/incidents-and-recovery.md)
