---
title: Patrones de automatización
description: Separa los workflows de pull request y programados, de solo lectura, de las mutaciones protegidas de Octoform.
---

La intención de la automatización determina la credencial, el comando, la
frontera de aprobación y lo que significa el éxito.

![Diagrama de actividad UML que compara los workflows de planificación en pull requests, auditoría programada y aplicación protegida](../../../_assets/diagrams/automation-pipelines.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/automation-pipelines.puml)

<a id="pattern-comparison"></a>
## Comparación de patrones

| Patrón | Comando | Credencial | Control de las mutaciones |
| --- | --- | --- | --- |
| Validación de pull requests | `plan` | Solo lectura sobre los repositorios y ajustes necesarios | No existe paso de apply |
| Observación programada | `audit` | Acceso de solo lectura al inventario | Los hallazgos se informan y se sale con `1`, así que el job falla ante una desviación |
| Aplicación protegida | `apply --plan` | Permisos mínimos de escritura, cargados solo tras la aprobación | Ref de confianza, el plan exacto que se revisó, entorno protegido, registros controlados |

Un job de plan puede entregar un plan guardado a un job de apply posterior:
`plan --out` escribe un artefacto versionado, y `apply --plan` ejecuta
exactamente las operaciones que registra o se niega con el motivo. El artefacto no
está firmado criptográficamente, ni lo pretende: detecta un plan que ya no
corresponde al mundo en el que se hizo, mediante la versión de Octoform, el
actor, la identidad numérica de cada cuenta, los resúmenes de la configuración y
de los orígenes, una caducidad y una segunda lectura de GitHub antes de la
primera escritura. Tiene la misma confianza que el fichero de configuración que
tiene al lado: ambos son ficheros corrientes en disco.

Ambos jobs tienen que autenticarse como la misma cuenta, porque el plan registra
su actor. Dos tokens de una GitHub App son la misma cuenta, su bot, así que el
job que planifica puede tener un token de solo lectura y el job que aplica otro
que escriba.

Todos los jobs pueden decidir según la clase de salida: `0` nada que hacer, `1`
cambios o hallazgos, `4` algo bloqueado o sin leer, y `2`, `3` y `5` un problema
con la entrada, el token o la ejecución. El
[contrato de ejecución](../../commands/execution-contract.md) las define.

`apply` sin `--plan` hace un plan nuevo en su propia ejecución. Con `--yes`
imprime ese plan y escribe de inmediato, y la aprobación de un entorno llega
antes de que arranque el job. Nadie revisa lo que se escribe, así que `--yes` deja
fuera los cambios destructivos salvo que también esté `--allow-destructive`. Usa
`apply --plan` cuando una persona tenga que aprobar los cambios exactos.

Copia los workflows admitidos de la
[guía de automatización CI/CD](../../automation/index.md).
