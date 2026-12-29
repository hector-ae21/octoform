---
title: Reconciliación del propietario
description: Cómo pone Octoform la propia cuenta de acuerdo con una política y cómo deriva el orden de apply de un grafo de dependencias en lugar de dejarlo escrito.
nav: Reconciliación por propietario
---

Todo lo demás que reconcilia Octoform pertenece a un repositorio. La cuenta que
está por encima se reconcilia igual (observar, comparar, planificar, confirmar,
aplicar), con dos diferencias que son el objeto de esta página: los ajustes
llegan más lejos y los recursos se refieren unos a otros.

<a id="ordering-as-a-property-of-the-model"></a>
## El orden como propiedad del modelo

El trabajo sobre un repositorio tiene un orden, pero es corto y se podría dejar
escrito. El del propietario no, porque lo que tiene que ocurrir primero depende
de lo que diga la configuración:

- Un equipo hijo espera a su padre **solo si esta ejecución está creando ese
  padre**. Un padre que ya existe no es nada que esperar.
- Alguien que entra en un equipo espera al equipo **solo si el equipo es
  nuevo**.
- Un equipo al que se concede un rol de la organización espera al equipo, por el
  mismo motivo.
- Un ajuste de repositorio espera a que el repositorio se desarchive, pero solo
  si estaba archivado.

Así que cada cambio lleva sus requisitos previos, y el aplicador los lee.

![Diagrama de actividad UML: requisitos previos de los cambios, intentos en orden de dependencia, bloqueo de dependientes y un resultado por cambio](../../../_assets/diagrams/owner-dependency-graph.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/owner-dependency-graph.puml)

El grafo hace dos cosas, y la que importa es la segunda:

1. **Intenta primero un requisito previo**, sea cual sea el orden en que esté
   escrito el fichero.
2. **Bloquea, en lugar de intentar, todo aquello cuyo requisito previo haya
   fallado.**

Sin lo segundo, a una creación de equipo fallida le seguiría una petición para
añadir a alguien a un equipo que no existe, que fallaría por segunda vez y por un
motivo que no tiene nada que ver con lo que realmente salió mal. El trabajo
bloqueado dice a qué estaba esperando.

<a id="the-order-the-graph-produces"></a>
## El orden que produce el grafo

![Secuencia UML del orden de apply: ajustes, propiedades, Actions, equipos y roles, rulesets de organización, valores de propiedades y repositorios](../../../_assets/diagrams/owner-apply-order.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/owner-apply-order.puml)

| Paso | Por qué aquí |
| --- | --- |
| Ajustes de la organización | Primero, para que un permiso base que se reduce nunca sea, ni por un momento, más amplio de lo que pide el fichero. Un solo `PATCH` para todos los campos declarados. |
| Definiciones de propiedades | Antes de los conjuntos de reglas que seleccionan por ellas y de los valores que las responden. Cada una se lee antes de escribirse, porque el endpoint sustituye. |
| Equipos, pertenencia, roles | Ordenados entre sí por el grafo. |
| Ajustes de Actions de la organización | Después de las definiciones de propiedades, porque el token del workflow puede llevar una propiedad. |
| Conjuntos de reglas de la organización | Lo último del trabajo a nivel de propietario, porque son los que más lejos llegan, incluidos repositorios que ninguna configuración nombra. |
| Valores de propiedades compartidos | El mismo valor para varios repositorios viaja en una petición, hasta 30 a la vez, así que esos repositorios comparten su resultado. |
| Repositorios | Después de haber intentado todos los cambios de la cuenta, varios a la vez. |

<a id="where-the-graph-stops"></a>
### Dónde termina el grafo

Estos son todos los requisitos previos que puede tener un cambio, cuando la misma
ejecución planifica ambos:

| Cambio | Espera a |
| --- | --- |
| Un equipo hijo nuevo | La creación de su padre |
| Alguien que entra en un equipo nuevo | La creación del equipo |
| Un rol concedido a un equipo nuevo | La creación del equipo |
| El acceso de un equipo a un repositorio | La creación o el nombre nuevo del equipo |
| Un conjunto de reglas de la organización que selecciona por propiedad | La definición de la propiedad |
| Un valor de propiedad, o una propiedad en el token del workflow | La definición de la propiedad |
| Una selección de acciones o de repositorios | El ajuste que permite una selección |
| Un conjunto de reglas, una rama que falta o un fichero semilla | El cambio de nombre de la rama por defecto |
| La protección clásica de una rama, o un fichero semilla en ella | La creación de la rama |
| Un patrón, app, variable o secreto de un entorno | La creación del entorno |
| Un secreto de un entorno | La protección de ese entorno, y la protección de ramas y los conjuntos de reglas del repositorio cuando solo pueden desplegar las ramas protegidas |
| El sitio de Pages de un repositorio | La creación de su rama |
| Quitar una configuración de seguridad | Los cambios que ponen otra en su lugar |
| Cualquier cambio en un repositorio archivado | Desarchivarlo |
| Hacer público un repositorio | Sus conjuntos de reglas, protección de ramas, accesos y entornos |
| Su sitio de Pages y los ajustes que GitHub solo admite en un repositorio público | Hacer público el repositorio |
| Archivar un repositorio | Todos los demás cambios en él |

Si la planificación bloquea una de esas creaciones, lo que espera por ella
también se bloquea en el plan. Hacer público un repositorio es la excepción: solo
espera a las protecciones que aplica la ejecución, porque algunas de ellas solo
existen en repositorios públicos. No espera a las variables y secretos de sus
entornos, que no protegen nada.

Hay un orden que no está protegido: un equipo existente que pasa a depender de un
padre creado en la misma ejecución. GitHub puede rechazar el movimiento, y
entonces se informa como fallido. Vuelve a planificar.

> [!NOTE]
> **Cambiado en 0.6.0**
>
> Antes, los conjuntos de reglas, los valores de propiedades, los accesos de
> equipos, los ficheros y la protección de ramas no esperaban a lo que creaba
> la misma ejecución.

<a id="reading-and-the-shape-of-not-knowing"></a>
## La lectura y la forma de no saber

La cuenta se lee una vez por ejecución. Cada parte de ella se puede leer o no de
forma independiente, y cada fallo bloquea solo lo que dependía de ella:

| Ilegible | Bloquea |
| --- | --- |
| Los ajustes | Todos los campos de perfil y de miembros declarados |
| Las definiciones de propiedades | **Todas** las definiciones declaradas, no solo las que parecen distintas |
| Los equipos | Todos los equipos declarados y todas las pertenencias |
| La pertenencia de un equipo | Solo la pertenencia de ese equipo |
| Los roles | Todas las asignaciones declaradas |
| Los titulares de un rol | Solo ese rol |
| Los conjuntos de reglas de la organización | Todos los conjuntos de reglas de la organización declarados |

Un equipo bloqueado, o que no se pudo leer, tiene una línea en el plan. La
pertenencia declarada para él no se planifica y no tiene línea propia.

La fila de las definiciones de propiedades es la interesante, y es consecuencia
del endpoint, no una elección. La escritura de definiciones de propiedades de
GitHub sustituye la definición entera. Escribir una sin la definición vigente no
es un cambio a ciegas en un campo; es un cambio a ciegas en todos. Así que una
definición que no se pudo leer es una definición que no se puede escribir.

<a id="refusals-that-github-would-not-make"></a>
## Negativas que GitHub no pondría

Aquí se rechazan varias cosas que la API haría sin problema. Cada una es una
decisión tomada porque hacerla dejaría a todo el mundo sin posibilidad de
deshacerla, o porque el fichero pide dos cosas contradictorias:

| Se rechaza | Porque |
| --- | --- |
| Una pertenencia de equipo o un rol autoritativos que no nombren a nadie | Vacía el equipo o revoca el rol a todo el mundo. Es el aspecto que tiene una plantilla renderizada a medias. |
| Una pertenencia de equipo autoritativa que no nombre la cuenta con la que se autentica la ejecución | Puede ser el último cambio que esa cuenta sea capaz de hacer en el equipo. |
| Un rol autoritativo que se revocaría a esa cuenta | Puede ser el permiso necesario para volver a conceder el rol. Añade la cuenta a `users`. |
| Sacar a alguien de un equipo autoritativo, degradar ahí a un maintainer o revocar un rol autoritativo a una persona o a un equipo, cuando el token no expone ningún login | Octoform no puede saber si se estaría quitando a sí mismo. |
| Quitar o rebajar el acceso `admin` de un equipo, cuando la cuenta de la ejecución solo tiene `admin` a través de él | La cuenta no podría volver a ponerlo. |
| Borrar un equipo cuando la configuración declara un equipo que lo tiene como `parent` | GitHub borra los hijos con su padre, así que el fichero pide ambas cosas. |
| Un equipo cuyos padres vuelven a él mismo | Nada podría crearlo. |
| Un equipo secreto con padre o con hijos | GitHub no conserva esa forma. |
| Un nombre de rol que no coincide con ningún rol existente | No hay un endpoint que cree uno, así que es un nombre y no una definición. |
| Un conjunto de reglas de la organización que selecciona repositorios por nombre *y* por propiedad | Las condiciones de GitHub admiten una sola forma de selección de repositorios. |
| Una definición de propiedad que pertenece a una empresa | No le corresponde a la organización cambiarla. |
| Una regla `merge_queue` en un conjunto de reglas de la organización | No está entre las reglas que puede llevar un conjunto de reglas de organización. |

Cada una de ellas es una línea del plan con el motivo adjunto, no una excepción
lanzada a mitad de un apply.

> [!NOTE]
> **Esto cambió en 0.5.2**
>
> `0.5.1` ignoraba, sin ninguna línea en el plan, un equipo o rol autoritativo
> que no nombrara a nadie, y revocaba a la cuenta de la ejecución un rol que
> solo enumeraba equipos.

> [!WARNING]
> **Equipos hijos que el fichero no declara**
>
> GitHub borra todos los equipos hijos junto con su padre. El plan se niega
> cuando la configuración declara alguno de ellos y avisa con los nombres de
> los demás.

<a id="the-account-the-run-uses"></a>
## La cuenta que usa la ejecución

Varias negativas protegen a la cuenta que hay detrás del token para que no se
quede fuera:

| Caso | Cuando la cuenta se conoce | Cuando se desconoce |
| --- | --- | --- |
| Acceso `admin` directo a un repositorio | El de la propia cuenta no se quita ni se rebaja | No se quita ni se rebaja el de nadie |
| Se quita o rebaja un equipo con `admin` en un repositorio | Bloqueado cuando la cuenta solo tiene `admin` a través de ese equipo, o cuando no se puede leer | Bloqueado |
| Pertenencia de equipo autoritativa | Bloqueada salvo que una lista nombre la cuenta | No se quita a nadie ni se degrada a ningún maintainer |
| Su cambio de maintainer a miembro | Bloqueado, salvo que la cuenta sea propietaria de la organización | No se degrada a nadie |
| Rol autoritativo que enumera `users` | Bloqueado salvo que `users` nombre la cuenta, tenga o no el rol hoy | El rol no se revoca a ninguna persona ni a ningún equipo |
| Rol autoritativo que solo enumera `teams` | Bloqueado cuando la cuenta tiene hoy el rol directamente | El rol no se revoca a ninguna persona ni a ningún equipo |
| Un rol revocado a un equipo, o un equipo borrado | Bloqueado cuando la cuenta solo tiene el rol a través de ese equipo, salvo que sea propietaria de la organización | Bloqueado |
| `members remove` y `members convert` | Se rechazan para la cuenta | Se rechazan para todos los propietarios de la organización |

Los dos comandos de miembros rechazan además actuar sobre el único propietario de
la organización, los ejecute quien los ejecute.

Con una [GitHub App](../../getting-started/authentication.md#tokens-of-a-github-app)
la cuenta es un bot. No puede estar en un equipo ni tener un rol, así que las
negativas sobre equipos y roles no se aplican, y no protegen a ninguna persona.

El plan no avisa cuando la cuenta pierde un acceso directo inferior a `admin`.
Busca esa cuenta en el plan antes de confirmar.

<a id="where-the-risk-levels-come-from"></a>
## De dónde salen los niveles de riesgo

Del alcance, no del esfuerzo. Un ajuste es `sensitive` cuando decide algo sobre
repositorios que van más allá de los que nombra el plan:

- El permiso base y los interruptores de creación: todos los repositorios que
  posee la organización, incluidos los que ninguna política menciona.
- Un conjunto de reglas de la organización: todo lo que encaje en su condición.
- Un rol de la organización, concedido o revocado: toda la organización.
- El valor de una propiedad personalizada de repositorio, puesto o borrado: qué
  conjuntos de reglas de la organización alcanzan a ese repositorio.
- Un ajuste de seguridad que se desactiva.

Estos cambios son `destructive`:

- un equipo borrado, y sus hijos con él;
- una definición de propiedad borrada, y todos los valores que los repositorios
  tenían para ella;
- alguien a quien se saca de un equipo y, por tanto, de todos los repositorios a
  los que este llegaba;
- una persona o un equipo cuyo acceso a un repositorio se revoca con `none`;
- una etiqueta, milestone, entorno, grupo de runners o variable borrados;
- un repositorio privado que pasa a ser público, porque desde entonces su
  historial se puede leer;
- un entorno que deja de pedir aprobación o se abre a cualquier rama;
- un grupo de runners al que se le quita la restricción de workflows.

No todas las eliminaciones están en esa lista. Revocar un rol de la organización
y borrar un valor de propiedad son `sensitive`, así que lee ambos niveles cuando
busques lo que un plan quita.

<a id="related"></a>
## Relacionado

- [El bloque de organización](../../configuration/organization.md)
- [Equipos y pertenencia](../../configuration/teams.md)
- [Plan y apply](plan-and-apply.md)
- [ADR-008: derivar el orden de apply de los requisitos previos](../decisions/adr-008-order-from-prerequisites.md)
- [Incidentes y recuperación](../../security/incidents-and-recovery.md)
