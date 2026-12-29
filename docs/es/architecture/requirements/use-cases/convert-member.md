---
title: UC-15 convertMember()
description: Especificación del caso de uso de escritura confirmada que convierte a un miembro de una organización en colaborador externo.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-15 |
| Nombre | `convertMember()` |
| Actor principal | Operador del repositorio |
| Objetivo | Convertir a un miembro nombrado en colaborador externo |
| Precondición | Hay una organización seleccionada; la persona nombrada es miembro; el token puede administrar su pertenencia |
| Postcondición de éxito | Se convirtió exactamente una pertenencia, y se indicó qué conserva la persona |
| Postcondición de fallo | No se convirtió nada, y el motivo es una salvaguarda, que no es miembro o la negativa de GitHub |
| Comando | `octoform members convert --user <login>` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de convertMember](../../../../_assets/diagrams/uc-convert-member.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-convert-member.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Nombra a un miembro |
| 2 | Octoform | Aplica las mismas dos negativas que una eliminación |
| 3 | Octoform | Se niega con alguien que no es miembro, y notifica a alguien que ya es colaborador externo sin cambiar nada |
| 4 | Octoform | Indica que deja de ser miembro y conserva solo los repositorios que permiten sus equipos actuales |
| 5 | Operador del repositorio | Teclea el login de la cuenta, o ya lo ha autorizado con `--yes --allow-destructive` |
| 6 | Octoform | La convierte y notifica el resultado |

<a id="a-narrowing-that-is-still-a-departure"></a>
## Un estrechamiento que sigue siendo una salida

Convertir no es quitar: la persona conserva los repositorios que le dan sus equipos
actuales. Pero sí deja la organización, y todo lo que se deriva de la pertenencia se va
con ella.

Por eso está protegido exactamente igual que una eliminación, con las mismas dos
negativas: el único propietario que queda, y la cuenta con la que está autenticada la
ejecución, o cualquier propietario cuando el token pertenece a una GitHub App. Tratarlo
como una operación más suave porque el resultado suena más suave dejaría el mismo
bloqueo a un comando de distancia.

<a id="how-it-ends"></a>
## Cómo termina

| Salida | Significado |
| --- | --- |
| `0` | Convertido, o la persona ya era colaborador externo |
| `1` | Declinado en la pregunta |
| `2` | La cuenta es personal |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `4` | Una salvaguarda lo rechazó, o la persona no es miembro |
| `5` | GitHub rechazó la petición |

A alguien que no es miembro no se le invita en su lugar: no sería lo que se pidió.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `NamingOnePerson` | Se ha aportado un login | Establecer que la cuenta es una organización |
| `Guarding` | Se están comprobando las dos negativas | Aplicar las salvaguardas de una eliminación a una operación que no lo es |
| `Asking` | Se ha indicado la consecuencia | Decir con precisión qué sobrevive a la conversión |
| `Converting` | Se está enviando la petición | Notificar el resultado |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `convertMember()` → `MEMBERSHIP_CHANGED`
- `CONFIGURATION_RESOLVED` → `convertMember()` → `CONFIGURATION_RESOLVED` cuando una
  salvaguarda lo rechaza, la persona no es miembro o se declina la confirmación

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** nombra, confirma.
**Octoform** se niega, indica, pregunta, convierte, informa. Nunca convierte a más de
una persona, y nunca a una cuya salida dejaría a la organización sin nadie capaz de
administrarla.

<a id="references"></a>
## Referencias

- [`octoform members`](../../../commands/members.md)
- [`removeMember()`](remove-member.md)
