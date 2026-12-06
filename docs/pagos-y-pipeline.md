# Pagos y despliegue de Atipax

## Cobros y comprobantes

Caja puede descargar un recibo Word de una venta registrada. El comprobante toma fecha, medio de pago, importe, productos y extras de los registros de venta. Es imprimible y de uso interno.

Con el QR estático de la cafetería, caja verifica el abono en la aplicación o cuenta del comercio, compara el monto y confirma la venta en Atipax. Una captura del cliente no acredita que haya llegado el dinero.

Para confirmar automáticamente, el servidor debe solicitar un QR dinámico con importe y referencia únicos. Al recibir un webhook o consultar la transacción, verifica autenticidad, referencia, moneda, importe y estado confirmado antes de registrar el cobro. Usa un identificador único del proveedor para procesar reintentos sin duplicar ventas. Las claves solo viven en el servidor.

Para una factura fiscal, conecta la modalidad SIAT que tenga habilitada el negocio o un proveedor de facturación autorizado. Guarda el identificador y la representación fiscal entregados por la integración. El recibo Word actual no es un documento fiscal.

## GitHub Actions

Cada push a dev ejecuta pruebas unitarias, integración con PostgreSQL en PGlite y E2E con Chromium. Cada push a main pasa por las mismas pruebas, publica una imagen de Docker Hub para AMD64 y ARM64 y aplica Terraform. Terraform crea la VCN, subred pública y privada, VNIC, VM Ubuntu 24.04 e IP pública en OCI. Cloudflare mantiene el registro DNS A y Caddy obtiene el certificado HTTPS en la VM mediante los puertos 80 y 443. El registro se administra en modo solo DNS. Cloud-init ejecuta Ansible para instalar Docker, Git y un firewall UFW basado en iptables.

Cada revisión despliega su imagen con etiqueta SHA. La estrategia actual reemplaza la VM, así que el compartment necesita capacidad para dos instancias durante el cambio. La base de Supabase vive aparte.

Para borrar la infraestructura, abre **Actions → Atipax CI/CD → Run workflow** en main, elige **destroy** y escribe **DESTRUIR ATIPAX**. Terraform elimina los recursos de su propio estado, incluido el DNS. Conserva la base externa y las imágenes publicadas.

### Configuración requerida

| Servicio | Variables y secretos |
|---|---|
| Docker Hub | Variables DOCKERHUB_USERNAME y DOCKERHUB_REPOSITORY (formato usuario/imagen, repositorio público para el pull de la VM). Secreto DOCKERHUB_TOKEN con permiso de escritura. |
| Supabase | VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY como secretos del repositorio para compilar. Son datos públicos de cliente. Aplica las migraciones y configura el enlace de activación en Auth al tener el dominio. |
| OCI | Variables OCI_REGION, OCI_COMPARTMENT_OCID y opcionalmente OCI_INSTANCE_SHAPE y OCI_ADMIN_CIDR. Secretos OCI_TENANCY_OCID, OCI_USER_OCID, OCI_FINGERPRINT, OCI_PRIVATE_KEY (PEM de la API) y OCI_SSH_PUBLIC_KEY. |
| Estado Terraform | Bucket privado de OCI Object Storage y variables `OCI_STATE_BUCKET` y `OCI_STATE_NAMESPACE`. Si ya existen recursos administrados por Terraform, migra su estado a `atipax/production.tfstate` antes del primer despliegue. |
| Cloudflare | Variables ATIPAX_DOMAIN (hostname, por ejemplo pedidos.example.com) y CLOUDFLARE_ZONE_ID. Secreto CLOUDFLARE_API_TOKEN con permiso DNS Edit limitado a la zona. |

Crea el entorno **production** en GitHub si quieres exigir un revisor para aplicar o destruir. Configura los secretos en GitHub y los del banco o del proveedor fiscal en un almacén de secretos del backend.

## Pruebas locales

Ejecuta npm ci, npm run check, npm run test:integration y, tras instalar Chromium con npx playwright install chromium, npm run test:e2e. Las pruebas de integración usan la cadena real de migraciones. Las E2E usan respuestas de prueba y no crean pedidos reales.

Mientras no se configure ATIPAX_DOMAIN, el pipeline verifica la VM por /healthz. La web se publica cuando el dominio de Cloudflare y HTTPS están configurados. OCI reemplaza la instancia al cambiar la versión para mantener el uso dentro de una sola VM; esto implica una interrupción durante el reemplazo.

Si `ATIPAX_DEMO_TUNNEL=true` y no hay un dominio configurado, el resumen de GitHub Actions muestra los enlaces verificados para la web, Equipo y el kiosco. El túnel temporal cambia de URL cuando se vuelve a crear y el enlace anterior deja de servir.
