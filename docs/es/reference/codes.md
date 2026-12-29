---
title: Códigos
description: Todos los códigos estables que Octoform pone en errores, advertencias, hallazgos y cambios bloqueados, con su significado.
---

La [salida JSON](../commands/execution-contract.md#json-output) lleva un código
junto a cada mensaje. El mensaje puede cambiar en cualquier versión. Un código
nunca se reutiliza con otro significado, así que es lo que debe comprobar un
script.

> [!NOTE]
> **Disponible desde 0.6.0**
>

<a id="errors-warnings-and-findings"></a>
## Errores, advertencias y hallazgos

Están en `error.code`, `warnings[].code` y el `code` de un hallazgo de auditoría.

<a id="usage"></a>
### Uso

| Código | Significado |
| --- | --- |
| `usage.unknown-command` | El comando o subcomando no existe, o sobra un argumento. |
| `usage.unknown-option` | La opción no existe. |
| `usage.unused-option` | El comando no usa la opción, sola o junto a las demás. |
| `usage.invalid-value` | No se acepta el valor dado a una opción. |
| `usage.missing-value` | Falta una opción, o el valor que necesita una opción. |

<a id="configuration"></a>
### Configuración

| Código | Significado |
| --- | --- |
| `config.not-found` | No se pudo leer del disco un fichero de configuración. |
| `config.invalid` | No se pudo entender la configuración. |
| `config.unknown-key` | La configuración tiene una clave que no está declarada. |
| `config.not-applicable` | Una declaración o un comando no se aplica al propietario. |
| `config.legacy-owner` | La configuración usa la forma de "owner" único. |
| `config.yaml-warning` | El analizador de YAML advierte sobre un fichero de configuración, que aun así se leyó. Desde `0.8.1`. |
| `config.unknown-selection` | Un selector nombra algo que la ejecución no tiene. |
| `config.not-editable` | La clave no se puede editar con un comando y hay que editarla a mano. Desde `0.9.0`. |
| `config.edit-ineffective` | La edición no significaría lo que dice una vez fusionados los ficheros de configuración. Desde `0.9.0`. |
| `config.changed` | Un fichero de configuración cambió mientras se ejecutaba el comando. Desde `0.9.0`. |
| `config.not-written` | No se pudo escribir el fichero de configuración. Desde `0.9.0`. |
| `config.not-synchronized` | GitHub se cambió, o se cambiaría, sin escribir la configuración. Desde `0.9.0`. |

<a id="credentials"></a>
### Credenciales

| Código | Significado |
| --- | --- |
| `auth.missing` | No se encontró ningún token. |
| `auth.rejected` | GitHub rechazó el token. |
| `auth.scope` | Al token le falta un ámbito requerido. |
| `auth.no-user` | No hay ningún usuario detrás del token. |

### GitHub

| Código | Significado |
| --- | --- |
| `github.error` | Falló una petición a GitHub, o no respondió lo que se necesitaba. |
| `github.rate-limit` | Se alcanzó, o está cerca, un límite de peticiones de GitHub. |
| `github.unavailable` | GitHub respondió con un error de servidor. |
| `github.not-found` | Lo pedido no existe en GitHub, o el token no puede verlo. |

<a id="saved-plan"></a>
### Plan guardado

| Código | Significado |
| --- | --- |
| `plan.unsupported-schema-version` | El plan guardado tiene una versión de esquema no admitida. |
| `plan.octoform-version-mismatch` | El plan guardado lo hizo otra versión de Octoform. |
| `plan.expired` | El plan guardado ha caducado. |
| `plan.actor-mismatch` | El plan guardado lo hizo otra cuenta. |
| `plan.owner-identity-mismatch` | Un propietario no es la cuenta contra la que se hizo el plan guardado. |
| `plan.config-digest-mismatch` | La configuración resuelta cambió desde que se guardó el plan. |
| `plan.source-digest-mismatch` | Un fichero de configuración cambió desde que se guardó el plan. |
| `plan.unreadable` | No se pudo leer el fichero del plan, o no es un plan guardado. |
| `plan.stale` | GitHub ya no coincide con lo que registró el plan guardado. |
| `plan.incomplete` | El plan guardado deja fuera lo que no se pudo leer. |
| `plan.not-saved` | No se escribió ningún fichero de plan. |
| `plan.unwritable` | La ruta dada no puede recibir un plan guardado, que va a un fichero normal. |

<a id="run"></a>
### Ejecución

| Código | Significado |
| --- | --- |
| `run.not-attempted` | No se ejecutó el propietario. |
| `run.declined` | Se rechazó la pregunta o no obtuvo respuesta. |
| `run.needs-permission` | Los cambios destructivos no se autorizaron con su opción. |
| `run.refused` | El comando se negó a hacer lo pedido, para proteger la cuenta. |
| `run.blocked` | Un cambio que necesita el comando no se puede hacer, o espera a uno pendiente. Desde `0.9.0`. |
| `run.state-conflict` | Lo que tiene GitHub no permite la operación tal como está. Desde `0.8.0`. |
| `run.unexpected` | Falló algo que Octoform no esperaba. |
| `run.unsupported-node` | Este Node.js es anterior al que requiere Octoform. |
| `run.stale-build` | La compilación es anterior al código del que se compiló. |
| `run.repository-excluded` | El repositorio pedido está excluido por la configuración. |
| `run.repository-archived` | El repositorio pedido está archivado. |
| `run.organization-left-out` | Una ejecución restringida deja fuera los cambios de la organización. |
| `run.no-property-values` | Ningún repositorio tiene un valor de la propiedad que guarda los tipos. |

<a id="audit-findings"></a>
### Hallazgos de auditoría

| Código | Significado |
| --- | --- |
| `audit.no-type` | Un repositorio no tiene tipo registrado. |
| `audit.no-description` | Un repositorio no tiene descripción. |
| `audit.no-topics` | Un repositorio no tiene temas. |
| `audit.too-many-topics` | Un repositorio tiene más temas que el límite. |

<a id="blocked-changes"></a>
## Cambios bloqueados

Un cambio bloqueado tiene `blocked`, el motivo en palabras, y `blockedCode`. Un
cambio que `apply` no intentó también tiene el código.

| Código | Significado |
| --- | --- |
| `read.forbidden` | GitHub no permitió que el token leyera lo que necesita el cambio. |
| `read.not-found` | GitHub respondió que lo que había que leer no existe o no es visible. |
| `read.rate-limited` | Un límite de peticiones de GitHub detuvo la lectura que necesita el cambio. |
| `read.failed` | La lectura falló: GitHub respondió con un error o no se pudo contactar. Desde `1.3.1`, también una petición que [no se envió](../configuration/index.md#names-and-paths). |
| `read.incomplete` | GitHub respondió sin algo que necesita el cambio y no informó de ningún error. |
| `unsupported.owner-kind` | Una cuenta personal no tiene lo que necesita el cambio. |
| `unsupported.plan` | El plan de la cuenta no lo ofrece en este repositorio. |
| `unsupported.visibility` | GitHub no lo ofrece con la visibilidad del repositorio. |
| `unsupported.setting` | Octoform no conoce el ajuste. |
| `unsupported.value` | El valor va más allá de lo que GitHub acepta aquí. |
| `unsupported.enforced` | Lo fija una organización o empresa, así que no se puede cambiar aquí. |
| `declaration.missing` | La configuración tiene que declarar otra cosa junto a ello. |
| `declaration.invalid` | Lo que declara la configuración se contradice o no se puede cumplir. |
| `guard.lockout` | Podría quitar acceso a la cuenta con la que se autentica la ejecución. |
| `guard.actor-unknown` | Se desconoce la cuenta con la que se autentica la ejecución. |
| `reference.not-found` | Un nombre declarado no coincide con nada que exista o se pueda ver. |
| `dependency.blocked` | Espera a un cambio que está bloqueado. |
| `dependency.failed` | No se aplicó un cambio del que depende. |
| `secret.unavailable` | La variable de entorno que contiene el valor no está definida o está vacía. Desde `0.7.0`. |
| `conflict.current-name` | El nombre actual no es uno desde el que renombre la configuración. |
| `conflict.state` | Lo que tiene GitHub hace imposible el cambio tal como está. |

Cuando algo no se pudo leer, el motivo termina con lo que respondió GitHub. A
menudo falta un permiso;
[credenciales y permisos](../security/credentials-and-permissions.md) enumera lo
que requiere cada parte de una política.

<a id="warnings-on-a-change"></a>
## Advertencias en un cambio

Un cambio con una advertencia se puede aplicar y tiene una consecuencia que
conviene saber antes. Tiene `warning` y `warningCode`.

| Código | Significado |
| --- | --- |
| `read.forbidden` | GitHub no permitió que el token comprobara a qué afecta el cambio. |
| `read.not-found` | Lo que había que comprobar no existe o no es visible. |
| `read.rate-limited` | Un límite de peticiones de GitHub detuvo la comprobación de a qué afecta el cambio. |
| `read.failed` | Falló la comprobación de a qué afecta el cambio. |
| `read.incomplete` | No se pudo comprobar del todo a qué afecta el cambio. |
| `pull-request-cap.disabled` | El límite de pull requests está desactivado, así que el número aún no limita nada. Desde `0.8.0`. |
| `copilot.runner-replaced` | La escritura sustituye un runner heredado, o descarta sus etiquetas o su grupo. Desde `0.8.0`. |
| `removal.contents` | Se borra o desvincula algo más junto con ello. |
| `rename.configuration` | La configuración nombra el nombre antiguo y hay que editarla. |
| `rename.preserved` | El cambio de nombre conserva aquello a lo que está vinculado el nombre antiguo. |
| `workflow.affected` | Los workflows del repositorio dejan de funcionar como lo hacían. |
| `change.irreversible` | Volver a cambiar la configuración no lo deshace. |
| `deploy-key.writes` | Una clave de despliegue que puede escribir tiene el acceso de un miembro administrador. Desde `0.7.0`. |
| `deploy-key.replaced` | Una clave de despliegue se quita y se vuelve a añadir para cambiarla. Desde `0.7.0`. |
| `pages.may-be-public` | Un sitio de un repositorio que no es público puede ser público. Desde `0.7.0`. |
| `pages.no-certificate` | No se puede exigir HTTPS hasta que el dominio tenga un certificado. Desde `0.7.0`. |
| `security-configuration.moves` | La vinculación toma repositorios de otra configuración. Desde `0.7.0`. |
| `ai-scan.credits` | El análisis con IA programado usa créditos de IA cada vez que se ejecuta. Desde `1.4.0`. |
| `webhook.plain-http` | Un webhook entrega sin cifrado. Desde `0.7.0`. |
| `webhook.unverified-tls` | Un webhook entrega sin verificar el certificado del receptor. Desde `0.7.0`. |
