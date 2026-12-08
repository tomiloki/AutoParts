import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';

import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../constants/labels';
import { getAdminOrders, getAdminPayments } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import AdminPagination, { PAGE_SIZE } from './AdminPagination';
import { CustomerCell, OrderStatus, PaymentStatus } from './AdminStatus';
import { ORDER_STATUSES, PAYMENT_STATUSES, formatCLP, formatDateTime, useAdminRequest } from './useAdminData';

const TABS = [
  { key: 'pedidos', label: 'Pedidos' },
  { key: 'pagos', label: 'Pagos' },
];

// Parámetros de la URL (en español) que se pasan a la API en cada pestaña.
const ORDER_FILTERS = { q: 'q', estado: 'status', tipo: 'segment', desde: 'date_from', hasta: 'date_to', pagina: 'page' };
const PAYMENT_FILTERS = { q: 'q', estado: 'status', pagina: 'page' };

function apiParams(params, mapping) {
  const result = {};
  Object.entries(mapping).forEach(([urlKey, apiKey]) => {
    const value = params.get(urlKey);
    if (value) result[apiKey] = value;
  });
  return result;
}

function SearchBox({ value, onChange, label, placeholder }) {
  const [text, setText] = useState(value);

  useEffect(() => {
    setText(value);
  }, [value]);

  // Espera a que se deje de escribir para no pedir una página por cada letra.
  useEffect(() => {
    if (text.trim() === value) return undefined;
    const timer = setTimeout(() => onChange(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);

  return (
    <label className="admin-search">
      <Search size={16} aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
      <input type="search" value={text} placeholder={placeholder} onChange={(event) => setText(event.target.value)} />
    </label>
  );
}

function ResultsInfo({ data, page, noun }) {
  if (!data) return null;
  const from = data.count === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, data.count);
  return (
    <p className="admin-count" aria-live="polite">
      {data.count === 0 ? `Sin ${noun}` : `${from}–${to} de ${data.count} ${noun}`}
    </p>
  );
}

function OrdersPanel({ params, setFilter, page, goToPage }) {
  const location = useLocation();
  const query = useMemo(() => apiParams(params, ORDER_FILTERS), [params]);
  const { data, error, loading } = useAdminRequest(getAdminOrders, query);
  const orders = data?.results || [];
  const hasFilters = ['q', 'estado', 'tipo', 'desde', 'hasta'].some((key) => params.get(key));

  return (
    <>
      <div className="admin-filters" role="search" aria-label="Filtrar pedidos">
        <SearchBox
          value={params.get('q') || ''}
          onChange={(value) => setFilter('q', value)}
          label="Buscar pedidos"
          placeholder="N.º de pedido (#123), cliente o empresa"
        />
        <label className="admin-filter">
          <span className="visually-hidden">Estado del pedido</span>
          <select value={params.get('estado') || ''} onChange={(event) => setFilter('estado', event.target.value)}>
            <option value="">Todos los estados</option>
            {ORDER_STATUSES.map((value) => (
              <option key={value} value={value}>{ORDER_STATUS_LABELS[value]}</option>
            ))}
          </select>
        </label>
        <label className="admin-filter">
          <span className="visually-hidden">Tipo de cliente</span>
          <select value={params.get('tipo') || ''} onChange={(event) => setFilter('tipo', event.target.value)}>
            <option value="">Todos los clientes</option>
            <option value="b2c">Clientes finales</option>
            <option value="b2b">Distribuidores</option>
          </select>
        </label>
        <div className="admin-date-range" role="group" aria-label="Fecha del pedido">
          <label className="admin-date">
            <span>Desde</span>
            <input type="date" value={params.get('desde') || ''} max={params.get('hasta') || undefined} onChange={(event) => setFilter('desde', event.target.value)} />
          </label>
          <label className="admin-date">
            <span>Hasta</span>
            <input type="date" value={params.get('hasta') || ''} min={params.get('desde') || undefined} onChange={(event) => setFilter('hasta', event.target.value)} />
          </label>
        </div>
      </div>

      <ResultsInfo data={data} page={page} noun="pedidos" />
      {error && <p className="admin-form-error" role="alert">{error}</p>}

      <div className={`table-wrap is-stacked${loading && data ? ' is-refreshing' : ''}`} aria-busy={loading}>
        <table className="admin-orders-table">
          <thead>
            <tr>
              <th>Pedido</th>
              <th>Fecha</th>
              <th>Cliente</th>
              <th className="num">Unidades</th>
              <th className="num">Total</th>
              <th>Estado</th>
              <th>Pago</th>
            </tr>
          </thead>
          <tbody>
            {!data && loading && (
              <tr><td colSpan={7}>Cargando pedidos…</td></tr>
            )}
            {data && orders.length === 0 && (
              <tr><td colSpan={7}>{hasFilters ? 'Ningún pedido coincide con los filtros.' : 'Todavía no hay pedidos.'}</td></tr>
            )}
            {orders.map((order) => (
              <tr key={order.id} data-testid={`admin-order-${order.id}`}>
                <td className="cell-id">
                  <Link to={`/admin/pedidos/${order.id}`} state={{ from: location.search }} className="admin-order-link">
                    #{order.id}
                  </Link>
                </td>
                <td className="cell-date admin-nowrap">{formatDateTime(order.created_at)}</td>
                <td className="cell-customer"><CustomerCell customer={order.customer} segment={order.segment} /></td>
                <td className="cell-units num">
                  {order.units}
                  <span className="admin-mobile-only"> {order.units === 1 ? 'unidad' : 'unidades'}</span>
                </td>
                <td className="cell-total num">{formatCLP(order.total)}</td>
                <td className="cell-status"><OrderStatus status={order.status} /></td>
                <td className="cell-payment">
                  <span className="admin-mobile-only admin-cell-label">Pago </span>
                  <PaymentStatus status={order.payment_status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <AdminPagination current={page} pages={Math.max(1, Math.ceil(data.count / PAGE_SIZE))} onChange={goToPage} label="Páginas de pedidos" />
      )}
    </>
  );
}

function PaymentsPanel({ params, setFilter, page, goToPage }) {
  const location = useLocation();
  const query = useMemo(() => apiParams(params, PAYMENT_FILTERS), [params]);
  const { data, error, loading } = useAdminRequest(getAdminPayments, query);
  const payments = data?.results || [];
  const hasFilters = ['q', 'estado'].some((key) => params.get(key));

  return (
    <>
      <div className="admin-filters" role="search" aria-label="Filtrar pagos">
        <SearchBox
          value={params.get('q') || ''}
          onChange={(value) => setFilter('q', value)}
          label="Buscar pagos"
          placeholder="N.º de pedido (#123), cliente o empresa"
        />
        <label className="admin-filter">
          <span className="visually-hidden">Estado del pago</span>
          <select value={params.get('estado') || ''} onChange={(event) => setFilter('estado', event.target.value)}>
            <option value="">Todos los estados</option>
            {PAYMENT_STATUSES.map((value) => (
              <option key={value} value={value}>{PAYMENT_STATUS_LABELS[value]}</option>
            ))}
          </select>
        </label>
      </div>

      <ResultsInfo data={data} page={page} noun="pagos" />
      {error && <p className="admin-form-error" role="alert">{error}</p>}

      <div className={`table-wrap is-stacked${loading && data ? ' is-refreshing' : ''}`} aria-busy={loading}>
        <table className="admin-payments-table">
          <thead>
            <tr>
              <th>Pedido</th>
              <th>Cliente</th>
              <th className="num">Monto</th>
              <th>Método</th>
              <th>Estado</th>
              <th>Pagado el</th>
            </tr>
          </thead>
          <tbody>
            {!data && loading && (
              <tr><td colSpan={6}>Cargando pagos…</td></tr>
            )}
            {data && payments.length === 0 && (
              <tr><td colSpan={6}>{hasFilters ? 'Ningún pago coincide con los filtros.' : 'Todavía no hay pagos.'}</td></tr>
            )}
            {payments.map((payment) => (
              <tr key={payment.id} data-testid={`admin-payment-${payment.id}`}>
                <td className="cell-id">
                  <Link to={`/admin/pedidos/${payment.order_id}`} state={{ from: location.search }} className="admin-order-link">
                    #{payment.order_id}
                  </Link>
                  <span className="admin-cell-meta">{formatDateTime(payment.order_created_at)}</span>
                </td>
                <td className="cell-customer"><CustomerCell customer={payment.customer} /></td>
                <td className="cell-total num">{formatCLP(payment.amount)}</td>
                <td className="cell-method">{payment.method === 'webpay' ? 'Webpay' : payment.method}</td>
                <td className="cell-status"><PaymentStatus status={payment.status} /></td>
                <td className="cell-paid admin-nowrap">
                  <span className="admin-mobile-only admin-cell-label">Pagado el </span>
                  {payment.paid_at ? formatDateTime(payment.paid_at) : <span className="admin-muted">-</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <AdminPagination current={page} pages={Math.max(1, Math.ceil(data.count / PAGE_SIZE))} onChange={goToPage} label="Páginas de pagos" />
      )}
    </>
  );
}

export default function AdminOrders() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('vista') === 'pagos' ? 'pagos' : 'pedidos';
  const page = Number(params.get('pagina')) || 1;

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // Cambiar un filtro vuelve a la primera página.
    if (key !== 'pagina') next.delete('pagina');
    setParams(next, { replace: true });
  };

  const goToPage = (next) => {
    setFilter('pagina', next > 1 ? String(next) : '');
    window.scrollTo({ top: 0 });
  };

  // Cada pestaña tiene sus propios filtros: cambiar de pestaña parte sin filtros.
  const selectTab = (key) => setParams(key === 'pagos' ? { vista: 'pagos' } : {});

  const onTabKeyDown = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = TABS[(TABS.findIndex((item) => item.key === tab) + 1) % TABS.length].key;
    selectTab(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  };

  const panelProps = { params, setFilter, page, goToPage };

  return (
    <>
      <AdminPageHeader title="Pedidos" description="Pedidos de la tienda y sus pagos con Webpay." />

      <section className="admin-card">
        <div className="admin-tabs" role="tablist" aria-label="Pedidos y pagos">
          {TABS.map((item) => (
            <button
              key={item.key}
              id={`admin-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls="admin-orders-panel"
              tabIndex={tab === item.key ? 0 : -1}
              className={`admin-tab${tab === item.key ? ' is-active' : ''}`}
              onClick={() => selectTab(item.key)}
              onKeyDown={onTabKeyDown}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div id="admin-orders-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
          {tab === 'pagos' ? <PaymentsPanel key="pagos" {...panelProps} /> : <OrdersPanel key="pedidos" {...panelProps} />}
        </div>
      </section>
    </>
  );
}
