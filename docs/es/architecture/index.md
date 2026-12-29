---
title: Arquitectura
description: Recorre los requisitos, la estructura del software, el comportamiento, el estado, la confianza y las vistas de entrega de Octoform 1.0.
nav: Introducción a la arquitectura
---

Estas vistas explican cómo Octoform `1.x` convierte un YAML revisado en
operaciones de GitHub observables, planificadas y confirmadas de forma explícita.
Describen el sistema publicado, en la versión `1.0.1`, que gobierna una cuenta
además de sus repositorios. También gestiona los ajustes de GitHub Actions, los
entornos, los secretos y los webhooks.

Todos los diagramas se generan en local a partir de fuentes PlantUML
versionadas. El sitio público sirve ficheros SVG estáticos y no envía ni el
contenido de la documentación ni código fuente a ningún servicio externo de
diagramas.

<a id="where-to-start"></a>
## Por dónde empezar

| Si quieres | Lee |
| --- | --- |
| Decidir si Octoform te sirve | [Visión](requirements/vision.md) y después [riesgos y límites](verification/risks-and-limits.md) |
| Saber exactamente qué promete un comando | [Especificaciones de casos de uso](requirements/use-cases/index.md) |
| Revisar su seguridad | [Confianza y flujo de datos](trust/trust-and-data-flow.md), [vista de despliegue](software/deployment-view.md) y los [requisitos de seguridad](requirements/supplementary-specification.md#security) |
| Cambiar o integrar el código | [Componentes en ejecución](software/runtime-components.md), [realizaciones de casos de uso](software/use-case-realizations.md) y las [decisiones](decisions/index.md) |
| Comprobar una afirmación | [Matriz de trazabilidad](verification/traceability-matrix.md) |

<a id="requirements-views"></a>
## Vistas de requisitos

| Artefacto | Propósito |
| --- | --- |
| [Resumen de requisitos](requirements/index.md) | Enumera las páginas de requisitos, qué responde cada una y en qué orden leerlas. |
| [Visión](requirements/vision.md) | Expone el problema, el público, las funciones, lo que queda fuera y las restricciones. |
| [Partes interesadas](requirements/stakeholders.md) | Relaciona a las personas con interés en el resultado con el requisito que les responde. |
| [Glosario](requirements/glossary.md) | Define cada término una sola vez. |
| [Actores y casos de uso](requirements/actors-and-use-cases.md) | Define cada rol humano, de automatización, de aplicación y de sistema externo, y los objetivos individuales que persigue. |
| [Contexto del operador](requirements/operator-context.md) | Sitúa todos los casos de uso en un único modelo de estados: qué tiene el operador y qué caso de uso lo mueve. |
| [Especificaciones de casos de uso](requirements/use-cases/index.md) | Especifica cada caso de uso como una conversación, con precondiciones y los estados en los que puede terminar. |
| [Especificación complementaria](requirements/supplementary-specification.md) | Enumera las reglas de negocio y los requisitos de calidad, cada uno con su evidencia. |
| [Contexto del sistema](requirements/system-context.md) | Muestra cómo entran esos actores por la CLI o la API ESM y cómo llega Octoform a GitHub. |

<a id="software-structure"></a>
## Estructura del software

| Artefacto | Propósito |
| --- | --- |
| [Vista de contenedores](software/container-view.md) | Sitúa el proceso Node.js, las entradas locales, la frontera de las credenciales, el transporte, la salida y el estado de GitHub. |
| [Componentes en ejecución](software/runtime-components.md) | Explica las responsabilidades y las dependencias dentro del proceso. |
| [Modelo de dominio](software/domain-model.md) | Define los conceptos declarados, observados, de capacidad, planificados y aplicados. |
| [Vista de despliegue](software/deployment-view.md) | Sitúa el proceso, los ficheros, las credenciales y las conexiones en máquinas y servicios. |
| [Realizaciones de casos de uso](software/use-case-realizations.md) | Muestra qué módulos llevan a cabo los casos de uso que dan forma a la arquitectura. |
| [Decisiones de arquitectura](decisions/index.md) | Registra qué se decidió, qué se deriva de ello y la evidencia. |

<a id="behavior-and-state"></a>
## Comportamiento y estado

| Artefacto | Propósito |
| --- | --- |
| [Carga de la configuración](behavior/configuration-loading.md) | Sigue las importaciones recursivas, las rutas relativas, la composición y la validación. |
| [Resolución de políticas](behavior/policy-resolution.md) | Resuelve los valores por defecto, la política de tipo, las sobrescrituras por nombre, `null` y los límites de la gestión. |
| [Selección de repositorios](behavior/repository-selection.md) | Explica el descubrimiento según el propietario, las exclusiones, los filtros, el tratamiento de los archivados y el alcance de la observación. |
| [Plan y apply](behavior/plan-and-apply.md) | Ordena en secuencia las lecturas, la planificación, la confirmación, las mutaciones agrupadas y los resultados. |
| [Reconciliación del propietario](behavior/owner-reconciliation.md) | Reconcilia la propia cuenta y deriva el orden de aplicación de un grafo de dependencias y no del orden en que está escrito. |
| [Modelos de estados](behavior/state-models.md) | Sigue la configuración, los cambios individuales y la pertenencia a una organización a lo largo de su ciclo de vida completo. |

<a id="trust-and-delivery"></a>
## Confianza y entrega

| Artefacto | Propósito |
| --- | --- |
| [Confianza y flujo de datos](trust/trust-and-data-flow.md) | Identifica las fronteras de credenciales, configuración, red, GitHub y registros. |
| [Patrones de automatización](delivery/automation-patterns.md) | Separa la planificación en pull requests, la auditoría programada y el apply protegido. |
| [Pipelines de publicación](delivery/release-pipelines.md) | Sigue una publicación de la aplicación y consulta cómo se publica la documentación. |

<a id="verification"></a>
## Verificación

| Artefacto | Propósito |
| --- | --- |
| [Matriz de trazabilidad](verification/traceability-matrix.md) | Conecta cada caso de uso y requisito con su código y sus pruebas, y muestra los huecos. |
| [Riesgos y límites](verification/risks-and-limits.md) | Enumera lo que puede salir mal o quedarse corto y qué lo mitiga. |

<a id="cross-cutting-safety-properties"></a>
## Propiedades de seguridad transversales

1. Lo que se omite queda sin gestionar, no desactivado ni borrado.
2. El estado que no se puede leer sigue distinguiéndose de un valor ausente, sea
   cual sea el transporte que no pudo leerlo.
3. La capacidad se deduce de la evidencia de GitHub, no de nombres de planes
   escritos en el código.
4. `apply` envía los cambios que ha mostrado en esa ejecución. `apply --plan`
   envía los cambios registrados en el fichero, o ninguno.
5. Los cambios bloqueados siguen pudiendo informarse y nunca llegan al
   aplicador.
6. Los grupos de endpoints pueden fallar de forma independiente; los grupos que
   han tenido éxito no se revierten automáticamente.
7. Los conjuntos de reglas, entornos, ramas, ficheros, equipos, definiciones de
   propiedades, etiquetas y milestones no declarados no se borran. El borrado se
   declara. GitHub hace una excepción: borrar un equipo borra sus equipos hijos,
   y el plan no nombra los que la configuración no declara por debajo de él.
8. Un cambio cuyo requisito previo ha fallado se bloquea, no se intenta.
9. Algunas eliminaciones se rechazan porque podrían dejar a todo el mundo sin
   posibilidad de deshacerlas: el único propietario de la organización y varios
   tipos de acceso de la cuenta con la que se autentica la ejecución.
   [La cuenta que usa la ejecución](behavior/owner-reconciliation.md#the-account-the-run-uses)
   enumera qué está protegido y qué no.
10. Cada cambio aceptado termina con un único resultado: aplicado, fallido o
    bloqueado.

La [especificación complementaria](requirements/supplementary-specification.md)
expresa estas propiedades como requisitos, con su evidencia.

La [línea base de comportamiento auditado](../reference/v0.3.1-baseline.md)
registra la evidencia del paquete publicado y de la API de una versión anterior.
