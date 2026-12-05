> El pipeline vigente usa Ubuntu 24.04, Ansible y Cloudflare. Para variables, despliegue y destrucción, consulta [Pagos y despliegue](pagos-y-pipeline.md). Los pasos que siguen documentan la configuración OCI inicial.

# Despliegue de Atipax con Docker, GitHub Actions y OCI

## Automatizar la red OCI con Terraform

### Guía de principio a fin (tu GitHub y tu OCI)

El flujo queda así: tu repositorio GitHub construye/publica el contenedor en Docker Hub; GitHub Actions usa Terraform para crear la VCN y una VM Ubuntu en tu OCI; al iniciar, la VM instala Docker y descarga la imagen. No necesitas crear la VM manualmente si usas este flujo.

1. **Confirma que la imagen existe en Docker Hub.** En el repositorio GitHub, abre **Settings > Secrets and variables > Actions** y crea `DOCKERHUB_TOKEN` (token de Docker Hub). Si la app usa Supabase agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` como repository secrets. Si el workflow de Docker Hub ya figura exitoso y la imagen es pública, continúa. Si nunca se ejecutó, realiza un push después de guardar los secrets; espera a que `Publicar imagen en Docker Hub` termine en verde.
2. **Crea una clave SSH en tu computadora.** En PowerShell: `ssh-keygen -t ed25519 -C "atipax-oci"`. Acepta la ruta propuesta y protege la clave privada con una frase de contraseña. La clave pública termina en `.pub`; muestra su contenido con `Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub`. Solo la clave pública se añade a GitHub. No subas ni pegues la clave privada.
3. **Crea una API key de OCI.** En OCI Console, abre el perfil de usuario y **API keys > Add API key > Generate API key pair**. Descarga/conserva la clave privada en un lugar seguro; registra la clave pública en OCI. Copia el fingerprint mostrado. Toma nota del OCID de tenancy, usuario y compartment. El usuario debe tener permisos IAM para gestionar instancias, VCN, subnets, gateways, route tables y security lists en ese compartment. Si tu tenancy usa políticas IAM limitadas, solicita al administrador que conceda esos permisos.
4. **Prepara un bucket de Object Storage para el estado Terraform.** En el compartment seleccionado crea un bucket privado, por ejemplo `atipax-tfstate`. Usa el endpoint de Swift que muestre OCI para tu región. Crea un auth token de usuario y guárdalo una sola vez: GitHub lo usará para el backend HTTP compatible con Terraform. El backend debe tener URL estable como `https://<namespace>.swiftobjectstorage.<region>.oraclecloud.com/v1/<namespace>/<bucket>/atipax.tfstate`; configura acceso básico con usuario `<namespace>/<usuario OCI>` y el auth token. Conserva el token como secreto.
5. **Agrega GitHub secrets y variables.** En GitHub abre el repo `123rafael123/ProyectoCafateriaAtipexFinal` > **Settings > Secrets and variables > Actions**. Añade los nombres de la siguiente tabla exactamente. Marca credenciales como Secrets y configuración no sensible como Variables.
6. **Establece el CIDR SSH.** Averigua tu IP pública actual y guárdala como `OCI_ADMIN_CIDR` con `/32` (por ejemplo, `198.51.100.20/32`). No uses `0.0.0.0/0` para SSH. Si cambia la IP, actualiza la variable antes de conectarte.
7. **Sube los cambios de este proyecto a la rama `main`.** La ruta `terraform/oci/**` activa el workflow `Terraform OCI`. En GitHub abre **Actions**, selecciona la ejecución, revisa el paso Plan y luego el resultado Apply. El push activa apply sin pausa, así que configura y revisa todo antes del primer push.
8. **Abre la web y conéctate.** La salida `instance_public_ip` del workflow muestra la IP asignada. Abre `http://IP` y, cuando cloud-init termine, Atipax debería responder. Conéctate con `ssh -i $env:USERPROFILE\.ssh\id_ed25519 ubuntu@IP`. En OCI comprueba que la instancia esté `Running` y revisa el boot log si Docker tarda en instalarse.
9. **Evita cargos y limpia cuando termines.** Comprueba elegibilidad Always Free y cuotas del shape/región antes de apply. Las opciones Always Free dependen de la cuenta y región; ninguna configuración puede garantizar disponibilidad. Para dejar de usarlo, la destrucción debe hacerse desde el mismo backend/estado con `terraform destroy` y confirmación de recursos; no borres el bucket de estado primero.

#### Secrets

| Repository secret | Valor |
|---|---|
| `DOCKERHUB_TOKEN` | Access token de Docker Hub |
| `OCI_TENANCY_OCID` | OCID de tenancy |
| `OCI_USER_OCID` | OCID de usuario OCI |
| `OCI_FINGERPRINT` | Fingerprint de API key |
| `OCI_PRIVATE_KEY` | Contenido PEM completo de API key OCI |
| `OCI_SSH_PUBLIC_KEY` | Una línea de clave pública `ssh-ed25519 ...` |
| `TF_HTTP_ADDRESS` | URL completa al objeto state en Swift/Object Storage |
| `TF_HTTP_USERNAME` | `<namespace>/<usuario OCI>` para Swift auth |
| `TF_HTTP_PASSWORD` | Auth token de OCI Swift |

#### Variables

| Repository variable | Ejemplo |
|---|---|
| `OCI_REGION` | `us-ashburn-1` |
| `OCI_COMPARTMENT_OCID` | OCID del compartment destino |
| `OCI_ADMIN_CIDR` | `TU_IP_PUBLICA/32` |
| `OCI_DEPLOY_INSTANCE` | `true` |
| `OCI_INSTANCE_SHAPE` | Shape disponible, p.ej. `VM.Standard.E2.1.Micro` o `VM.Standard.A1.Flex` |
| `OCI_INSTANCE_OCPUS` | `1` para shape flexible |
| `OCI_INSTANCE_MEMORY_GBS` | `6` para shape flexible |
| `OCI_DOCKER_IMAGE` | `t3blancofernande/atipax-cafeteria:latest` |

El primer despliegue también requiere **OCI Object Storage namespace** y bucket privado. `TF_HTTP_ADDRESS` debe apuntar al objeto de estado concreto y usar el namespace/bucket correctos de la región. Los nombres de namespace y URL pueden variar según tenancy; copia el endpoint Swift de la consola y no adivines el host. El backend HTTP usa lock/unlock de Terraform para evitar que dos ejecuciones escriban el estado a la vez.

La carpeta [`terraform/oci`](../terraform/oci) contiene configuración para crear una VCN, Internet Gateway, tabla de rutas, subred pública y lista de seguridad. La red publica los puertos 80 y 443; SSH (22) queda cerrado hasta definir un CIDR de administración. También puede crear una VM Ubuntu e instalar allí la imagen Docker de Atipax.

### Preparar credenciales y variables en GitHub

En **Settings > Secrets and variables > Actions**, agrega estos repository secrets:

| Secret | Contenido |
|---|---|
| `OCI_TENANCY_OCID` | OCID del tenancy |
| `OCI_USER_OCID` | OCID del usuario que tiene permisos para gestionar redes en el compartment |
| `OCI_FINGERPRINT` | Huella de la API key pública registrada en el usuario OCI |
| `OCI_PRIVATE_KEY` | Contenido completo PEM de la clave privada OCI (no subir el archivo al repositorio) |

Agrega estas repository variables:

| Variable | Contenido |
|---|---|
| `OCI_REGION` | Región, por ejemplo `us-ashburn-1` |
| `OCI_COMPARTMENT_OCID` | OCID del compartment donde crear la VCN |
| `OCI_ADMIN_CIDR` | IP pública de administración en formato CIDR, por ejemplo `203.0.113.10/32`; vacío mantiene SSH cerrado |
| `OCI_DEPLOY_INSTANCE` | `true` para solicitar una instancia; `false` crea solamente la red |
| `OCI_INSTANCE_SHAPE` | Shape disponible en la región, por ejemplo `VM.Standard.E2.1.Micro` o `VM.Standard.A1.Flex` |
| `OCI_INSTANCE_OCPUS` | OCPUs si se elige un shape flexible, por ejemplo `1` |
| `OCI_INSTANCE_MEMORY_GBS` | Memoria en GB si se elige un shape flexible, por ejemplo `6` |
| `OCI_DOCKER_IMAGE` | Imagen pública a desplegar, normalmente `t3blancofernande/atipax-cafeteria:latest` |

Agrega además el repository secret `OCI_SSH_PUBLIC_KEY` con la clave pública SSH del administrador. Para permitir conexión SSH, configura `OCI_ADMIN_CIDR` con la IP pública de ese administrador y `/32`. No compartas la clave privada.

La API key se genera en el perfil del usuario OCI y se registra en **Identity & Security > Users > API keys**. Asigna al usuario una política con permisos para gestionar recursos de red en el compartment elegido. Los OCID de tenancy y usuario aparecen en el perfil de cuenta y de usuario; el OCID del compartment se encuentra en su página de detalles.

### Estado Terraform

El workflow usa el backend local predeterminado. GitHub Actions genera el estado durante la ejecución y no lo persiste entre ejecuciones; por eso no se recomienda usarlo para cambios de infraestructura recurrentes hasta configurar un backend remoto con bloqueo y acceso restringido. Terraform state puede contener datos sensibles. La configuración ignora `.terraform`, planes y archivos state para evitar agregarlos por accidente al repositorio. Nunca guardar la clave PEM ni el estado en Git.

Al abrir un pull request, Actions inicializa, valida y muestra el plan en los logs. Al hacer push a `main` con cambios en Terraform, o al iniciar manualmente `Terraform OCI`, el workflow aplica la infraestructura en OCI. El `apply` crea recursos facturables en función de su uso y cuota; comprueba el plan y los límites Always Free de tu tenancy antes de ejecutarlo. El workflow no tiene un paso para destruir recursos: si ya no necesitas la red, revisa y ejecuta `terraform destroy` localmente con credenciales configuradas de forma segura.

Para probar en local, copia `terraform.tfvars.example` como `terraform.tfvars`, completa los OCID y configura las credenciales según la documentación del proveedor OCI. No agregues el archivo completado al repositorio.

**Evidencia sugerida:** ejecución verde de `Terraform OCI` en GitHub Actions y consola OCI mostrando la VCN, subnet y gateway creados.

La configuración IaC de esta sección sigue la guía del [proveedor OCI para Terraform](https://docs.oracle.com/en-us/iaas/Content/dev/terraform/tutorials/tf-provider.htm). El flujo de contenedor Docker Hub descrito abajo sigue siendo independiente.

Esta guía cubre exactamente las cuatro evidencias solicitadas: Docker Desktop, publicación automática en Docker Hub, creación de una VM en Oracle Cloud Infrastructure (OCI) y ejecución pública del contenedor.

## 1. Probar la imagen en Docker Desktop

Desde PowerShell, en la raíz del proyecto:

```powershell
docker compose up --build -d
docker compose ps
docker inspect --format='{{json .State.Health}}' atipax-cafeteria
```

Abrir `http://localhost:8080`. Para detenerlo:

```powershell
docker compose down
```

Si la aplicación debe conectarse a Supabase, mantener las variables en `.env.local`. Docker Compose las usa como argumentos de compilación; el archivo está excluido de Git y del contexto Docker. Las variables `VITE_*` quedan incorporadas en el JavaScript del frontend, por lo que solo debe usarse la clave pública `anon`, nunca una clave `service_role`.

**Capturas requeridas:**

1. Docker Desktop > Containers mostrando `atipax-cafeteria` en ejecución y el puerto `8080:80`.
2. Navegador mostrando Atipax en `http://localhost:8080`.
3. Terminal con `docker compose ps` y estado `healthy`.

## 2. Subir el proyecto a GitHub

El proyecto debe estar en un repositorio GitHub cuya rama principal sea `main`. Antes del primer push, configurar en GitHub: **Settings > Secrets and variables > Actions > New repository secret**.

| Secret | Valor |
|---|---|
| `DOCKERHUB_TOKEN` | access token creado en Docker Hub (no la contraseña) |
| `VITE_SUPABASE_URL` | URL pública del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | clave pública `anon` de Supabase |

Si se desea publicar la interfaz sin conexión a Supabase, crear los dos últimos secretos con valor vacío o adaptar el workflow para omitir esos argumentos.

Comandos iniciales, reemplazando la URL por la del repositorio real:

```powershell
git init
git branch -M main
git add .
git commit -m "Configurar despliegue con Docker y GitHub Actions"
git remote add origin https://github.com/USUARIO/REPOSITORIO.git
git push -u origin main
```

Cada push a `main` ejecutará `.github/workflows/docker-publish.yml` y publicará:

- `t3blancofernande/atipax-cafeteria:latest`
- `t3blancofernande/atipax-cafeteria:sha-<commit>`

**Capturas requeridas:**

1. GitHub > Actions > workflow **Publicar imagen en Docker Hub**, ejecución verde y pasos desplegados.
2. Docker Hub > repositorio `atipax-cafeteria`, pestaña Tags mostrando `latest` y la etiqueta `sha-*`.

## 3. Crear manualmente la VM en OCI

En OCI: **Compute > Instances > Create instance**.

- Nombre: `atipax-docker-vm`
- Imagen: Ubuntu 22.04 o 24.04
- Shape: una opción Always Free elegible, por ejemplo `VM.Standard.E2.1.Micro` si está disponible en la región, o Ampere A1 con recursos dentro del nivel gratuito.
- Red: crear o seleccionar VCN/subnet pública.
- Activar asignación de IPv4 pública.
- Agregar la clave SSH pública del equipo y conservar la clave privada.

En la Subnet o Network Security Group, agregar una regla de ingreso:

| Source CIDR | Protocolo | Puerto destino | Uso |
|---|---|---:|---|
| `0.0.0.0/0` | TCP | 80 | sitio público |
| `TU_IP_PUBLICA/32` | TCP | 22 | SSH restringido |

No dejar el puerto 22 abierto a todo Internet si puede restringirse a la IP del administrador.

Conectarse desde PowerShell (ajustar ruta e IP):

```powershell
ssh -i .\clave-oci.key ubuntu@IP_PUBLICA_OCI
```

**Capturas requeridas:**

1. OCI mostrando la instancia en estado `Running`, nombre, shape e IP pública.
2. Reglas de ingreso mostrando TCP 80 y TCP 22 restringido.
3. Terminal local mostrando una conexión SSH exitosa (ocultar rutas personales si corresponde).

## 4. Instalar Docker y desplegar manualmente en la VM

Ejecutar dentro de la VM Ubuntu:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker --version
```

Descargar y ejecutar la imagen:

```bash
sudo docker pull t3blancofernande/atipax-cafeteria:latest
sudo docker run -d --name atipax-cafeteria --restart unless-stopped -p 80:80 t3blancofernande/atipax-cafeteria:latest
sudo docker ps
sudo docker logs --tail 30 atipax-cafeteria
curl -I http://localhost
```

Si Ubuntu usa UFW y está activo:

```bash
sudo ufw allow 80/tcp
sudo ufw status
```

Abrir en el navegador: `http://IP_PUBLICA_OCI`.

Para actualizar luego de otro push a `main`:

```bash
sudo docker pull t3blancofernande/atipax-cafeteria:latest
sudo docker rm -f atipax-cafeteria
sudo docker run -d --name atipax-cafeteria --restart unless-stopped -p 80:80 t3blancofernande/atipax-cafeteria:latest
```

**Capturas requeridas:**

1. Terminal de la VM con `docker pull` completado.
2. Terminal con `docker ps`, mapeo `0.0.0.0:80->80/tcp` y contenedor `Up`.
3. Terminal con `curl -I http://localhost` respondiendo `HTTP/1.1 200 OK`.
4. Navegador mostrando Atipax mediante `http://IP_PUBLICA_OCI` con la barra de dirección visible.

## 5. Orden sugerido para el informe

1. Portada y objetivo.
2. Arquitectura: GitHub `main` → GitHub Actions → Docker Hub → `docker pull` en OCI → Nginx/React por IP pública.
3. Archivos creados: `Dockerfile`, `.dockerignore`, `nginx.conf`, `compose.yaml` y workflow.
4. Evidencia Docker Desktop.
5. Evidencia GitHub Actions y Docker Hub.
6. Evidencia de la VM y reglas de red.
7. Evidencia de comandos Docker y acceso por IP pública.
8. Conclusión.

Antes de entregar, ocultar tokens, claves privadas, cookies y cualquier secreto. La IP pública sí debe quedar visible porque forma parte de la evaluación.

