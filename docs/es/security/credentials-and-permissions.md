---
title: Credenciales y permisos
description: Elige una credencial para Octoform y concede solo los permisos de GitHub que requiere la política activa.
---

La credencial determina la autoridad máxima de la que dispone Octoform. Los roles
del propietario, el acceso a los repositorios y la disponibilidad de funciones
pueden reducirla aún más.

<a id="where-the-token-comes-from"></a>
## De dónde sale el token

Octoform busca exactamente en tres sitios, en este orden, y en ningún otro:

1. un token que pase un llamante programático, directamente o a través de una
   función proveedora de tokens;
2. `GITHUB_TOKEN`;
3. `GH_TOKEN`.

El modelo de configuración no tiene ningún campo de credenciales, y un secreto
nunca se acepta como opción de la línea de comandos: los argumentos de un proceso
son legibles por otros procesos de la misma máquina.

Un valor con forma de token emitido por GitHub (`ghp_`, `gho_`, `ghu_`, `ghs_`,
`ghr_` o `github_pat_`) escrito en un fichero de configuración se rechaza al cargar
el fichero, antes de que nada llegue a GitHub. El error nombra la ruta YAML y nunca
repite el valor, así que se puede pegar sin riesgo en un informe de fallo. También
se comprueban las claves de los mapas, de modo que un token pegado donde va un
login o el nombre de un repositorio se detecta y se notifica contra su elemento
padre.

Los secretos que una política establece en GitHub tampoco están en la
configuración. Esta nombra la variable que contiene cada uno; consulta
[cómo se protege un valor](../configuration/secrets.md#how-a-value-is-protected).

Los tokens se mantienen en memoria durante la vida del proceso. Nada escribe
ninguno en un plan, un log o un artefacto.

<a id="interactive-operation"></a>
## Uso interactivo

Un token de acceso personal de grano fino es preferible a un PAT clásico.
Selecciona solo los repositorios que se evalúan y empieza con permisos de lectura.
Añade un permiso de escritura solo cuando la política revisada contenga esa
capacidad.

La comprobación previa de la CLI revisa los scopes clásicos que necesita realmente
el comando que se le ha dado:

| Comando | Scopes clásicos |
| --- | --- |
| `init`, `audit`, `plan`, `apply`, `classify` | `repo` |
| `classify --apply`, `properties sync` | `repo`, `admin:org` |
| `inspect members` | `read:org` |
| `inspect apps`, `members`, `ops members` | `admin:org` |
| `ops` sobre un repositorio | `repo` |
| `ops runners`, `ops interactions` sobre una organización | `admin:org` |
| `ops webhooks` sobre una organización | `admin:org_hook` |

Esos scopes gruesos no describen los permisos mínimos de grano fino. Aplicar un
[bloque `organization`](../configuration/organization.md) requiere además
`admin:org`, que la comprobación previa no verifica: es GitHub quien rechaza cada
escritura.

<a id="automated-operation"></a>
## Uso automatizado

Usa un token de instalación de una [GitHub App](../automation/github-app.md). Dura
una hora, su acceso se limita a la instalación y no pertenece a una persona. Pide
permisos de lectura en los trabajos que solo planifican o auditan, y de escritura
solo en el trabajo protegido que aplica.

Un token sin usuario funciona en todos los comandos. Se ejecuta como la cuenta bot
de su App, y sus
[diferencias](../getting-started/authentication.md#tokens-of-a-github-app) importan
sobre todo en los cambios de equipos y miembros.

Nunca aceptes una credencial que venga de la carga de una pull request o de un
fichero de configuración.

<a id="permission-families"></a>
## Familias de permisos

GitHub evalúa familias de permisos distintas. Para un token de grano fino o una
GitHub App, estas son las que Octoform puede necesitar:

| Permiso de repositorio | Qué lo requiere |
| --- | --- |
| Metadata (lectura) | Todos los comandos: el repositorio, sus colaboradores y sus valores de propiedades |
| Administration | Ajustes, seguridad, conjuntos de reglas, protección de ramas, entornos, colaboradores, acceso de equipos, autolinks, claves de despliegue y la mayoría de los ajustes de Actions |
| Contents | Leer ramas y ficheros, crearlos y renombrar la rama por defecto |
| Workflows (escritura) | Crear una rama o un fichero que contenga ficheros de workflow |
| Issues o Pull requests | Etiquetas e hitos. Basta con cualquiera de los dos |
| Actions | Leer entornos y el tamaño de la caché; el sujeto de OpenID Connect |
| Variables | Variables de un repositorio |
| Secrets | Secretos de Actions de un repositorio |
| Dependabot secrets | Secretos de Dependabot de un repositorio |
| Code scanning alerts (lectura) | Leer los análisis con IA de un repositorio. Cambiarlos requiere Administration |
| Environments | Variables y secretos de un entorno |
| Webhooks | Webhooks de un repositorio |
| Pages | El sitio de GitHub Pages. Escribir requiere además Administration |
| Custom properties | Escribir valores de propiedades |

| Permiso de organización | Qué lo requiere |
| --- | --- |
| Administration | El perfil, las políticas de miembros, los ajustes de Actions, el acceso de Dependabot, los análisis con IA y los conjuntos de reglas. Los conjuntos de reglas exigen escritura incluso para leerlos |
| Members | Equipos, sus miembros, asignación de roles, revisores de equipo y los comandos `members` |
| Custom organization roles (lectura) | Asignación de roles |
| Custom properties | Las definiciones de propiedades requieren acceso de administración |
| Self-hosted runners | Grupos de runners |
| Variables | Variables de la organización |
| Secrets | Secretos de Actions de la organización |
| Dependabot secrets | Secretos de Dependabot de la organización |
| Webhooks | Webhooks de la organización |

GitHub puede pedir además el permiso de cuenta *Private repository invitations*
(lectura) para enumerar las invitaciones pendientes.

Concede solo los que necesite la política activa. Una auditoría de solo lectura no
debe recibir permisos de escritura porque una política futura pudiera necesitarlos.

Una configuración sin [bloque `organization`](../configuration/organization.md) y
sin `access.teams` casi no necesita ningún permiso de organización. Los actores de
bypass y los revisores de entornos que son equipos siguen requiriendo Members
(lectura).

<a id="the-generated-permission-model"></a>
### El modelo de permisos generado

`permissions.json` se adjunta a cada
[Release de la aplicación](https://github.com/hector-ae21/octoform/releases/tag/v1.6.1)
e indica, por ruta y por capacidad, qué scope clásico o perfil de grano fino
necesita, y si la ruta es una lectura o una escritura. No forma parte del paquete
npm.

Se genera a partir del mismo registro contra el que se prueba el comportamiento, así
que es la referencia autorizada en lugar de esta página: duplicarlo en prosa solo
crearía un sitio donde ambos pudieran discrepar. Léelo antes de decidir qué debe
permitirse hacer a un token.

El registro también recoge lo que Octoform **nunca** hará y por qué. Hay dos grupos:
operaciones irreversibles de una forma que ningún plan puede describir (borrar un
repositorio o una organización, o transferir cualquiera de ellos) y operaciones que
quedan fuera del alcance de un token de acceso personal.

<a id="personal-access-token-request-review"></a>
### Revisión de solicitudes de tokens de acceso personal

Una organización puede aprobar, denegar y revocar los tokens de grano fino de sus
miembros. Octoform no lo hace. Cada revisión es una decisión sobre una credencial,
no un estado que un fichero pueda declarar. Además, GitHub solo acepta esas
peticiones desde una GitHub App.

<a id="token-lifecycle"></a>
## Ciclo de vida del token

1. Emite el token más restringido para el propietario y los repositorios
   seleccionados.
2. Inyéctalo a través del entorno del proceso justo antes de la ejecución.
3. Desactiva el rastreo del shell y asegúrate de que el enmascarado de CI está
   activo.
4. Ejecuta `audit` o `plan` antes de conceder acceso de escritura.
5. Elimina el valor del entorno después de una ejecución interactiva.
6. Deja que los tokens de instalación de corta duración caduquen; rota los de larga
   duración según un calendario documentado.
7. Revócalo de inmediato si un valor llega a un log, un artefacto, el historial
   del shell, una issue o un fichero incluido en un commit.

Continúa con [Automatización segura](secure-automation.md) antes de exponer a un
workflow una credencial con permisos de escritura.
