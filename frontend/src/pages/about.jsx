import React from 'react';
import { useNavigate } from 'react-router-dom';

import '../styles/about.css';

export default function Nosotros() {
  const navigate = useNavigate();

  return (
    <main className="about-page fade-in-up">
      <section className="about-hero">
        <div className="page-shell about-hero-inner">
          <p className="about-kicker">Sobre el proyecto</p>
          <h1>Una tienda de repuestos con venta minorista y mayorista.</h1>
          <p className="about-lead">
            AutoParts es una tienda ficticia que muestra un e-commerce completo:
            catálogo, carrito, pago con Webpay, canal para distribuidores y
            backoffice de administración.
          </p>
          <div className="about-hero-actions">
            <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>
              Ver catálogo
            </button>
            <button type="button" className="btn-secondary" onClick={() => navigate('/contact')}>
              Cómo probarla
            </button>
          </div>
        </div>
      </section>

      <section className="page-shell about-overview">
        <article className="about-copy">
          <h2>Qué incluye</h2>
          <p>
            Clientes y distribuidores compran en el mismo catálogo, pero cada
            uno ve su precio: el descuento mayorista lo calcula el backend al
            crear la orden, y solo para cuentas de distribuidor aprobadas.
          </p>
          <p>
            El stock se descuenta cuando Webpay confirma el pago. Si un producto
            se agota mientras el cliente paga, el sistema reembolsa el cobro.
          </p>
        </article>

        <aside className="about-facts" aria-label="Datos del proyecto">
          <div>
            <p className="fact-value">B2C + B2B</p>
            <p className="fact-label">dos canales de venta</p>
          </div>
          <div>
            <p className="fact-value">3 roles</p>
            <p className="fact-label">cliente, distribuidor y administrador</p>
          </div>
          <div>
            <p className="fact-value">Webpay</p>
            <p className="fact-label">ambiente de integración</p>
          </div>
        </aside>
      </section>

      <section className="page-shell about-pillars">
        <article className="pillar">
          <h3>Tienda</h3>
          <p>
            Catálogo con búsqueda y categorías, carrito y seguimiento de cada
            orden desde el perfil.
          </p>
        </article>
        <article className="pillar">
          <h3>Canal B2B</h3>
          <p>
            Los distribuidores se registran, un administrador aprueba la cuenta
            y desde ahí compran con precio mayorista.
          </p>
        </article>
        <article className="pillar">
          <h3>Backoffice</h3>
          <ul>
            <li>Productos y categorías</li>
            <li>Órdenes y pagos</li>
            <li>Usuarios y aprobaciones</li>
            <li>Métricas de ventas</li>
          </ul>
        </article>
      </section>

      <section className="page-shell about-cta">
        <h2>¿Quieres ver el código?</h2>
        <p>
          El repositorio incluye el backend en Django, el frontend en React y
          las instrucciones para levantarlo con Docker.
        </p>
        <a
          className="btn-primary"
          href="https://github.com/tomiloki/Integracion"
          target="_blank"
          rel="noopener noreferrer"
        >
          Ver repositorio
        </a>
      </section>
    </main>
  );
}
