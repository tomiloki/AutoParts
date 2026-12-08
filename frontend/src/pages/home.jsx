import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

import ProductCard from '../components/productCard';
import { useAuth } from '../context/authContext';
import { getCategories } from '../services/categoryService';
import { getProducts } from '../services/productService';
import { categoryImageFor } from '../utils/categoryImages';
import { PRODUCT_PLACEHOLDER } from '../components/ProductImage';
import '../styles/catalog.css';
import '../styles/home.css';

const FEATURED_COUNT = 5;

// Campañas de portada: cada una abre su categoría en el catálogo.
const PROMOS = [
  {
    kicker: 'Mantención',
    title: 'Todo para el cambio de aceite',
    text: 'Filtros de aceite y aire Mann, Mahle, Bosch y Fram.',
    category: 'Filtros de aceite',
    image: '/categorias/filtros-de-aceite.jpg',
  },
  {
    kicker: 'Frenos',
    title: 'Pastillas y discos de freno',
    text: 'Brembo, TRW, ATE y Bosch para frenar seguro.',
    category: 'Pastillas de freno',
    image: '/categorias/pastillas-de-freno.jpg',
  },
  {
    kicker: 'Encendido',
    title: 'Baterías y bujías',
    text: 'Varta, Bosch, NGK y Denso para que tu auto parta siempre.',
    category: 'Baterías',
    image: '/categorias/baterias.jpg',
  },
];

function promoLink(categories, name) {
  const match = categories.find((category) => category.name === name);
  return match ? `/catalog?category=${match.id}` : `/catalog?q=${encodeURIComponent(name)}`;
}

// Prefiere productos con stock de categorías distintas para que la portada no repita lo mismo.
function pickFeatured(products) {
  const inStock = products.filter((product) => product.quantity > 0);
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
const BRANDS = ['Bosch', 'ACDelco', 'TRW', 'Valeo', 'Brembo', 'Denso', 'NGK', 'Mann', 'Monroe', 'Varta', 'Philips', 'Hella'];

export default function Home() {
  const navigate = useNavigate();
  const { isLoggedIn, role } = useAuth();
  const isDistributor = isLoggedIn && (role === 'distributor' || role === 'admin');
  const [categories, setCategories] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    let mounted = true;
    getCategories()
      .then((data) => mounted && setCategories(data))
      .catch(() => mounted && setCategories([]));
    getProducts({ page: 1 })
      .then((data) => {
        if (!mounted) return;
        const results = data.results ?? data;
        setFeatured(pickFeatured(results));
      })
      .catch(() => mounted && setFeatured([]))
      .finally(() => mounted && setLoadingProducts(false));
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <main className="home-page fade-in-up">
      <section className="page-shell home-banner" aria-labelledby="home-title">
        <div className="home-banner-copy">
          <p className="eyebrow">Repuestos automotrices</p>
          <h1 id="home-title">Repuestos para tu auto y para tu taller</h1>
          <p>
            Frenos, filtros, encendido, suspensión y más, con precio para clientes finales y para distribuidores.
          </p>
          <div className="home-banner-actions">
            <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>
              Ver catálogo
            </button>
            {!isDistributor && (
              <Link to="/register?tipo=distribuidor" className="home-banner-link">
                Soy distribuidor <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
        <div className="home-banner-media" aria-hidden="true">
          <img src="/categorias/discos-de-freno.jpg" alt="" />
        </div>
      </section>

      <ul className="page-shell home-promos" aria-label="Campañas">
        {PROMOS.map(({ kicker, title, text, category, image }) => (
          <li key={title}>
            <Link to={promoLink(categories, category)} className="home-promo">
              <span className="home-promo-copy">
                <span className="home-promo-kicker">{kicker}</span>
                <span className="home-promo-title">{title}</span>
                <span className="home-promo-text">{text}</span>
                <span className="home-promo-cta">
                  Ver productos <ArrowRight size={15} aria-hidden="true" />
                </span>
              </span>
              <span className="home-promo-media" aria-hidden="true">
                <img src={image} alt="" loading="lazy" width="320" height="240" />
              </span>
            </Link>
          </li>
        ))}
      </ul>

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
          {BRANDS.map((brand) => (
            <li key={brand}>
              <Link to={`/catalog?q=${encodeURIComponent(brand)}`} className="brand-tile">{brand}</Link>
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
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate('/register?tipo=distribuidor')}
            data-testid="home-distributor-cta"
          >
            Solicitar cuenta de distribuidor
          </button>
        </section>
      )}
    </main>
  );
}
