import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';

const FOCUSABLE = 'a[href], button:not([disabled])';

// Menú del celular: un panel que entra desde la izquierda con las páginas y las categorías.
// Se cierra con la X, con Escape, tocando fuera o al elegir una opción.
export default function MobileMenu({ links, activeKey, categories, isLoggedIn, onClose }) {
  const panelRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    panelRef.current?.querySelector('[data-close]')?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    // El foco da vueltas dentro del panel mientras está abierto.
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className="mobile-menu-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panelRef}
        id="mobile-menu"
        className="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        onKeyDown={onKeyDown}
        data-testid="mobile-menu"
      >
        <div className="mobile-menu-head">
          <span className="mobile-menu-title">Menú</span>
          <button type="button" className="mobile-menu-close" onClick={onClose} aria-label="Cerrar menú" data-close>
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <nav className="mobile-menu-body" aria-label="Menú del sitio">
          <ul className="mobile-menu-pages">
            {links.map(({ key, to, label }) => (
              <li key={key}>
                <Link
                  to={to}
                  onClick={onClose}
                  className={activeKey === key ? 'is-active' : undefined}
                  aria-current={activeKey === key ? 'page' : undefined}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>

          {categories.length > 0 && (
            <section className="mobile-menu-section" aria-labelledby="mobile-menu-categories">
              <h2 id="mobile-menu-categories">Categorías</h2>
              <ul className="mobile-menu-categories">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link to={`/catalog?category=${category.id}`} onClick={onClose}>
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </nav>

        {!isLoggedIn && (
          <div className="mobile-menu-account">
            <Link to="/login" className="btn-secondary" onClick={onClose}>Iniciar sesión</Link>
            <Link to="/register" className="btn-primary" onClick={onClose}>Crear cuenta</Link>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
