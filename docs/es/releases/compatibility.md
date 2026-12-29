---
title: Qué se mantiene en 1.x
description: Los contratos que cumplen todas las versiones 1.x de Octoform, qué se puede añadir, qué no está cubierto y durante cuánto tiempo tienen soporte las versiones antiguas.
nav: Lo que se mantiene en 1.x
---

Desde la `1.0.0`, una versión menor o de parche nueva no rompe lo que se enumera
aquí. Un cambio que lo rompiera espera a la `2.0`.

| Contrato | En qué puedes confiar |
| --- | --- |
| [Configuración](../configuration/index.md), `version: 1` | Un fichero que carga sigue cargando y significa lo mismo. Las claves nuevas son opcionales |
| [Comandos y opciones](../commands/index.md) | Conservan sus nombres, sus valores y sus valores por defecto |
| [Estados de salida](../commands/execution-contract.md#exit-codes) | Del `0` al `5` conservan su significado |
| [Salida JSON](../commands/execution-contract.md#json-output), `schemaVersion: 2` | Un campo conserva su nombre, su tipo y su significado |
| [Códigos](../reference/codes.md), como `config.invalid` | Un código nunca se usa para otra cosa |
| [Librería](../reference/index.md#programmatic-api) | Lo que exporta la raíz del paquete conserva su nombre y acepta los mismos argumentos |

La carpeta [`reference/`](https://github.com/hector-ae21/octoform/tree/HEAD/reference) del repositorio guarda
estos contratos como ficheros. Una prueba compara cada cambio con los registrados para la `1.0.0`.
[ADR-015](../architecture/decisions/adr-015-compare-the-contract.md) explica cómo.

Desde `1.6.0`, ejecutar sin argumentos muestra la ayuda con estado de salida `0`; antes
era un error de uso, con estado `2`.

<a id="what-can-be-added"></a>
## Qué se puede añadir

Una versión menor puede añadir claves, comandos, opciones, campos de salida,
códigos, exportaciones y miembros de un tipo que devuelve Octoform.

En un programa que lea la salida:

- ignora un campo que no conozcas;
- trata un código que no conozcas según el estado de salida.

<a id="what-is-not-covered"></a>
## Qué no está cubierto

- **Texto escrito para personas**: mensajes, informes, preguntas y su
  presentación. En un script usa `--format json` y los códigos.
- **Un plan guardado en otra versión.** La versión que guardó un plan es la que lo
  aplica.
- **Qué peticiones se envían a GitHub**, cuántas y en qué orden.
- **Ficheros del interior del paquete** que la raíz del paquete no exporta.
- **Lo que decide GitHub.** Cuando GitHub elimina o cambia un ajuste, Octoform lo
  sigue en una versión menor, y el registro de cambios lo dice.

Otros tres cambios pueden llegar sin una versión mayor:

- **Una corrección de seguridad** puede rechazar algo que se aceptaba, cuando el
  problema es aceptarlo.
- **Una corrección de errores** puede cambiar un resultado que contradecía esta
  documentación.
- **Una versión de Node.js** puede dejar de tener soporte en una versión menor,
  cuando Node.js haya terminado el suyo.

<a id="how-something-is-retired"></a>
## Cómo se retira algo

1. Una versión menor lo anuncia en el [registro de cambios](changelog.md) y, cuando
   puede, avisa al usarlo. Sigue funcionando.
2. La siguiente versión mayor puede eliminarlo. El registro de cambios dice qué
   usar en su lugar.

<a id="where-10-runs"></a>
## Dónde funciona `1.0`

| Parte | Con soporte |
| --- | --- |
| Node.js | Para el paquete de npm, 22 o posterior. Se prueban las versiones 22, 24 y 26 |
| [Ejecutables](../getting-started/installation.md) | Desde `1.5.0`, sin Node.js: Linux, macOS y Windows en x64 y arm64. Los de Linux necesitan [glibc 2.28 o posterior y `libstdc++`](../getting-started/installation.md#linux-executables) |
| [Imagen de contenedor](../getting-started/installation.md) | Desde `1.5.0`, `linux/amd64` y `linux/arm64` |
| GitHub | `github.com`, con la versión `2026-03-10` de la API REST |
| Cuentas | Organizaciones y cuentas personales. Algunos ajustes solo existen en organizaciones, y cada página lo indica |

<a id="older-versions"></a>
## Versiones antiguas

La `1.x` más reciente recibe funciones y correcciones. La `0.x` no recibe más
correcciones, ni siquiera de seguridad:
[actualiza a `1.0`](updating.md#updating-to-100). Las configuraciones, los comandos
y la salida de la `0.9` no necesitan ningún cambio.

La [política de seguridad](https://github.com/hector-ae21/octoform/blob/v1.x/.github/SECURITY.md)
indica qué versiones tienen soporte. Los ficheros publicados con la `1.0.0`
anunciaban un año más para la `0.x`. Ya no es así.
