# Atipax en AWS

CloudFront entrega la web y el kiosco por HTTPS desde un bucket privado de S3. Una CloudFront Function abre rutas de Atipax directamente, como /kiosco/ y /admin/resumen. Supabase sigue gestionando cuentas, productos y pedidos.

El despliegue para la exposicion requiere una cuenta AWS **Free** activa. AWS permite usarla sin cargos hasta que se agotan sus creditos o vence su plazo. El publicador exige esa condicion antes de crear recursos o subir archivos. S3 guarda la compilacion, CloudFront distribuye y cachea sus archivos en un subdominio propio, y CloudWatch muestra solicitudes y errores.

La opcion `--provision --flat-rate` queda disponible para cuentas AWS de tipo Paid elegibles que acepten posibles cargos por uso. En ese caso, el stack asocia el plan CloudFront Free y AWS WAF. El almacenamiento de S3 puede recibir creditos y sus solicitudes se cobran por separado segun la cuenta. AWS crea los recursos antes de asociarlos al plan, por lo que pueden facturarse por uso durante ese intervalo.

## Publicar desde la PC

1. Con AWS CLI v2 y acceso a la cuenta, inicia la sesion local con `aws login --region us-east-1` y verifica con `aws sts get-caller-identity`. La sesion que crea el stack necesita permiso de lectura `freetier:GetAccountPlanState`.
2. Ejecuta `npm ci` en la carpeta del proyecto si faltan las dependencias. Revisa que `.env.local` apunte al Supabase correcto, o usa la configuracion publica que trae Atipax.
3. Ejecuta `npm run aws:publicar -- --provision` para crear el stack y publicar en Virginia (us-east-1). Cuando termine, veras la URL HTTPS y un enlace a las metricas de CloudFront. Usa `npm run aws:publicar` para actualizar los archivos de un stack existente.
4. Para recuperar contrasena o activar cuentas desde el nuevo dominio, agrega la URL de CloudFront seguida de `/activar-cuenta` a los redireccionamientos permitidos de Supabase Auth.

El publicador conserva archivos con nombres versionados para que las sesiones anteriores puedan seguir descargandolos durante la actualizacion. El panel **Monitoring** de CloudFront muestra las metricas incluidas de solicitudes y errores.

## Explicar y mostrar Atipax

1. Abre la carta y el kiosco. CloudFront entrega la interfaz, mientras la app consulta el catalogo y envia los pedidos a Supabase.
2. Abre las metricas de CloudFront para mostrar las solicitudes y los errores del sitio cuando este publicado.
3. Usa `npm run demo:escalado` para simular un pico como Black Friday. El panel local muestra la web pasando de una replica a varias y reduciendolas al bajar el trafico. Las replicas de esta demostracion son procesos locales. CloudFront distribuye el trafico de la web y Supabase atiende las operaciones de datos.

## Publicacion manual desde GitHub Actions

Si usas GitHub, crea o reutiliza su proveedor OIDC en AWS con audiencia `sts.amazonaws.com`. Establece `ATIPAX_GITHUB_OIDC_PROVIDER_ARN` antes de ejecutar el comando con `--provision`. El stack crea un rol reducido para publicar desde el entorno `aws-web` de este repositorio.

En GitHub crea ese entorno y restringe sus despliegues a main. Usa las salidas de `aws cloudformation describe-stacks --stack-name atipax-web --region us-east-1 --query "Stacks[0].Outputs"`:

| Variable | Salida del stack |
| --- | --- |
| AWS_WEB_BUCKET | BucketName |
| AWS_WEB_DISTRIBUTION_ID | DistributionId |
| AWS_WEB_SITE_URL | SiteUrl, sin barra final |
| AWS_WEB_BILLING_MODE | BillingMode |
| AWS_WEB_SUBSCRIPTION_ARN | SubscriptionArn, solo para `flat-rate` |
| AWS_WEB_ROLE_ARN | PublishRoleArn |

Configura los secretos `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con la URL y la clave publica. Ejecuta **Publicar Atipax en AWS** en main. El flujo usa el mismo publicador y una sesion AWS temporal con OIDC.

[Cuenta AWS Free](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html) · [Plan CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html) · [Metricas incluidas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/viewing-cloudfront-metrics.html) · [GitHub con OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)
