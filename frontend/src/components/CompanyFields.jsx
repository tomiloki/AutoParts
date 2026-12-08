import React from 'react';

import { CHILE_REGIONS } from '../constants/regions';

export const EMPTY_COMPANY = {
  business_name: '',
  rut: '',
  business_activity: '',
  address: '',
  commune: '',
  region: '',
  phone: '',
};

// Muestra el RUT como 76.123.456-0 mientras se escribe, sin validar el dígito (eso lo hace el backend).
export function formatRut(value) {
  const clean = value.replace(/[^0-9kK]/g, '').toUpperCase();
  if (clean.length < 2) return clean;
  const body = clean.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${body}-${clean.slice(-1)}`;
}

export function companyErrorsFrom(data) {
  if (!data || typeof data !== 'object') return {};
  const errors = {};
  Object.entries(data).forEach(([field, value]) => {
    errors[field] = Array.isArray(value) ? value[0] : value;
  });
  return errors;
}

const FIELDS = [
  { name: 'business_name', label: 'Razón social', placeholder: 'Repuestos del Sur SpA', autoComplete: 'organization' },
  { name: 'rut', label: 'RUT de la empresa', placeholder: '76.123.456-0' },
  { name: 'business_activity', label: 'Giro', placeholder: 'Venta de repuestos automotrices', wide: true },
  { name: 'address', label: 'Dirección', placeholder: 'Av. Matta 1234, local 5', autoComplete: 'street-address', wide: true },
  { name: 'commune', label: 'Comuna', placeholder: 'Santiago', autoComplete: 'address-level3' },
  { name: 'region', label: 'Región', type: 'select' },
  { name: 'phone', label: 'Teléfono de contacto', placeholder: '+56 9 1234 5678', autoComplete: 'tel', type: 'tel' },
];

export default function CompanyFields({ values, errors = {}, onChange, disabled = false, idPrefix = 'company' }) {
  const handle = (name) => (event) => {
    const raw = event.target.value;
    onChange(name, name === 'rut' ? formatRut(raw) : raw);
  };

  return (
    <div className="company-fields">
      {FIELDS.map((field) => {
        const id = `${idPrefix}-${field.name}`;
        return (
          <div key={field.name} className={`form-field${field.wide ? ' company-field-wide' : ''}`}>
            <label htmlFor={id}>{field.label}</label>
            {field.type === 'select' ? (
              <select id={id} value={values.region} onChange={handle('region')} disabled={disabled} required>
                <option value="">Selecciona una región</option>
                {CHILE_REGIONS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            ) : (
              <input
                id={id}
                type={field.type || 'text'}
                value={values[field.name]}
                onChange={handle(field.name)}
                placeholder={field.placeholder}
                autoComplete={field.autoComplete}
                disabled={disabled}
                required
              />
            )}
            {errors[field.name] && <div className="alert error">{errors[field.name]}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function missingCompanyFields(values) {
  const errors = {};
  FIELDS.forEach(({ name }) => {
    if (!String(values[name] || '').trim()) errors[name] = 'Este dato es obligatorio.';
  });
  return errors;
}
