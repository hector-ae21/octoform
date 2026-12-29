---
title: Fronteras de confianza y datos
description: Identifica las entradas, observaciones, salidas y evidencia que cruzan las fronteras de confianza de Octoform.
---

Empieza por el
[diagrama de confianza y flujo de datos](../architecture/trust/trust-and-data-flow.md)
para ver las fronteras de credenciales, proceso, red, GitHub y logs que describe
esta página.

<a id="inputs"></a>
## Entradas

| Entrada | Para qué | Frontera de seguridad |
| --- | --- | --- |
| Configuración | Declara los repositorios seleccionados y el estado deseado | No puede contener una credencial: un valor con forma de token se rechaza al cargar el fichero |
| Entorno del proceso | Aporta `GITHUB_TOKEN` o `GH_TOKEN`, y los valores `OCTOFORM_SECRET_*` de los [secretos](../configuration/secrets.md) que hay que establecer | Disponible para el proceso de Octoform mientras dura la ejecución |
| Plan guardado | Registra un plan revisado para un `apply --plan` posterior | Se escribe con permisos solo para su propietario; no contiene credenciales, pero nombra repositorios privados |
| Respuestas de GitHub | Aportan el estado actual y la evidencia de capacidades | Pueden revelar metadatos de repositorios y organizaciones privados |
| Ficheros locales e importaciones | Componen la política y la evidencia de clasificación | Solo se importan YAML y JSON. Un fichero semilla tiene que estar dentro de la carpeta de su configuración, siguiendo los enlaces, y fuera de `.git` |

<a id="observation-precedes-mutation"></a>
## La observación precede a la modificación

`audit` y `plan` observan GitHub sin enviar modificaciones del estado deseado.
`apply` hace su propia pasada de planificación, presenta el resultado, pide la
confirmación requerida y después envía las modificaciones en orden. Con `--plan`,
envía exactamente las operaciones que registró un plan revisado, tras volver a
comprobar la versión de Octoform, el actor, la identidad numérica de cada cuenta,
los resúmenes de la configuración y de sus orígenes y la caducidad, y tras leer de
nuevo GitHub; o bien se niega, nombrando lo que ya no coincide.

Un ajuste ilegible no equivale a uno desactivado o ausente. Cuando Octoform no tiene
evidencia suficiente para comparar con seguridad el estado actual y el deseado, la
operación se bloquea.

Los comandos `members` y [`ops`](../commands/ops.md) escriben sin un plan. Cada uno
toma un destino, lee su estado actual, dice lo que va a hacer y pregunta. Consulta
[por qué son comandos y no política](../commands/members.md#why-these-are-commands-and-not-policy).

<a id="requests-reach-the-address-they-name"></a>
## Las peticiones llegan a la dirección que nombran

> [!NOTE]
> **Cambiado en 1.3.1**
>

Un `.` o `..` en la ruta de una petición se resuelve antes de enviarla, así que un
nombre como `..` actuaría sobre otro recurso. Octoform rechaza esos nombres [al
cargar la configuración](../configuration/index.md#names-and-paths) y no envía
ninguna petición cuya ruta resuelta difiera de la escrita.

<a id="two-transports-one-meaning-for-failure"></a>
## Dos transportes, un mismo significado del fallo

Cuatro ajustes de repositorio se leen y escriben mediante la API GraphQL de GitHub
en lugar de REST, y un quinto, `features.discussions`, se escribe a través de ella.
Una respuesta GraphQL puede traer datos y errores a la vez con HTTP `200`, una forma
que un cliente REST nunca tiene que considerar; por eso el transporte informa de lo
que llegó junto a lo que falló, en lugar de dejar que una observación parcial se lea
como completa.

Todos los fallos de GraphQL se reducen al mismo vocabulario que lleva un estado
REST, y un tipo de error no reconocido se trata como no disponible y no como una
ausencia confirmada. Un campo fallido se reduce al mismo estado ilegible que produce
una lectura REST, así que el planificador lo bloquea por el mismo motivo y no puede
saber qué transporte lo observó.

Las lecturas se reintentan solo mientras todos los fallos sean transitorios y no
haya llegado nada. Una modificación nunca se reintenta, porque una que agotó el
tiempo de espera puede haberse producido.

<a id="output-privacy"></a>
## Privacidad de la salida

Los planes incluyen necesariamente nombres de repositorios, ajustes, ramas,
entornos, conjuntos de reglas (rulesets) y ciertos valores actuales y deseados. Un
plan de organización incluye además slugs de equipos, logins de miembros y
titulares de roles, e [`inspect members`](../commands/members.md) informa de las
personas de la organización por su nombre, incluidas las invitaciones pendientes y
las direcciones de correo de las invitaciones que se enviaron a una. Las
operaciones imprimen direcciones de webhooks, nombres de runners y las entradas de
un workflow, pero nunca el contenido de una entrega de webhook. Trata la salida de
un propietario privado como metadatos operativos privados. No la subas a un
artefacto público ni la pegues sin cambios en una issue.

Octoform nunca muestra el propio token ni el valor de un secreto que establece. Los
valores que proceden de GitHub (nombres de repositorios, descripciones, temas,
valores de propiedades, texto de errores de la API) puede escribirlos cualquiera con
acceso a la cuenta auditada, así que sus caracteres de control se escapan antes de
imprimirse. Un valor manipulado no puede sobrescribir líneas que ya están en
pantalla, ocultar un cambio bloqueado del informe ni imitar la petición de
confirmación. Aun así, sanea los diagnósticos de GitHub antes de compartirlos cuando
contengan información de peticiones o de recursos privados.

<a id="capability-evidence"></a>
## Evidencia de capacidades

La disponibilidad se deduce del propietario autenticado, la visibilidad del
repositorio, los permisos del token, las respuestas de la API y el comportamiento de
la función. El nombre de un plan comercial por sí solo no demuestra que una
modificación esté permitida.

Continúa con [Credenciales y permisos](credentials-and-permissions.md) para elegir
la frontera de autenticación de una ejecución.
