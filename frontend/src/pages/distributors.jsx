import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';

import CompanyFields, {
  EMPTY_COMPANY,
  companyErrorsFrom,
  formatRut,
  missingCompanyFields,
} from '../components/CompanyFields';
import { useAuth } from '../context/authContext';
import { getDistributorApplication, submitDistributorApplication } from '../services/distributorService';
import '../styles/auth.css';
import '../styles/distributors.css';

const BENEFITS = [
  'Precios mayoristas netos en todo el catálogo.',
  'El mismo carrito y pago con Webpay que ya conoces.',
  'Seguimiento de cada pedido desde tu cuenta.',
];

function StatusPanel({ icon: Icon, tone, title, children, testId }) {
  return (
    <section className={`distributor-status ${tone}`} data-testid={testId}>
      <Icon size={40} aria-hidden="true" className="distributor-status-icon" />
      <h1>{title}</h1>
      {children}
    </section>
  );
}

export default function Distributors() {
  const { isLoggedIn } = useAuth();
  const [state, setState] = useState({ loading: true, status: 'none', application: null, loadError: '' });
  const [company, setCompany] = useState(EMPTY_COMPANY);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [sending, setSending] = useState(false);
  const [justSent, setJustSent] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    let mounted = true;
    getDistributorApplication()
      .then((data) => {
        if (!mounted) return;
        setState({ loading: false, status: data.status, application: data.application, loadError: '' });
        // Si la rechazaron, el formulario parte con los datos que ya envió.
        if (data.status === 'rejected' && data.application) {
          const { region_label: _label, submitted_at: _sent, ...previous } = data.application;
          setCompany({ ...EMPTY_COMPANY, ...previous, rut: formatRut(previous.rut) });
        }
      })
      .catch(() => mounted && setState({ loading: false, status: 'none', application: null, loadError: 'No pudimos revisar el estado de tu solicitud.' }));
    return () => {
      mounted = false;
    };
  }, [isLoggedIn]);

  if (!isLoggedIn) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: '/distribuidores',
          notice: 'Inicia sesión para solicitar tu cuenta de distribuidor.',
          distributorSignup: true,
        }}
      />
    );
  }

  const handleChange = (name, value) => {
    setCompany((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setSubmitError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const missing = missingCompanyFields(company);
    if (Object.keys(missing).length) {
      setErrors(missing);
      return;
    }
    setSending(true);
    try {
      const data = await submitDistributorApplication(company);
      setState({ loading: false, status: data.status, application: data.application, loadError: '' });
      setJustSent(true);
      window.scrollTo(0, 0);
    } catch (err) {
      const data = err.response?.data;
      if (data?.detail) {
        setSubmitError(data.detail);
      } else {
        setErrors(companyErrorsFrom(data));
        setSubmitError('Revisa los datos marcados.');
      }
    } finally {
      setSending(false);
    }
  };

  if (state.loading) {
    return (
      <main className="page-shell distributor-page" aria-hidden="true">
        <div className="skeleton distributor-skeleton" />
      </main>
    );
  }

  const { application } = state;

  if (justSent) {
    return (
      <main className="page-shell distributor-page fade-in-up">
        <StatusPanel icon={CheckCircle2} tone="success" title="¡Solicitud enviada!" testId="distributor-sent">
          <p>
            Recibimos los datos de <strong>{application?.business_name}</strong>. Nuestro equipo comercial los
            revisará y responderá tu solicitud dentro de 1 a 2 días hábiles.
          </p>
          <p>
            Cuando la aprobemos, verás los precios mayoristas netos al iniciar sesión. Mientras tanto puedes
            seguir comprando como cliente.
          </p>
          <Link to="/" className="btn-primary">Volver al inicio</Link>
        </StatusPanel>
      </main>
    );
  }

  if (state.status === 'approved') {
    return (
      <main className="page-shell distributor-page fade-in-up">
        <StatusPanel icon={CheckCircle2} tone="success" title="Ya tienes cuenta de distribuidor" testId="distributor-approved">
          <p>Tus precios mayoristas netos ya están activos en todo el catálogo.</p>
          <Link to="/catalog" className="btn-primary">Ver catálogo</Link>
        </StatusPanel>
      </main>
    );
  }

  if (state.status === 'pending') {
    return (
      <main className="page-shell distributor-page fade-in-up">
        <StatusPanel icon={Clock} tone="pending" title="Tu solicitud está en revisión" testId="distributor-pending">
          {application && (
            <dl className="distributor-summary">
              <div><dt>Empresa</dt><dd>{application.business_name}</dd></div>
              <div><dt>RUT</dt><dd>{formatRut(application.rut)}</dd></div>
              <div>
                <dt>Enviada</dt>
                <dd>{new Date(application.submitted_at).toLocaleDateString('es-CL')}</dd>
              </div>
            </dl>
          )}
          <p>Te responderemos dentro de 1 a 2 días hábiles. Mientras tanto puedes seguir comprando como cliente.</p>
          <Link to="/" className="btn-primary">Volver al inicio</Link>
        </StatusPanel>
      </main>
    );
  }

  return (
    <main className="page-shell distributor-page fade-in-up">
      <section className="distributor-layout">
        <div className="distributor-intro">
          <p className="distributor-kicker">Distribuidores</p>
          <h1>Solicita tu cuenta de distribuidor</h1>
          <p>
            Para talleres, tiendas y flotas que compran por volumen. Completa los datos de tu empresa y
            revisaremos la solicitud.
          </p>
          <ul className="distributor-benefits">
            {BENEFITS.map((benefit) => (
              <li key={benefit}><CheckCircle2 size={18} aria-hidden="true" /> {benefit}</li>
            ))}
          </ul>
        </div>

        <form className="auth-card distributor-card" onSubmit={handleSubmit} noValidate data-testid="distributor-form">
          <h2>Datos de la empresa</h2>
          {state.loadError && <div className="alert error">{state.loadError}</div>}
          {state.status === 'rejected' && (
            <div className="alert info" role="status">
              Tu solicitud anterior no fue aprobada. Revisa los datos y vuelve a enviarla.
            </div>
          )}
          {submitError && <div className="alert error" role="alert">{submitError}</div>}
          <CompanyFields values={company} errors={errors} onChange={handleChange} disabled={sending} />
          <button className="form-submit" type="submit" disabled={sending} data-testid="distributor-submit">
            {sending ? 'Enviando…' : 'Enviar solicitud'}
          </button>
        </form>
      </section>
    </main>
  );
}
