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
- **Backend:** autenticación, RLS, pedidos y ventas transaccionales mediante funciones de Supabase.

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
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Abre la URL local que imprime Vite. La aplicación usa Supabase en línea de LosTucumanos con una clave pública. Los pedidos que envíes se guardan en ese proyecto compartido. Para probar cambios de base de datos, utiliza otro proyecto y configura sus valores en .env.local. Las funciones y migraciones están en supabase/.
