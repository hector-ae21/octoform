---
title: Glosario
description: Una definición precisa de cada término que usa la documentación de Octoform 1.x.
---

Cada término tiene un solo significado en estas páginas. Los nombres en `code` son
tipos del [modelo de dominio](../software/domain-model.md) o claves de la
configuración.

<a id="accounts-and-scope"></a>
## Cuentas y alcance

| Término | Definición |
| --- | --- |
| Cuenta | Una organización de GitHub o una cuenta de usuario personal. |
| Propietario | Una cuenta que la configuración declara, por su login, en `owner` o `owners`. También es la palabra de GitHub para un administrador de la organización; en ese caso estas páginas dicen *propietario de la organización*. |
| Clase de propietario | Si una cuenta es una organización o una cuenta personal, según responde GitHub. |
| Identidad numérica | El número que GitHub asigna a una cuenta. Sobrevive a un cambio de nombre, así que un plan guardado lo registra. |
| Actor | En un plan, el login con el que actúa el token: una persona, o la cuenta de bot de una GitHub App. En los requisitos, un [rol](actors-and-use-cases.md) que interactúa con Octoform. |
| Selección | Las cuentas y los repositorios sobre los que trabaja una ejecución, después de las exclusiones y después de `--owner`, `--repo` y `--type`. |
| Ejecución acotada | Una ejecución con `--repo` o `--type`. Deja fuera los cambios de la propia organización. |

<a id="policy"></a>
## Política

| Término | Definición |
| --- | --- |
| Configuración | El fichero YAML que se le da a un comando, con todo lo que importa. |
| Política | Los valores deseados que se aplican a un repositorio o a la organización. |
| Política con nombre | Un conjunto reutilizable de valores bajo `policies` que una capa incluye por su nombre. |
| Capa | Un lugar que aporta valores: los valores por defecto de la raíz, los del propietario, el tipo, el repositorio. |
| Precedencia | El orden en el que se aplican las capas. La capa más específica prevalece, clave a clave. |
| Política efectiva | Lo que queda para un repositorio después de aplicar todas las capas. |
| Tipo | Un nombre para un grupo de repositorios que comparten una política. Se declara bajo `types` y se asigna a un repositorio en el fichero o mediante una propiedad personalizada. |
| Clasificación | Proponer un tipo para un repositorio a partir de reglas ordenadas sobre su visibilidad y sus ficheros. |
| Gestionado | Declarado con un valor, `false` incluido. Octoform lo compara y lo corrige. |
| No gestionado | No declarado, o cancelado con `null`. Octoform no lo cambia. |
| Excluido | Incluido en `exclude.repos`. El repositorio queda fuera de la auditoría, la planificación, la aplicación y la clasificación. |
| Aditiva | Una lista de personas o equipos que añade y corrige, pero nunca elimina. Es el comportamiento por defecto. |
| Autoritativa | Una pertenencia a un equipo o un rol que declara `authoritative: true`: se quita a todo aquel que no nombre. |
| Fichero semilla | Un fichero local que se crea en un repositorio cuando su ruta no existe allí. |

<a id="observation"></a>
## Observación

| Término | Definición |
| --- | --- |
| Estado observado | Lo que respondió GitHub durante esta ejecución. No se conserva después. |
| Ausente | GitHub respondió, y no existe tal valor o recurso. |
| Ilegible | GitHub no dio una respuesta utilizable. Nunca se trata como ausente. |
| Capacidad | Si una operación está disponible para esta cuenta, este repositorio y este token, con el motivo. |
| Evidencia | La respuesta de GitHub en la que se apoya una decisión sobre una capacidad. |
| Desviación | Una diferencia entre un valor gestionado y el estado observado. |
| Hallazgo | Un repositorio que incumple una regla de auditoría. No es un cambio y nunca se aplica. |

<a id="planning-and-applying"></a>
## Planificar y aplicar

| Término | Definición |
| --- | --- |
| Plan | Los cambios y los cambios bloqueados de una ejecución, calculados a partir de la política y del estado observado. |
| Cambio | Una diferencia que Octoform corregiría, con su clave, valor actual, valor deseado, operación y riesgo. |
| Bloqueado | Un cambio que se notifica y no se envía, con el motivo: no se pudo demostrar que estuviera disponible o fuera seguro, o falló algo a lo que espera. |
| Advertencia | Una consecuencia conocida de un cambio que aun así se puede aplicar. |
| Sensible | Un nivel de riesgo: el cambio afecta al acceso, a la seguridad de las fusiones o a repositorios más allá del que nombra. Revocar un rol de la organización y borrar el valor de una propiedad son sensibles. |
| Destructivo | Un nivel de riesgo: el cambio elimina algo que GitHub no conserva, saca a alguien de un equipo o revoca el acceso a un repositorio. Necesita [su propia autorización](../../commands/apply.md#destructive-changes). |
| Requisito previo | Un cambio que tiene que haberse realizado con éxito antes de intentar otro. |
| No examinado | Un repositorio que no se pudo leer, o cuyo tipo no se pudo leer. No se planifica nada para él. |
| Omitido | Un repositorio archivado que la política no desarchiva. |
| Código de diagnóstico | Una palabra estable, como `plan.unwritable`, que nombra la clase de un problema. La frase que la acompaña puede cambiar entre versiones; el código no. La [lista de códigos](../../reference/codes.md) los recoge todos. |
| Plan guardado | El fichero JSON que escribe `plan --out`: los cambios, más lo necesario para detectar que algo se ha movido. También llamado artefacto del plan. No está firmado. |
| Digest | Un valor SHA-256 calculado a partir de la configuración o de un fichero semilla. Muestra que el contenido cambió, no quién lo cambió. |
| Obsoleto | Se dice de un plan guardado que ya no coincide con su configuración, su actor, su versión, su ventana temporal o GitHub. |
| Resultado | El final de un cambio aceptado: `applied`, `failed` o `blocked`. |
| Clase de salida | El número con el que termina un comando, de `0` a `5`. El [contrato de ejecución](../../commands/execution-contract.md) define cada uno. |
| Convergencia | Que volver a planificar después de aplicar no encuentre nada que hacer. |
| Operación | Algo que se hace una vez porque una persona lo pide, como ejecutar un workflow. No es un cambio: ningún plan lo contiene, y `apply` nunca lo hace. |

<a id="organization"></a>
## Organización

| Término | Definición |
| --- | --- |
| Miembro | Alguien que pertenece a la organización. |
| Colaborador externo | Alguien con acceso a algunos repositorios que no es miembro. |
| Invitación | Una solicitud para unirse que la persona todavía no ha aceptado. |
| Propiedad personalizada | Un campo que la organización define y que cada repositorio responde. La definición y el valor se declaran en sitios distintos. |
| Conjunto de reglas | Un conjunto con nombre de reglas para ramas, etiquetas de Git o pushes, en un repositorio o en toda la organización. |
| Grupo de runners | Un conjunto con nombre de runners autoalojados, con los repositorios y workflows que pueden usarlo. |
| Secreto | Un valor que pueden usar los workflows, Dependabot o Codespaces y que nadie puede volver a leer desde GitHub. |
| Variable | Un valor que no es secreto y que los workflows pueden leer, en un repositorio, un entorno o la organización. |
| Permiso base | Lo que todo miembro puede hacer en todos los repositorios de la organización. |
