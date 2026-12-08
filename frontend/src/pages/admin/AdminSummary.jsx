import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { AdminPageHeader } from './AdminLayout';
import { LOW_STOCK, formatCLP } from './useAdminData';

function plural(count, one, many) {
  return count === 1 ? one : many;
}

export default function AdminSummary() {
  const { metrics, orders, products, users } = useOutletContext();

  const pendingRequests = users.filter((user) => user.distributor_requested).length;
  const lowStock = products.filter((product) => product.quantity <= LOW_STOCK).length;
  const orphanProducts = products.filter((product) => !product.category).length;
  const pendingOrders = orders.filter((order) => order.status === 'pendiente' || order.status === 'pago_en_proceso').length;

  const cards = metrics
    ? [
        { label: 'Ventas pagadas', value: formatCLP(metrics.revenue_paid) },
        { label: 'Pedidos', value: metrics.orders_total },
        { label: 'Pedidos completados', value: metrics.orders_completed },
        { label: 'Productos', value: metrics.products_total },
      ]
    : [];

  const tasks = [
    pendingRequests > 0 && {
      key: 'requests',
      to: '/admin/clientes',
      text: `${pendingRequests} ${plural(pendingRequests, 'solicitud de distribuidor por revisar', 'solicitudes de distribuidor por revisar')}`,
    },
    lowStock > 0 && {
      key: 'stock',
      to: '/admin/productos?stock=bajo',
      text: `${lowStock} ${plural(lowStock, 'producto con', 'productos con')} ${LOW_STOCK} unidades o menos`,
    },
    orphanProducts > 0 && {
      key: 'orphans',
      to: '/admin/productos?estado=sin-categoria',
      text: `${orphanProducts} ${plural(orphanProducts, 'producto oculto por no tener categoría', 'productos ocultos por no tener categoría')}`,
    },
    pendingOrders > 0 && {
      key: 'orders',
      to: '/admin/pedidos',
      text: `${pendingOrders} ${plural(pendingOrders, 'pedido esperando pago', 'pedidos esperando pago')}`,
    },
  ].filter(Boolean);

  return (
    <>
      <AdminPageHeader title="Resumen" description="Cómo va la tienda y qué necesita tu atención." />

      <section className="admin-metrics" aria-label="Cifras de la tienda">
        {cards.map((card) => (
          <article key={card.label} className="admin-metric">
            <p>{card.label}</p>
            <strong>{card.value}</strong>
          </article>
        ))}
      </section>

      <section className="admin-card" aria-labelledby="admin-tasks-title">
        <h2 id="admin-tasks-title">Por revisar</h2>
        {tasks.length === 0 ? (
          <p className="admin-empty">Todo al día: no hay solicitudes, pedidos ni stock pendientes.</p>
        ) : (
          <ul className="admin-tasks" data-testid="admin-tasks">
            {tasks.map((task) => (
              <li key={task.key}>
                <Link to={task.to}>{task.text}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
