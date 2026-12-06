# Atipax Café para Android

La app está en `mobile/` y comparte catálogo, inventario, autenticación y pedidos con la web. El flujo de delivery se coordina desde la caja web.

## Ejecutar

Desde la raíz del repositorio:

```powershell
cd mobile
npm ci
npm start
```

Abre el código QR en Expo Go compatible con SDK 58. Para un emulador o dispositivo conectado a Android Studio, ejecuta `npm run android` con el SDK y Java de Android Studio instalados. Expo genera el proyecto nativo en `mobile/android/`, que también se puede abrir desde Android Studio.

La conexión de serie usa el proyecto público de Atipax. Para una base de prueba, crea un archivo `.env.local` con `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_KEY`, usando la clave publicable del proyecto de prueba.

## Integración con la base de Atipax

Supabase Auth identifica cada cuenta. `perfiles_web` relaciona `user_id` con el rol y el estado `activo`. La app debe consultar su propio perfil después de iniciar sesión y usar la sesión para las consultas. La base aplica los permisos en RLS y en las funciones SQL.

| Rol en la base | Operaciones |
|---|---|
| `comprador` | Registro público, catálogo, `mobile_crear_pedido` y `mobile_mis_pedidos`. |
| `mesero` | Mesas activas, `web_crear_pedido_mesero`, cola y detalle de las comandas. |
| `delivery` | `web_pedidos_delivery` y `web_avanzar_pedido_delivery` para los repartos asignados. |
| `vendedor` | Caja web, recibe pedidos y asigna repartos. |
| `admin` | Panel web, equipo, inventario y auditoría. |

Las comandas y los pedidos de clientes se guardan en `pedidos` y llegan a la misma caja. Usa la URL y la clave publicable que están en `mobile/api.js`. La app inicia sesión con cuentas individuales. Crea meseros y repartidores desde Equipo en la web.

## Flujo de las tres cuentas

- Cliente: se registra con su correo, personaliza el pedido y elige recoger o pedir a domicilio. Puede consultar el avance y los productos de sus pedidos. El pago se acuerda en caja o al recibir.
- Mesero: el administrador crea un usuario con rol `mesero`. El mesero toma una comanda para una mesa activa, revisa sus detalles y confirma cuando se sirvió.
- Delivery: el administrador crea un usuario con rol `delivery`. Caja asigna un pedido a domicilio y lo pasa a listo. El repartidor ve su propia cola, puede abrir la dirección en el mapa y confirma cuando sale y cuando entrega.

La migración `202612050002_app_movil.sql` requiere las migraciones de roles móviles y pedidos de mesero. El registro público crea perfiles de cliente, y el servidor determina los precios, valida opciones e historial y evita pedidos duplicados durante un reintento.

Desde la raíz, `npm run test:integration` ejecuta la integración local. Desde `mobile/`, `npx expo export --platform android` valida el paquete Android.
