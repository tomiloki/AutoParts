import React from 'react';
import { Clock, Mail, MapPin } from 'lucide-react';

import '../styles/contact.css';

const CONTACT_BLOCKS = [
  {
    icon: Mail,
    title: 'Correo',
    detail: 'contacto@autoparts.example',
    helper: 'Dirección de ejemplo: no recibe mensajes.',
  },
  {
    icon: MapPin,
    title: 'Ubicación',
    detail: 'Santiago, Chile',
    helper: 'Venta en línea, sin local físico.',
  },
  {
    icon: Clock,
    title: 'Horario de atención',
    detail: 'Lunes a viernes, 9:00 a 18:00',
    helper: 'Horario referencial de la tienda ficticia.',
  },
];

export default function Contact() {
  return (
    <main className="contact-page fade-in-up">
      <section className="contact-hero">
        <div className="page-shell contact-hero-inner">
          <p className="contact-kicker">Proyecto de portafolio</p>
          <h1>Contacto</h1>
          <p>
            AutoParts es una tienda ficticia creada como proyecto de portafolio.
            Los datos de esta página son de ejemplo.
          </p>
        </div>
      </section>

      <section className="page-shell contact-layout">
        <article className="contact-panel">
          <h2>Cómo probar la tienda</h2>
          <p>
            Puedes recorrer el flujo completo con las cuentas de demostración
            descritas en el repositorio:
          </p>
          <ul>
            <li>Compra como cliente y paga con las tarjetas de prueba de Webpay.</li>
            <li>Solicita una cuenta de distribuidor para ver el canal B2B.</li>
            <li>Ingresa como administrador para revisar órdenes, pagos y stock.</li>
          </ul>
        </article>

        <div className="contact-info-grid">
          {CONTACT_BLOCKS.map(({ icon: Icon, title, detail, helper }) => (
            <article key={title} className="info-card">
              <Icon size={20} className="info-icon" aria-hidden="true" />
              <h3>{title}</h3>
              <p className="info-detail">{detail}</p>
              <p className="info-helper">{helper}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
