import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, ShieldCheck, Store, Tags, Wrench } from 'lucide-react';

import { useAuth } from '../context/authContext';
import '../styles/about.css';

export default function Nosotros() {
  const navigate = useNavigate();
  const { isLoggedIn, role } = useAuth();
  const isDistributor = isLoggedIn && (role === 'distributor' || role === 'admin');

  return (
    <main className="about-page fade-in-up">
      <section className="about-hero">
        <div className="page-shell about-hero-inner">
          <p className="about-kicker">Nosotros</p>
          <h1>Repuestos para autos y talleres, desde Santiago.</h1>
          <p className="about-lead">
            En AutoParts vendemos repuestos y accesorios para autos livianos: frenos,
            filtros, encendido, suspensión, iluminación y más. Atendemos a quienes
            mantienen su propio auto y a talleres y tiendas que compran por volumen.
          </p>
          <div className="about-hero-actions">
            <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>
              Ver catálogo
            </button>
            <button type="button" className="btn-secondary" onClick={() => navigate('/contact')}>
              Contactarnos
            </button>
          </div>
        </div>
      </section>

      <section className="page-shell about-overview">
        <article className="about-copy">
          <h2>Cómo trabajamos</h2>
          <p>
            Trabajamos con marcas como Bosch, NGK, Brembo, Valeo y Monroe. Cada
            producto tiene su SKU, su marca y los modelos compatibles en la ficha,
            para que compres la pieza correcta a la primera.
          </p>
          <p>
            El stock de la tienda es el que tenemos en bodega: si un producto aparece
            disponible, lo puedes comprar en ese momento. Y si se agota mientras
            pagas, te devolvemos el cobro de inmediato.
          </p>
        </article>

        <aside className="about-facts" aria-label="AutoParts en números">
          <div>
            <span className="fact-icon" aria-hidden="true"><Tags size={18} /></span>
            <p className="fact-value">16 categorías</p>
            <p className="fact-label">de frenos a iluminación y accesorios</p>
          </div>
          <div>
            <span className="fact-icon" aria-hidden="true"><Wrench size={18} /></span>
            <p className="fact-value">+40 marcas</p>
            <p className="fact-label">originales y alternativas de calidad</p>
          </div>
          <div>
            <span className="fact-icon" aria-hidden="true"><Store size={18} /></span>
            <p className="fact-value">Precio mayorista</p>
            <p className="fact-label">para talleres y tiendas con cuenta aprobada</p>
          </div>
        </aside>
      </section>

      <section className="page-shell about-pillars">
        <article className="pillar">
          <span className="pillar-icon" aria-hidden="true"><Car size={20} /></span>
          <h3>Para tu auto</h3>
          <p>
            Busca por producto, marca o SKU, compara precios con IVA incluido y
            sigue cada pedido desde tu cuenta.
          </p>
        </article>
        <article className="pillar is-blue">
          <span className="pillar-icon" aria-hidden="true"><Wrench size={20} /></span>
          <h3>Para talleres y tiendas</h3>
          <p>
            Con una cuenta de distribuidor ves precios netos mayoristas en todo el
            catálogo y compras con el mismo carrito.
          </p>
        </article>
        <article className="pillar is-green">
          <span className="pillar-icon" aria-hidden="true"><ShieldCheck size={20} /></span>
          <h3>Compra segura</h3>
          <ul>
            <li>Pago con Webpay: débito, crédito o prepago</li>
            <li>Pedido confirmado apenas se aprueba el pago</li>
            <li>Reembolso automático si un producto se agota</li>
          </ul>
        </article>
      </section>

      {!isDistributor && (
        <section className="page-shell about-cta">
          <h2>¿Tienes un taller o una tienda?</h2>
          <p>
            Solicita una cuenta de distribuidor. Cuando la aprobamos, ves precios
            mayoristas netos en todo el catálogo.
          </p>
          <Link className="btn-primary" to="/distribuidores">
            Solicitar cuenta de distribuidor
          </Link>
        </section>
      )}
    </main>
  );
}
