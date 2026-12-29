---
title: Visión
description: El problema que resuelve Octoform 1.x, a quién sirve, qué hace y qué no, y las restricciones bajo las que funciona.
---

<a id="the-problem"></a>
## El problema

Una plantilla de repositorio da forma a los repositorios que van a existir. No hace
nada por los que ya existen, y es en esos donde los ajustes se separan: una regla de
rama que falta aquí, un permiso más amplio de lo previsto allá, y ningún registro de
cuál era la intención.

Las páginas de ajustes de GitHub responden a cómo es un repositorio ahora. No
responden a cómo debería ser, ni comparan las dos cosas.

<a id="the-answer"></a>
## La respuesta

Octoform guarda la intención en YAML revisado, la compara con lo que tiene GitHub y
muestra la diferencia como un plan. Escribe después de que alguien apruebe ese plan,
o sin preguntar cuando la ejecución dice `--yes`. Eliminar algo necesita su propia
autorización.

| Afirmación | A qué compromete al producto |
| --- | --- |
| Revisar antes de modificar | `audit` y `plan` nunca escriben. `apply` muestra su plan y pregunta primero, salvo que la ejecución diga `--yes`. |
| Omitir significa no gestionar | Un ajuste que la política no menciona se deja como está. |
| La incertidumbre bloquea los cambios | Un valor que no se ha podido leer se notifica, no se adivina. |
| Configuración neutral respecto al propietario | Los nombres, los tipos y las convenciones viven en YAML, nunca en el código fuente. |
| La capacidad se deduce de la evidencia | Lo que puede usar una cuenta sale de las respuestas de GitHub, no del nombre de su plan comercial. |

<a id="who-it-is-for"></a>
## Para quién es

- Personas que mantienen varios repositorios y quieren que sigan una misma política.
- Organizaciones que necesitan que sus propios ajustes, equipos y conjuntos de reglas
  se revisen como el código.
- Equipos que separan la revisión de un cambio de su ejecución, en una pipeline o
  entre personas.
- Aplicaciones que necesitan la misma planificación y aplicación en forma de
  biblioteca.

[Partes interesadas](stakeholders.md) enumera sus preocupaciones, y
[actores y casos de uso](actors-and-use-cases.md), los roles que desempeñan.

<a id="main-features"></a>
## Funciones principales

| Función | Casos de uso |
| --- | --- |
| Comprobar, convertir y explicar una configuración sin contactar con GitHub | [UC-01](use-cases/validate-configuration.md), [UC-02](use-cases/migrate-configuration.md), [UC-03](use-cases/inspect-configuration.md) |
| Informar de qué admite una cuenta, quién está en ella, qué repositorios incumplen una regla de auditoría y qué apps están instaladas | [UC-04](use-cases/inspect-capabilities.md), [UC-05](use-cases/audit-repositories.md), [UC-12](use-cases/inspect-members.md), [UC-17](use-cases/inspect-apps.md) |
| Planificar y aplicar ajustes de repositorios y organizaciones | [UC-06](use-cases/plan-changes.md), [UC-08](use-cases/apply-plan.md) |
| Cambiar un ajuste en la configuración y en GitHub con un solo comando | [UC-18](use-cases/edit-configuration.md) |
| Guardar un plan para revisarlo y aplicar después exactamente ese plan | [UC-07](use-cases/save-plan.md), [UC-09](use-cases/apply-saved-plan.md) |
| Dar un tipo a los repositorios y registrarlo como propiedad personalizada | [UC-10](use-cases/classify-repositories.md), [UC-11](use-cases/sync-properties.md) |
| Actuar una vez sobre un workflow, una ejecución, un runner, una entrega de webhook o un límite de interacción | [UC-16](use-cases/run-operation.md) |
| Invitar, quitar o convertir a un miembro de una organización | [UC-13](use-cases/invite-member.md), [UC-14](use-cases/remove-member.md), [UC-15](use-cases/convert-member.md) |

Una configuración puede gobernar varias cuentas, personales o de organización. Los
ajustes que puede gestionar aparecen en la
[referencia de configuración](../../configuration/index.md).

<a id="what-it-does-not-do"></a>
## Lo que no hace

| No se hace | Consecuencia |
| --- | --- |
| Crear o eliminar repositorios | Un nombre de la configuración que GitHub no tiene no se crea. |
| Deshacer una aplicación | No hay comando de reversión. El camino de vuelta es corregir el fichero y volver a aplicar. |
| Tratar el fichero como un inventario | Un recurso que no está declarado no se elimina, y la eliminación se escribe de forma explícita. La excepción es un equipo hijo, que GitHub elimina junto con su padre: consulta [LIM-13](../verification/risks-and-limits.md#limits). |
| Sobrescribir ficheros | Un fichero semilla se crea cuando falta y nunca se actualiza. |
| Decidir desde un fichero quién pertenece a una organización | La pertenencia se cambia con un comando, persona a persona. |
| Ejecutarse como servicio | No hay servidor, base de datos ni programación. La programación la pone una pipeline. |
| Gestionar lo que no enumera | Los paquetes, los proyectos y muchas otras áreas quedan fuera de esta versión. La [superficie de la API](../../reference/github-api-surface.md) registra cada operación. |

<a id="constraints"></a>
## Restricciones

- Node.js 22 o posterior para el paquete de npm. Se prueban las versiones 22, 24 y
  26. Los ejecutables y la imagen de contenedor incluyen Node.js.
- Solo GitHub.com: ningún ajuste selecciona otra dirección de API.
- Lo que una ejecución puede leer y cambiar está limitado por su token y por los
  permisos de GitHub.
- GitHub aplica cada petición por separado. Un grupo de cambios no es una
  transacción.
- El producto lo mantiene una sola persona, bajo la licencia MIT.

<a id="sources"></a>
## Fuentes

[`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md), [`CONTRIBUTING.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CONTRIBUTING.md), [`.github/SECURITY.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/SECURITY.md),
[`package.json`](https://github.com/hector-ae21/octoform/blob/v1.0.0/package.json) y [`src/cli-contract.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/cli-contract.ts) en la versión `1.0.0`.
