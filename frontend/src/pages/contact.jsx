import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, Mail, MapPin } from 'lucide-react';

import '../styles/contact.css';

const CONTACT_BLOCKS = [
  {
    icon: Mail,
    title: 'Correo',
    detail: 'contacto@autoparts.example',
    helper: 'Respondemos dentro del mismo día hábil.',
  },
  {
    icon: MapPin,
    title: 'Oficina y bodega',
    detail: 'Santiago Centro, Región Metropolitana',
    helper: 'Atención de distribuidores con cita previa.',
  },
  {
    icon: Clock,
    title: 'Horario de atención',
    detail: 'Lunes a viernes, 9:00 a 18:30',
    helper: 'Sábados de 10:00 a 14:00.',
  },
];

const FAQS = [
  {
    question: '¿Qué medios de pago aceptan?',
    answer: 'Pagas con Webpay usando tarjeta de débito, crédito o prepago. El pedido queda confirmado apenas se aprueba el pago.',
  },
  {
    question: '¿Cómo sé si un repuesto le sirve a mi auto?',
    answer: 'La ficha de cada producto indica la marca, el SKU y los modelos compatibles. Si tienes dudas, escríbenos con la marca, modelo y año de tu auto.',
  },
  {
    question: '¿Qué pasa si un producto se agota mientras pago?',
    answer: 'Si al confirmar el pago ya no queda stock, el cobro se reembolsa de forma automática y el pedido queda anulado.',
  },
  {
    question: '¿Dónde veo el estado de mi pedido?',
    answer: 'En Mi cuenta encuentras cada orden con su estado y el detalle de lo que compraste.',
  },
];

export default function Contact() {
  return (
    <main className="contact-page fade-in-up">
      <section className="contact-hero">
        <div className="page-shell contact-hero-inner">
          <p className="contact-kicker">Atención al cliente</p>
          <h1>Contacto</h1>
          <p>
            Escríbenos para cotizar, resolver dudas de compatibilidad o consultar por
            un pedido.
          </p>
        </div>
      </section>

      <section className="page-shell contact-layout">
        <article className="contact-panel">
          <h2>Preguntas frecuentes</h2>
          <div className="faq-list">
            {FAQS.map(({ question, answer }) => (
              <details key={question} className="faq-item">
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
            <details className="faq-item">
              <summary>¿Cómo obtengo precio mayorista?</summary>
              <p>
                <Link to="/register?tipo=distribuidor" className="link">
                  Solicita una cuenta de distribuidor
                </Link>
                {' '}con los datos de tu taller o tienda. Cuando la aprobamos, ves
                precios netos mayoristas en todo el catálogo.
              </p>
            </details>
          </div>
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
