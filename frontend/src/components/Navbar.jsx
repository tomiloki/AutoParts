import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Search, ShoppingCart, User } from 'lucide-react';

import { useAuth } from '../context/authContext';
import MobileMenu from './MobileMenu';
import { getCartItems } from '../services/cartService';
import { getCategories } from '../services/categoryService';
import { CART_UPDATED_EVENT } from '../utils/cartEvents';
import '../styles/navbar.css';

const NAV_HIDE_FROM = 120;
// Hasta este ancho la fila de navegación se cambia por el botón Menú (igual que en navbar.css).
const MOBILE_MENU_QUERY = '(max-width: 760px)';
const SCROLL_TOLERANCE = 8;

// Qué enlace de la fila de navegación corresponde a la página actual.
export function activeNavKey(pathname, search) {
  if (pathname === '/catalog') {
    return new URLSearchParams(search).get('ofertas') === '1' ? 'offers' : 'catalog';
  }
  if (pathname.startsWith('/distribuidores')) return 'distributors';
  if (pathname.startsWith('/about')) return 'about';
  if (pathname.startsWith('/contact')) return 'contact';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  return '';
}

function normalize(value = '') {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export default function Navbar() {
  const { isLoggedIn, role, logout } = useAuth();
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState([]);
  const [cartCount, setCartCount] = useState(0);
  const [catsOpen, setCatsOpen] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef(null);
  const headerRef = useRef(null);
  const navRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const activeKey = activeNavKey(location.pathname, location.search);
  const isB2B = isLoggedIn && (role === 'distributor' || role === 'admin');
  const pageLinks = [
    { key: 'catalog', to: '/catalog', label: 'Catálogo' },
    { key: 'offers', to: '/catalog?ofertas=1', label: 'Ofertas' },
    ...(isB2B ? [] : [{ key: 'distributors', to: '/distribuidores', label: 'Distribuidores' }]),
    { key: 'about', to: '/about', label: 'Nosotros' },
    { key: 'contact', to: '/contact', label: 'Contacto' },
    ...(isLoggedIn && role === 'admin' ? [{ key: 'admin', to: '/admin', label: 'Administración' }] : []),
  ];
  const navLinkProps = (key) => ({
    className: `nav-link${activeKey === key ? ' is-active' : ''}`,
    'aria-current': activeKey === key ? 'page' : undefined,
  });

  // Al bajar se esconde la fila de navegación y al subir vuelve; la fila principal queda fija.
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        if (y < NAV_HIDE_FROM) {
          setNavHidden(false);
          lastY = y;
        } else if (Math.abs(delta) > SCROLL_TOLERANCE) {
          setNavHidden(delta > 0);
          lastY = y;
        }
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const hideNav = navHidden && !catsOpen;

  // El menú del celular se cierra al cambiar de página y si la pantalla se agranda hasta mostrar la fila.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!menuOpen || !window.matchMedia) return undefined;
    const query = window.matchMedia(MOBILE_MENU_QUERY);
    const onChange = () => !query.matches && setMenuOpen(false);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, [menuOpen]);

  // Publica la altura visible del header para los elementos sticky de cada página.
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    const update = () => {
      const mainHeight = headerRef.current?.offsetHeight ?? 0;
      const navHeight = navRef.current?.offsetHeight ?? 0;
      rootStyle.setProperty('--header-main-h', `${mainHeight}px`);
      rootStyle.setProperty('--header-offset', `${mainHeight + (hideNav ? 0 : navHeight)}px`);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    if (headerRef.current) observer.observe(headerRef.current);
    if (navRef.current) observer.observe(navRef.current);
    return () => observer.disconnect();
  }, [hideNav]);

  useEffect(() => {
    getCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const handler = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setCatsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const loadCartCount = useCallback(async () => {
    if (!isLoggedIn) {
      setCartCount(0);
      return;
    }
    try {
      const items = await getCartItems();
      const count = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
      setCartCount(count);
    } catch {
      setCartCount(0);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    loadCartCount();
  }, [loadCartCount]);

  useEffect(() => {
    const refresh = () => {
      loadCartCount();
    };

    window.addEventListener(CART_UPDATED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [loadCartCount]);

  const handleSearch = (event) => {
    event.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    const term = normalize(raw);
    const matchedCategory = categories.find((cat) => normalize(cat.name).includes(term));

    if (matchedCategory) {
      navigate(`/catalog?category=${matchedCategory.id}`);
    } else {
      navigate(`/catalog?q=${encodeURIComponent(raw)}`);
    }

    setQuery('');
    setCatsOpen(false);
  };

  return (
    <>
      <header className="site-header" ref={headerRef}>
        <div className="header-main">
          <div className="page-shell header-main-inner">
            <div className="header-start">
              <button
                type="button"
                className="menu-toggle"
                onClick={() => setMenuOpen(true)}
                aria-label="Abrir menú"
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                data-testid="nav-menu-toggle"
              >
                <Menu size={22} aria-hidden="true" />
              </button>
              <Link to="/" className="brand" aria-label="AutoParts inicio">
                <span className="brand-mark" aria-hidden="true">AP</span>
                <span className="brand-name">AutoParts</span>
              </Link>
            </div>

            <form className="header-search" onSubmit={handleSearch} role="search" aria-label="Buscar productos">
              <input
                type="search"
                name="search"
                autoComplete="off"
                placeholder="Buscar por producto, marca, SKU o categoría"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                data-testid="nav-search-input"
              />
              <button type="submit" aria-label="Buscar">
                <Search size={18} aria-hidden="true" />
              </button>
            </form>

            <div className="header-actions">
              {isLoggedIn ? (
                <>
                  <Link to="/profile" className="header-action" data-testid="nav-profile-link">
                    <User size={20} aria-hidden="true" />
                    <span>Mi cuenta</span>
                  </Link>
                  <Link to="/cart" className="header-action" data-testid="nav-cart-link">
                    <span className="cart-icon">
                      <ShoppingCart size={20} aria-hidden="true" />
                      {cartCount > 0 && (
                        <span className="cart-badge" data-testid="nav-cart-count">
                          {cartCount > 99 ? '99+' : cartCount}
                        </span>
                      )}
                    </span>
                    <span>Carrito</span>
                  </Link>
                  <button
                    onClick={logout}
                    className="header-action header-logout"
                    aria-label="Cerrar sesión"
                    title="Cerrar sesión"
                    type="button"
                    data-testid="nav-logout-btn"
                  >
                    <LogOut size={18} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn-secondary" data-testid="nav-login-link">Iniciar sesión</Link>
                  <Link to="/register" className="btn-primary" data-testid="nav-register-link">Crear cuenta</Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <nav
        className={`header-nav${hideNav ? ' is-hidden' : ''}`}
        aria-label="Navegación principal"
        ref={navRef}
      >
        <div className="page-shell header-nav-inner">
          <div className="menu-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className="categories-trigger"
              onClick={() => setCatsOpen((value) => !value)}
              aria-expanded={catsOpen}
              aria-haspopup="true"
            >
              <Menu size={16} aria-hidden="true" />
              Categorías
              <ChevronDown size={14} className={catsOpen ? 'rot' : ''} aria-hidden="true" />
            </button>
            {catsOpen && (
              <ul className="categories-menu" aria-label="Categorías">
                <li className="categories-menu-all">
                  <Link to="/catalog" onClick={() => setCatsOpen(false)} data-testid="nav-catalog-link">
                    Ver todo el catálogo
                  </Link>
                </li>
                {categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/catalog?category=${category.id}`);
                        setCatsOpen(false);
                      }}
                    >
                      {category.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="nav-links">
            <Link to="/catalog" {...navLinkProps('catalog')}>Catálogo</Link>
            <Link to="/catalog?ofertas=1" {...navLinkProps('offers')} data-testid="nav-offers-link">Ofertas</Link>
            {!isB2B && (
              <Link to="/distribuidores" {...navLinkProps('distributors')} data-testid="nav-distributors-link">
                Distribuidores
              </Link>
            )}
            <Link to="/about" {...navLinkProps('about')} data-testid="nav-about-link">Nosotros</Link>
            <Link to="/contact" {...navLinkProps('contact')} data-testid="nav-contact-link">Contacto</Link>
            {isLoggedIn && role === 'admin' && (
              <Link to="/admin" {...navLinkProps('admin')} data-testid="nav-admin-link">Administración</Link>
            )}
          </div>
        </div>
      </nav>

      {menuOpen && (
        <MobileMenu
          links={pageLinks}
          activeKey={activeKey}
          categories={categories}
          isLoggedIn={isLoggedIn}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </>
  );
}
