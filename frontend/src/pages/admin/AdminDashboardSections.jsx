import React from 'react';

import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, ROLE_LABELS, labelFor } from '../../constants/labels';
import { ORDER_STATUSES, PAYMENT_STATUSES, USER_ROLES } from './useAdminDashboard';

function productCategoryId(product) {
  return product.category?.id ?? product.category ?? '';
}

export function AdminHero({ opMessage }) {
  return (
    <>
      <section className="admin-hero">
        <p className="admin-kicker">Backoffice</p>
        <h1>Administración de AutoParts</h1>
        <p>Gestiona el catálogo, los pedidos, los pagos y los usuarios.</p>
      </section>
      {opMessage && <p className="admin-op-message">{opMessage}</p>}
    </>
  );
}

export function MetricsGrid({ cards }) {
  return (
    <section className="admin-grid metrics-grid" aria-label="Métricas principales">
      {cards.map((card) => (
        <article key={card.label} className="metric-card">
          <p>{card.label}</p>
          <h3>{card.value}</h3>
        </article>
      ))}
    </section>
  );
}

export function CategoryManager({ categories, categoryName, onCategoryNameChange, onCreateCategory, onDeleteCategory, products }) {
  return (
    <article className="admin-card">
      <h2>Nueva categoría</h2>
      <form onSubmit={onCreateCategory} className="admin-form">
        <input
          value={categoryName}
          onChange={(event) => onCategoryNameChange(event.target.value)}
          placeholder="Nombre de la categoría"
          required
        />
        <button className="btn-primary" type="submit">Crear categoría</button>
      </form>

      <ul className="simple-list">
        {categories.map((category) => {
          const hasProducts = products.some((product) => productCategoryId(product) === category.id);
          return (
            <li key={category.id}>
              <span>{category.name}</span>
              <button
                type="button"
                className="btn-ghost btn-mini"
                disabled={hasProducts}
                onClick={() => onDeleteCategory(category)}
                title={hasProducts ? 'Tiene productos asociados' : 'Eliminar categoría'}
              >
                Eliminar
              </button>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export function ProductForm({ categories, editingProductId, form, onCancel, onChange, onSubmit }) {
  return (
    <article className="admin-card">
      <h2>{editingProductId ? `Editar producto #${editingProductId}` : 'Nuevo producto'}</h2>
      <form onSubmit={onSubmit} className="admin-form grid-form">
        <input placeholder="SKU" value={form.sku} onChange={(event) => onChange((prev) => ({ ...prev, sku: event.target.value }))} required />
        <input placeholder="Marca" value={form.brand} onChange={(event) => onChange((prev) => ({ ...prev, brand: event.target.value }))} required />
        <input placeholder="Código interno" value={form.internal_code} onChange={(event) => onChange((prev) => ({ ...prev, internal_code: event.target.value }))} required />
        <input placeholder="Nombre" value={form.name} onChange={(event) => onChange((prev) => ({ ...prev, name: event.target.value }))} required />
        <select value={form.category_id} onChange={(event) => onChange((prev) => ({ ...prev, category_id: event.target.value }))} required>
          <option value="">Categoría</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        <input type="number" min="0" placeholder="Precio con IVA" value={form.price} onChange={(event) => onChange((prev) => ({ ...prev, price: event.target.value }))} required />
        <input type="number" min="0" placeholder="Precio oferta (opcional)" aria-label="Precio oferta (opcional)" value={form.sale_price} onChange={(event) => onChange((prev) => ({ ...prev, sale_price: event.target.value }))} />
        <input type="number" min="0" placeholder="Stock" value={form.quantity} onChange={(event) => onChange((prev) => ({ ...prev, quantity: event.target.value }))} required />
        <textarea placeholder="Descripción" value={form.description} onChange={(event) => onChange((prev) => ({ ...prev, description: event.target.value }))} />
        <div className="form-actions-row">
          <button className="btn-primary" type="submit">{editingProductId ? 'Guardar cambios' : 'Crear producto'}</button>
          {editingProductId && (
            <button type="button" className="btn-secondary" onClick={onCancel}>Cancelar edición</button>
          )}
        </div>
      </form>
    </article>
  );
}

export function ProductTable({ onDeleteProduct, onEditProduct, products }) {
  return (
    <section className="admin-card">
      <h2>Catálogo</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>SKU</th>
              <th>Nombre</th>
              <th>Categoría</th>
              <th>Precio (con IVA)</th>
              <th>Stock</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td>{product.id}</td>
                <td>{product.sku}</td>
                <td>{product.name}</td>
                <td>{product.category?.name || '-'}</td>
                <td>
                  ${Math.round(product.price).toLocaleString('es-CL')}
                  {product.sale_price != null && (
                    <span className="admin-sale-price"> → ${Math.round(product.sale_price).toLocaleString('es-CL')}</span>
                  )}
                </td>
                <td>{product.quantity}</td>
                <td>
                  <div className="table-actions">
                    <button type="button" className="btn-secondary btn-mini" onClick={() => onEditProduct(product)}>
                      Editar
                    </button>
                    <button type="button" className="btn-ghost btn-mini" onClick={() => onDeleteProduct(product)}>
                      Eliminar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OrdersTable({ onStatusChange, orders }) {
  return (
    <section className="admin-card">
      <h2>Pedidos</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Usuario</th>
              <th>Estado</th>
              <th>Total</th>
              <th>Actualizar</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{order.id}</td>
                <td>{order.user?.username || '-'}</td>
                <td>{labelFor(ORDER_STATUS_LABELS, order.status)}</td>
                <td>${Math.round(order.total).toLocaleString('es-CL')}</td>
                <td>
                  <select value={order.status} onChange={(event) => onStatusChange(order.id, event.target.value)}>
                    {ORDER_STATUSES.map((status) => (
                      <option key={status} value={status}>{labelFor(ORDER_STATUS_LABELS, status)}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PaymentsTable({ onStatusChange, payments }) {
  return (
    <section className="admin-card">
      <h2>Pagos</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID Pago</th>
              <th>Orden</th>
              <th>Usuario</th>
              <th>Monto</th>
              <th>Método</th>
              <th>Estado</th>
              <th>Actualizar</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td>{payment.id}</td>
                <td>#{payment.order_id}</td>
                <td>{payment.username || '-'}</td>
                <td>${Math.round(payment.amount).toLocaleString('es-CL')}</td>
                <td>{payment.method}</td>
                <td>{labelFor(PAYMENT_STATUS_LABELS, payment.status)}</td>
                <td>
                  <select value={payment.status} onChange={(event) => onStatusChange(payment.id, event.target.value)}>
                    {PAYMENT_STATUSES.map((status) => (
                      <option key={status} value={status}>{labelFor(PAYMENT_STATUS_LABELS, status)}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function UsersTable({ onActiveChange, onRejectDistributor, onRoleChange, users }) {
  const pendingRequests = users.filter((user) => user.distributor_requested).length;

  return (
    <section className="admin-card">
      <h2>Usuarios</h2>
      {pendingRequests > 0 && (
        <p className="admin-pending-note" data-testid="admin-pending-distributors">
          {pendingRequests === 1
            ? '1 solicitud de distribuidor pendiente.'
            : `${pendingRequests} solicitudes de distribuidor pendientes.`}
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Usuario</th>
              <th>Email</th>
              <th>Rol</th>
              <th>Solicitud</th>
              <th>Activo</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>{user.id}</td>
                <td>{user.username}</td>
                <td>{user.email}</td>
                <td>
                  <select value={user.role} onChange={(event) => onRoleChange(user.id, event.target.value)}>
                    {USER_ROLES.map((nextRole) => (
                      <option key={nextRole} value={nextRole}>{labelFor(ROLE_LABELS, nextRole)}</option>
                    ))}
                  </select>
                </td>
                <td>
                  {user.distributor_requested ? (
                    <div className="table-actions">
                      <button
                        type="button"
                        className="btn-secondary btn-mini"
                        onClick={() => onRoleChange(user.id, 'distributor')}
                        data-testid={`approve-distributor-${user.id}`}
                      >
                        Aprobar distribuidor
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-mini"
                        onClick={() => onRejectDistributor(user.id)}
                        data-testid={`reject-distributor-${user.id}`}
                      >
                        Rechazar
                      </button>
                    </div>
                  ) : (
                    '-'
                  )}
                </td>
                <td>
                  <select value={user.is_active ? 'true' : 'false'} onChange={(event) => onActiveChange(user.id, event.target.value === 'true')}>
                    <option value="true">Sí</option>
                    <option value="false">No</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
