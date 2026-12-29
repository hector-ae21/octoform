---
title: Conceptos básicos
description: Entiende los valores no gestionados, la precedencia de políticas y las operaciones bloqueadas antes de escribir una política de Octoform.
---

Cuatro ideas. La referencia parece arbitraria hasta que se tienen claras, y casi
todos los comportamientos sorprendentes de Octoform se derivan de una de ellas.

<a id="1-every-setting-is-tri-state"></a>
## 1. Cada ajuste tiene tres estados

Un ajuste no está activado o desactivado. Está activado, desactivado o **no es
asunto tuyo**.

| Valor | Significado | Qué hace `plan` |
| --- | --- | --- |
| `true` | tiene que estar activado | lo activa si está desactivado |
| `false` | tiene que estar desactivado | lo desactiva si está activado |
| omitido | no se gestiona | lo ignora por completo, sea lo que sea |
| `null` | dejar de gestionarlo | igual que omitirlo, pero anula un valor heredado |

La distinción que importa es entre `false` y omitir. `false` es una política:
*mantén esto desactivado y corrígelo si alguien lo activa*. Omitir es quitarse de
en medio: *decídelo repositorio a repositorio, desde la interfaz de GitHub, y
nunca lo tocaré*.

Sin esa distinción un reconciliador es inservible, porque se pasa la vida
peleando con ajustes que alguien puso a mano a propósito. Con ella puedes
gestionar cuatro ajustes de cuarenta y dejar de verdad en paz los otros treinta y
seis.

La consecuencia que merece la pena expresar: **ningún valor tiene un valor por
defecto en el código**. Un fichero de configuración vacío no cambia nada, y hay
una prueba que lo dice. Si Octoform está a punto de cambiar algo, es porque tu
fichero lo ha pedido.

`null` existe para una sola cosa: anular algo que ya dijo una capa más amplia. Un
bloque vacío no es `null`: `merge:` sin nada debajo no dice absolutamente nada.
Consulta la precedencia, más abajo.

<a id="2-precedence-widest-to-narrowest-key-by-key"></a>
## 2. Precedencia: de lo más amplio a lo más concreto, clave a clave

```text
defaults  →  types.<type>  →  repos.<name>
```

Se resuelve **clave a clave**, no capa a capa. Un repositorio puede discrepar de
su tipo en un ajuste sin volver a declarar los otros veinte.

```yaml
defaults:
  merge: { allow_squash: true, delete_branch_on_merge: true }

types:
  library:
    merge: { allow_rebase: false }        # adds to, does not replace, the above

repos:
  the-odd-one:
    merge: { delete_branch_on_merge: null }   # cancels just this one
```

Con `type: library`, `the-odd-one` acaba con `allow_squash: true`,
`allow_rebase: false` y `delete_branch_on_merge` sin gestionar.

Los mapas funcionan igual: `access` y `properties` se combinan entrada por
entrada, así que un repositorio que nombra un equipo más conserva todas las
concesiones que hereda.

**Las listas sustituyen, no se acumulan.** `rulesets`, `environments`, `files` y
`ensure_branches` son valores completos: un repositorio que declara `rulesets:`
sustituye los conjuntos de reglas de su tipo en lugar de añadirse a ellos. Esto es
lo que permite a un repositorio salirse de un conjunto de reglas que declara su
tipo; con la fusión no habría manera de decir "ese no".

[Cómo se combinan las capas](../configuration/document-composition.md#how-layers-combine)
tiene las reglas completas.

<a id="three-escape-hatches-narrowest-to-widest"></a>
### Tres vías de escape, de la más concreta a la más amplia

| Vía | Efecto |
| --- | --- |
| `repos.<name>.<key>: null` | dejar de gestionar ese ajuste, en ese repositorio |
| `repos.<name>.manage: false` | inventariarlo y auditarlo, sin aplicar nada |
| `exclude.repos: [...]` | sacarlo de planes, hallazgos y recuentos |

`manage: false` y `exclude` no son lo mismo. Un repositorio excluido nunca se
inspecciona, y `audit` solo lo nombra en su lista de exclusiones; uno con
`manage: false` sigue apareciendo en `audit` con sus hallazgos, que suele ser lo
que quieres para algo que has decidido no gobernar pero quieres seguir viendo.

<a id="3-blocked-is-not-skipped"></a>
## 3. Bloqueado no es omitido

Todo lo que Octoform no puede hacer se informa, con el motivo. Nada se descarta en
silencio: una herramienta que en silencio hace menos de lo que le pediste es peor
que una que falla, porque te enteras meses después, por las consecuencias.

Tres formas de "no se ha hecho":

**Bloqueado**: no puede ocurrir, y `apply` no lo intentará. Una política sin
endpoint REST, un valor que este plan de GitHub no expone, un conjunto de reglas
que el plan del propietario actual y el token no pueden gestionar en un
repositorio privado, un valor actual que no se pudo leer en absoluto.

```text
  my-repo
    access.users.someone: (unreadable) -> write   [skipped: could not read who already has access]
```

**Advertido**: va a ocurrir, y otra cosa se rompe como resultado. Renombrar una
rama por defecto que los ficheros de workflow nombran a mano es el caso para el
que existe.

```text
  my-repo
    default_branch.name: master -> main   [warning: .github/workflows/ci.yml names "master" and will stop triggering until updated]
```

**Ilegible**: GitHub no quiso decirnos el valor actual. Deliberadamente, no es lo
mismo que "desactivado": planificar un cambio a partir de una respuesta que nunca
obtuviste es como una herramienta acaba activando cosas que ya lo estaban, o
informando de una desviación que no existe. Se informa como bloqueado.

```text
  my-repo
    security.secret_scanning: (unreadable) -> true   [skipped: current value could not be read]
```

Da igual qué transporte no pudo producir el valor. Una lectura GraphQL fallida se
reduce al mismo estado ilegible que una lectura REST, y el planificador la bloquea
por el mismo motivo sin saber cuál de las dos fue.

<a id="4-removal-is-always-a-word"></a>
## 4. Eliminar siempre es una palabra

Lo que se omite queda sin gestionar. Esa es la idea 1, y tiene una consecuencia
que la gente descubre más tarde de lo que debería: **borrar una línea del fichero
nunca elimina nada**.

`null` no puede significar "eliminar", porque ya significa "dejar de gestionar".
Así que cada recurso que se puede eliminar tiene su propia palabra, y hay que
escribirla:

| Para eliminar | Escribe | Se informa como |
| --- | --- | --- |
| La concesión de un colaborador o de un equipo | `none` | `destructive` |
| Una etiqueta, un milestone, un equipo o una definición de propiedad | `mode: absent` | `destructive` |
| El valor de una propiedad personalizada de repositorio | `''` o `[]` | `sensitive` |
| Un campo del perfil | `''` | `normal` |

Un miembro de la organización no está en esa tabla. Sacar a alguien de una
organización es [un comando](../commands/members.md) que lo nombra y pregunta, no
una línea que cualquiera pueda borrar por accidente.

<a id="what-follows-from-all-four"></a>
## Qué se deriva de las cuatro

`plan` es de solo lectura, siempre, y `apply` calcula su diferencia llamando a
`plan`, no volviendo a calcularla. Así que `apply` nunca puede hacer algo que
`octoform plan` no te acabe de decir que haría. Ese es todo el diseño en una
frase.

Dos partes del diseño siguen la misma regla en lugar de torcerla. El
[bloque de organización](../configuration/organization.md) se planifica y se
confirma exactamente como un ajuste de repositorio, porque el alcance es un motivo
para examinarlo *más*, no para darle un camino aparte. Y cuando un cambio espera a
otro, un requisito previo fallido bloquea a sus dependientes en lugar de dejar que
se intenten contra algo que no existe.
