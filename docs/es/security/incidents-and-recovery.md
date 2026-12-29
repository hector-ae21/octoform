---
title: Incidentes y recuperación
description: Contén la exposición de credenciales, evalúa una ejecución parcial de Octoform y restaura con seguridad el estado declarado.
---

Contén la exposición de la credencial antes de investigar los logs o reproducir el
fallo. Una credencial revocada limita el tiempo disponible para seguir abusando de
ella.

<a id="exposed-credential"></a>
## Credencial expuesta

1. Revoca el token o suspende la credencial de instalación de la GitHub App.
2. Detén los trabajos activos que aún puedan tener el valor.
3. Restringe el acceso a los logs, artefactos, issues e historiales de shell
   afectados.
4. Identifica los propietarios y repositorios visibles para la credencial.
5. Revisa la evidencia de auditoría de GitHub en busca de accesos o
   modificaciones inesperados.
6. Emite un sustituto solo después de cerrar la vía de exposición.

<a id="partial-apply"></a>
## Apply parcial

`apply` no ofrece una transacción que abarque varios endpoints de GitHub. Los grupos
independientes pueden tener éxito aunque otro grupo falle.

Un cambio cuyo requisito previo falló queda **bloqueado en lugar de intentarse**,
así que un apply parcial no se propaga en cascada: un equipo hijo no se envía a
colgar de un padre que nunca se creó, y no se añade un miembro a un equipo que no
existe. El trabajo bloqueado dice a qué estaba esperando.

<a id="a-token-that-stops-working-during-a-run"></a>
## Un token que deja de funcionar durante una ejecución

Cuando GitHub rechaza el token en mitad de una ejecución, porque ha caducado o se ha
revocado, Octoform se detiene. No se lee ni se escribe nada más.

| Cuándo ocurre | Estado de salida |
| --- | --- |
| Antes de enviar nada para escribir | `3` |
| Después de enviar algo para escribir | `5` |

El informe dice qué se hizo y qué no se intentó. El código es
[`auth.rejected`](../reference/codes.md).

1. Consigue un token válido.
2. Ejecuta `plan`. Muestra solo lo que falta.
3. Aplícalo.

Un plan guardado se rechaza por obsoleto, porque parte de él ya se hizo. Genera uno
nuevo.

<a id="there-is-no-rollback-command"></a>
## No hay comando de reversión

Añadirlo sería mentir. GitHub no conserva el valor anterior de la mayoría de estos
ajustes, así que Octoform solo podría restaurar lo que hubiera leído un momento
antes, y solo para la ejecución que lo leyó.

El camino de vuelta es el camino hacia delante: corrige el fichero y vuelve a
ejecutar. Funciona porque la omisión significa no gestionado y el plan es
determinista, así que una segunda ejecución converge con lo que dice el fichero
corregido y no con lo que hizo la primera.

<a id="what-a-second-run-cannot-recover"></a>
### Lo que una segunda ejecución no puede recuperar

Algunos cambios destruyen algo en lugar de cambiarlo. Todos ellos se notifican como
`destructive` en el plan, y ninguno ocurre porque se haya dejado una línea fuera de
un fichero: cada uno hay que escribirlo:

| Destruido | Qué restaura una segunda ejecución |
| --- | --- |
| Un [equipo borrado](../configuration/teams.md#deleting-a-team) y sus equipos hijos | Un equipo vacío con el mismo slug. No sus miembros ni las concesiones de acceso a repositorios que tenía. |
| Una [definición de propiedad personalizada borrada](../configuration/custom-properties.md#removing-a-definition) | La definición. No el valor que tuviera para ella ningún repositorio. |
| Las pertenencias a equipos de un [miembro eliminado de la organización](../commands/members.md#members-remove) | Nada de forma automática. Hay que volver a invitarlo, que acepte y añadirlo de nuevo. |
| Una [etiqueta borrada](../configuration/collections.md#removing-an-entry) | La etiqueta. No su presencia en cada issue que marcaba. |
| Un hito borrado | El hito. No la pertenencia de las issues a él. |

Otros dos se pueden recuperar en la forma, pero no en el efecto:

- **Un repositorio que se hizo público.** Volver a hacerlo privado no hace que
  deje de haberse leído lo que era legible mientras fue público.
- **Un repositorio o una rama por defecto renombrados.** Renombrarlos de vuelta
  restaura el nombre, no nada que se haya reconstruido contra el nuevo.

<a id="recovery-procedure"></a>
## Procedimiento de recuperación

1. Conserva la salida saneada de la ejecución fallida como evidencia operativa
   privada.
2. Detén los trabajos de apply solapados sobre el mismo propietario y
   repositorios.
3. Ejecuta un plan de solo lectura nuevo contra el estado actual de GitHub.
4. Separa las operaciones completadas, las que aún hacen falta y las recién
   bloqueadas.
5. Expresa cualquier reversión deliberada como estado deseado explícito, incluidas
   las palabras que significan eliminación, ya que borrar una línea no revierte
   nada.
6. Revisa y aplica el plan nuevo por la vía protegida habitual.
7. Verifica con otro plan de solo lectura.

<a id="going-back-to-an-earlier-version-of-octoform"></a>
## Volver a una versión anterior de Octoform

Octoform no guarda nada entre ejecuciones, así que no hay datos que convertir.
Instala la [versión exacta](../getting-started/installation.md) que tenías y:

1. Ejecuta `octoform config validate`. Una versión anterior rechaza una clave que
   no conoce.
2. Vuelve a generar los planes guardados. Un plan solo lo aplica la versión que lo
   guardó.
3. Lee un `plan` nuevo antes de aplicar.

<a id="recovering-from-an-owner-level-change"></a>
## Recuperarse de un cambio de ámbito de propietario

Un cambio de organización llega a todos los repositorios de la cuenta, así que el
alcance es mayor y la evidencia está en otra parte.

1. **`base_permission` rebajado demasiado.** Declara el nivel anterior y vuelve a
   ejecutar. Las concesiones a nivel de repositorio nunca se tocaron; lo que
   cambió es el mínimo que hay debajo.
2. **Un conjunto de reglas (ruleset) de organización que llega más allá de lo
   previsto.** Pon `enforcement: evaluate` y vuelve a ejecutar. Deja de bloquear de
   inmediato e informa de lo que habría bloqueado, que es además la forma de
   averiguar qué abarca realmente una condición `~ALL` antes de volver a ponerlo en
   `active`.
3. **Un rol concedido con demasiada amplitud.** Declara los titulares previstos con
   `authoritative: true` y vuelve a ejecutar. Lee el plan antes de confirmar. Si la
   cuenta que usa la ejecución tiene el rol directamente, inclúyela en `users`: de
   lo contrario el rol queda
   [bloqueado](../configuration/roles.md#authoritative-and-its-two-guards). La
   `0.5.1` no lo bloqueaba cuando solo se enumeraban equipos, y revocaba el rol a
   esa cuenta.
4. **Alguien eliminado de la organización.** Vuelve a invitarlo con
   [`members invite`](../commands/members.md#members-invite). Sus pertenencias a
   equipos no vuelven con él.

El propio log de auditoría de GitHub es el registro de lo que pasó, y es la fuente de
recuperación que Octoform no es: Octoform informa de lo que hizo en esa ejecución y
no guarda nada entre ejecuciones salvo un fichero de plan que hayas pedido.

<a id="report-a-vulnerability"></a>
## Comunica una vulnerabilidad

No abras una issue pública ante una sospecha de vulnerabilidad, de escalada de
privilegios, de exposición de un token o de divulgación de un repositorio privado.
Usa el canal de
[comunicación privada de vulnerabilidades](https://github.com/hector-ae21/octoform/security/advisories/new)
del proyecto. Revoca una credencial expuesta antes de preparar el informe.
