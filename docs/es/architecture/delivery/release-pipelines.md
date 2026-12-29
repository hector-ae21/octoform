---
title: Pipelines de publicación
description: Entiende las versiones inmutables del paquete de Octoform y cómo se publica la documentación.
---

La publicación de la aplicación está automatizada, y la versión exacta del paquete identifica un
ejecutable inmutable.

<a id="application-release"></a>
## Publicación de la aplicación

![Diagrama de secuencia UML de una publicación: fusión revisada, versión comprobada y etiquetada, ejecutables compilados para cada plataforma, publicación de confianza en npm, GitHub Release e imagen de contenedor](../../../_assets/diagrams/release-pipelines.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/release-pipelines.puml)

La verificación completa se ejecuta en cada pull request, en Node.js 22, 24 y 26.
Después, una fusión revisada en la rama de versión comprueba los metadatos de la
versión y crea una etiqueta de Git anotada. El workflow de publicación arranca con
esa etiqueta: comprueba que coincide con la versión del paquete, que la versión no
se publicó desde otro commit y que los ficheros de referencia generados están al
día. Después compila y prueba el ejecutable de cada sistema y procesador en un
runner propio; todos tienen que salir bien antes de publicar nada. Publica en npm
mediante la publicación de confianza con OIDC y con procedencia, crea la GitHub
Release y adjunta los ejecutables y los ficheros de referencia con sus sumas de
comprobación. Después de npm, compila la imagen para `linux/amd64` y
`linux/arm64` y la sube a GitHub Container Registry y después a Docker Hub.

<a id="documentation"></a>
## Documentación

La documentación está en [`docs/`](https://github.com/hector-ae21/octoform/tree/HEAD/docs) del mismo repositorio, en inglés y en español. Se
comprueba en cada pull request y se publica en <https://docs.harrechea.dev/es/octoform/>. El sitio
muestra la versión actual.

Consulta [Versiones](../../releases/index.md) para ver el contrato de versiones de cara al lector.
