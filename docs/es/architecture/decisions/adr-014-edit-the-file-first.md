---
title: "ADR-014: Editar primero la configuración y después GitHub"
description: Por qué octoform edit escribe el fichero de configuración antes de cambiar GitHub, y solo las líneas de un ajuste.
nav: ADR-014 Primero se edita el fichero
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.9.0` |
| Fecha de la decisión | 2026-12-25 |

<a id="context"></a>
## Contexto

Para un cambio pequeño, editar un fichero y ejecutar `apply` es lento. Quien
tiene prisa cambia GitHub a mano. Entonces el fichero queda mal y el siguiente
`apply` deshace el cambio.

Un comando puede hacer el cambio en los dos sitios. Entonces escribe un fichero
que mantienen personas, con sus comentarios y su orden, y puede detenerse entre
las dos escrituras.

<a id="decision"></a>
## Decisión

`octoform edit` es el comando que escribe el estado deseado. `plan`, `apply` y
`config validate` nunca lo hacen.

- **Primero el fichero.** La edición se valida y se planifica en memoria, se
  muestra y se confirma. Después se escribe el fichero y después GitHub.
- **Solo las líneas del ajuste.** El texto se edita en su sitio. El resultado se
  vuelve a leer y tiene que ser igual a la configuración anterior más la edición.
- **Solo un repositorio o una organización.** `defaults`, `types` y `policies`
  llegan más lejos de lo que dice el comando, así que los edita una persona.
- **Solo los cambios que causa la edición.** Lo que estaba pendiente de antes se
  cuenta y se deja para `apply`.

<a id="consequences"></a>
## Consecuencias

- Tras cualquier fallo, el fichero dice lo que se quería y `plan` muestra lo que
  falta.
- Ejecutar el comando otra vez no cambia nada.
- Un valor escrito mediante un ancla, un alias o una clave de fusión hay que
  editarlo a mano.
- Un ajuste cuya diferencia pendiente comparte una petición con la edición hay que
  aplicarlo antes.
- Un conjunto de reglas no se puede borrar con un comando, porque la configuración
  no puede expresarlo.
- GitHub se lee otra vez después de una pregunta, porque la respuesta puede tardar. Con `--yes` no hay
  pregunta ni segunda lectura.
- Un fichero importado puede estar compartido con otra configuración, así que el comando lo dice, y
  `--format json` informa `imported`.

<a id="alternatives-considered"></a>
## Alternativas consideradas

| Alternativa | Por qué no |
| --- | --- |
| Escribir el fichero después de GitHub | Cuando falla la segunda escritura, el siguiente `apply` deshace el cambio |
| Leer y escribir el documento entero | Reformatea líneas que nadie pidió cambiar |
| Editar la capa de la que viene el valor | Un cambio en un repositorio se convierte en un cambio en todos los que comparten la capa |
| Rechazar un fichero con cambios sin confirmar en Git | El segundo comando seguido fallaría, y haría falta Git |

<a id="evidence"></a>
## Evidencia

- [`docs/decisions/0003-editing-the-configuration.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/docs/decisions/0003-editing-the-configuration.md), el registro en el repositorio
- [`src/commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts), el orden de los pasos
- [`src/config/edit/text.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/edit/text.ts), el editor del texto
- [`scripts/verify-source-policy.mjs`](https://github.com/hector-ae21/octoform/blob/v1.0.0/scripts/verify-source-policy.mjs), que impide a los demás comandos escribir la configuración
