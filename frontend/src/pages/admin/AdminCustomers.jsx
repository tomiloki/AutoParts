import React, { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Search } from 'lucide-react';

import { ROLE_LABELS, labelFor } from '../../constants/labels';
import { updateAdminUser } from '../../services/adminService';
import { formatRut } from '../../components/CompanyFields';
import { AdminPageHeader } from './AdminLayout';
import AdminPagination, { paginate } from './AdminPagination';
import { useConfirm } from './ConfirmDialog';
import { USER_ROLES } from './useAdminData';

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function DistributorRequests({ users, onApprove, onReject }) {
  const pending = users.filter((user) => user.distributor_requested);

  return (
    <section className="admin-card" aria-labelledby="admin-requests-title" data-testid="admin-requests">
      <h2 id="admin-requests-title">
        Solicitudes de distribuidor
        {pending.length > 0 && <span className="admin-count-pill">{pending.length}</span>}
      </h2>
      {pending.length === 0 ? (
        <p className="admin-empty">No hay solicitudes por revisar.</p>
      ) : (
        <ul className="admin-requests">
          {pending.map((user) => {
            const company = user.distributor_application;
            return (
              <li key={user.id} className="admin-request" data-testid={`distributor-request-${user.id}`}>
                <div className="admin-request-body">
                  {company ? (
                    <>
                      <p className="admin-request-company" data-testid={`distributor-company-${user.id}`}>
                        <strong>{company.business_name}</strong>
                        <span>RUT {formatRut(company.rut)}</span>
                      </p>
                      <dl className="admin-request-data">
                        <div><dt>Giro</dt><dd>{company.business_activity}</dd></div>
                        <div><dt>Dirección</dt><dd>{company.address}, {company.commune}, {company.region_label}</dd></div>
                        <div><dt>Teléfono</dt><dd>{company.phone}</dd></div>
                        <div><dt>Cuenta</dt><dd>{user.username} · {user.email}</dd></div>
                      </dl>
                      {company.submitted_at && (
                        <p className="admin-cell-meta">Enviada el {formatDate(company.submitted_at)}</p>
                      )}
                    </>
                  ) : (
                    <p className="admin-request-company">
                      <strong>{user.username}</strong>
                      <span>{user.email} · sin datos de empresa</span>
                    </p>
                  )}
                </div>
                <div className="table-actions">
                  <button
                    type="button"
                    className="btn-primary btn-mini"
                    onClick={() => onApprove(user)}
                    data-testid={`approve-distributor-${user.id}`}
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-mini"
                    onClick={() => onReject(user)}
                    data-testid={`reject-distributor-${user.id}`}
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function AdminCustomers() {
  const [dialog, confirm] = useConfirm();
  const { users, run } = useOutletContext();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return users.filter((user) => {
      if (role && user.role !== role) return false;
      if (!text) return true;
      const company = user.distributor_application?.business_name || '';
      return `${user.username} ${user.email} ${company}`.toLowerCase().includes(text);
    });
  }, [users, query, role]);

  const pageData = paginate(filtered, page);

  const update = (user, payload, success) =>
    run(() => updateAdminUser(user.id, payload), { success, error: 'No fue posible actualizar la cuenta.' });

  const approve = (user) => update(user, { role: 'distributor' }, `${user.username} ahora es distribuidor`);
  const reject = async (user) => {
    const confirmed = await confirm({
      title: 'Rechazar solicitud',
      message: <p>{user.username} seguirá comprando como cliente final y podrá volver a enviar la solicitud.</p>,
      confirmLabel: 'Rechazar solicitud',
      danger: true,
    });
    if (confirmed) update(user, { distributor_requested: false }, 'Solicitud rechazada');
  };
  const changeRole = (user, nextRole) => update(user, { role: nextRole }, 'Rol actualizado');
  const changeActive = async (user, isActive) => {
    if (!isActive) {
      const confirmed = await confirm({
        title: 'Desactivar cuenta',
        message: <p>{user.username} no podrá iniciar sesión hasta que vuelvas a activar su cuenta.</p>,
        confirmLabel: 'Desactivar cuenta',
        danger: true,
      });
      if (!confirmed) return;
    }
    update(user, { is_active: isActive }, isActive ? 'Cuenta activada' : 'Cuenta desactivada');
  };

  return (
    <>
      {dialog}
      <AdminPageHeader title="Clientes" description="Cuentas de la tienda y solicitudes para comprar como distribuidor." />

      <DistributorRequests users={users} onApprove={approve} onReject={reject} />

      <section className="admin-card" aria-labelledby="admin-accounts-title">
        <h2 id="admin-accounts-title">Cuentas</h2>
        <div className="admin-filters" role="search" aria-label="Filtrar cuentas">
          <label className="admin-search">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">Buscar cuentas</span>
            <input
              type="search"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              placeholder="Buscar por usuario, email o empresa"
            />
          </label>
          <label className="admin-filter">
            <span className="visually-hidden">Tipo de cuenta</span>
            <select value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
              <option value="">Todos los tipos</option>
              {USER_ROLES.map((value) => (
                <option key={value} value={value}>{labelFor(ROLE_LABELS, value)}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="admin-count" aria-live="polite">
          {filtered.length} de {users.length} cuentas
          {pageData.pages > 1 && ` · mostrando ${pageData.from}–${pageData.to}`}
        </p>

        <div className="table-wrap is-stacked">
          <table className="admin-customers-table">
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Empresa</th>
                <th>Tipo</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={4}>Ninguna cuenta coincide con la búsqueda.</td></tr>
              )}
              {pageData.items.map((user) => (
                <tr key={user.id} data-testid={`admin-user-${user.id}`}>
                  <td className="cell-account">
                    <span className="admin-cell-title">{user.username}</span>
                    <span className="admin-cell-meta">{user.email}</span>
                  </td>
                  <td className="cell-company">
                    <span className="admin-mobile-only admin-cell-label">Empresa </span>
                    {user.distributor_application?.business_name || '-'}
                  </td>
                  <td className="cell-role">
                    <span className="admin-mobile-only admin-cell-label is-block" aria-hidden="true">Tipo</span>
                    <select
                      aria-label={`Tipo de cuenta de ${user.username}`}
                      value={user.role}
                      onChange={(event) => changeRole(user, event.target.value)}
                    >
                      {USER_ROLES.map((value) => (
                        <option key={value} value={value}>{labelFor(ROLE_LABELS, value)}</option>
                      ))}
                    </select>
                  </td>
                  <td className="cell-active">
                    <span className="admin-mobile-only admin-cell-label is-block" aria-hidden="true">Estado</span>
                    <select
                      aria-label={`Estado de la cuenta de ${user.username}`}
                      value={user.is_active ? 'true' : 'false'}
                      onChange={(event) => changeActive(user, event.target.value === 'true')}
                    >
                      <option value="true">Activa</option>
                      <option value="false">Desactivada</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination current={pageData.current} pages={pageData.pages} onChange={setPage} label="Páginas de cuentas" />
      </section>
    </>
  );
}
