---
title: octoform classify
description: Propón y, opcionalmente, guarda los tipos de repositorio que faltan con Octoform 1.0.
nav: Classify
---

`classify` evalúa los repositorios sin tipo registrado contra las reglas ordenadas
de [`classify.rules`](../configuration/classification-and-audit.md#classifyrules).

```console
octoform classify --config octoform.yml
octoform classify --config octoform.yml --apply
octoform classify --config octoform.yml --apply --yes
```

<a id="read-only-proposal"></a>
## Propuesta de solo lectura

Sin `--apply`, el comando lee los metadatos de los repositorios y los ficheros que
nombren las condiciones de clasificación, imprime el primer tipo que coincide y no
escribe nada. Los repositorios que ya tienen un tipo no se vuelven a evaluar. Los
que no coinciden quedan como estaban.

Este modo funciona con propietarios de organización y personales. En una cuenta
personal, las propuestas se pueden copiar en `repos.<name>.type`, porque no hay
ninguna propiedad personalizada de organización donde guardarlas.

<a id="persist-proposals"></a>
## Guardar las propuestas

`--apply` escribe los tipos propuestos en la propiedad personalizada de la
organización que nombra `classify.property`. Agrupa los repositorios por tipo para
reducir las operaciones de la API. El modo requiere una organización, un nombre de
propiedad configurado y permiso de escritura. Muestra lo que escribiría y pregunta
antes; `--yes` omite la pregunta. Termina con `2` en una cuenta personal, o sin
nombre de propiedad, en lugar de fingir que guarda las propuestas. Un repositorio
con `manage: false` o archivado se muestra y no se escribe.

> [!WARNING]
> **Cambiado en 0.6.0**
>
> Las versiones anteriores escribían sin preguntar. Añade `--yes` a las
> ejecuciones desatendidas. `--yes` sin `--apply` es un error de uso.

Ejecuta antes [`properties sync`](properties-sync.md) en una organización nueva,
para que existan la propiedad y sus valores de tipo permitidos.

<a id="when-something-cannot-be-read"></a>
## Cuando algo no se puede leer

Nunca se hace una propuesta a partir de información que falta:

- Si no se pueden leer los valores de propiedad actuales, no se escribe nada,
  porque se desconoce qué repositorios tienen ya un tipo.
- Si no se puede leer un fichero por el que pregunta una regla, ese repositorio se
  deja fuera y se nombra, en lugar de pasar a la regla siguiente.

Ambos casos terminan con `4`.

> [!WARNING]
> **Corregido en 0.5.1**
>
> La `0.5.0` trataba un fichero ilegible como ausente. Pasaba a la regla siguiente
> y podía registrar el tipo equivocado. Además, terminaba con `5` en todos los
> fallos, incluidos los que ahora terminan con `2` o `4`.

<a id="exit-codes"></a>
## Códigos de salida

| Situación | Salida |
| --- | --- |
| Hecho, con o sin propuestas | `0` |
| Se rechazó `--apply` en la confirmación | `1` |
| `--apply` no tiene dónde registrar los tipos, o la configuración no es válida | `2` |
| Fallo de autenticación o de permisos | `3` |
| No se pudieron leer los valores de propiedades o un fichero que necesita una regla | `4` |
| Falló una escritura o la ejecución | `5` |

Sin `--apply`, las propuestas por sí solas no cambian el código de salida.

<a id="boundary"></a>
## Frontera

La clasificación rellena los valores que faltan. No reconcilia un tipo existente con
las reglas actuales ni hace que `plan` o `apply` guarden automáticamente los tipos
deducidos. Cambia de forma explícita un tipo existente cuando haya que revisar la
decisión registrada.
