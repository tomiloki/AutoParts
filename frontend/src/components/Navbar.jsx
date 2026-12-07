import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Search, ShoppingCart, User } from 'lucide-react';

import { useAuth } from '../context/authContext';
import { getCartItems } from '../services/cartService';
import { getCategories } from '../services/categoryService';
import { CART_UPDATED_EVENT } from '../utils/cartEvents';
import '../styles/navbar.css';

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
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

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

  const catalogPath = useMemo(() => {
    if (isLoggedIn && (role === 'distributor' || role === 'admin')) {
      return '/catalog/b2b';
    }
    return '/catalog';
  }, [isLoggedIn, role]);

  const handleSearch = (event) => {
    event.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    const term = normalize(raw);
    const matchedCategory = categories.find((cat) => normalize(cat.name).includes(term));

    if (matchedCategory) {
      navigate(`${catalogPath}?category=${matchedCategory.id}`);
    } else {
      navigate(`${catalogPath}?q=${encodeURIComponent(raw)}`);
    }

    setQuery('');
    setCatsOpen(false);
  };

  const isB2B = isLoggedIn && (role === 'distributor' || role === 'admin');

  return (
    <header className="site-header">
      <div className="topbar">
        <div className="page-shell topbar-inner">
          <p>Tienda de demostración · pagos en el ambiente de prueba de Webpay</p>
          <nav className="topbar-links" aria-label="Enlaces de ayuda">
            <Link to={isB2B ? '/catalog/b2b' : '/register?tipo=distribuidor'}>Canal empresas</Link>
            <Link to="/about" data-testid="nav-about-link">Nosotros</Link>
            <Link to="/contact" data-testid="nav-contact-link">Contacto</Link>
          </nav>
        </div>
      </div>

      <div className="header-main">
        <div className="page-shell header-main-inner">
          <Link to="/" className="brand" aria-label="AutoParts inicio">
            <span className="brand-mark" aria-hidden="true">AP</span>
            <span className="brand-name">AutoParts</span>
          </Link>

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

      <nav className="header-nav" aria-label="Navegación principal">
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
                {categories.map((category) => (
                  <li key={category.id}>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`${catalogPath}?category=${category.id}`);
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
            <Link to="/catalog" className="nav-link" data-testid="nav-catalog-link">Catálogo</Link>
            {isB2B && <Link to="/catalog/b2b" className="nav-link">Canal B2B</Link>}
            {isLoggedIn && role === 'admin' && (
              <Link to="/admin-app" className="nav-link" data-testid="nav-admin-link">Backoffice</Link>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
