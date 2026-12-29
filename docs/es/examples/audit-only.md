---
title: Solo auditoría
description: Inspecciona los metadatos de los repositorios sin declarar ningún estado deseado modificable.
---

Esta configuración define comprobaciones de cumplimiento, pero ningún
`defaults`, `types` ni ajuste específico de repositorio. Es adecuada cuando la
visibilidad debe preceder a la imposición de políticas.

<a id="configuration"></a>
## Configuración

```yaml title="octoform.yml" file="_examples/audit-only/octoform.yml"
# octoform used purely as a compliance report, with no `defaults` or `types`
# at all. `audit` never needed them — it checks against `audit:` rules, which
# are the only thing declared here — so this is a legitimate, complete way to
# use octoform: inventory and flag drift, apply nothing, ever.
#
# Try it against your own organization or account — replace `org-name` below:
#   export GITHUB_TOKEN=...
#   octoform audit --config octoform.yml

owner: org-name

audit:
  require_type: false # nothing sets a type in this file, so do not flag its absence
  require_description: { visibility: public }
  require_topics: { visibility: public }
  max_topics: 20
```

<a id="what-it-reports"></a>
## Qué informa

- Repositorios públicos sin descripción.
- Repositorios públicos sin temas.
- Repositorios con más de 20 temas.
- Ningún hallazgo de tipo ausente, porque `require_type` está desactivado de forma
  explícita.

Ejecuta `octoform audit --config octoform.yml`. El comando de auditoría observa e
informa; no construye una cola de aplicación. Como además este fichero no declara
ninguna política deseada, invocar `apply` no puede deducir modificaciones a partir
de las reglas de auditoría.

<a id="when-to-use-it"></a>
## Cuándo usarlo

Usa esta forma para establecer una línea base del conjunto de repositorios,
introducir informes programados o descubrir la deuda de metadatos antes de
decidir qué ajustes debe gestionar Octoform.
