# Atipax Cafetería · plataforma web

Aplicación web operativa en React y Supabase para la tienda pública, el punto de venta y la administración de Atipax Cafetería.

## Requisitos
Node.js 20.19+ o 22.12+.

## Iniciar
```bash
npm install
npm run dev
```

## Docker

```bash
docker compose up --build -d
```

La aplicación queda disponible en `http://localhost:8080`. La guía completa para Docker Hub, GitHub Actions y una VM en OCI está en [`docs/DESPLIEGUE_DOCKER_OCI.md`](docs/DESPLIEGUE_DOCKER_OCI.md).

## Funciones principales
- **Cliente:** catálogo con búsqueda y categorías, carrito, pedido para recoger o mesa, promociones y opiniones.
- **Vendedor:** pedidos en tiempo real, avance de estados, punto de venta, historial e inventario.
- **Propietario:** métricas, productos editables, promociones, equipo, roles y auditoría.
- **Mesero:** pedidos del salón y sus extras, con opción de marcar como entregado cuando esté listo.
- **Delivery:** repartos asignados desde caja, con dirección, contacto y estados de entrega.
- **Backend:** autenticación, RLS, pedidos y ventas transaccionales mediante funciones de Supabase.

## Cuentas para el celular

En **Equipo → Invitar al equipo**, el administrador elige **Mesero** o **Delivery** y envía una invitación al correo del empleado. El empleado activa su contraseña y abre **Equipo** en la web publicada para entrar a su panel. La misma cuenta sirve en la app móvil integrada con el proyecto de Supabase.

- Al iniciar sesión, consulta el perfil propio en `perfiles_web` y usa su campo `rol`.
- Desde **Nuevo pedido**, Mesero elige una mesa activa, añade productos con sus extras y envía el pedido con web_crear_pedido_mesero. Caja lo recibe en **Pedidos**.
- Mesero lee con `web_pedidos_mesero()`, consulta el detalle con `web_items_pedido_mesero(p_pedido)` y sirve con `web_avanzar_pedido_mesero(p_pedido, p_estado)` enviando `entregado`.
- Delivery lee con `web_pedidos_delivery()` y cambia el estado con `web_avanzar_pedido_delivery(p_pedido, p_estado)`. La secuencia es Listo → En camino → Entregado.
- En **Pedidos → Asignar reparto**, caja registra la dirección y elige al repartidor. La web llama a `web_repartidores_activos()` y `web_asignar_delivery(p_pedido, p_repartidor, p_direccion)`.
- Usa la clave pública de Supabase y la sesión individual del empleado. La web vuelve a consultar pedidos cada 12 segundos mientras está visible.


Para invitar a empleados externos, configura el correo saliente de Supabase. Agrega la URL pública exacta de /activar-cuenta a los redireccionamientos de Auth y usa esa URL en ATIPAX_INVITE_REDIRECT.

## Identidad
El logo principal de mariposa azul inspira la paleta noche, azul tinta, azul eléctrico, celeste hielo, plata y nube. Se conservan los PNG originales en `public/assets/` y se usa la foto de ambiente existente en la sección de marca.

## Preparación de Supabase
Ejecuta las migraciones de `supabase/migrations` en orden y despliega `supabase/functions/admin-users`. La segunda migración agrega el flujo de pedidos web y ventas de mostrador. Antes de publicar, actualiza teléfono, dirección y horarios en `src/main.jsx`.

## Verificación
```bash
npm run check
```

## Colaboración en el frontend

Con Node.js 22.12 o superior, clona el repositorio y abre una rama a partir de atipax-colaboracion.
En PowerShell, ejecuta:

```powershell
npm ci
npm run dev
```

Abre la URL local que imprime Vite y entra a **Equipo** con tu cuenta. La web trae la URL y la clave publicable del Supabase de Atipax, así que puedes iniciar sesión con un clon nuevo. Los pedidos que envíes se guardan en ese proyecto compartido. Si usas otro proyecto, configura juntos VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local y reinicia Vite. Las funciones y migraciones están en supabase/.
