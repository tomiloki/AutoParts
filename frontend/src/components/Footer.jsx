import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, Github, Mail, MapPin } from 'lucide-react';

import '../styles/footer.css';

const REPO_URL = 'https://github.com/tomiloki/AutoParts';

// Los mismos datos ficticios de la página Contacto.
const CONTACT = [
  { icon: MapPin, text: 'Santiago Centro, Región Metropolitana' },
  { icon: Clock, text: 'Lunes a viernes, 9:00 a 18:30' },
  { icon: Mail, text: 'contacto@autoparts.example' },
];

const COLUMNS = [
  {
    title: 'Tienda',
    links: [
      { to: '/catalog', label: 'Catálogo' },
      { to: '/catalog?ofertas=1', label: 'Ofertas' },
      { to: '/distribuidores', label: 'Cuenta de distribuidor' },
    ],
  },
  {
    title: 'Ayuda',
    links: [
      { to: '/about', label: 'Nosotros' },
      { to: '/contact', label: 'Contacto' },
      { to: '/profile', label: 'Mis pedidos' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-top page-shell">
        <section className="footer-brand" aria-label="AutoParts">
          <Link to="/" className="footer-logo" aria-label="AutoParts inicio">
            <span className="footer-logo-mark" aria-hidden="true">AP</span>
            <span className="footer-logo-name">AutoParts</span>
          </Link>
          <p className="footer-tagline">
            Repuestos para tu auto, con precios especiales para talleres y distribuidores.
          </p>
          <ul className="footer-contact">
            {CONTACT.map(({ icon: Icon, text }) => (
              <li key={text}>
                <Icon size={16} aria-hidden="true" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </section>

        {COLUMNS.map((column) => (
          <nav className="footer-column" key={column.title} aria-label={column.title}>
            <h2>{column.title}</h2>
            <ul className="footer-list">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link to={link.to}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}

        <section className="footer-column" aria-label="Sobre este proyecto">
          <h2>Proyecto</h2>
          <p className="footer-note">
            Tienda ficticia de portafolio. Los pagos usan el ambiente de integración de Webpay: no se hacen cobros reales.
          </p>
          <ul className="footer-list">
            <li>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="footer-repo">
                <Github size={16} aria-hidden="true" />
                Código en GitHub
              </a>
            </li>
            <li>
              <a href={`${REPO_URL}/blob/main/docs/CREDITOS-IMAGENES.md`} target="_blank" rel="noopener noreferrer">
                Créditos de imágenes
              </a>
            </li>
          </ul>
        </section>
      </div>

      <div className="footer-bottom">
        <div className="page-shell footer-bottom-inner">
          <p>© 2026 AutoParts · Repuestos automotrices B2C y B2B</p>
          <p className="footer-payments">
            Pagos con <span className="footer-badge">Webpay</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
