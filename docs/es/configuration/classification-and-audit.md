---
title: Clasificación y auditoría
description: Deduce los tipos de los repositorios y declara expectativas de cumplimiento de solo lectura en Octoform 1.0.
---

La clasificación asigna un tipo de proyecto definido por el operador. La auditoría evalúa
expectativas sobre el inventario. Ninguna de las dos se convierte en silencio en política de estado deseado.

## `classify.property`

**Forma:** cadena opcional que nombra una propiedad personalizada de la organización.

```yaml
classify:
  property: project-type
```

En las organizaciones, esta propiedad puede aportar los tipos de los repositorios y recibir
propuestas de `classify --apply`. Las cuentas personales no tienen API de propiedades
personalizadas de organización, así que usan en su lugar `repos.<name>.type` o propuestas
de reglas de solo lectura.

## `classify.rules`

**Forma:** lista ordenada de entradas `{ when, type }`.

```yaml
classify:
  rules:
    - when: { file_exists: package.json, json: { private: true } }
      type: application
    - when: { file_exists: package.json }
      type: library
    - when: { visibility: private }
      type: internal
```

| Condición | Valor admitido | Evidencia |
| --- | --- | --- |
| `file_exists` | Ruta relativa al repositorio, sin segmentos `.` ni `..` ([desde 1.3.1](index.md#names-and-paths)) | Búsqueda del fichero en GitHub |
| `json` | Objeto clave/valor superficial | Fichero analizado que nombra `file_exists` |
| `visibility` | `public` o `private` | Metadatos del repositorio |

Deben cumplirse todas las condiciones de `when`. Gana la primera regla que coincide, así que pon
las condiciones estrechas antes que las amplias. Un `when: {}` vacío es un
comodín válido. Un JSON ausente o que no coincide simplemente salta la regla; no es
un fallo de configuración. Un fichero que no se ha podido *leer* es distinto: el
repositorio se deja fuera y se notifica, porque nada indica qué regla coincide.

`classify` y `audit` se pueden declarar en la raíz, para todas las cuentas, o bajo
una cuenta. Cuando ambos declaran reglas, primero se prueban las reglas de la cuenta y
después las compartidas.

Las reglas las consume [`octoform classify`](../commands/classify.md). `plan`
y `apply` no deducen ni guardan un tipo que falta como efecto secundario.

## `audit`

**Forma:** objeto opcional en la raíz del documento o bajo `owners.<login>`.

```yaml
audit:
  require_type: true
  require_description: { visibility: public }
  require_topics: { visibility: public }
  max_topics: 8
```

| Campo | Omisión y comportamiento |
| --- | --- |
| `require_type` | Por defecto `true`; `false` desactiva los hallazgos por falta de tipo. |
| `require_description.visibility` | Cuando se declara como `public` o `private`, informa de los repositorios que coinciden y no tienen descripción. Un objeto vacío no coincide con nada. |
| `require_topics.visibility` | Cuando se declara como `public` o `private`, informa de los repositorios que coinciden y no tienen topics. Un objeto vacío no coincide con nada. |
| `max_topics` | Informa de los repositorios cuyo número de topics supera esa cifra. |

Los repositorios archivados no producen hallazgos de auditoría. El
[comando `audit`](../commands/audit.md#exit-codes) termina con `1` cuando informa de
hallazgos, y no cambia nada.

<a id="mutation-boundary"></a>
## Límite de las modificaciones

Las reglas de auditoría nunca generan cambios de aplicación. La clasificación solo escribe cuando el
operador usa explícitamente `classify --apply`, y esa operación solo está disponible
para una propiedad personalizada de organización. Para imponer ajustes de repositorio por
tipo, declara el tipo bajo `types` y regístralo por separado.
