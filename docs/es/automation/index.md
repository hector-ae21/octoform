---
title: Automatización de CI/CD
description: Elige el workflow de GitHub Actions para cada tarea - validar una política, informar de la desviación o aplicar un plan aprobado.
nav: Introducción a la automatización
---

Cada tarea necesita un nivel de confianza distinto. Mantenlas en workflows
separados, para que un trabajo nunca tenga más acceso del que necesita su propia
tarea.

| Tarea | Workflow | Credencial | Escribe en GitHub |
| --- | --- | --- | --- |
| Ver el plan de un cambio de política en su pull request | [Octoform Action](octoform-action.md) | GitHub App, solo lectura | Solo el comentario |
| Comprobar un cambio de política en una pull request | [Validar una política](validate-policy.md) | Ninguna | No |
| Saber cuándo GitHub y la política difieren | [Informar de la desviación](drift-report.md) | GitHub App, solo lectura | Solo la issue de desviación |
| Cambiar GitHub después de que alguien lo apruebe | [Aplicar un plan aprobado](reviewed-apply.md) | GitHub App, lectura para planificar y escritura para aplicar | Sí |

Empieza por comprobar los cambios de política e informar de la desviación. Añade
el plan aprobado cuando la política se haya revisado y el informe de desviación
muestre solo lo que esperas.

Los que necesitan credencial usan la misma GitHub App.
[Configúrala](github-app.md) primero.

<a id="rules-the-workflows-follow"></a>
## Reglas que siguen los workflows

- Las actions se fijan a un commit, y Octoform, a una versión exacta.
- `permissions` empieza en `contents: read` y crece solo donde un trabajo lo
  necesita.
- Las pull requests nunca reciben una credencial de la App, salvo para mostrar un
  plan: entonces solo lee, y las pull requests desde forks no la reciben.
- Solo escribe una ejecución de workflow cada vez.
- El texto que llega desde fuera del workflow llega a un script a través de una
  variable de entorno, nunca dentro del propio script.

La página de [patrones de automatización](../architecture/delivery/automation-patterns.md)
explica el razonamiento de esta separación.

<a id="run-the-container-image-in-a-step"></a>
## Ejecuta la imagen de contenedor en un paso

*Disponible desde 1.5.0.* En GitHub Actions, ejecuta la imagen desde un paso, después
de hacer checkout del repositorio:

```yaml
- name: Plan
  env:
    GITHUB_TOKEN: ${{ secrets.OCTOFORM_TOKEN }}
  run: docker run --rm -v "$PWD:/work:ro" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.0 plan
```

Como con cualquier otra forma de ejecutarlo, el paso falla con el estado de salida `1`
cuando el plan encuentra cambios.

<a id="react-to-the-exit-status"></a>
## Reacciona al estado de salida

Todos los comandos terminan con un estado que un trabajo puede comprobar:

| Estado | Significado | Reacción habitual |
| --- | --- | --- |
| `0` | Nada que hacer, o todo se aplicó | Continuar |
| `1` | Hay cambios o hallazgos pendientes | Informar, o pedir aprobación |
| `2` | La configuración o una opción es incorrecta | Fallar |
| `3` | Se rechazó el token | Fallar |
| `4` | Algo está bloqueado, no se pudo leer o se rechazó | Informar y revisar |
| `5` | Falló una escritura o el propio GitHub | Fallar y volver a planificar |

Para algo más detallado, usa `--format json`. Consulta el
[contrato de ejecución](../commands/execution-contract.md).

<a id="after-a-failure"></a>
## Después de un fallo

Una ejecución que falla puede haber aplicado parte de sus cambios. Conserva el
log, genera un plan nuevo y revisa lo que queda. No vuelvas a lanzar el trabajo
fallido antes de eso. Un plan guardado que se rechaza no escribe nada.
