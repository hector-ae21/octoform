---
title: Ajustes de seguridad
description: Configura las funciones de seguridad de un repositorio respetando las evidencias de capacidad de GitHub en Octoform 1.0.
---

Las funciones de seguridad abarcan varios endpoints de GitHub y varios niveles de disponibilidad.
Octoform lee cada ajuste pedido antes de planificar y bloquea la modificación cuando
GitHub no expone un estado actual fiable.

## `security`

**Forma:** objeto opcional de interruptores dentro de cualquier capa de la política.

```yaml
defaults:
  security:
    vulnerability_alerts: true
    automated_security_fixes: true
    private_vulnerability_reporting: true
```

| Campo | Operación al aplicar |
| --- | --- |
| `vulnerability_alerts` | Activar o desactivar las alertas de Dependabot |
| `automated_security_fixes` | Activar o desactivar las actualizaciones de seguridad de Dependabot |
| `private_vulnerability_reporting` | Activar o desactivar la notificación privada de vulnerabilidades |
| `secret_scanning` | Actualización del repositorio bajo `security_and_analysis` |
| `secret_scanning_push_protection` | Actualización del repositorio bajo `security_and_analysis` |
| `code_scanning_default_setup` | Actualizar la configuración predeterminada de CodeQL |
| `immutable_releases` | Activar o desactivar las versiones inmutables |

`0.7.0` añadió estos, todos bajo `security_and_analysis`:

| Campo | Qué activa |
| --- | --- |
| `code_security` | GitHub Code Security |
| `advanced_security` | GitHub Advanced Security, en las cuentas que lo tienen como un solo producto |
| `secret_scanning_non_provider_patterns` | Análisis de secretos para patrones que no pertenecen a ningún proveedor, como las claves privadas |
| `secret_scanning_ai_detection` | Detección de secretos genéricos con IA |
| `secret_scanning_delegated_alert_dismissal` | Descartar una alerta necesita aprobación |
| `secret_scanning_delegated_bypass` | Saltarse la protección de push necesita aprobación |

GitHub puede aceptar uno de estos cambios y dejar el ajuste como estaba, cuando el plan de la
cuenta no lo incluye. Octoform lee la respuesta y notifica el cambio como bloqueado.

`code_security` y `advanced_security` no se pueden declarar juntos: una cuenta tiene uno u
otro. En un repositorio que no es público, activar cualquiera de ellos puede usar licencias de pago. El plan lo marca
con el riesgo `cost`, y aplicarlo necesita la misma autorización que un cambio destructivo.

Cada campo tiene tres estados. Un booleano concreto lo gestiona; `null` cancela un
valor heredado; la omisión no aporta ninguna política en esa capa.

`immutable_releases` impide que una versión publicada y sus recursos se
cambien a posteriori. Es un ajuste gestionado corriente, y activarlo es
la dirección difícil de revertir en la práctica: las versiones publicadas mientras estaba
activado no se pueden editar después. Cuando la cuenta impone las versiones inmutables
en sus repositorios, un cambio en este ajuste se bloquea con ese motivo.

Para aplicar un mismo conjunto de ajustes a muchos repositorios, una organización puede usar además
[configuraciones de seguridad](organization-security.md#security-configurations). Un ajuste que
contiene una configuración impuesta no se puede cambiar en el repositorio.

Los secretos que usa Dependabot, y los repositorios privados que puede leer, están en
[acceso de Dependabot](dependabot.md).

<a id="capability-evidence"></a>
## Evidencias de capacidad

El acceso de un repositorio privado al análisis de secretos y a la configuración predeterminada de CodeQL depende
de la disponibilidad y los permisos de GitHub. GitHub puede omitir los campos no disponibles
en lugar de devolver `false`. Octoform trata la omisión como ilegible y
notifica un cambio bloqueado.

La configuración nunca nombra un plan comercial de GitHub. El tipo de propietario,
la visibilidad del repositorio, los permisos del token, los campos devueltos y las respuestas
de los endpoints aportan las evidencias que usa cada plan.

<a id="options-of-the-codeql-default-setup"></a>
## Opciones de la configuración predeterminada de CodeQL

```yaml
defaults:
  security:
    code_scanning_default_setup: true
    code_scanning:
      languages: [javascript-typescript, actions]
      query_suite: extended
      threat_model: remote
      runner: { type: labeled, label: code-scanning }
```

> [!NOTE]
> **Disponible desde 0.7.0**
>

| Campo | Valor | Significado |
| --- | --- | --- |
| `languages` | `actions`, `c-cpp`, `csharp`, `go`, `java-kotlin`, `javascript-typescript`, `python`, `ruby`, `swift` | Qué se analiza. La lista es completa |
| `query_suite` | `default`, `extended` | Cuántas consultas se ejecutan |
| `threat_model` | `remote`, `remote_and_local` | Si la entrada local, como ficheros y argumentos, tampoco es de fiar |
| `runner` | `type: standard`, o `type: labeled` con `label` | Dónde se ejecuta el análisis |

Las opciones necesitan que la configuración predeterminada esté activada, declarada o guardada. GitHub aplica el cambio en
segundo plano, así que un plan hecho justo después puede seguir mostrando los valores antiguos. Los lenguajes aparecen cuando
termina el primer análisis.

Analizar menos que antes es `sensitive`: menos lenguajes, la batería `default` o el modelo
`remote`.

<a id="who-approves-a-bypass-of-push-protection"></a>
## Quién aprueba saltarse la protección de push

```yaml
defaults:
  security:
    secret_scanning_delegated_bypass: true
    secret_scanning_bypass_reviewers:
      - { team: security }
      - { role: security_manager, mode: exempt }
```

> [!NOTE]
> **Disponible desde 0.7.0**
>

Cada entrada nombra un equipo por su slug o un rol de organización por su nombre. `mode` es `always` cuando
se omite, o `exempt`. Octoform envía el modo que escribes; la referencia de la API de GitHub no explica
en qué se diferencian.

La lista es completa: un revisor que no figure en ella se quita. Un nombre que no existe bloquea
el cambio. Una cuenta personal no tiene equipos ni roles, así que en ella la lista se bloquea.

<a id="dependabot-runner"></a>
## Runner de Dependabot

```yaml
defaults:
  security:
    dependabot_runner: { type: labeled, label: dependabot, group: builders }
```

> [!NOTE]
> **Disponible desde 1.4.0**
>

| Campo | Valor | Significado |
| --- | --- | --- |
| `type` | `standard`, `labeled` | Runners estándar de GitHub, o runners con una etiqueta |
| `label` | Texto | La etiqueta de los runners. La necesita `labeled` |
| `group` | Texto | Su grupo de runners. Solo con `labeled`. Si se omite, no hay grupo |

El bloque se sustituye entero entre capas. GitHub solo admite runners con etiqueta en repositorios privados e
internos con GitHub Actions activado. En los demás el cambio se bloquea, con
`unsupported.visibility` en un repositorio público y `unsupported.value` mientras Actions está desactivado.

<a id="ai-scans"></a>
## Análisis con IA

```yaml
defaults:
  security:
    ai_scan:
      pull_requests: true
      repository: true
      scheduled: true
```

> [!NOTE]
> **Disponible desde 1.4.0**
>

| Campo | Qué activa |
| --- | --- |
| `pull_requests` | El análisis con IA de las pull requests |
| `repository` | El análisis con IA del repositorio entero |
| `scheduled` | Un análisis con IA semanal de la rama por defecto. Necesita `repository` |

Cada campo se gestiona por separado, y solo se envía lo que difiere.

- Activar el análisis programado lleva el aviso `ai-scan.credits`: cada análisis usa créditos de IA.
- `scheduled: true` con `repository: false` se rechaza al cargar la configuración. Con
  `repository` omitido y desactivado en GitHub, el cambio se bloquea antes de aplicar nada.
- Donde GitHub responde 403 o 404, un análisis declarado `true` se bloquea con `unsupported.plan`, y
  uno declarado `false` se acepta tal cual. Un token sin el permiso recibe la misma respuesta.
- Cuando la organización no permite un cambio, este falla con el mensaje de GitHub.

Una organización establece qué pueden usar sus repositorios en la
[seguridad de la organización](organization-security.md#ai-scans).

<a id="codeql-setup-boundary"></a>
## Límite de la configuración de CodeQL

La configuración predeterminada de CodeQL es incompatible con un workflow de configuración avanzada
gestionado en el repositorio. Activar la configuración predeterminada puede desactivar la configuración avanzada. Deja
`code_scanning_default_setup` sin gestionar en los repositorios que tengan un workflow
`codeql.yml` salvo que la migración sea deliberada y se revise por
separado.

Desde `0.5.0` el plan lo dice él mismo. Octoform lee los ficheros de workflow del repositorio,
y una política que activaría la configuración predeterminada donde un workflow sube
resultados de análisis de código lleva un aviso:

```text
    security.code_scanning_default_setup: false -> true  [warning: .github/workflows/codeql.yml upload code scanning results, and GitHub refuses those uploads while the default setup is configured]
```

Es un aviso y no un bloqueo porque la migración es algo legítimo que
querer. Lo que hacía que mereciera notificarse es que GitHub rechaza la combinación
sin que ninguno de los dos lados notifique un fallo: las subidas simplemente dejan de llegar.

Los ficheros de workflow que no se han podido leer producen su propio aviso, que lo dice,
en lugar de una garantía de que no había nada que desactivar.

<a id="plan-and-apply-behavior"></a>
## Comportamiento de plan y apply

- Una desviación legible se convierte en un cambio ejecutable.
- Un estado no disponible o ilegible se convierte en un cambio bloqueado con su motivo.
- Desactivar un ajuste es `sensitive`, y activarlo es `normal`.
- Los campos de seguridad que van en la actualización del repositorio se pueden agrupar con los ajustes de funciones, fusión y
  repositorio.
- Los endpoints de seguridad específicos se intentan por separado, así que un fallo
  no anula grupos de endpoints sin relación.

<a id="recovery"></a>
## Recuperación

Declara y aplica el valor booleano anterior. Si un cambio de plan o de permisos de GitHub
hace ilegible el estado actual, Octoform no puede hacer la reversión con
seguridad; restaura el acceso o cambia el ajuste directamente en GitHub y después ejecuta un
plan nuevo. Quitar el campo solo detiene la gestión futura.

Consulta [seguridad y confianza](../security/index.md) para la elección de credenciales, el ciclo de
vida de los tokens, la exposición en la salida y la respuesta a incidentes.
