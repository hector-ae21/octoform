---
title: Aplicar y verificar
description: Aplica un plan de Octoform revisado, verifica el resultado y recupérate con seguridad de un fallo parcial.
---

Usa `apply` solo cuando entiendas el plan inmediatamente anterior. Octoform usa
el plan que acaba de generar para la confirmación y la ejecución; no esconde
detrás del comando una vía de modificación independiente.

<a id="apply-to-the-same-repository"></a>
## Aplica al mismo repositorio

```console
octoform apply --config octoform.yml --repo sample-repository
```

Revisa de nuevo el plan que se muestra. Responde `y` solo cuando todos los cambios
ejecutables sean los esperados. Cualquier otra respuesta rechaza la operación y
termina sin modificar nada. Si el plan elimina algo, Octoform te pide en su lugar
que escribas el login de la cuenta.

No uses `--yes` en esta primera ejecución. Esa opción pertenece a una ruta de
automatización protegida en la que la revisión de la configuración, la
conservación del plan, las credenciales y la aprobación del entorno sustituyen a
la confirmación interactiva.

<a id="applying-exactly-the-plan-you-reviewed"></a>
## Aplicar exactamente el plan que revisaste

Planificar y aplicar por separado significa dos observaciones y dos planes, y
nada los obliga a coincidir. Para cerrar esa brecha, guarda el plan y aplica ese
fichero:

```console
octoform plan  --config octoform.yml --repo sample-repository --out plan.json
octoform apply --plan plan.json
```

`apply --plan` realiza exactamente las operaciones que registra el fichero. Antes
de tocar nada vuelve a comprobar la versión del esquema, la versión de Octoform,
la caducidad, el actor autenticado, la identidad numérica de cada cuenta, todos
los ficheros de origen de la configuración y la propia configuración resuelta.
Después lee GitHub de nuevo y compara. Si algo ha cambiado, se niega, nombra lo
que cambió y no modifica nada. Un plan obsoleto falla; nunca se repara en
silencio ni se sustituye por uno nuevo.

El plan guardado caduca al cabo de una hora por defecto; `--expires-in <minutes>`
lo cambia. No contiene ninguna credencial, pero sí nombra repositorios privados y
sus ajustes, así que trátalo con el mismo cuidado que la configuración.

Esta es la forma preferible en automatización, donde la persona que aprueba un
cambio no es el proceso que lo ejecuta.

<a id="inspect-the-result"></a>
## Inspecciona el resultado

Octoform informa por separado de cada cambio intentado. Que una operación tenga
éxito no demuestra que otra independiente lo haya tenido, y los fallos parciales
no se revierten automáticamente.

Confirma el ajuste en GitHub y genera de nuevo el mismo plan acotado:

```console
octoform plan --config octoform.yml --repo sample-repository
```

Un resultado idempotente no contiene ningún cambio pendiente para
`delete_branch_on_merge`. Este segundo plan es el paso de verificación.

<a id="recover-from-failure"></a>
## Recupérate de un fallo

Si una operación falla:

1. Anota el repositorio y el campo afectados, el valor solicitado y el error de
   GitHub sin copiar credenciales.
2. Comprueba qué operaciones independientes tuvieron éxito.
3. Corrige los permisos, el estado del repositorio o la política.
4. Ejecuta un plan nuevo; no des por hecho que el original sigue vigente.
5. Aplica solo los cambios ejecutables que acabas de revisar.

Octoform no se inventa una reversión porque el estado anterior puede haber dejado
de ser válido y otro actor puede haber cambiado el repositorio después de la
observación.

<a id="continue-safely"></a>
## Continúa con seguridad

- Aprende los [valores de tres estados y la precedencia](../concepts/index.md).
- Adopta el [procedimiento de plan y apply](../guides/plan-and-apply.md) completo.
- Elige un [ejemplo validado](../examples/index.md) más amplio.
- Diseña un [workflow de automatización](../automation/index.md) protegido.
