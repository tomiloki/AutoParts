import React, { useEffect, useRef, useState } from 'react';

import { formatCLP, formatCompactCLP } from './useAdminData';

// Columnas de ventas por día: una sola serie, así que no lleva leyenda (el título dice qué es).
const HEIGHT = 240;
const MARGIN = { top: 12, right: 24, bottom: 28, left: 56 };
const MAX_BAR = 24;
const GAP = 2;
const MIN_LABEL_SPACE = 64;

function parseDay(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

const shortDate = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
const weekdayDate = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric' });
const longDate = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });

export function formatDayLong(iso) {
  return longDate.format(parseDay(iso));
}

// Marcas del eje en números redondos (1, 2, 2,5 o 5 por potencia de 10), cuatro tramos.
function niceTicks(max) {
  if (max <= 0) return [0];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((value) => value >= rough);
  const ticks = [];
  for (let value = 0; value < max + step; value += step) ticks.push(value);
  return ticks;
}

// Columna con el extremo de datos redondeado (4px) y la base recta.
function columnPath(x, y, width, height) {
  const r = Math.min(4, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function useWidth(ref, fallback) {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export default function AdminSalesChart({ daily }) {
  const wrapRef = useRef(null);
  const width = useWidth(wrapRef, 640);
  const [active, setActive] = useState(null);

  const count = daily.length;
  const maxRevenue = Math.max(0, ...daily.map((day) => day.revenue));
  const ticks = niceTicks(maxRevenue);
  const top = ticks[ticks.length - 1] || 1;
  const plotWidth = Math.max(120, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = plotWidth / Math.max(count, 1);
  const barWidth = Math.max(1, Math.min(MAX_BAR, band - GAP));
  const y = (value) => MARGIN.top + plotHeight - (value / top) * plotHeight;
  const xCenter = (index) => MARGIN.left + band * index + band / 2;

  // Una fecha cada cierto número de días, contando desde hoy hacia atrás para que hoy siempre tenga la suya.
  const labelStep = Math.max(1, Math.ceil(MIN_LABEL_SPACE / band));
  const labelFormat = count <= 7 ? weekdayDate : shortDate;

  const onKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = active ?? count - 1;
    setActive(Math.min(count - 1, Math.max(0, current + (event.key === 'ArrowRight' ? 1 : -1))));
  };

  const activeDay = active != null ? daily[active] : null;
  const tooltipLeft = activeDay ? Math.min(Math.max(xCenter(active), 100), width - 100) : 0;

  return (
    <div className="admin-chart" ref={wrapRef}>
      <div
        className="admin-chart-plot"
        tabIndex={0}
        role="group"
        aria-label="Ventas por día. Usa las flechas izquierda y derecha para recorrer los días."
        onKeyDown={onKeyDown}
        onFocus={() => setActive((current) => current ?? count - 1)}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true" data-testid="admin-sales-chart">
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className="admin-chart-grid"
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text className="admin-chart-tick" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {formatCompactCLP(tick)}
              </text>
            </g>
          ))}

          {active != null && (
            <rect
              className="admin-chart-highlight"
              x={MARGIN.left + band * active}
              y={MARGIN.top}
              width={band}
              height={plotHeight}
            />
          )}

          {daily.map((day, index) => {
            const height = (day.revenue / top) * plotHeight;
            return (
              <g key={day.date}>
                {height > 0 && (
                  <path
                    className={`admin-chart-bar${active === index ? ' is-active' : ''}`}
                    d={columnPath(xCenter(index) - barWidth / 2, y(day.revenue), barWidth, height)}
                  />
                )}
                {(count - 1 - index) % labelStep === 0 && (
                  <text className="admin-chart-tick" x={xCenter(index)} y={HEIGHT - 8} textAnchor="middle">
                    {labelFormat.format(parseDay(day.date))}
                  </text>
                )}
                {/* Área de puntero: toda la franja del día, no solo la columna pintada. */}
                <rect
                  x={MARGIN.left + band * index}
                  y={MARGIN.top}
                  width={band}
                  height={plotHeight}
                  fill="transparent"
                  onMouseEnter={() => setActive(index)}
                />
              </g>
            );
          })}
        </svg>

        {activeDay && (
          <div className="admin-chart-tooltip" style={{ left: tooltipLeft }} role="status">
            <strong>{formatCLP(activeDay.revenue)}</strong>
            <span>{formatDayLong(activeDay.date)}</span>
            <span>
              {activeDay.orders} {activeDay.orders === 1 ? 'pedido pagado' : 'pedidos pagados'}
            </span>
          </div>
        )}
      </div>

      <details className="admin-chart-table">
        <summary>Ver como tabla</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Día</th>
                <th className="num">Ventas</th>
                <th className="num">Pedidos pagados</th>
              </tr>
            </thead>
            <tbody>
              {[...daily].reverse().map((day) => (
                <tr key={day.date}>
                  <td>{formatDayLong(day.date)}</td>
                  <td className="num">{formatCLP(day.revenue)}</td>
                  <td className="num">{day.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
