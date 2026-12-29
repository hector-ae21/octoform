---
title: Carga de la configuración
description: Sigue las rutas de configuración de Octoform a través de las importaciones recursivas, la composición y la validación.
---

La carga convierte un grafo de documentos YAML en un único `Config` normalizado
antes de que empiece el descubrimiento de repositorios.

![Diagrama de actividad UML: ruta raíz, importaciones, rutas de semillas, composición, comprobaciones de credenciales, tipos y semillas, y salida normalizada](../../../_assets/diagrams/configuration-loading.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/configuration-loading.puml)

<a id="invariants"></a>
## Invariantes

- Las rutas de importación y los orígenes de los ficheros semilla se resuelven
  respecto al fichero que los declara.
- Las importaciones se componen en el orden en que se declaran; el documento que
  las declara se superpone a ellas.
- Un preset puede omitir la cuenta, pero la raíz resuelta debe nombrar al menos
  una: un único `owner` o un mapa `owners`, que requiere `version: 1`. Se
  rechazan dos ficheros que nombren propietarios únicos distintos.
- Junto a `owners`, un bloque `repos` debe ir dentro de una cuenta. En la raíz se
  rechaza, porque un nombre suelto no diría de quién es el repositorio.
- Cada clave se comprueba contra la forma conocida; una desconocida se informa
  con el nombre conocido más parecido.
- Una clave o un valor con la forma de una credencial emitida se rechaza, y el
  mensaje no lo repite.
- Cada política con nombre que use una capa debe estar declarada, sin ciclos.
- Un fichero semilla debe ser un fichero normal que se pueda leer. Su ruta real
  está dentro del directorio del fichero que lo declara y fuera de `.git`.
- Un nombre que sea `.` o `..`, y una ruta de fichero con un segmento así, se
  rechazan cuando [una petición los llevaría](../../configuration/index.md#names-and-paths).
- Un fichero importado debe terminar en `.yml`, `.yaml` o `.json`.
- Las importaciones circulares fallan mostrando la cadena activa en lugar de
  recorrerse en silencio.
- Los tipos de repositorio explícitos deben nombrar entradas presentes en `types`.
- Cualquier fallo de carga ocurre antes de las lecturas o escrituras en GitHub y
  sale con `2`.

El cargador resuelve documentos, no la política de cada repositorio. Los valores
por defecto, los tipos y los campos de repositorios con nombre siguen separados
hasta la [resolución de políticas](policy-resolution.md).
