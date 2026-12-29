---
title: "ADR-012: Un adaptador para cada familia de recursos"
description: Por qué todo lo relativo a un recurso que gestiona Octoform vive en un adaptador, detrás de un registro que los comprueba en conjunto.
nav: ADR-012 Un adaptador por recurso
---

| Atributo | Valor |
| --- | --- |
| Estado | En vigor en `1.0.0` |
| Primera evidencia pública | [`src/resources/registry.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/registry.ts), `0.6.0`, 2026-12-24 |
| Fecha de la decisión | 2026-12 |
| Documentado en | Comentarios del código |

<a id="context"></a>
## Contexto

Lo que Octoform sabía de un recurso, como un equipo o un conjunto de reglas,
estaba repartido entre el lector, el planificador, el aplicador y la tabla de
dependencias. Añadir un recurso suponía cambiarlos todos, y nada comprobaba que
coincidieran. Un recurso se podía leer y planificar y luego no llegar al código
que lo envía.

<a id="decision"></a>
## Decisión

Cada familia de recursos tiene un adaptador que declara sus claves, lee, compara,
escribe e indica su orden. Un registro los comprueba todos al arrancar el
programa: cada clave tiene un único dueño y el orden es posible. Un único motor
los hace pasar por cada ejecución y garantiza un resultado por cambio.

Estas reglas valen para todos los adaptadores:

1. La comparación recibe todo lo que necesita. Nunca habla con GitHub.
2. Lo que no se ha podido leer se marca como ilegible, nunca como un valor ausente, y un cambio que
   dependa de ello se bloquea indicando el motivo. La excepción es una lectura que solo dice qué
   rompería un cambio, como la de los ficheros de workflow al renombrar la rama por defecto o con la
   configuración por defecto de code scanning: el cambio se planifica con un aviso.
3. Una escritura devuelve a GitHub lo que de otro modo restablecería, incluido lo que Octoform no
   modela.
4. Cada cambio entregado a la parte de escritura vuelve con exactamente un resultado.
5. El contenido de una petición es JSON sin más, así que un plan guardado lleva todo lo que `apply`
   necesita.
6. Cada clave de un plan pertenece a exactamente un adaptador. El registro rechaza dos dueños para una
   clave, y una prueba rechaza una clave sin ninguno.

El orden del registro es el orden de las escrituras, alterado solo lo que exijan las dependencias
declaradas, de modo que el mismo plan envía siempre las mismas peticiones en el mismo orden. Un ciclo o
un nombre desconocido se rechazan al construir el registro. Una familia puede tener además un paso para
toda la cuenta, para cambios de varios repositorios que pueden compartir una petición. Se ejecuta antes
que cualquier repositorio y solo toma cambios que no esperan por nada en su repositorio y por los que
nada espera allí.

<a id="consequences"></a>
## Consecuencias

- Un recurso nuevo es una carpeta y una línea en el registro.
- Las mismas pruebas se ejecutan contra todos los adaptadores: el silencio no lee
  nada, una lectura fallida bloquea y nunca adivina, un segundo plan después de
  un apply está vacío.
- La comparación sigue sin necesitar red, porque solo las partes de lectura y
  escritura reciben un cliente.
- Lo que necesitan varias familias, como resolver un nombre, vive en módulos
  compartidos. Un adaptador que se los salta repite sus errores, así que una
  revisión tiene que comprobarlo.
- Algunas familias comparten una petición: la mayoría de los ajustes de un repositorio viajan en un solo
  `PATCH`. Forman un único adaptador dueño de varios grupos de claves, porque separarlos costaría más
  peticiones y perdería el resultado compartido.
- La protección clásica de ramas y los conjuntos de reglas de un repositorio forman un solo adaptador,
  porque una rama no debe regirse por ambos y el rechazo lee los dos.

<a id="alternatives-considered"></a>
## Alternativas consideradas

| Alternativa | Por qué no |
| --- | --- |
| Mantener los módulos y escribir una lista de comprobación | Nada falla cuando se olvida un paso |
| Clases con herencia | Las familias comparten un contrato, no una implementación. Unos objetos simples que cumplen una interfaz son más fáciles de probar función a función |
| Extensiones cargadas en tiempo de ejecución | Nadie ha pedido familias de terceros, y cargar código desde una configuración que tiene un token de administrador es un riesgo que necesitaría su propia decisión |

<a id="evidence"></a>
## Evidencia

- [`resource-conformance.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-conformance.test.ts) ejecuta las pruebas comunes contra todos los adaptadores
- [`resource-ownership.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-ownership.test.ts) comprueba que cada clave tiene un único dueño
- [`resource-engine.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resource-engine.test.ts) comprueba el orden y los resultados
