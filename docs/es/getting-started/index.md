---
title: Primeros pasos
description: Pasa de un entorno limpio a un plan de Octoform revisado y a un primer cambio aprobado de forma deliberada.
nav: Introducción
---

Gana confianza antes de conceder acceso de escritura. Este recorrido empieza con
una versión exacta del paquete y un plan acotado de solo lectura, y después
introduce `apply`, solo cuando el estado deseado y el observado están claros.

¿Usas GitLab? [Kitsuform](https://docs.harrechea.dev/kitsuform/) es la
herramienta para eso; sus ficheros de política no son intercambiables con los de
Octoform.

> [!NOTE]
> **Punto de partida seguro:** las cuatro primeras etapas no cambian GitHub. La
> última modifica únicamente el repositorio y el ajuste que revisas de forma
> explícita.

<a id="journey"></a>
## Recorrido

<!-- cards steps -->

1. **[Instala Octoform](installation.md)**

   <a id="install-octoform"></a>
   *Entorno de ejecución*

   Fija el paquete documentado, elige cómo invocarlo y verifica el ejecutable.

   [Preparar la CLI](installation.md)

2. **[Autentícate de forma segura](authentication.md)**

   <a id="authenticate-safely"></a>
   *Identidad*

   Elige una credencial para uso interactivo o automatizado y exponla solo al
   proceso actual.

   [Elegir la autenticación](authentication.md)

3. **[Escribe una política](first-policy.md)**

   <a id="write-one-policy"></a>
   *Intención*

   Declara un único valor gestionado y deja intactos todos los ajustes del
   repositorio que omitas.

   [Crear la primera política](first-policy.md)

4. **[Genera un plan](first-plan.md)**

   <a id="produce-a-plan"></a>
   *Evidencia*

   Lee el estado de GitHub, acota la selección de repositorios e interpreta los
   cambios, los avisos y los bloqueos por capacidad.

   [Revisar el primer plan](first-plan.md)

5. **[Aplica y verifica](safe-apply.md)**

   <a id="apply-and-verify"></a>
   *Cambio*

   Aprueba el plan exacto, confirma el resultado y vuelve a planificar para
   demostrar que el estado deseado ha convergido.

   [Aplicar con criterio](safe-apply.md)

6. **[Entiende el modelo](../concepts/index.md)**

   <a id="understand-the-model"></a>
   *Modelo*

   Aprende por qué los valores omitidos no se gestionan, cómo se resuelve la
   precedencia y por qué una operación incierta se bloquea en lugar de adivinarse.

   [Leer los conceptos básicos](../concepts/index.md)

<!-- /cards -->

<a id="what-you-need"></a>
## Qué necesitas

| Requisito | Mínimo | Para qué |
| --- | --- | --- |
| Node.js | `20` | Ejecutar el paquete ESM de línea de comandos |
| Propietario de GitHub | Cuenta personal u organización | Identificar el propietario de los repositorios que se inspeccionan |
| Credencial de GitHub | Acceso de lectura a los repositorios seleccionados | Obtener el estado observado y la evidencia de capacidades |
| Fichero YAML local | Una política explícita | Declarar solo el estado que Octoform puede gestionar |

Usa un repositorio desechable o de bajo riesgo para la primera aplicación. Conviene
que sea representativo; no hace falta un repositorio crítico de producción para
aprender el flujo de trabajo.

<a id="where-to-go-afterwards"></a>
## Adónde ir después

- Usa los [ejemplos validados](../examples/index.md) como punto de partida para
  políticas más amplias.
- Sigue el [procedimiento operativo completo de plan y apply](../guides/plan-and-apply.md)
  antes de usarlo de forma habitual.
- Traslada las comprobaciones periódicas a la [automatización de CI/CD](../automation/index.md).
- Consulta la [referencia de configuración](../configuration/index.md) para ver
  los campos exactos, la precedencia y la aplicabilidad.
