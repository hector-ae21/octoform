---
title: Secretos
description: Establece, rota y elimina secretos de GitHub Actions, Dependabot y Codespaces con Octoform sin escribir sus valores.
---

Octoform establece los secretos de un repositorio, un entorno o una organización. La
configuración dice de dónde sale cada valor. Nunca contiene el valor.

> [!NOTE]
> **Disponible desde 0.7.0**
>

<a id="declare-a-secret"></a>
## Declarar un secreto

```yaml
repos:
  example-service:
    actions:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
        OLD_TOKEN: { mode: absent }
```

`REGISTRY_TOKEN` es el nombre del secreto en GitHub. `OCTOFORM_SECRET_REGISTRY` es una
variable de entorno que contiene el valor cuando se ejecuta `apply`.

| Campo | Valor | Significado |
| --- | --- | --- |
| `from_env` | Nombre de una variable | Dónde está el valor. Debe empezar por `OCTOFORM_SECRET_` y usar solo mayúsculas, dígitos y guiones bajos |
| `updated_since` | Fecha | [Vuelve a enviar el valor](#rotate-a-secret) si GitHub tiene uno más antiguo |
| `mode` | `present`, `absent` | `absent` elimina el secreto y no admite ninguna otra clave |

La misma forma funciona en ocho sitios:

| Secretos de | Clave |
| --- | --- |
| Un repositorio, para Actions | `actions.secrets` |
| Un entorno | `environments[].secrets` |
| Un repositorio, para Dependabot | `dependabot.secrets` |
| Un repositorio, para Codespaces (desde `0.8.0`) | `codespaces.secrets` |
| Una organización, para Actions | `organization.actions.secrets` |
| Una organización, para Dependabot | `organization.dependabot.secrets` |
| Una organización, para Codespaces (desde `0.8.0`) | `organization.codespaces.secrets` |
| Un webhook | [`webhooks[].secret`](webhooks.md#the-secret) |

Octoform no toca los secretos que no nombras. GitHub no distingue mayúsculas en los nombres, y
Octoform tampoco.

> [!WARNING]
> **Por qué es obligatorio el prefijo**
>
> De lo contrario, quien pueda editar la configuración podría enviar cualquier variable del trabajo a un
> repositorio: una clave de la nube, o el token que usa el propio Octoform. Con el prefijo, la persona
> que prepara el trabajo decide qué valores puede enviar Octoform.

Un valor escrito en lugar de `from_env` se rechaza al cargar la configuración. El error
no lo repite. Si el fichero ya se había confirmado en el repositorio, da el valor por expuesto y
sustitúyelo.

<a id="what-a-plan-can-tell"></a>
## Qué puede saber un plan

GitHub devuelve el nombre de un secreto y la fecha en que se estableció por última vez, nunca su valor. Así que
Octoform no puede comparar valores, y decide así:

| En GitHub | Cambio |
| --- | --- |
| El secreto falta | Establecerlo |
| Existe | Ninguno |
| Existe y es anterior a `updated_since` | Establecerlo de nuevo |

Si alguien sustituye un valor a mano, el plan no se entera.

El plan muestra el nombre de la variable, no su contenido, y no comprueba que la
variable exista. Por eso un trabajo que solo planifica no necesita ninguno de los valores. Un plan guardado
contiene también solo el nombre.

<a id="rotate-a-secret"></a>
## Rotar un secreto

1. Pon el valor nuevo donde lo lee el trabajo.
2. Pon en `updated_since` la fecha de la rotación:

    ```yaml
    REGISTRY_TOKEN:
      from_env: OCTOFORM_SECRET_REGISTRY
      updated_since: 2026-12-24
    ```

3. Aplica. Ahora el secreto es más reciente que esa fecha, así que el siguiente plan está vacío.

Una fecha significa la medianoche en UTC. Si el secreto ya se estableció ese mismo día, escribe una hora:
`updated_since: 2026-12-24T15:30:00Z`. Un momento situado más de un día en el futuro se rechaza, porque
enviaría el valor en cada ejecución hasta entonces.

<a id="give-apply-the-values"></a>
## Dar a `apply` los valores

En un workflow, pasa cada valor al paso que aplica, y solo a ese:

```yaml
- name: Apply the plan
  env:
    GITHUB_TOKEN: ${{ steps.token.outputs.token }}
    OCTOFORM_SECRET_REGISTRY: ${{ secrets.REGISTRY_TOKEN }}
  run: npx octoform apply --plan plan.json --yes
```

Antes de pedir confirmación, `apply` comprueba que están todas las variables que necesita. Si
alguna falta o está vacía, su cambio se bloquea con el código `secret.unavailable`, los
demás cambios continúan y la ejecución termina con el estado `4`.

<a id="secrets-of-an-environment"></a>
## Secretos de un entorno

```yaml
repos:
  example-service:
    environments:
      - name: production
        reviewers: [release-maintainer]
        secrets:
          DEPLOY_KEY: { from_env: OCTOFORM_SECRET_DEPLOY }
```

Un secreto espera a la protección de su entorno. Si la misma ejecución cambia los
revisores, el tiempo de espera, las ramas y etiquetas de Git o las apps de protección, todo eso se
aplica primero. Cuando `deploy_from` es `protected_branches`, el secreto espera además a la protección de
ramas y a los conjuntos de reglas del repositorio, porque deciden cuáles son esas ramas. Si
algo de ello se bloquea o falla, el secreto no se envía.

<a id="secrets-of-an-organization"></a>
## Secretos de una organización

```yaml
organization:
  actions:
    secrets:
      REGISTRY_TOKEN:
        from_env: OCTOFORM_SECRET_REGISTRY
        visibility: selected
        repositories: [example-service]
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `visibility` | `all`, `private`, `selected` | Qué repositorios pueden usarlo. Un secreto nuevo necesita una |
| `repositories` | Lista | Los repositorios seleccionados. Necesita `visibility: selected` |

`repositories` es completa: un repositorio que no figure en la lista pierde el secreto. Un nombre que
no coincide con ningún repositorio bloquea el cambio.

Cambiar `visibility` vuelve a enviar el valor, porque GitHub cambia ambas cosas en una sola petición. Así que
la variable tiene que estar presente. Cambiar solo la lista no la necesita.

Una cuenta personal no tiene secretos de organización. En ella los cambios se bloquean.

## Por qué un valor viene del entorno

GitHub devuelve el nombre de un secreto y cuándo se estableció por última vez, nunca su valor, así que un
plan no puede comparar lo declarado con lo almacenado. El valor tampoco puede estar en la configuración,
que se revisa, se confirma en Git y se copia en los planes guardados. Y puede cambiar la configuración
alguien que no puede leer los secretos del trabajo que la aplica.

| Alternativa | Por qué no |
| --- | --- |
| Aceptar cualquier variable de entorno | Convierte el derecho a editar la configuración en el derecho a leer todas las variables del trabajo |
| Ficheros, órdenes o una función de quien llama como origen | Cada uno es una forma de leer otra cosa de la máquina. Se pueden añadir cuando alguien necesite uno |
| Un resumen criptográfico del valor para detectar cambios | Habría que guardarlo en algún sitio, y Octoform no guarda estado. Publicado, ayudaría a adivinar un valor débil |
| Establecer todos los secretos en cada ejecución | El plan nunca estaría vacío, y quien lo revisa no distinguiría una rotación del ruido |

<a id="how-a-value-is-protected"></a>
## Cómo se protege un valor

![Diagrama de secuencia UML de un secreto: plan compara nombres y fechas; apply lee la variable, cifra el valor, lo envía una vez y lo oculta](../../_assets/diagrams/secret-lifecycle.svg)

[Abrir el código PlantUML](../../_assets/diagrams/sources/secret-lifecycle.puml)

- Solo se leen las variables que nombra un cambio planificado, cuando se aplica.
- El nombre de la variable se comprueba al cargar la configuración y otra vez al leer el valor, porque un
  plan guardado se puede editar.
- El valor se cifra en tu máquina con la clave pública del repositorio,
  entorno u organización, justo antes de enviarlo. Solo GitHub puede descifrarlo. El secreto
  de un webhook es la excepción: GitHub lo recibe como texto, así que solo lo protege HTTPS.
- En todo lo que imprime Octoform se buscan los valores que ha leído, y `[secret]` ocupa
  su lugar. Un valor de menos de cuatro caracteres no se busca.

Las variables se quedan en el entorno del proceso, igual que el token. No ejecutes otros
programas en el mismo paso.

<a id="risk"></a>
## Riesgo

Establecer un secreto es `sensitive`. Eliminar uno es `destructive`, porque GitHub no puede devolver
el valor; `apply` necesita
[`--allow-destructive`](../commands/apply.md#destructive-changes) para ello.

<a id="permissions"></a>
## Permisos

| Para gestionar | Permiso del token |
| --- | --- |
| Secretos de Actions de un repositorio | Secrets, en el repositorio |
| Secretos de un entorno | Environments, en el repositorio |
| Secretos de Dependabot de un repositorio | Dependabot secrets, en el repositorio |
| Secretos de Codespaces de un repositorio | Codespaces secrets, en el repositorio |
| Secretos de Actions de una organización | Secrets, en la organización |
| Secretos de Dependabot de una organización | Dependabot secrets, en la organización |
| Secretos de Codespaces de una organización | Codespaces secrets, en la organización |
| Secreto de un webhook | [Webhooks](webhooks.md#permissions) |

La lectura basta para planificar, salvo en los secretos de Codespaces de un repositorio, que GitHub lista
solo a un token que puede escribirlos. Un token clásico necesita `repo`, y `admin:org` para los secretos
de una organización.

Los secretos de Codespaces de una persona pertenecen a esa persona, y Octoform no los gestiona.
