---
title: octoform config
description: Valida una configuración sin conexión y convierte un fichero de un solo propietario a la forma de varios propietarios.
nav: Comandos de configuración
---

Para cambiar un ajuste desde la línea de comandos, usa [`octoform edit`](edit.md).

Los dos subcomandos funcionan sin conexión. Leen ficheros, los resuelven e imprimen
lo que encuentran. Ninguno contacta con GitHub ni necesita un token.

```console
octoform config validate --config octoform.yml
octoform config migrate  --config octoform.yml
octoform config migrate  --config octoform.yml --write
```

## `config validate`

Carga la configuración exactamente como lo haría un comando que habla con GitHub
(sigue las importaciones, incorpora las políticas con nombre y aplica la
precedencia) e informa de lo que se ha resuelto, o del primer error y dónde está.

```text
octoform.yml is valid (configuration contract version 1).

2 owner(s):
  example-org       (3 type(s), 4 repo entry/entries declared)
  example-personal  (0 type(s), 1 repo entry/entries declared)
```

Es la comprobación más rápida en una pull request, porque no necesita credenciales
ni red. Cada error que notifica nombra el fichero y la ruta YAML: una clave
desconocida con la declarada más parecida, un valor de tipo incorrecto, un ciclo de
importaciones o de políticas con la cadena que lo produce, una referencia a una
política que nunca se declaró, un valor con forma de credencial y un propietario
declarado que no es un login de cuenta de GitHub.

Esta última comprobación importa más de lo que parece. A la API se le pregunta por
cada propietario declarado por su login, así que uno que lleve un separador de ruta,
un carácter de control, un guion al principio o al final o un homoglifo que
simplemente se parece a la cuenta que querías se detecta aquí, con el motivo, en
lugar de devolver un `404` opaco varias peticiones después de empezar la ejecución.

Termina con `0` cuando la configuración es válida y con `2` cuando no lo es.

## `config migrate`

Convierte un fichero de un solo propietario, en el que la cuenta se nombra en un
campo `owner` de la raíz, a la forma de varios propietarios, en la que las cuentas
son claves bajo `owners`. El resultado es equivalente: los mismos repositorios
resuelven a la misma política.

Por defecto muestra una vista previa, imprimiendo el documento convertido sin tocar
nada:

```console
octoform config migrate --config octoform.yml
```

`--write` actualiza el fichero en su sitio. Se conservan los comentarios, el orden y
el formato: la conversión mueve bloques, no vuelve a serializar el documento. Como
reescribe ficheros que se espera que mantengas bajo control de versiones, se niega a
ejecutarse cuando alguno tiene cambios sin confirmar en un árbol de trabajo de git,
de modo que la conversión siempre se puede revisar como un diff. No se escribe nada
salvo que se puedan escribir todos los ficheros y, si falla una escritura posterior,
los ya escritos se restauran.

*Desde 1.5.2* también se niega cuando `git` no se puede ejecutar o falla, porque
entonces no puede comprobar los ficheros. No escribe nada y sale con `2`. Un fichero
que `git` indica que está fuera de un árbol de trabajo se escribe como antes, y la
ejecución dice que no se ha comprobado nada.

Un fichero que ya declara `owners` no necesita migración y se notifica así, con
código de salida `2`.

> [!WARNING]
> **En la imagen de contenedor**
>
> La [imagen](../getting-started/installation.md) no tiene `git`, así que ahí
> `--write` se niega y no escribe nada. Ejecuta `config migrate` sin `--write` y
> guarda tú el resultado impreso, o ejecuta `--write` fuera de la imagen.
>
> En 1.5.0 y 1.5.1 ahí sí sobrescribía los ficheros, incluidos los cambios sin
> confirmar.

<a id="imports-that-bind-bare-repository-names"></a>
### Importaciones que asocian nombres de repositorio sin cualificar

Un bloque `repos` en la raíz de un fichero importado se acepta junto a `owner`, pero
se rechaza junto a `owners`: un nombre de repositorio sin cualificar no identifica
nada cuando puede haber más de una cuenta en juego. Por eso la migración convierte
también esas importaciones, moviendo el bloque bajo la cuenta que declara el fichero
raíz. La vista previa imprime cada fichero que cambiaría, cada uno bajo un
encabezado `# <path>`.

Las importaciones que no tienen repositorios en su raíz (que declaran `types`,
`classify`, `audit` o `defaults`) se dejan como están. Una importación que declara a
la vez `owners` y un `repos` de raíz se rechaza, porque no se puede saber a qué
cuenta pertenecen esos repositorios; mueve ese bloque a mano.

> [!NOTE]
> **Cambiado en 0.5.0**
>
> La `0.4.1` rechazaba toda la migración cuando una importación declaraba `repos`
> en su raíz, y la `0.4.0` producía un fichero que no cargaba.

> [!WARNING]
> **Corregido en 0.5.1**
>
> Un bloque `organization` en la raíz se mueve bajo la cuenta junto con las demás
> claves de ámbito de cuenta. La `0.5.0` lo dejaba en la raíz.

La migración es opcional. Un fichero de un solo propietario conserva exactamente su
significado en esta versión y produce los mismos planes; consulta la
[composición de documentos](../configuration/document-composition.md).
