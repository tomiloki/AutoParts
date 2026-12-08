import React, { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BadgePercent,
  FolderTree,
  LayoutDashboard,
  LayoutTemplate,
  Package,
  ShoppingBag,
  Users,
} from 'lucide-react';

import { useAdminData } from './useAdminData';
import '../../styles/admin.css';

export const ADMIN_SECTIONS = [
  { to: '/admin', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: '/admin/pedidos', label: 'Pedidos', icon: ShoppingBag },
  { to: '/admin/productos', label: 'Productos', icon: Package },
  { to: '/admin/categorias', label: 'Categorías', icon: FolderTree },
  { to: '/admin/ofertas', label: 'Ofertas', icon: BadgePercent },
  { to: '/admin/portada', label: 'Portada', icon: LayoutTemplate },
  { to: '/admin/clientes', label: 'Clientes', icon: Users, badge: 'pendingRequests' },
];

export function AdminSidebar({ badges = {} }) {
  const navRef = useRef(null);
  const { pathname } = useLocation();

  const badgeKey = Object.values(badges).join(',');

  // En el teléfono el menú es una fila desplazable: deja visible la sección actual. Se recalcula
  // cuando cambia la sección, cuando aparece un contador y cuando terminan de cargar las fuentes,
  // porque las tres cosas cambian el ancho de los enlaces.
  useEffect(() => {
    const center = () => {
      const nav = navRef.current;
      const active = nav?.querySelector('.is-active');
      if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
      const navBox = nav.getBoundingClientRect();
      const linkBox = active.getBoundingClientRect();
      nav.scrollLeft += linkBox.left + linkBox.width / 2 - (navBox.left + navBox.width / 2);
    };
    center();
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) center();
    });
    return () => {
      cancelled = true;
    };
  }, [pathname, badgeKey]);

  return (
    <nav className="admin-sidebar" aria-label="Secciones de administración" ref={navRef}>
      <p className="admin-sidebar-title">Administración</p>
      <ul>
        {ADMIN_SECTIONS.map(({ to, label, icon: Icon, end, badge }) => (
          <li key={to}>
            <NavLink to={to} end={end} className={({ isActive }) => `admin-nav-link${isActive ? ' is-active' : ''}`}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
              {badge && badges[badge] > 0 && (
                <span className="admin-nav-badge" aria-label={`${badges[badge]} pendientes`}>{badges[badge]}</span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AdminLayout() {
  const admin = useAdminData();
  const pendingRequests = admin.users.filter((user) => user.distributor_requested).length;

  let content;
  if (admin.loading) {
    content = (
      <>
        <div className="admin-skeleton skeleton" aria-hidden="true" />
        <div className="admin-skeleton skeleton" aria-hidden="true" />
      </>
    );
  } else if (admin.loadError) {
    content = (
      <div className="state-panel error">
        <p>{admin.loadError}</p>
        <button type="button" className="btn-secondary" onClick={admin.reload}>Reintentar</button>
      </div>
    );
  } else {
    content = <Outlet context={admin} />;
  }

  return (
    <div className="page-shell admin-shell">
      <AdminSidebar badges={{ pendingRequests }} />
      <div className="admin-main">{content}</div>
    </div>
  );
}

export function AdminPageHeader({ title, description, actions }) {
  return (
    <header className="admin-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="admin-page-actions">{actions}</div>}
    </header>
  );
}
