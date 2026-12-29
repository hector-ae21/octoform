---
title: Auditoría de cumplimiento programada
description: Ejecuta un informe de cumplimiento periódico con una configuración que no declara ninguna política modificable.
nav: Auditoría programada
---

Esta configuración raíz está pensada para un workflow periódico de observación.
Comprueba los metadatos públicos y deja sin gestionar todos los ajustes de
repositorio.

<a id="configuration"></a>
## Configuración

```yaml title="octoform.yml" file="_examples/self-audit/octoform.yml"
# A read-only configuration suitable for a scheduled compliance report.
# It declares audit rules and nothing else: no defaults, no types, no repos.
# That is the point — `audit` is the one command that cannot change anything,
# and a configuration with no policies in it cannot become an `apply` that
# does something nobody reviewed, however it is invoked.
#
# This is also the answer to "what does a read-only configuration look like",
# which is worth having as an example in its own right: auditing a fleet you
# are not ready to reconfigure yet is the sensible way to start.
#
# `sample-maintainer` is fictitious. Replace it with the personal account or
# organization whose repositories the token is allowed to inspect.
owner: sample-maintainer

audit:
  # No require_type: this account has no custom properties (they are an
  # organization feature) and does not classify its repositories, so asking
  # for a type would report every single repository as a finding forever.
  require_description:
    visibility: public
  require_topics:
    visibility: public
  max_topics: 8
```

<a id="automation-boundary"></a>
## Frontera de la automatización

Usa el comando `audit` con una credencial que solo pueda leer los repositorios y
metadatos que requiere el informe. Guarda el token en el almacén de secretos de la
plataforma de automatización y evita imprimir variables de entorno o respuestas en
bruto de la API.

La [guía de automatización de CI/CD](../automation/index.md) ofrece un workflow
programado completo y explica el tratamiento de fallos, la elección de
credenciales y la aplicación protegida como una frontera de confianza aparte.

<a id="expected-result"></a>
## Resultado esperado

El comando informa de los repositorios a los que les falta una descripción o temas
públicos y de los que superan el límite de temas. No propone cambios para corregir
esos hallazgos.
