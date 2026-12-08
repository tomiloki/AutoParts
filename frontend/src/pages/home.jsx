import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

import ProductCard from '../components/productCard';
import { useAuth } from '../context/authContext';
import { getCategories } from '../services/categoryService';
import { getProducts } from '../services/productService';
import { getHomePromos } from '../services/promoService';
import { categoryImageFor } from '../utils/categoryImages';
import { PRODUCT_PLACEHOLDER } from '../components/ProductImage';
import '../styles/catalog.css';
import '../styles/home.css';

const FEATURED_COUNT = 5;

const formatCLP = (value) => `$${Math.round(value).toLocaleString('es-CL')}`;

// Hay tres espacios bajo el banner; el admin decide qué va en cada uno desde el backoffice.
const PROMO_SLOTS = 3;

function PromoCard({ promo }) {
  const product = promo.product && promo.product.quantity > 0 ? promo.product : null;
  const to = product ? `/product/${product.id}` : promo.link || '/catalog';
  const image = promo.image || categoryImageFor(promo.product?.category?.name) || PRODUCT_PLACEHOLDER;
  const onSale = Boolean(product?.on_sale);
  return (
    <Link to={to} className="home-promo" data-testid={`home-promo-${promo.id}`}>
      <span className="home-promo-copy">
        <span className="home-promo-kicker">{promo.kind_label}</span>
        <span className="home-promo-title">{promo.title}</span>
        {promo.text && <span className="home-promo-text">{promo.text}</span>}
        {product && (
          <span className="home-promo-price">
            {onSale && <s>{formatCLP(product.regular_price)}</s>}
            <strong>{formatCLP(product.effective_price)}</strong>
          </span>
        )}
        <span className="home-promo-cta">
          {promo.cta_label} <ArrowRight size={15} aria-hidden="true" />
        </span>
      </span>
      <span className="home-promo-media" aria-hidden="true">
        <img src={image} alt="" loading="lazy" width="320" height="240" />
        {onSale && <span className="home-promo-badge">-{product.discount_percent}%</span>}
      </span>
    </Link>
  );
}

// Prefiere productos con stock de categorías distintas para que la portada no repita lo mismo.
// Los productos que ya están en las promociones de arriba no se repiten aquí.
function pickFeatured(products, promotedIds) {
  const inStock = products.filter((product) => product.quantity > 0 && !promotedIds.has(product.id));
  const seen = new Set();
  const varied = inStock.filter((product) => {
    const key = product.category?.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rest = inStock.filter((product) => !varied.includes(product));
  return [...varied, ...rest].slice(0, FEATURED_COUNT);
}

// Marcas con productos en el catálogo de demostración; cada una busca por nombre.
// Logos de Wikimedia Commons (frontend/public/marcas, créditos en docs/CREDITOS-IMAGENES.md).
// Monroe no tiene logo libre, así que se muestra con su nombre.
const BRANDS = [
  { name: 'Bosch', logo: 'bosch' },
  { name: 'ACDelco', logo: 'acdelco' },
  { name: 'TRW', logo: 'trw' },
  { name: 'Valeo', logo: 'valeo' },
  { name: 'Brembo', logo: 'brembo' },
  { name: 'Denso', logo: 'denso' },
  { name: 'NGK', logo: 'ngk' },
  { name: 'Mann', logo: 'mann' },
  { name: 'Monroe' },
  { name: 'Varta', logo: 'varta' },
  { name: 'Philips', logo: 'philips' },
  { name: 'Hella', logo: 'hella' },
];

export default function Home() {
  const navigate = useNavigate();
  const { isLoggedIn, role } = useAuth();
  const isDistributor = isLoggedIn && (role === 'distributor' || role === 'admin');
  const [categories, setCategories] = useState([]);
  const [latestProducts, setLatestProducts] = useState([]);
  const [promos, setPromos] = useState([]);
  const [loadingPromos, setLoadingPromos] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    let mounted = true;
    getCategories()
      .then((data) => mounted && setCategories(data))
      .catch(() => mounted && setCategories([]));
    getProducts({ page: 1 })
      .then((data) => {
        if (!mounted) return;
        setLatestProducts(data.results ?? data);
      })
      .catch(() => mounted && setLatestProducts([]))
      .finally(() => mounted && setLoadingProducts(false));
    getHomePromos()
      .then((data) => mounted && setPromos(data.slice(0, PROMO_SLOTS)))
      .catch(() => mounted && setPromos([]))
      .finally(() => mounted && setLoadingPromos(false));
    return () => {
      mounted = false;
    };
  }, []);

  const featured = useMemo(() => {
    const promotedIds = new Set(promos.map((promo) => promo.product?.id).filter(Boolean));
    return pickFeatured(latestProducts, promotedIds);
  }, [latestProducts, promos]);

  return (
    <main className="home-page fade-in-up">
      <section className="page-shell home-banner" aria-labelledby="home-title">
        <div className="home-banner-copy">
          <p className="eyebrow">Repuestos automotrices</p>
          <h1 id="home-title">Repuestos para tu auto y para tu taller</h1>
          <p>
            Frenos, filtros, encendido, suspensión y más, de marcas como Bosch, NGK y Brembo. Paga con Webpay y sigue tu pedido desde tu cuenta.
          </p>
          <div className="home-banner-actions">
            <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>
              Ver catálogo
            </button>
            {!isDistributor && (
              <Link to="/distribuidores" className="home-banner-link">
                Soy distribuidor <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
        <div className="home-banner-media" aria-hidden="true">
          <img src="/categorias/discos-de-freno.jpg" alt="" />
        </div>
      </section>

      {(loadingPromos || promos.length > 0) && (
        <ul className="page-shell home-promos" aria-label="Promociones" aria-busy={loadingPromos}>
          {loadingPromos
            ? Array.from({ length: PROMO_SLOTS }).map((_, index) => (
              <li key={index} aria-hidden="true">
                <div className="home-promo skeleton" />
              </li>
            ))
            : promos.map((promo) => (
              <li key={promo.id}>
                <PromoCard promo={promo} />
              </li>
            ))}
        </ul>
      )}

      <section className="page-shell home-section" aria-labelledby="home-categories-title">
        <div className="section-head">
          <h2 id="home-categories-title">Comprar por categoría</h2>
          <Link to="/catalog" className="section-link">Ver todo</Link>
        </div>
        <ul className="category-grid" data-testid="home-categories">
          {categories.map((category) => (
            <li key={category.id}>
              <Link to={`/catalog?category=${category.id}`} className="category-tile">
                <span className="category-tile-media">
                  <img
                    src={categoryImageFor(category.name) || PRODUCT_PLACEHOLDER}
                    alt=""
                    loading="lazy"
                    width="320"
                    height="240"
                  />
                </span>
                <span className="category-tile-name">{category.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="page-shell home-section" aria-labelledby="home-featured-title">
        <div className="section-head">
          <h2 id="home-featured-title">Productos destacados</h2>
          <Link to="/catalog" className="section-link">Ver catálogo</Link>
        </div>
        {loadingProducts ? (
          <div className="product-grid featured-grid" aria-hidden="true">
            {Array.from({ length: FEATURED_COUNT }).map((_, index) => (
              <div key={index} className="catalog-skeleton-card skeleton" />
            ))}
          </div>
        ) : (
          <div className="product-grid featured-grid">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      <section className="page-shell home-section" aria-labelledby="home-brands-title">
        <div className="section-head">
          <h2 id="home-brands-title">Marcas destacadas</h2>
        </div>
        <ul className="brand-grid">
          {BRANDS.map(({ name, logo }) => (
            <li key={name}>
              <Link
                to={`/catalog?q=${encodeURIComponent(name)}`}
                className={`brand-tile${logo ? ' has-logo' : ''}`}
                aria-label={`Ver productos ${name}`}
              >
                {logo ? (
                  <img src={`/marcas/${logo}.svg`} alt={name} loading="lazy" className={`brand-logo brand-logo-${logo}`} />
                ) : (
                  <span className="brand-tile-name">{name}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {!isDistributor && (
        <section className="page-shell b2b-strip" aria-labelledby="home-b2b-title">
          <div>
            <h2 id="home-b2b-title">¿Tienes un taller o una tienda?</h2>
            <p>
              Solicita una cuenta de distribuidor. Cuando un administrador la aprueba, ves precios mayoristas netos en
              todo el catálogo.
            </p>
          </div>
          <Link to="/distribuidores" className="btn-primary" data-testid="home-distributor-cta">
            Solicitar cuenta de distribuidor
          </Link>
        </section>
      )}
    </main>
  );
}
