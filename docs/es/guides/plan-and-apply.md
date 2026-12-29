---
title: Operar plan y apply con seguridad
description: Revisa el alcance, las operaciones bloqueadas, las confirmaciones, los fallos parciales y la recuperación en Octoform 1.0.
nav: Plan y apply
---

La unidad de trabajo segura no es una cuenta entera. Es un plan revisado para una
política explícita y un conjunto de repositorios elegido de forma deliberada.

<a id="before-planning"></a>
## Antes de planificar

1. Fija el parche de Octoform que usa el operador o el workflow.
2. Revisa las diferencias de la configuración y de cada fichero importado.
3. Confirma el `owner` y la selección de repositorios del token.
4. Empieza con `--repo` o `--type` cuando introduzcas una política nueva.
   Cualquiera de los dos deja fuera los cambios de organización, así que termina
   con un plan que no use ninguno.
5. Asegúrate de que ningún secreto ni nombre de repositorio privado llegue a un
   log público.

<a id="read-the-result-by-category"></a>
## Lee el resultado por categorías

| Resultado | Significado | Respuesta del operador |
| --- | --- | --- |
| Planificado | GitHub difiere y la operación parece disponible | Revisa el valor actual, el deseado y el alcance |
| Bloqueado | Octoform no puede intentar el cambio con seguridad | Corrige el acceso o la aplicabilidad, o quita la declaración |
| Aviso | El cambio está disponible, pero tiene una consecuencia conocida | Resuelve la consecuencia antes de confirmar |
| Destructivo | El cambio elimina algo que GitHub no conserva | Comprueba que la eliminación es intencionada antes de autorizarla |
| Sin cambios | El estado observado y el deseado coinciden | Ninguna acción |

El trabajo bloqueado forma parte del plan. No lo quites de un informe ni lo
cuentes como convergencia correcta.

<a id="understand-ordering"></a>
## Entiende el orden

Octoform agrupa los ajustes que comparten un endpoint de GitHub. Por eso los
ajustes de un repositorio pueden tener éxito o fallar juntos en una sola
petición. El cambio de nombre de la rama por defecto se ejecuta antes que los
recursos que nombran ramas, de modo que los conjuntos de reglas (rulesets) y los
ficheros creados apuntan al nombre de rama declarado.

<a id="confirm-interactively"></a>
## Confirma de forma interactiva

```console
octoform apply --config octoform.yml --repo sample-repository
```

El comando usa el plan que acaba de presentar. La confirmación autoriza las
operaciones mostradas para esa ejecución; no es una aprobación permanente.

Cuando el plan elimina algo, una `y` no basta. `apply` enumera juntos los cambios
destructivos y pide el login de la cuenta. Una ejecución desatendida necesita
`--allow-destructive` junto a `--yes`. Consulta los
[cambios destructivos](../commands/apply.md#destructive-changes).

Para aplicar exactamente un plan revisado antes (la forma preferible cuando quien
revisa y quien aplica no son la misma persona o proceso), guárdalo y entrega el
fichero:

```console
octoform plan  --config octoform.yml --repo sample-repository --out plan.json
octoform apply --plan plan.json
```

Consulta [apply](../commands/apply.md#applying-a-saved-plan) para ver todas las
comprobaciones que se ejecutan antes de actuar y el motivo que indica cuando
alguna falla.

<a id="work-across-several-accounts"></a>
## Trabaja con varias cuentas

Cuando la configuración declara varias cuentas, se ejecutan de una en una en el
orden de declaración, así que sus informes nunca se entremezclan. Un fallo en una
no detiene las demás: por defecto la ejecución continúa e informa del resultado de
cada cuenta, y `--fail-fast` se detiene tras la primera cuenta que falla. Acota
con `--owner`, que se puede repetir, y limita el trabajo dentro de una cuenta con
`--concurrency <n>`.

El código de salida de la ejecución es el de la
[clase más grave](../commands/execution-contract.md#when-accounts-end-differently)
que haya producido alguna cuenta.

<a id="handle-partial-failure"></a>
## Gestiona un fallo parcial

Octoform intenta los grupos de endpoints independientes aunque otro grupo falle.
Un fallo no implica que se hayan revertido todas las operaciones.

1. Conserva la salida completa del comando sin exponer su token. Con
   `--format json`, cada problema tiene además un [código](../reference/codes.md)
   estable.
2. Inspecciona el resultado de cada cambio, no solo el código de salida final. El
   código distingue entre bloqueado o no leído (`4`) y fallido (`5`), pero no qué
   operación.
3. Ejecuta `plan` de nuevo para observar el estado resultante en GitHub.
4. Corrige el error de permisos, de capacidad, de conflicto o de política.
5. Revisa el plan nuevo antes de volver a aplicar.

<a id="recover-from-an-unwanted-value"></a>
## Recupérate de un valor no deseado

Octoform no tiene comando de reversión. Declara explícitamente el valor anterior,
planifícalo y aplica el cambio compensatorio. Quitar una clave solo deja de
gestionarla; la omisión no restaura un valor anterior.

> [!CAUTION]
> **Nunca deduzcas un borrado a partir de una omisión**
>
> Los conjuntos de reglas, los entornos, las ramas y los ficheros no se
> eliminan solo porque desaparezcan de una política. La gestión de ficheros
> solo crea los que faltan.

<a id="automate-with-the-same-boundaries"></a>
## Automatiza con las mismas fronteras

Los trabajos programados deben ejecutar `audit` o `plan`, como el
[informe de desviación](../automation/drift-report.md). Si una organización
permite aplicar sin interacción, que aplique un
[plan guardado que alguien haya aprobado](../automation/reviewed-apply.md), detrás
de un entorno de GitHub y con un acceso acotado a repositorios.
