# Demo local de escalado

Desde la raiz ejecuta npm run demo:escalado y abre http://127.0.0.1:4185/_demo/.

- **Abrir tienda** sirve la compilacion real de Atipax en modo de demostracion. El catalogo online puede consultarse. La app bloquea escrituras mediante Supabase.
- **Simular pico de visitas** lanza hasta 20 solicitudes simultaneas sobre la portada durante 8 segundos. Incluye una demora controlada de 180 ms para hacer visible la concurrencia en una PC.
- El balanceador distribuye solicitudes entre procesos locales reales. Arranca una replica, aumenta hasta cinco segun la concurrencia y retira las que quedan libres. Ctrl+C detiene el balanceador y sus procesos.

Para explicar AWS, compara el balanceador local con Application Load Balancer y el controlador horizontal con EC2 Auto Scaling o EKS. Esta demo mide el comportamiento local con carga controlada. El manifiesto de EKS en infra/aws/eks configura por separado el escalado vertical de memoria. El panel local no aprovisiona AWS ni cambia recursos de memoria.
