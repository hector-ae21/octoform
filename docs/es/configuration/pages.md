---
title: GitHub Pages
description: Crea, configura y elimina el sitio de GitHub Pages de un repositorio con Octoform.
---

El bloque `pages` prepara el sitio de GitHub Pages de un repositorio: cómo se construye, su dominio
y HTTPS. No escribe el contenido ni el workflow que lo publica.

> [!NOTE]
> **Disponible desde 0.7.0**
>

## `pages`

**Forma:** objeto opcional dentro de cualquier capa de la política.

<!-- tabs -->

#### Construido por un workflow

```yaml
repos:
  example-site:
    pages:
      build: workflow
      domain: docs.example.com
      https_enforced: true
```

#### Construido desde una rama

```yaml
repos:
  example-site:
    pages:
      build: branch
      source: { branch: gh-pages, path: / }
```

<!-- /tabs -->

| Campo | Valor | Significado |
| --- | --- | --- |
| `build` | `workflow`, `branch` | Publica lo que sube un workflow de GitHub Actions, o los ficheros de una rama |
| `source.branch` | Texto | Rama que se publica. Necesaria con `build: branch`, y solo válida ahí |
| `source.path` | `/`, `/docs` | Carpeta que se publica. `/` cuando se omite |
| `domain` | Nombre de host | Dominio personalizado. `''` lo quita |
| `https_enforced` | Booleano | Envía a los visitantes de HTTP a HTTPS |
| `mode` | `absent` | Elimina el sitio. No admite ninguna otra clave |

Solo se comparan las claves que escribes. Un repositorio sin sitio necesita `build` para tener uno.

`source` se toma como un todo: una capa más específica que lo escriba tiene que volver a nombrar la rama. Para
cambiar un `build: branch` heredado a `workflow`, escribe también `source: null`.

Si la misma ejecución crea la rama con [`ensure_branches`](branches-and-rulesets.md), el sitio
la espera.

> [!WARNING]
> **El sitio de un repositorio privado puede ser público**
>
> Quién puede ver un sitio depende del plan de la cuenta. La API de GitHub no documenta ninguna forma
> de elegirlo, así que Octoform no lo gestiona. El plan muestra un aviso cuando crea el
> sitio de un repositorio que no es público.

<a id="domain-and-https"></a>
## Dominio y HTTPS

Apunta primero el DNS del dominio a GitHub. Octoform establece el dominio, pero no lo comprueba.

GitHub necesita algo de tiempo para emitir el certificado de un dominio nuevo, y hasta entonces se niega a imponer
HTTPS. El plan muestra un aviso. Si GitHub se niega, `https_enforced` se notifica como bloqueado,
el dominio se mantiene y una ejecución posterior termina el trabajo.

<a id="remove-the-site"></a>
## Eliminar el sitio

```yaml
repos:
  example-site:
    pages: { mode: absent }
```

El sitio deja de publicarse. La rama, el workflow y el entorno `github-pages` que
GitHub crea para el sitio se quedan en el repositorio. Si una capa más amplia define otras claves de `pages`, escríbelas como `null`.

<a id="risk"></a>
## Riesgo

Crear un sitio y cambiar `build`, `source` o `domain` son cambios `sensitive`: deciden qué
se publica y dónde. También lo es desactivar HTTPS. Activarlo es un cambio corriente. Eliminar el
sitio es `destructive`.

<a id="permissions"></a>
## Permisos

| Para | Permiso del token en el repositorio |
| --- | --- |
| Planificar | Pages (read) |
| Aplicar | Pages (write) y Administration (write) |

Un token clásico necesita `repo`.
