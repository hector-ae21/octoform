---
title: Generar el primer plan
description: Acota el descubrimiento de repositorios, ejecuta un plan de solo lectura e interpreta los cambios, los avisos y los bloqueos por capacidad.
---

`plan` es de solo lectura. Resuelve la política, observa GitHub, detecta las
capacidades aplicables e informa de la diferencia sin aplicarla.

<a id="select-one-repository"></a>
## Selecciona un repositorio

```console
octoform plan --config octoform.yml --repo sample-repository
```

Sustituye `sample-repository` por un repositorio propiedad de la cuenta
configurada. Si usas la invocación bajo demanda con versión fijada, coloca el
comando después del nombre del paquete:

```console
npx --yes @hector21/octoform@1.6.0 plan --config octoform.yml --repo sample-repository
```

<a id="when-the-configuration-names-several-accounts"></a>
## Cuando la configuración nombra varias cuentas

Añade `--owner` para limitar la ejecución a una de ellas y cualifica `--repo`
cuando el mismo nombre de repositorio exista en más de una:

```console
octoform plan --config octoform.yml --owner example-org
octoform plan --config octoform.yml --repo example-org/sample-repository
```

Un nombre simple en `--repo` que coincide con repositorios de dos cuentas
seleccionadas se rechaza, y el error enumera las formas cualificadas que lo
resolverían. Un login que la configuración no declara también se rechaza, en
lugar de resolverse en silencio a todas las cuentas salvo la que querías.

Antes de la primera ejecución contra una cuenta nueva, comprueba qué ha resuelto
Octoform sobre ella:

```console
octoform inspect capabilities --config octoform.yml --owner example-org
```

Eso imprime el tipo de cuenta, su identidad numérica, si los conjuntos de reglas
(rulesets) de ámbito de organización están disponibles y cualquier declaración
que no se aplique a este tipo de cuenta, cada dato con la evidencia que lo
respalda y no con una suposición.

<a id="read-the-result"></a>
## Lee el resultado

Un plan puede contener varios tipos de evidencia:

| Resultado | Significado | Respuesta |
| --- | --- | --- |
| Cambio | El valor observado y el deseado difieren | Confirma el repositorio, el campo, el valor anterior y el nuevo |
| Sin cambios | GitHub ya coincide con el valor declarado | No hace falta aplicar |
| Aviso | El cambio está disponible, pero tiene una consecuencia conocida | Resuelve la consecuencia o acéptala explícitamente |
| Bloqueado | No se puede demostrar la disponibilidad o el estado actual | Corrige el acceso, la aplicabilidad o la política y vuelve a planificar |

Una operación bloqueada no es una operación completada y no se omite en
silencio. Octoform no pedirá a `apply` que la ejecute.

Un plan acotado con `--repo` abarca solo ese repositorio. Si el fichero tiene un
[bloque `organization`](../configuration/organization.md), la ejecución indica
que sus cambios se han dejado fuera; planifica sin `--repo` para verlos.

<a id="review-the-boundary"></a>
## Revisa la frontera

Antes de aplicar, confirma todo lo siguiente:

- el propietario y el repositorio son los destinos previstos;
- solo aparecen como candidatos los campos declarados;
- los valores actuales coinciden con lo que esperas de GitHub;
- cada valor deseado es intencionado;
- entiendes los avisos y los cambios bloqueados;
- el token no tiene más acceso de escritura del que requiere la operación.

Si el plan es inesperadamente amplio, detente y acota el selector o la política.

<a id="exit-behavior"></a>
## Comportamiento de salida

Un plan que no encuentra nada que hacer termina con `0`. Un plan que encuentra
cambios ejecutables termina con `1`: el comando tuvo éxito y esa clase informa de
que existe desviación y no se aplicó. El trabajo bloqueado, o un repositorio que
no se pudo leer, termina con `4`, y una ejecución que falló, con `5`.

Esa distinción importa en cuanto el comando entra en un pipeline: `plan` es de
solo lectura, pero una salida distinta de cero no es automáticamente un fallo que
investigar. Consulta el
[contrato de ejecución](../commands/execution-contract.md) antes de integrar el
comando en una automatización.

<a id="next-step"></a>
## Siguiente paso

[Aplica el cambio revisado y verifica la convergencia](safe-apply.md).
