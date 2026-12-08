# AutoParts — E-commerce automotriz

E-commerce full-stack de repuestos automotrices con canal minorista (B2C), canal para distribuidores (B2B) y panel de administración. Incluye pagos con Webpay en ambiente de integración.

**Demo en vivo:** [autoparts-web-eight.vercel.app](https://autoparts-web-eight.vercel.app) · [API (Swagger)](https://autoparts-api-rho.vercel.app/api/docs/swagger/)

Se entra con los botones de cuentas demo de la página de login (cliente, distribuidor o administrador). La tienda vuelve a su estado original todos los días, y para pagar se usan las [tarjetas de prueba de Transbank](https://www.transbankdevelopers.cl/documentacion/como_empezar).

![Inicio de AutoParts](docs/screenshots/home.jpg)

| Catálogo | Detalle de producto |
| --- | --- |
| ![Catálogo](docs/screenshots/catalogo.jpg) | ![Detalle de producto](docs/screenshots/producto.jpg) |

## Stack

- **Backend:** Django + Django REST Framework, autenticación JWT, Webpay (integración)
- **Frontend:** React + React Router + Axios
- **Base de datos:** PostgreSQL (Neon en la demo publicada)
- **Infraestructura:** Docker Compose en local; Vercel para la demo publicada
- **CI:** GitHub Actions

## Funcionalidades

- Catálogo con búsqueda y filtro por categoría.
- Ofertas: el administrador fija un precio de oferta por producto, que se ve con el precio normal tachado en el catálogo, la ficha y las promociones de la portada; el carrito y Webpay cobran el precio rebajado (los distribuidores aplican su descuento sobre ese precio).
- Carrito y órdenes; el stock se descuenta solo cuando Webpay confirma el pago. Si el stock se agota mientras el cliente paga, el backend reembolsa el cobro automáticamente.
- Control de acceso por rol: cliente (`customer`), distribuidor (`distributor`, con acceso al canal B2B y precios mayoristas) y administrador (`admin`).
- Precios con IVA incluido para clientes finales y precios netos más IVA para distribuidores.
- Fotos referenciales por categoría, de Wikimedia Commons con licencias libres ([créditos](docs/CREDITOS-IMAGENES.md)).
- Alta de distribuidores con aprobación: el cliente envía los datos de su empresa (razón social, RUT validado con dígito verificador, giro, dirección y teléfono) al registrarse o desde la página Distribuidores, y compra como cliente hasta que un administrador revisa esos datos en Administración > Clientes y aprueba la solicitud.
- Panel de administración en `/admin` con menú lateral y una página por sección: Resumen (ventas de los últimos 7, 30 o 90 días contra el período anterior, ventas por día, clientes finales contra distribuidores, productos más vendidos y lo que está por revisar), Pedidos (pestañas de pedidos y pagos con filtros por estado, tipo de cliente, fechas y búsqueda; detalle de cada pedido con cancelar si no se ha pagado y reintentar un reembolso), Productos (búsqueda y filtros por categoría, estado, stock y oferta; formulario aparte con la marca como selector, el precio de oferta, que se puede pausar sin borrarlo, y si está publicado), Categorías (para eliminar una hay que escribir "eliminar"; sus productos quedan ocultos hasta que se les asigne otra), Portada (las tarjetas bajo el banner y los productos destacados) y Clientes (solicitudes de distribuidor con los datos de la empresa).
- Promociones de portada editables: tres espacios bajo el banner para empujar una oferta, una marca o una liquidación; si apuntan a un producto muestran su precio vigente.
- Productos destacados elegidos por el administrador: hasta diez, en el orden que él fija, en un carrusel de cinco por página en computador (con flechas) y dos en celular. Los agotados se saltan y, si elige menos de diez, la portada completa el resto con productos de categorías distintas.
- Diseño adaptado a celular: menú lateral, carruseles en la portada y las tablas del panel de administración como tarjetas.
- Documentación de la API con OpenAPI (Swagger UI y ReDoc).
- Logs estructurados en JSON y header `X-Request-ID` para trazar cada request.
- Límite de intentos por IP en login y registro, y pedidos sin pagar que expiran a los 60 minutos.

## Estructura

- `backend/`: API REST (autenticación, catálogo, carrito, órdenes, pagos y administración).
- `frontend/`: aplicación React (tienda pública, canal B2B y panel de administración).
- `docs/`: documentación de la API y capturas.

## Levantar en local (Docker)

1. Copiar las variables de entorno:
   ```bash
   cp .env.example .env
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Completar `backend/.env`:
   - `DJANGO_SECRET_KEY`: cualquier valor largo y aleatorio.
   - `WEBPAY_COMMERCE_CODE` y `WEBPAY_API_KEY` pueden quedar vacías: con el host de integración se usan las credenciales públicas de prueba de Webpay Plus ([documentación de Transbank](https://www.transbankdevelopers.cl/documentacion/como_empezar)).
3. Levantar el stack:
   ```bash
   docker compose up --build
   ```
4. Abrir:
   - Frontend: `http://localhost:3000`
   - API: `http://localhost:8000/api`
   - Swagger UI: `http://localhost:8000/api/docs/swagger/`

Al iniciar, el stack carga productos y cuentas de demostración (las mismas de la demo en vivo). En la página de login hay botones que completan usuario y contraseña:

| Rol | Usuario | Contraseña |
| --- | --- | --- |
| Cliente | `cliente_demo` | `local-demo-customer-password` |
| Distribuidor | `dist_demo` | `local-demo-distributor-password` |
| Administrador | `admin_portfolio` | `local-demo-admin-password` |

Con el catálogo se crea también un historial de unos 300 pedidos de los últimos seis meses, para que el Resumen tenga ventas que mostrar. Son pagos de demostración: no pasan por Webpay ni descuentan stock. En una base que ya tenía productos se agregan con `python manage.py bootstrap_portfolio --demo-orders`.

Los valores se definen en `backend/.env` (variables `PORTFOLIO_*`). Para desactivar los datos de demostración, define `BOOTSTRAP_PORTFOLIO=false` en el `.env` raíz. Para reponer el stock de demostración:

```bash
docker compose exec backend python manage.py bootstrap_portfolio --reset-stock
```

## Publicar en Vercel + Neon

El repositorio se publica como dos proyectos de Vercel conectados al mismo repo de GitHub:

| Proyecto | Root Directory | Qué hace |
| --- | --- | --- |
| API | `backend` | Django como función de Python. `pyproject.toml` define las dependencias y el build (`vercel_build.py`), que aplica las migraciones y carga los datos demo. `vercel.json` agenda el reinicio diario. |
| Web | `frontend` | Build de Create React App. `vercel.json` manda todas las rutas a `index.html`. |

Variables de entorno:

- **API:** `DATABASE_URL` (la crea la integración de Neon en *Storage*), `DJANGO_SECRET_KEY`, `CRON_SECRET`, `DEMO_MODE=true`, `DJANGO_CORS_ALLOWED_ORIGINS` (la URL de la web) y `FRONTEND_URL` (la misma URL, para volver desde Webpay). Los dominios `*.vercel.app` del despliegue se agregan solos a `ALLOWED_HOSTS`.
- **Web:** `REACT_APP_API_URL` con la URL de la API terminada en `/api`.

Con `DEMO_MODE=true` la demo pública queda protegida:

- Las cuentas demo no se pueden desactivar ni cambiar de tipo desde el panel.
- El `/admin/` de Django no se publica (`DJANGO_ADMIN_ENABLED=true` lo vuelve a abrir), y `admin_portfolio` no es superusuario.
- Cada día a las 07:00 UTC, el cron de Vercel llama a `GET /api/cron/reset-demo/` con `Authorization: Bearer <CRON_SECRET>`. Así la tienda vuelve a su estado original: catálogo, cuentas, ofertas, portada y pedidos demo.

## Endpoints principales

| Área | Endpoints |
| --- | --- |
| Autenticación | `POST /api/token/`, `POST /api/token/refresh/`, `POST /api/register/` |
| Distribuidores | `GET/POST /api/distributor-application/` |
| Catálogo | `GET /api/products/` (filtros `q`, `category`, `on_sale`, `channel=b2b`) |
| Portada | `GET /api/home-promos/`, `GET /api/home-featured/` |
| Carrito | `GET/POST /api/cart/`, `PATCH/DELETE /api/cart/{id}/` |
| Órdenes | `POST /api/orders/`, `GET /api/orders/{id}/`, `GET /api/orders/user/` |
| Webpay | `POST /api/webpay/init/`, `POST /api/webpay/return/`, `POST /api/webpay/commit/` |
| Administración | `/api/admin/metrics/`, `/api/admin/products/`, `/api/admin/categories/`, `/api/admin/orders/`, `/api/admin/payments/`, `/api/admin/users/`, `/api/admin/home-promos/`, `/api/admin/home-featured/` |

El registro público permite crear cuentas de cliente o solicitar una cuenta de distribuidor con los datos de la empresa; un cliente ya registrado también puede pedirla desde la página Distribuidores. La solicitud queda pendiente hasta que un administrador la aprueba desde el panel de administración; recién ahí se habilitan el canal B2B y los precios mayoristas, que el backend aplica al crear cada orden. Detalle completo en [docs/API.md](docs/API.md).

## Pruebas

```bash
# Backend
cd backend
python manage.py test

# Frontend
cd frontend
npm ci
npm run test:ci
npm run e2e
```
