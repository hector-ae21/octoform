---
title: Ejemplos validados
description: Elige y descarga una configuración completa de Octoform 1.x para un flujo de gobernanza concreto.
nav: Catálogo de ejemplos
---

Cada configuración raíz de este catálogo se carga con Octoform en cada pull
request. Los
propietarios y repositorios son ficticios a propósito.

> [!TIP]
> **Empieza con un plan**
>
> Sustituye el propietario de muestra, proporciona un token con el alcance
> adecuado y ejecuta `octoform plan` antes de plantearte `apply`.

<!-- cards -->

- **[Organización](organization.md)**

  <a id="organization"></a>
  Gobierna la propia cuenta (perfil, políticas de miembros, propiedades
  personalizadas y conjuntos de reglas de organización) en el mismo plan revisado
  que sus repositorios.

  [Abrir la política de organización](organization.md)

- **[Equipos y accesos](teams-and-access.md)**

  <a id="teams-and-access"></a>
  Declara los equipos y su anidamiento, quién está en cada uno, quién tiene un rol de
  organización y a qué puede llegar cada uno.

  [Abrir la política de equipos y accesos](teams-and-access.md)

- **[Varios propietarios](multi-owner.md)**

  <a id="multi-owner"></a>
  Gobierna una organización y una cuenta personal desde un solo documento, con la
  política compartida escrita una sola vez.

  [Abrir la política de varios propietarios](multi-owner.md)

- **[Plan revisado](reviewed-plan.md)**

  <a id="reviewed-plan"></a>
  Separa la aprobación de un cambio de su ejecución mediante un plan guardado que se
  niega a desviarse entre ambas.

  [Abrir la política de plan revisado](reviewed-plan.md)

- **[Política mínima](minimal.md)**

  <a id="minimal-policy"></a>
  Gestiona un ajuste de merge en todos los repositorios seleccionados. Es la
  configuración más pequeña que produce un plan con modificaciones.

  [Abrir la política mínima](minimal.md)

- **[Solo auditoría](audit-only.md)**

  <a id="audit-only"></a>
  Informa de los metadatos públicos que faltan sin declarar ajustes deseados de
  repositorio ni hacer posible ninguna modificación.

  [Abrir la política de solo auditoría](audit-only.md)

- **[Cuenta personal](personal-account.md)**

  <a id="personal-account"></a>
  Clasifica repositorios a partir de evidencia local y usa conjuntos de reglas de
  repositorio sin depender de las propiedades personalizadas de organización.

  [Abrir la política de cuenta personal](personal-account.md)

- **[Patrones de ramas](branch-patterns.md)**

  <a id="branch-patterns"></a>
  Compara el token de rama por defecto, las ramas exactas, los patrones glob y un
  conjunto fijo de ramas mantenidas.

  [Abrir los ejemplos de patrones de ramas](branch-patterns.md)

- **[Auditoría programada](scheduled-audit.md)**

  <a id="scheduled-audit"></a>
  Usa una política que se limita a observar aunque alguien invoque `apply` contra el
  mismo fichero.

  [Abrir la política de auditoría programada](scheduled-audit.md)

- **[Ajustes predefinidos compartidos](shared-presets.md)**

  <a id="shared-presets"></a>
  Compón políticas de proyecto y de seguridad neutrales respecto al propietario desde
  configuraciones raíz de organizaciones o cuentas personales.

  [Abrir el ejemplo de ajustes compartidos](shared-presets.md)

<!-- /cards -->

<a id="what-validation-proves"></a>
## Qué demuestra la validación

`npm run examples:check` carga cada fichero raíz, resuelve sus
importaciones y rechaza las configuraciones no válidas. La validación demuestra la
compatibilidad con el Octoform del mismo repositorio; no demuestra que la
política de muestra sea adecuada para un repositorio, token o plan de GitHub en
particular.

En los dos ejemplos de organización demuestra menos de lo habitual, y merece la
pena conocer la diferencia. Cargar un fichero establece que cada clave está escrita
como la admite la versión. No puede establecer a qué llegaría un
`base_permission` o una condición `~ALL` en *tu* organización; eso solo puede
hacerlo un plan contra esa organización, y por eso ambos ejemplos dicen que
ejecutes uno primero.
