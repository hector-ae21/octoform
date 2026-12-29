---
title: Configurar una GitHub App
description: Crea una GitHub App para Octoform, dale solo los permisos que necesita la política y autentícate con o sin clave privada.
---

Una GitHub App es la mejor credencial para la automatización. Sus tokens duran una
hora, solo llegan a los repositorios de la instalación y no dependen de la cuenta
de una persona.

> [!NOTE]
> **Disponible desde 0.6.0**
>
> Las versiones anteriores podían leer con un token de una App, pero no escribir
> ni guardar un plan.

<a id="create-the-app"></a>
## Crea la App

1. Abre los ajustes de la organización o cuenta y después **Developer settings**,
   **GitHub Apps**, **New GitHub App**.
2. Ponle un nombre y una dirección de página principal. Desactiva el webhook:
   Octoform no lo usa.
3. Selecciona los permisos de la siguiente sección.
4. Permite la instalación solo en esta cuenta y crea la App.
5. Instálala en los repositorios que gestiona Octoform.

Octoform solo ve los repositorios de la instalación. Un repositorio que quede
fuera no está en el plan, y ningún aviso puede informarte de ello.

<a id="choose-the-permissions"></a>
## Elige los permisos

Concede lo que declara la política y nada más.

| La política gestiona | Permisos de repositorio | Permisos de organización |
| --- | --- | --- |
| Ajustes, seguridad, conjuntos de reglas, protección de ramas, colaboradores | Administration | |
| Nombre de la rama por defecto, ramas nuevas, ficheros | Contents, y Workflows si incluyen ficheros de workflow | |
| Etiquetas e hitos | Issues | |
| Valores de propiedades personalizadas | Custom properties | |
| Ajustes de Actions | Administration, y Actions para el tamaño de la caché y el sujeto de OpenID Connect | |
| Variables de un repositorio | Variables | |
| Entornos | Administration, Actions (lectura) | Members (lectura) para los revisores de equipo |
| Variables y secretos de un entorno | Environments | |
| Secretos de Actions de un repositorio | Secrets | |
| Secretos de Dependabot de un repositorio | Dependabot secrets | |
| Secretos de Codespaces de un repositorio | Codespaces secrets | |
| Revisión de código de Copilot y límite de pull requests de un repositorio | Administration | |
| Webhooks de un repositorio | Webhooks | |
| Autolinks y claves de despliegue | Administration | |
| GitHub Pages | Pages y Administration | |
| Acceso de equipos a un repositorio | Administration | Members (lectura) |
| Perfil, políticas de miembros, conjuntos de reglas y ajustes de Actions de la organización | | Administration |
| Grupos de runners de la organización | | Self-hosted runners |
| Variables de la organización | | Variables |
| Secretos de Actions de la organización | | Secrets |
| Secretos de Dependabot de la organización | | Dependabot secrets |
| Secretos de Codespaces de la organización | | Codespaces secrets |
| Límite de pull requests de la organización | | Administration |
| Webhooks de la organización | | Webhooks |
| Configuraciones de seguridad y acceso de Dependabot de la organización | | Administration |
| Equipos, sus miembros y roles de organización | | Members, Custom organization roles (lectura) |
| Definiciones de propiedades personalizadas | | Custom properties (admin) |

GitHub solo admite un token clásico para los ajustes de Copilot de una
organización.

Elige *Read and write* para lo que Octoform aplica. El token de un trabajo que
solo planifica puede pedir *read*, salvo para los conjuntos de reglas de
organización: GitHub exige ahí permiso de escritura incluso para leerlos.

`permissions.json`, adjunto a cada
[release](https://github.com/hector-ae21/octoform/releases), enumera el permiso de
cada ruta que llama Octoform. Se comprueba contra los datos que publica GitHub.

<a id="store-the-credential"></a>
## Guarda la credencial

<!-- tabs -->

#### Clave privada

1. Crea una clave privada en la página de la App.
2. Guarda el ID de cliente como la variable `OCTOFORM_CLIENT_ID` del
   repositorio de la política.
3. Guarda la clave como el secreto `OCTOFORM_PRIVATE_KEY`. Para el
   [apply aprobado](reviewed-apply.md), es preferible un secreto del entorno
   para el trabajo que escribe.
4. Borra el fichero descargado.

Los workflows de esta sección usan este método.

#### OpenID Connect, sin clave

La action que crea el token puede identificar el workflow con OpenID Connect,
así que no hay clave privada que guardar ni rotar. Necesita una App privada
que pertenezca a la organización del repositorio de la política.

Quita `private-key` del paso del token y da al trabajo permiso para solicitar
un token de identidad:

```yaml
permissions:
  contents: read
  id-token: write
```

La [documentación de la action](https://github.com/actions/create-github-app-token)
recoge los requisitos actuales.

<!-- /tabs -->

<a id="which-account-octoform-sees"></a>
## Qué cuenta ve Octoform

Octoform se ejecuta como la cuenta bot de la App, por ejemplo `my-app[bot]`. Un
plan guardado registra ese nombre, así que otro token de la misma App puede
aplicarlo y un token de otra App no puede.

<a id="the-token-github-actions-provides"></a>
## El token que proporciona GitHub Actions

`GITHUB_TOKEN` solo llega al repositorio del workflow y no puede obtener el
permiso Administration. Basta para gestionar etiquetas, hitos o ficheros de ese
repositorio. Para cualquier otra cosa, usa una App.
