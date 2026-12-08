# API reference (resumen)

## OpenAPI
- Schema JSON: `GET /api/schema/`
- Swagger UI: `GET /api/docs/swagger/`
- ReDoc: `GET /api/docs/redoc/`

## Auth
- `POST /api/register/`
  - body: `username`, `email`, `password`, `role` y, si `role=distributor`, `company` (mismos campos que la solicitud de distribuidor)
  - role permitido: `customer`, `distributor`
  - con `distributor` la cuenta se crea como `customer` y `distributor_requested=true`; el canal B2B y los precios mayoristas se habilitan cuando un admin la aprueba.
  - límite por IP: 20 registros por hora (`THROTTLE_REGISTER_RATE`); al superarlo responde `429`.

- `POST /api/token/`
  - body: `username`, `password`
  - límite por IP: 10 intentos por minuto (`THROTTLE_LOGIN_RATE`); al superarlo responde `429` con `Retry-After`.
  - response incluye JWT con claims `role` y `username`

- `POST /api/token/refresh/`
  - body: `refresh`

## Catalogo
- `GET /api/products/`
  - query opcional: `q`, `search`, `category`, `on_sale`, `channel`
  - `on_sale=1` devuelve solo productos en oferta
  - cada producto trae `effective_price` (lo que se cobra en su canal), `regular_price` (sin oferta), `on_sale` y `discount_percent`
  - `channel=b2b` requiere rol `distributor` o `admin`
  - contrato publico: no expone campos internos como `internal_code` o `author`

- `GET /api/catalog/`
  - alias de listado de catálogo

## Portada
- `GET /api/home-promos/`
  - promociones activas en orden (`position`); la portada usa las tres primeras
  - cada una trae `kind`, `kind_label`, `title`, `text`, `cta_label`, `link`, `image` y `product` (con el precio de su canal, o `null`)
- `GET/POST /api/admin/home-promos/`, `PATCH/DELETE /api/admin/home-promos/{id}/` (solo admin)
  - exige `product_id` o `link`; `link` debe ser una ruta interna (`/catalog?q=Bosch`) e `image` una foto de `/categorias/`
- `GET /api/home-featured/`
  - productos destacados en el orden que fijó el admin (hasta 10), con el precio de su canal; omite los agotados y los ocultos
  - si son menos de 10, la portada completa el resto con productos de categorías distintas
- `GET/PUT /api/admin/home-featured/` (solo admin)
  - `GET` lista todos los elegidos, también los agotados u ocultos (`id`, `sku`, `name`, `quantity`, `is_visible`)
  - `PUT` con `{"product_ids": [12, 5, 31]}` reemplaza la lista completa en ese orden; máximo 10 y sin repetidos

## Carrito
- `GET /api/cart/`
- `POST /api/cart/` (`product_id`, `quantity`)
- `PATCH /api/cart/{id}/` (`quantity`)
- `DELETE /api/cart/{id}/`

## Ordenes
- `POST /api/orders/`
- `GET /api/orders/{id}/`
- `GET /api/orders/user/`

Nota de comportamiento:
- `POST /api/orders/` genera el pedido para pago, pero no vacia carrito ni descuenta stock aun.
- El precio de cada item lo fija el backend al crear el pedido. El carrito (`subtotal`) usa la misma regla.
  - Cliente final: precio de lista, que ya incluye IVA. El pedido queda con `prices_include_tax=true` y el total a pagar es la suma de los items.
  - `distributor` y `admin`: precio mayorista neto, es decir, el precio de lista sin IVA con el descuento `B2B_DISCOUNT_PERCENT` (12% por defecto). El pedido queda con `prices_include_tax=false` y el IVA (19%) se suma al total.
  - El pedido informa `net_amount`, `tax_amount` y `total_with_tax`; `total_with_tax` es el monto que se cobra en Webpay.
- El descuento de stock y la conciliacion de carrito se ejecutan al confirmar `POST /api/webpay/commit/` autorizado.
- Los pedidos sin pagar (`pendiente` o `pago_en_proceso`) se cancelan después de `ORDER_EXPIRATION_MINUTES` (60 por defecto). La expiración se aplica al consultar pedidos, pagos o métricas y al iniciar un pago; en producción también se puede programar `python manage.py expire_orders` con cron. Si Webpay confirma un cobro de un pedido ya cancelado, el backend lo reembolsa.

## Pagos
- `POST /api/webpay/init/` (`order_id`)
  - responde `409` con `detail` (lista de mensajes) si algún producto ya no tiene stock suficiente; en ese caso no se crea la transacción.
- `POST /api/webpay/return/` (callback de retorno Webpay)
- `POST /api/webpay/commit/` (`token_ws`)
  - response publica minima: `payment`, `commit`, `already_committed`
  - no devuelve detalle completo de usuario/productos; el frontend autenticado puede consultar `GET /api/orders/{id}/`
  - si Webpay autorizó el cobro pero el pedido no se puede completar (stock agotado mientras el cliente pagaba, o monto/orden que no coinciden), el backend pide el reembolso a Webpay (`POST .../transactions/{token}/refunds`), marca el pedido `rechazado` y responde `409` con `error`, `detail`, `payment` y `refund` (`{status, amount}`).
  - estados de pago: `reembolsado` si Webpay aceptó la devolución; `reembolso_pendiente` si falló y hay que gestionarla manualmente.

Notas:
- `POST /api/payments/` esta deprecado y responde `410`.

## Perfil
- `GET /api/users/me/`

## Solicitud de distribuidor (requiere sesión)
- `GET /api/distributor-application/`
  - responde `status` (`none`, `pending`, `rejected` o `approved`) y `application` con los datos enviados, o `null`
- `POST /api/distributor-application/`
  - body: `business_name`, `rut`, `business_activity`, `address`, `commune`, `region`, `phone`
  - el RUT se valida con su dígito verificador y se guarda como `76123456-0`; `region` es una de las 16 regiones de Chile
  - deja la solicitud pendiente; responde `400` si ya hay una en revisión o si la cuenta ya es de distribuidor. Tras un rechazo se puede volver a enviar
  - el admin ve estos datos en `distributor_application` de `/api/admin/users/`

## Admin (requiere rol admin)
- `GET /api/admin/metrics/?days=30`
  - `days`: 7, 30 (por defecto) o 90; otro valor responde `400`
  - una venta es un pago `pagado`, con IVA, en el día en que se pagó (hora de Chile)
  - `current` y `previous` (el período anterior de igual largo): `revenue`, `orders`, `average_ticket` y el desglose `b2c` / `b2b` (`revenue`, `orders`)
  - `daily`: un elemento por día del período (`date`, `revenue`, `orders`), con ceros en los días sin ventas
  - `top_products`: los 5 productos con más ventas del período (`id`, `name`, `sku`, `units`, `revenue`); las ventas de distribuidor se cuentan con IVA para compararlas con las de cliente final
  - `pending`: `orders_awaiting_payment` y `refunds_pending`, sin importar el período
- `GET/POST/PATCH/DELETE /api/admin/products/`
  - `is_active` indica si el producto está publicado. La tienda solo muestra y vende productos publicados y con categoría; publicar uno sin categoría responde `400`
  - `DELETE` responde `400` si el producto tiene pedidos asociados (se conserva el historial de ventas); para retirarlo del catálogo se deja su stock en 0.
  - `author` es de solo lectura: el backend guarda el usuario administrador que creó el producto.
  - `sale_active` pausa o reactiva la oferta sin borrar `sale_price`: con la oferta pausada la tienda no muestra `sale_price` y cobra el precio normal.
- `GET/POST /api/admin/categories/`, `PATCH/DELETE /api/admin/categories/{id}/`: el nombre no se puede repetir (sin distinguir mayúsculas). Al eliminar una categoría sus productos quedan sin categoría y ocultos; la respuesta indica cuántos en `hidden_products`
- `GET /api/admin/orders/`: páginas de 10, del más reciente al más antiguo
  - filtros: `status`, `segment` (`b2c` o `b2b`), `date_from` y `date_to` (`AAAA-MM-DD`, día del pedido) y `q`
  - `q` busca en usuario, correo, nombre y empresa del cliente; un número busca además ese pedido y `#12` busca solo el pedido 12
  - cada pedido trae `customer`, `segment`, `units`, `total` (con IVA) y `payment_status`
- `GET /api/admin/orders/{id}/`: además `items` (producto, cantidad, precio unitario y subtotal), `net_amount`, `tax_amount`, `payment` y `actions`, las acciones posibles en su estado
- `POST /api/admin/orders/{id}/cancel/`: solo con el pedido sin pagar (`pendiente` o `pago_en_proceso`); su pago pendiente queda `rechazado`. Si el cliente igual termina de pagar en Webpay, el cobro se reembolsa
- `POST /api/admin/orders/{id}/retry-refund/`: solo con el pago en `reembolso_pendiente`; vuelve a pedir el reembolso a Transbank y responde `502` si no lo acepta
- `GET /api/admin/payments/`: páginas de 10, con filtros `status` y `q` (igual que en pedidos)
- El estado de pedidos y pagos lo mueve Webpay: no se edita a mano (`PATCH` responde `405`).
- `GET/PATCH /api/admin/users/`
  - `PATCH` soporta `role`, `is_active` y `distributor_requested`.
  - Aprobar una solicitud de distribuidor: `PATCH {"role": "distributor"}`. Rechazarla: `PATCH {"distributor_requested": false}`.
  - Guardrail: un admin no puede remover su propio rol admin ni desactivar su propio usuario.
  - Con `DEMO_MODE=true`, las cuentas demo responden `403` a cualquier `PATCH`.

## Health
- `GET /api/health/`

## Demo pública
- `GET /api/cron/reset-demo/`: borra los datos y vuelve a cargar la demo. Requiere `DEMO_MODE=true` y `Authorization: Bearer <CRON_SECRET>` (`401` si la clave no coincide; `404` si la demo no está activa). Lo llama el cron diario de Vercel.

## Convenciones
- Autenticacion por `Authorization: Bearer <access_token>`.
- Paginacion por defecto en listados DRF (`count`, `next`, `previous`, `results`), salvo endpoints explicitamente sin paginacion.
- Trazabilidad por request:
  - puedes enviar `X-Request-ID` para correlacionar logs.
  - la API siempre responde con header `X-Request-ID`.
