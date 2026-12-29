---
title: octoform properties sync
description: Sincroniza la propiedad personalizada de organización que se usa para los tipos de repositorio.
nav: Properties sync
---

`properties sync` crea o actualiza la propiedad personalizada de organización que
nombra `classify.property` y registra los valores explícitos de `repos.<name>.type`.

```console
octoform properties sync --config octoform.yml
octoform properties sync --config octoform.yml --yes
```

<a id="desired-schema"></a>
## Esquema deseado

Los valores permitidos de la propiedad son exactamente las claves de `types`.
Mantener una sola fuente evita que una lista de valores permitidos declarada aparte
diverja de las políticas que seleccionan esos valores.

```yaml
classify:
  property: project-type

types:
  application: {}
  library: {}

repos:
  octoform:
    type: application
```

<a id="writes-and-idempotence"></a>
## Escrituras e idempotencia

El comando solo escribe las diferencias de esquema o de valores, así que una segunda
ejecución contra un estado coincidente no hace nada. Opera sobre propiedades
personalizadas de organización y no está disponible en cuentas personales.

Los repositorios que la configuración excluye o no gestiona, los archivados y los que
no existen se dejan como están. Una nota los nombra.

Solo se sincroniza esa propiedad. Las demás
[definiciones de propiedades personalizadas](../configuration/custom-properties.md)
van bajo `organization.properties` y pasan por `plan` y `apply`.

El comando muestra lo que escribiría y pregunta antes. `--yes` omite la pregunta, y
una ejecución desatendida la necesita. Rechazar no escribe nada.

> [!WARNING]
> **Cambiado en 0.6.0**
>
> Las versiones anteriores escribían sin preguntar. Añade `--yes` a los trabajos
> programados.

Úsalo antes de `classify --apply` en una organización nueva. Revisa con cuidado la
eliminación o el cambio de nombre de un tipo: cambiar los valores permitidos puede
afectar a los repositorios cuyo valor de propiedad actual ya no esté representado.

<a id="exit-codes"></a>
## Códigos de salida

| Situación | Salida |
| --- | --- |
| Sincronizado, o nada que hacer | `0` |
| Rechazado en la confirmación | `1` |
| Cuenta personal, sin `classify.property`, sin `types` o configuración no válida | `2` |
| Fallo de autenticación o de permisos | `3` |
| No se pudieron leer la definición o los valores actuales; no se escribió nada a partir de ellos | `4` |
| Falló una escritura o la ejecución | `5` |

> [!NOTE]
> **Cambiado en 0.5.1**
>
> La `0.5.0` terminaba con `5` donde la tabla dice `2` o `4`, salvo en la
> configuración no válida.

<a id="recovery"></a>
## Recuperación

Restaura las claves de tipo anteriores y las asignaciones explícitas y vuelve a
ejecutar el comando. Octoform no conserva el historial del esquema, así que recupera
los valores anteriores del control de versiones y de los registros de auditoría de
GitHub.
