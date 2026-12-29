---
title: Solución de problemas
description: Diagnostica fallos de configuración, autenticación, capacidad, planificación y apply en Octoform 1.0.
nav: Resolución de problemas
---

Empieza por el código de salida y después conserva el diagnóstico completo y el
cambio afectado. Oculta los tokens y los nombres de repositorios privados antes de
compartirlo.

<a id="fast-diagnosis"></a>
## Diagnóstico rápido

| Síntoma | Causa probable | Siguiente paso |
| --- | --- | --- |
| Código de salida `2` con el uso | Comando u opción desconocidos, o falta el valor de una opción | Corrige la línea de comandos |
| Código de salida `2` con un mensaje sobre la configuración | Configuración no válida, importación ilegible o YAML no válido | Ejecuta [`config validate`](../commands/config.md#config-validate); nombra el fichero y la ruta |
| Código de salida `2` que nombra `--repo` o `--type` | Ninguna cuenta seleccionada tiene ese repositorio, o la configuración nunca menciona ese tipo | Corrige el selector |
| Código de salida `3` antes de la salida de repositorios | Falta el token, se rechazó o le falta un ámbito | Comprueba el token y su acceso |
| Código de salida `4` y `apply --yes` no ha aplicado nada | El plan tiene un cambio destructivo | Revísalo y después añade [`--allow-destructive`](../commands/apply.md#destructive-changes) |
| Un `classify --apply` o `properties sync` programado sale con `1` | Pregunta antes y nadie respondió | Añade `--yes` |
| `members remove` rechaza a un propietario con el token de una GitHub App | Una App no elimina ni convierte propietarios | Usa el token de una persona |
| Cambios nuevos de organización tras actualizar a `0.5.1` | `0.5.0` ignoraba el bloque `organization` | Revísalos: son lo que el fichero lleva pidiendo |
| Concesiones o valores de propiedad nuevos tras actualizar a `0.5.1` | `0.5.0` descartaba las entradas heredadas cuando una capa más concreta declaraba las suyas | Revísalos; anula con `null` el que nunca se haya querido |
| Faltan cambios de organización en un plan | La ejecución se restringió con `--repo` o `--type` | Planifica sin ninguna de las dos opciones |
| Una configuración que se cargaba en `0.5.0` declara un nombre dos veces | Dos claves de un mapa difieren solo en mayúsculas y minúsculas | Conserva una de ellas |
| Se rechaza un plan guardado | La configuración, la versión, la cuenta o GitHub han cambiado desde que se guardó | Lee el motivo y después [vuelve a planificar](../commands/apply.md#applying-a-saved-plan) |
| `plan --out` no guarda nada | No se pudo planificar una cuenta, o GitHub no dice como qué cuenta actúa el token | Arregla la cuenta o el token informados y vuelve a guardar |
| Mensaje de ámbito clásico que falta | A la PAT clásica le falta `repo` o `admin:org` | Renueva solo el ámbito nombrado |
| Valor actual bloqueado | GitHub no expuso suficiente estado | Comprueba la disponibilidad de la función y el permiso de lectura |
| Conjunto de reglas bloqueado en un repositorio privado | El sondeo de capacidad del repositorio o del token no fue concluyente o se denegó | Confirma el acceso de administración y la capacidad del plan del repositorio |
| Falla la creación de un fichero | El fichero apareció después de planificar o la ruta de origen es incorrecta | Vuelve a planificar; verifica `files[].from` respecto al YAML que lo declara |
| Advertencia de cambio de nombre de rama | Un workflow nombra explícitamente la rama antigua | Actualiza el disparador del workflow antes de aplicar el cambio de nombre |
| Apply sale con `5` tras algunos éxitos | Falló un grupo de endpoints independiente | Ejecuta un plan nuevo y reconcilia el estado restante |
| Apply sale con `4` y nombra un repositorio | No se pudo leer el repositorio, así que no se planificó nada para él | Comprueba el acceso del token a él y vuelve a ejecutar |
| Falta un repositorio en el plan | Está archivado o excluido | Búscalo en la línea de omitidos; declara `repo.archived: false` para desarchivarlo |
| Un equipo o rol autoritativo está bloqueado y su nuevo valor es `nobody` | Sus listas no nombran a nadie | Nombra a quien deba quedarse o quita `authoritative`; consulta [las dos protecciones](../configuration/teams.md#authoritative-and-its-two-guards) |
| Un rol autoritativo está bloqueado porque se revocaría a la cuenta que usa la ejecución | Sus listas dejan fuera esa cuenta | Añade la cuenta a `users`; consulta [las protecciones de los roles](../configuration/roles.md#authoritative-and-its-two-guards) |
| Un plan sale con `4` tras actualizar a `0.5.2` | `0.5.1` ignoraba una lista autoritativa que no nombraba a nadie y no protegía un rol que solo enumeraba equipos | Arregla el equipo o rol bloqueado como arriba |
| Un conjunto de reglas, una rama protegida o una definición de propiedad se planifican de nuevo en cada ejecución | `0.5.1` tomaba por diferencia algunos valores escritos con su valor por defecto | [Actualiza a `0.5.2`](../releases/updating-0.x.md#updating-to-052) |
| La protección de una rama y su conjunto de reglas, ambos bloqueados | Una política gobierna la rama por los dos mecanismos | Borra uno de ellos; consulta [la protección clásica de ramas](../configuration/branch-protection.md#one-branch-one-mechanism) |
| Un equipo que ya tienes aparece como creación | El slug del fichero no es el slug que usa GitHub | Añade el slug actual a [`rename_from`](../configuration/teams.md#rename_from), no un segundo equipo |
| Todas las definiciones de propiedades bloqueadas a la vez | No se pudieron leer las definiciones, y el endpoint de escritura sustituye | Concede la lectura de propiedades personalizadas de la organización; el bloqueo es por cuenta, no por propiedad |
| Se rechaza el nombre de un rol | GitHub no tiene un endpoint que cree un rol de organización | Crea el rol en GitHub y después asígnalo |
| Un equipo hijo bloqueado tras fallar su padre | Falló el requisito previo, así que el dependiente nunca se intentó | Arregla el fallo del padre y vuelve a ejecutar |
| Una concesión de `access` se sigue planificando | No se ha respondido a la invitación | No debería; si ocurre, comprueba que la invitación sea visible para el token |

<a id="configuration-cannot-be-loaded"></a>
## No se puede cargar la configuración

Comprueba, en este orden:

1. `--config` apunta a un mapa YAML que se puede leer.
2. La cadena de importaciones resuelta declara `owner`, o `version: 1` y `owners`,
   pero no ambos.
3. Las rutas de importación son relativas al fichero que las declara.
4. Las importaciones no contienen ningún ciclo.
5. Cada `repos.<name>.type` existe en `types` cuando se declaran tipos.
6. Cada `files[].from` existe respecto al fichero que lo declara y dentro de su
   directorio.
7. No hay dos claves de `owners`, `repos`, `access.users`, `access.teams` u
   `organization.teams` que difieran solo en mayúsculas y minúsculas.

<a id="a-change-is-blocked"></a>
## Un cambio está bloqueado

Un bloqueo es un resultado de seguridad esperado, no una excepción interna.
Octoform distingue el estado no admitido, prohibido e ilegible cuando la respuesta
de GitHub aporta evidencia suficiente. No conviertas un valor ilegible en un
`false` supuesto.

<a id="fine-grained-token-appears-to-have-no-scopes"></a>
## Un token de grano fino parece no tener ámbitos

Los tokens de grano fino no exponen la cabecera clásica `x-oauth-scopes`. Por eso
Octoform deja que decida el endpoint. Un `403` posterior se debe resolver
concediendo el permiso de repositorio más pequeño que requiera esa capacidad
concreta, no sustituyendo el token por una PAT clásica sin restricciones.

<a id="apply-was-declined"></a>
## Se rechazó el apply

Rechazar la confirmación sale con `1` y no hace ninguna mutación, y lo mismo
ocurre con una pregunta cuya entrada termina sin respuesta, como en un job que no
tiene terminal. El código de salida `1` nunca significa que algo haya fallado: un
fallo sale con `5`.

<a id="something-was-refused-rather-than-blocked"></a>
## Algo se rechazó en lugar de bloquearse

Varias negativas son decisiones de Octoform y no de GitHub, y salen con `4` y el
motivo. GitHub haría todas ellas:

- Eliminar o convertir al **único propietario que queda** de una organización.
- Eliminar o convertir **la cuenta con la que se autentica la ejecución**.
- Quitar o rebajar el acceso `admin` de esa cuenta a un repositorio.
- Una pertenencia de equipo o un rol `authoritative` que no nombre a nadie.
- Una pertenencia de equipo `authoritative`, o un rol `authoritative` con
  `users`, que no nombre la cuenta autenticada.
- Un rol `authoritative` con solo `teams`, cuando la cuenta autenticada está entre
  los usuarios que lo tienen hoy.
- Quitar a una persona o un equipo de una lista autoritativa, el acceso `admin` de
  cualquiera o a cualquier propietario, cuando el token no dice a qué cuenta
  pertenece.
- Borrar un equipo cuyos hijos declara la configuración que deben existir.

Cada una trata de no dejar a todo el mundo sin posibilidad de deshacer el cambio.
Si de verdad quieres hacer alguna, hazla en GitHub con otra cuenta, no sorteando
la protección.

<a id="a-change-reached-repositories-the-file-does-not-name"></a>
## Un cambio llegó a repositorios que el fichero no nombra

Eso es lo que hace un ajuste a nivel de organización, y el plan lo informó como
`sensitive` por ese motivo. Tres ajustes tienen ese alcance: el permiso base, un
conjunto de reglas de la organización y un rol de la organización.

Para un conjunto de reglas, define `enforcement: evaluate` y vuelve a ejecutar:
deja de bloquear de inmediato e informa de lo que habría bloqueado. Consulta
[cómo recuperarse de un cambio a nivel de propietario](../security/incidents-and-recovery.md#recovering-from-an-owner-level-change).

<a id="report-a-reproducible-problem"></a>
## Informar de un problema reproducible

Incluye las versiones exactas de Octoform y de Node, el comando, el código de
salida, un fragmento saneado de la configuración, una reproducción pública o
ficticia y el diagnóstico completo censurado. Usa el informe privado de
vulnerabilidades para cualquier sospecha de problema de seguridad o de exposición
de credenciales.
