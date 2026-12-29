---
title: Automatización segura
description: Separa la planificación no confiable de la modificación autorizada con Octoform en workflows de CI/CD.
---

Un workflow seguro trata la planificación y la modificación como fronteras de
autorización separadas. Las pull requests pueden validar la configuración y generar
evidencia de solo lectura; un trabajo protegido decide si se pueden usar
credenciales de escritura.

<a id="required-controls"></a>
## Controles obligatorios

Un workflow de apply debe tener:

- ningún acceso desde pull requests a las credenciales de escritura;
- dependencias revisadas y fijadas;
- lanzamiento manual u otro evento de autorización explícito;
- un entorno protegido con revisores obligatorios;
- selección exacta de repositorios y tipos;
- concurrencia que impida trabajos de apply solapados;
- conservación mínima de logs y artefactos;
- un plan de solo lectura nuevo tras cualquier fallo.

Consulta la [automatización de CI/CD](../automation/index.md) para ver los
ejemplos admitidos y cómo un trabajo entrega a otro un plan revisado.

<a id="threats-and-mitigations"></a>
## Amenazas y mitigaciones

| Amenaza | Mitigación principal |
| --- | --- |
| Cambio de política malicioso | Rama protegida, CODEOWNERS y diff revisado |
| Una pull request extrae un token | Ni secretos de apply ni permisos de escritura en los workflows de pull request |
| El token ve demasiados repositorios | Selección de repositorios de grano fino; en trabajos de solo lectura, el alcance de la instalación de una GitHub App |
| Un estado ilegible provoca una sobrescritura | Bloqueo en la planificación; nunca deducir que un valor está ausente |
| Carreras entre applies concurrentes | Grupo de concurrencia por propietario y repositorio |
| El plan queda obsoleto | `apply --plan` lo rechaza; volver a planificar tras un rechazo o un fallo |
| Los logs públicos revelan el inventario privado | Workflows privados, artefactos privados e informes de soporte saneados |
| La ruta de un ajuste predefinido o de una semilla lee un fichero privado del trabajo | Solo se importan YAML y JSON, y un fichero semilla tiene que estar dentro de la carpeta de su configuración |
| Dependencia comprometida | Parche exacto de Octoform, ficheros de bloqueo, procedencia y revisión de dependencias |

<a id="plan-freshness"></a>
## Vigencia del plan

Hay dos formas de asegurarse de que lo que se ejecuta es lo que se revisó:

- **Aplicar un plan guardado.** `plan --out` escribe el plan, una persona lo revisa
  y [`apply --plan`](../commands/apply.md#applying-a-saved-plan) aplica exactamente
  eso. Rechaza el fichero cuando la configuración, la cuenta, la versión de
  Octoform o el estado en GitHub ya no son los que se revisaron.
- **Revisar la propia ejecución.** Sin `--plan`, `apply` vuelve a planificar y
  muestra el resultado antes de preguntar. Revisa el plan que muestra esa
  ejecución autorizada.

Pasa `--config` junto a `--plan`, para que el fichero no pueda elegir otra
configuración.

Un plan guardado no está firmado. Detecta un mundo que ha cambiado, no a alguien que
pueda reescribir el fichero, así que protege por igual el artefacto, la revisión de
la configuración y el entorno de apply.

Usa [Incidentes y recuperación](incidents-and-recovery.md) cuando un workflow falle
después de que una o más modificaciones hayan tenido éxito.
