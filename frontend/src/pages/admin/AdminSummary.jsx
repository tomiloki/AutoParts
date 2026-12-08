import React from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';

import { getAdminMetrics } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import AdminSalesChart from './AdminSalesChart';
import { LOW_STOCK, formatCLP, useAdminRequest } from './useAdminData';

const PERIODS = [7, 30, 90];

function plural(count, one, many) {
  return count === 1 ? one : many;
}

function fetchMetrics({ days }) {
  return getAdminMetrics(days);
}

// Cambio contra el período anterior de igual largo. La flecha y el signo dicen la dirección;
// el color solo la acompaña.
function Delta({ current, previous, days }) {
  const reference = `los ${days} días anteriores`;
  if (!previous) {
    return <p className="admin-delta">{current ? `Sin ventas en ${reference}` : `Igual que ${reference}`}</p>;
  }
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return <p className="admin-delta">= Igual que {reference}</p>;
  const up = change > 0;
  return (
    <p className={`admin-delta ${up ? 'is-up' : 'is-down'}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span> {up ? '+' : '−'}{Math.abs(change)} % vs. {reference}
    </p>
  );
}

function SegmentSplit({ current }) {
  const parts = [
    { key: 'b2c', label: 'Clientes finales', ...current.b2c },
    { key: 'b2b', label: 'Distribuidores', ...current.b2b },
  ];
  const total = current.revenue;
  if (!total) return <p className="admin-empty">Sin ventas en este período.</p>;

  const share = (part) => Math.round((part.revenue / total) * 100);
  const description = parts.map((part) => `${part.label}: ${formatCLP(part.revenue)} (${share(part)} %)`).join('; ');

  return (
    <>
      <div className="admin-split" role="img" aria-label={`Ventas por tipo de cliente. ${description}`}>
        {parts.filter((part) => part.revenue > 0).map((part) => (
          <div
            key={part.key}
            className={`admin-split-part is-${part.key}`}
            style={{ flexGrow: part.revenue }}
            title={`${part.label}: ${formatCLP(part.revenue)} (${share(part)} %)`}
          >
            {share(part) >= 12 && <span>{share(part)} %</span>}
          </div>
        ))}
      </div>
      <ul className="admin-split-legend">
        {parts.map((part) => (
          <li key={part.key}>
            <span className={`admin-swatch is-${part.key}`} aria-hidden="true" />
            <span className="admin-split-name">{part.label}</span>
            <span className="admin-split-value">
              {formatCLP(part.revenue)} · {part.orders} {plural(part.orders, 'pedido', 'pedidos')}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function TopProducts({ products }) {
  if (products.length === 0) return <p className="admin-empty">Sin ventas en este período.</p>;
  const max = products[0].revenue || 1;
  return (
    <ol className="admin-ranking" data-testid="admin-top-products">
      {products.map((product) => (
        <li key={product.id}>
          <Link to={`/admin/productos/${product.id}`} className="admin-ranking-name">{product.name}</Link>
          <span className="admin-ranking-track" aria-hidden="true">
            <span className="admin-ranking-bar" style={{ width: `${(product.revenue / max) * 100}%` }} />
          </span>
          <span className="admin-ranking-value">
            {formatCLP(product.revenue)}
            <span className="admin-cell-meta">{product.units} {plural(product.units, 'unidad', 'unidades')}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function AdminSummary() {
  const { products, users } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get('periodo'));
  const days = PERIODS.includes(requested) ? requested : 30;
  const { data: report, error, loading } = useAdminRequest(fetchMetrics, { days });

  const pendingRequests = users.filter((user) => user.distributor_requested).length;
  const lowStock = products.filter((product) => product.quantity <= LOW_STOCK).length;
  const orphanProducts = products.filter((product) => !product.category).length;
  const awaitingPayment = report?.pending.orders_awaiting_payment || 0;
  const refundsPending = report?.pending.refunds_pending || 0;

  const tasks = [
    refundsPending > 0 && {
      key: 'refunds',
      to: '/admin/pedidos?vista=pagos&estado=reembolso_pendiente',
      text: `${refundsPending} ${plural(refundsPending, 'reembolso que Transbank no aceptó', 'reembolsos que Transbank no aceptó')}`,
    },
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
    awaitingPayment > 0 && {
      key: 'orders',
      to: '/admin/pedidos',
      text: `${awaitingPayment} ${plural(awaitingPayment, 'pedido esperando pago', 'pedidos esperando pago')}`,
    },
  ].filter(Boolean);

  const current = report?.current;
  const previous = report?.previous;
  const cards = current
    ? [
        { key: 'revenue', label: 'Ventas', value: formatCLP(current.revenue), now: current.revenue, before: previous.revenue },
        { key: 'orders', label: 'Pedidos pagados', value: current.orders.toLocaleString('es-CL'), now: current.orders, before: previous.orders },
        { key: 'ticket', label: 'Ticket promedio', value: formatCLP(current.average_ticket), now: current.average_ticket, before: previous.average_ticket },
      ]
    : [];

  const selectPeriod = (value) => setParams(value === 30 ? {} : { periodo: String(value) }, { replace: true });

  return (
    <>
      <AdminPageHeader title="Resumen" description="Cómo va la tienda y qué necesita tu atención." />

      <section className="admin-card" aria-labelledby="admin-tasks-title">
        <h2 id="admin-tasks-title">Por revisar</h2>
        {tasks.length === 0 ? (
          <p className="admin-empty">Todo al día: no hay solicitudes, pedidos, reembolsos ni stock pendientes.</p>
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

      <div className="admin-period" role="group" aria-label="Período: últimos días">
        {PERIODS.map((value) => (
          <button
            key={value}
            type="button"
            className={`admin-period-option${value === days ? ' is-active' : ''}`}
            aria-pressed={value === days}
            onClick={() => selectPeriod(value)}
          >
            {value} días
          </button>
        ))}
      </div>

      {error && (
        <div className="state-panel error"><p>{error}</p></div>
      )}

      {report && (
        <div className={`admin-report${loading ? ' is-refreshing' : ''}`} aria-busy={loading}>
          <section className="admin-metrics" aria-label="Ventas del período" data-testid="admin-kpis">
            {cards.map((card) => (
              <article key={card.key} className="admin-metric">
                <p>{card.label}</p>
                <strong>{card.value}</strong>
                <Delta current={card.now} previous={card.before} days={days} />
              </article>
            ))}
          </section>
          <p className="admin-report-note">
            Pedidos pagados con Webpay, con IVA, según el día del pago.
          </p>

          <section className="admin-card" aria-labelledby="admin-sales-title">
            <h2 id="admin-sales-title">Ventas por día</h2>
            <AdminSalesChart daily={report.daily} />
          </section>

          <div className="admin-report-row">
            <section className="admin-card" aria-labelledby="admin-segments-title">
              <h2 id="admin-segments-title">Clientes finales y distribuidores</h2>
              <SegmentSplit current={current} />
            </section>
            <section className="admin-card" aria-labelledby="admin-top-title">
              <h2 id="admin-top-title">Productos más vendidos</h2>
              <TopProducts products={report.top_products} />
            </section>
          </div>
        </div>
      )}
      {!report && loading && <div className="admin-skeleton skeleton" aria-hidden="true" />}

    </>
  );
}
