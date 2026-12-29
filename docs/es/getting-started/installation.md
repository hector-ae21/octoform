---
title: Instalar Octoform
description: Instala un parche verificado de Octoform 1.x desde npm, con Homebrew o Scoop, como ejecutable o como imagen de contenedor.
---

Elige la línea de documentación `MAJOR.MINOR` que corresponde al paquete y fija
después un parche exacto. Esta página verifica actualmente la `1.6.0`; el
[registro de cambios](../releases/changelog.md) indica cuándo empiezan a
aplicarse las indicaciones específicas de cada parche.

<a id="choose-an-invocation-model"></a>
## Elige una forma de invocarlo

<!-- tabs -->

#### npm

Octoform `1.x` requiere Node.js 22 o posterior. Usa una versión de Node.js con
soporte en desarrollo local y en la automatización.

```console
node --version
npm --version
```

<!-- tabs -->

#### Ejecutar sin instalar globalmente

Úsalo para evaluarlo, en trabajos de CI y para tareas de administración
ocasionales:

```console
npx --yes @hector21/octoform@1.6.0 --help
```

#### Instalar en un proyecto

Úsalo cuando un repositorio es dueño de su automatización de gobernanza y de
su fichero de bloqueo:

```console
npm install --save-dev --save-exact @hector21/octoform@1.6.0
npx octoform --help
```

#### Instalar globalmente

Úsalo en una estación de trabajo controlada por un administrador donde las
actualizaciones de paquetes globales son deliberadas:

```console
npm install --global @hector21/octoform@1.6.0
octoform --help
```

<!-- /tabs -->

Para actualizar, usa el mismo comando con la versión nueva.

#### Homebrew

*Disponible desde 1.5.0.* Para macOS y Linux. No necesita Node.js. En Linux instala
el ejecutable, con los [requisitos](#linux-executables) de más abajo.

```console
brew install hector-ae21/tap/octoform
octoform --version
```

Para actualizar:

```console
brew update
brew upgrade hector-ae21/tap/octoform
```

#### Scoop

*Disponible desde 1.5.0.* Para Windows. No necesita Node.js.

```console
scoop bucket add hector-ae21 https://github.com/hector-ae21/scoop-bucket
scoop install hector-ae21/octoform
octoform --version
```

Para actualizar:

```console
scoop update
scoop update octoform
```

#### Ejecutable

*Disponible desde 1.5.0.* No necesita Node.js. Cada
[release](https://github.com/hector-ae21/octoform/releases) tiene un archivo para
cada sistema (`linux`, `macos`, `windows`) y procesador (`x64`, `arm64`), y un
fichero `SHA256SUMS`. Descarga el archivo de tu máquina y `SHA256SUMS` en la misma
carpeta, comprueba el archivo y descomprímelo. Cambia el nombre del archivo por el
del sistema y el procesador que hayas descargado.

<!-- tabs -->

#### Linux

```console
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf octoform-1.6.0-linux-x64.tar.gz
./octoform --version
```

#### macOS

```console
shasum -a 256 --check --ignore-missing SHA256SUMS
tar -xzf octoform-1.6.0-macos-arm64.tar.gz
./octoform --version
```

#### Windows

```powershell
$file = 'octoform-1.6.0-windows-x64.zip'
$expected = (Select-String -Path SHA256SUMS -SimpleMatch $file).Line.Split(' ')[0]
(Get-FileHash $file -Algorithm SHA256).Hash -eq $expected
Expand-Archive $file -DestinationPath octoform
.\octoform\octoform.exe --version
```

<!-- /tabs -->

En Linux y macOS la comprobación muestra `OK` para el archivo; en Windows muestra
`True`. No uses un archivo que no la supere. Después pon `octoform` en una carpeta
de tu `PATH`.

Los ejecutables de Windows y macOS no tienen firma de pago, así que el sistema puede
mostrar un aviso. Ignoran `NODE_OPTIONS`; `NODE_EXTRA_CA_CERTS` funciona como con el
paquete de npm.

Para actualizar, descarga y comprueba el archivo nuevo y sustituye el fichero.

#### Imagen de contenedor

*Disponible desde 1.5.0.* La imagen es para `linux/amd64` y `linux/arm64`. Se publica
como `ghcr.io/hector-ae21/octoform`, y como `hectorarrechea/octoform` en Docker Hub.
Ejecútala en la carpeta de tu configuración:

```console
docker run --rm -v "$PWD:/work" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.0 plan
```

La imagen se ejecuta como el usuario 1000. Para que `init`, `plan --out` o `edit`
puedan escribir un fichero en tu carpeta en Linux, añade `--user`:

```console
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.0 plan --out plan.json
```

Pasa cada variable `OCTOFORM_SECRET_` que nombre una política con su propio `-e`.

La imagen no tiene `git`, así que ahí
[`config migrate`](../commands/config.md#config-migrate) no puede comprobar si los
ficheros tienen cambios sin confirmar, y `--write` se niega.

Para ejecutarla desde un workflow, consulta
[la imagen de contenedor en un paso](../automation/index.md#run-the-container-image-in-a-step).

Para actualizar, cambia la etiqueta por la versión nueva.

<!-- /tabs -->

<a id="linux-executables"></a>
## Ejecutables de Linux

Los ejecutables de Linux, también el que instala Homebrew, necesitan glibc 2.28 o
posterior y `libstdc++` (GCC 5.1 o posterior), como los tienen Debian 10, Ubuntu
20.04 y posteriores. En Alpine, usa la imagen de contenedor. Los ejecutables de
1.5.0 necesitaban además `libatomic`, que muchos sistemas no tienen: actualiza a
1.5.1.

<a id="verify-what-will-run"></a>
## Verifica qué se va a ejecutar

La salida de la ayuda debe mostrar `audit`, `plan`, `apply`, `classify`,
`properties sync`, `config`, `inspect` y `members`. No imprime la versión:
`octoform --version` sí. Si el shell
resuelve una instalación distinta, revisa la ruta del ejecutable o usa la forma
`npx` con la versión totalmente fijada.

> [!NOTE]
> **Versiones de la documentación y del paquete**
>
> El selector indica `1.x` para todas las versiones desde la `1.0.0`. Lo que
> llegó después lo señala con **Disponible desde**. Los ejemplos usan la versión
> exacta con la que se comprobó esta documentación.

<a id="next-step"></a>
## Siguiente paso

[Elige y expón una credencial de GitHub](authentication.md).
