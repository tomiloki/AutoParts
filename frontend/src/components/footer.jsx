import React from 'react';
import { Link } from 'react-router-dom';

import '../styles/footer.css';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-top page-shell">
        <section className="footer-column">
          <h4>Proyecto de portafolio</h4>
          <p className="footer-note">
            AutoParts es una tienda ficticia. Los pagos usan el ambiente de
            integración de Webpay, así que no se realizan cobros reales.
          </p>
        </section>

        <section className="footer-column">
          <h4>Navegación</h4>
          <ul className="footer-list">
            <li><Link to="/catalog">Catálogo</Link></li>
            <li><Link to="/register?tipo=distribuidor">Cuenta de distribuidor</Link></li>
            <li><Link to="/about">Nosotros</Link></li>
            <li><Link to="/contact">Contacto</Link></li>
          </ul>
        </section>

        <section className="footer-column">
          <h4>Código fuente</h4>
          <ul className="footer-list">
            <li>
              <a href="https://github.com/tomiloki/Integracion" target="_blank" rel="noopener noreferrer">
                Repositorio en GitHub
              </a>
            </li>
            <li>
              <a
                href="https://github.com/tomiloki/Integracion/blob/main/docs/CREDITOS-IMAGENES.md"
                target="_blank"
                rel="noopener noreferrer"
              >
                Créditos de imágenes
              </a>
            </li>
          </ul>
        </section>
      </div>

      <div className="footer-bottom">
        <p>© 2026 AutoParts · E-commerce de repuestos con canal B2C y B2B.</p>
      </div>
    </footer>
  );
}
