import { useState } from 'react';
import { formatMoney } from '../utils/format';
import { COLORS, bucketLabel } from '../utils/chart';

const compact = (value) => {
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(value));
};

const niceMax = (value) => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const fraction = value / power;
  const step = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return step * power;
};

const W = 340;
const PAD = { left: 38, right: 8, top: 10, bottom: 24 };

function Frame({ height, ticks, max, min = 0, children, labels, group, count }) {
  const innerH = height - PAD.top - PAD.bottom;
  const y = (value) => PAD.top + innerH - ((value - min) / (max - min)) * innerH;
  const every = Math.max(1, Math.ceil(count / 7));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="ac-chart" role="img" preserveAspectRatio="xMidYMid meet">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'ac-chart-zero' : 'ac-chart-grid'} />
          <text x={PAD.left - 5} y={y(tick) + 3} textAnchor="end" className="ac-chart-axis">{compact(tick)}</text>
        </g>
      ))}
      {labels.map((label, index) => (index % every === 0 ? (
        <text key={label.key} x={label.x} y={height - 7} textAnchor="middle" className="ac-chart-axis">{bucketLabel(label.key, group)}</text>
      ) : null))}
      {children(y)}
    </svg>
  );
}

export function Legend({ items }) {
  return (
    <div className="ac-legend">
      {items.map((item) => <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>)}
    </div>
  );
}

function Readout({ point, keys, group, currency }) {
  if (!point) return <p className="ac-chart-hint">اضغط على أي عمود أو نقطة لرؤية القيمة</p>;
  return (
    <div className="ac-readout">
      <strong>{bucketLabel(point.key, group, true)}</strong>
      {keys.map((item) => <span key={item.key}><i style={{ background: item.color }} />{item.label}: <b>{formatMoney(point[item.key], currency)}</b></span>)}
    </div>
  );
}

// Grouped or stacked bars; values are never negative here.
export function BarChart({ series, keys, group, currency, height = 190, stacked = false }) {
  const [active, setActive] = useState(null);
  const innerW = W - PAD.left - PAD.right;
  const values = series.map((point) => (stacked ? keys.reduce((total, item) => total + (point[item.key] || 0), 0) : Math.max(...keys.map((item) => point[item.key] || 0))));
  const max = niceMax(Math.max(...values, 0));
  const ticks = [0, max / 2, max];
  const band = innerW / Math.max(series.length, 1);
  const barW = Math.max(1.5, (band * 0.72) / (stacked ? 1 : keys.length));
  const labels = series.map((point, index) => ({ key: point.key, x: PAD.left + band * index + band / 2 }));
  return (
    <div className="ac-chart-box" dir="ltr">
      <Frame height={height} ticks={ticks} max={max} labels={labels} group={group} count={series.length}>
        {(y) => series.map((point, index) => {
          const left = PAD.left + band * index + (band - barW * (stacked ? 1 : keys.length)) / 2;
          let stackTop = 0;
          return (
            <g key={point.key} onClick={() => setActive(index)} className={active === index ? 'is-active' : ''}>
              <rect x={PAD.left + band * index} y={PAD.top} width={band} height={height - PAD.top - PAD.bottom} fill="transparent" />
              {keys.map((item, keyIndex) => {
                const value = point[item.key] || 0;
                const base = stacked ? stackTop : 0;
                if (stacked) stackTop += value;
                const top = y(base + value);
                return <rect key={item.key} x={stacked ? left : left + keyIndex * barW} y={top} width={barW - (stacked ? 0 : 0.5)} height={Math.max(0, y(base) - top)} fill={item.color} rx="1.5" opacity={active === null || active === index ? 1 : 0.45} />;
              })}
            </g>
          );
        })}
      </Frame>
      <Readout point={series[active]} keys={keys} group={group} currency={currency} />
    </div>
  );
}

// Lines (optionally with a filled area); handles negative values and shows a zero line.
export function LineChart({ series, keys, group, currency, height = 190, area = false }) {
  const [active, setActive] = useState(null);
  const innerW = W - PAD.left - PAD.right;
  const all = series.flatMap((point) => keys.map((item) => point[item.key] || 0));
  const top = Math.max(...all, 0);
  const bottom = Math.min(...all, 0);
  const max = niceMax(top);
  const min = bottom < 0 ? -niceMax(-bottom) : 0;
  const ticks = [...new Set([min, 0, max])];
  const step = series.length > 1 ? innerW / (series.length - 1) : 0;
  const labels = series.map((point, index) => ({ key: point.key, x: PAD.left + (series.length > 1 ? step * index : innerW / 2) }));
  return (
    <div className="ac-chart-box" dir="ltr">
      <Frame height={height} ticks={ticks} max={max} min={min} labels={labels} group={group} count={series.length}>
        {(y) => (
          <>
            {keys.map((item) => {
              const points = series.map((point, index) => `${labels[index].x},${y(point[item.key] || 0)}`);
              return (
                <g key={item.key}>
                  {area && series.length > 1 && <polygon points={`${labels[0].x},${y(0)} ${points.join(' ')} ${labels.at(-1).x},${y(0)}`} fill={item.color} opacity="0.12" />}
                  <polyline points={points.join(' ')} fill="none" stroke={item.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  {series.length <= 40 && series.map((point, index) => <circle key={point.key} cx={labels[index].x} cy={y(point[item.key] || 0)} r={active === index ? 4 : 2} fill={item.color} />)}
                </g>
              );
            })}
            {series.map((point, index) => (
              <rect key={point.key} x={labels[index].x - Math.max(step / 2, 6)} y={PAD.top} width={Math.max(step, 12)} height={height - PAD.top - PAD.bottom} fill="transparent" onClick={() => setActive(index)} />
            ))}
          </>
        )}
      </Frame>
      <Readout point={series[active]} keys={keys} group={group} currency={currency} />
    </div>
  );
}

// Ranked horizontal bars for breakdowns (categories, suppliers, owners).
export function HBars({ rows, currency, color = COLORS.expenses, limit = 6, onPick }) {
  const shown = rows.slice(0, limit);
  const max = Math.max(...shown.map((row) => Math.abs(row.total)), 1);
  const rest = rows.slice(limit).reduce((total, row) => total + row.total, 0);
  const list = rest ? [...shown, { key: '__rest', label: 'أخرى', total: rest }] : shown;
  return (
    <div className="ac-hbars">
      {list.map((row) => (
        <button type="button" key={row.key || row.label} className="ac-hbar" disabled={!onPick || row.key === '__rest'} onClick={() => onPick?.(row)}>
          <span className="ac-hbar-head"><span>{row.label}</span><b>{formatMoney(row.total, currency)}</b></span>
          <span className="ac-hbar-track"><span style={{ width: `${Math.max(2, (Math.abs(row.total) / max) * 100)}%`, background: color }} /></span>
        </button>
      ))}
    </div>
  );
}

export function Sparkline({ values, color = COLORS.sales, width = 96, height = 30 }) {
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const points = values.map((value, index) => `${index * step},${height - 2 - (value / max) * (height - 6)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="ac-spark" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
