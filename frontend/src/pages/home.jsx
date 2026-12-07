import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Award, CheckCircle, Truck } from 'lucide-react';

import '../styles/home.css';

const features = [
  {
    title: 'Stock al día',
    copy: 'El stock se descuenta solo cuando el pago se confirma.',
    icon: Award,
  },
  {
    title: 'Pago con Webpay',
    copy: 'Pago en ambiente de integración, con reembolso automático si falla la orden.',
    icon: Truck,
  },
  {
    title: 'Canal para distribuidores',
    copy: 'Cuentas aprobadas por un administrador, con precio mayorista.',
    icon: CheckCircle,
  },
];

export default function Home() {
  const navigate = useNavigate();

  return (
    <main className="home-page fade-in-up">
      <section className="home-hero" aria-labelledby="home-hero-title">
        <div className="home-hero-overlay" aria-hidden="true" />
        <div className="page-shell home-hero-content">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="home-kicker"
          >
            Repuestos automotrices
          </motion.p>

          <motion.h1
            id="home-hero-title"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
          >
            Repuestos para tu auto y para tu taller
          </motion.h1>

          <motion.p
            className="home-lead"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.15 }}
          >
            Compra como cliente o como distribuidor en el mismo catálogo. AutoParts es una tienda ficticia: los pagos
            usan el ambiente de integración de Webpay y no generan cobros reales.
          </motion.p>

          <motion.div
            className="hero-actions"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.22 }}
          >
            <button type="button" className="btn-primary" onClick={() => navigate('/catalog')}>
              Ver catálogo
            </button>
            <button type="button" className="btn-secondary" onClick={() => navigate('/catalog/b2b')}>
              Canal B2B
            </button>
          </motion.div>
        </div>
      </section>

      <section className="page-shell feature-strip" aria-label="Características de la tienda">
        {features.map((feature, index) => {
          const Icon = feature.icon;
          return (
            <motion.article
              className="feature-item"
              key={feature.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.35, delay: index * 0.08 }}
            >
              <Icon size={20} aria-hidden="true" />
              <h3>{feature.title}</h3>
              <p>{feature.copy}</p>
            </motion.article>
          );
        })}
      </section>

      <section className="page-shell proof-grid" aria-label="Resumen del proyecto">
        <div>
          <h2>Qué puedes probar</h2>
          <p>
            El flujo completo de una tienda: desde buscar un repuesto hasta que el administrador ve la venta en el backoffice.
          </p>
        </div>
        <ul>
          <li><strong>80</strong> productos de demostración en 16 categorías.</li>
          <li><strong>B2C y B2B</strong> con precios distintos según el rol.</li>
          <li><strong>Backoffice</strong> para productos, órdenes, pagos y usuarios.</li>
        </ul>
      </section>

      <section className="page-shell distributor-panel" aria-labelledby="dist-title">
        <div>
          <h2 id="dist-title">Acceso para distribuidores</h2>
          <p>
            Los talleres y tiendas pueden pedir una cuenta mayorista para comprar con precio de distribuidor.
          </p>
        </div>

        <div className="distributor-steps">
          <ol>
            <li>Crea tu cuenta y elige el tipo &quot;Distribuidor&quot;.</li>
            <li>Un administrador revisa y aprueba la solicitud desde el backoffice.</li>
            <li>Con la cuenta aprobada accedes al canal B2B y a los precios mayoristas.</li>
          </ol>
          <button
            type="button"
            className="btn-primary"
            onClick={() => navigate('/register?tipo=distribuidor')}
            data-testid="home-distributor-cta"
          >
            Solicitar cuenta de distribuidor
          </button>
        </div>
      </section>
    </main>
  );
}

