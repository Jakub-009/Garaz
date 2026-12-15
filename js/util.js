// Formatowanie i drobne pomocniki
export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

// Odmiana po liczbie: plural(1, 'wpis', 'wpisy', 'wpisów') → 'wpis'; 2 → 'wpisy'; 5 → 'wpisów'
export function plural(n, one, few, many) {
  n = Math.abs(Math.round(n));
  if (n === 1) return one;
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : null;
}

const nf = (d) => new Intl.NumberFormat('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
export function fmt(v, d = 0) { return v == null ? '—' : nf(d).format(v); }
export function zl(v, d = 0) { return v == null ? '—' : `${fmt(v, d)} zł`; }
export function km(v) { return v == null ? '—' : `${fmt(Math.round(v))} km`; }

// liczba do pola formularza (przecinek, bez spacji)
export function inputNum(v, d = null) {
  if (v == null) return '';
  const s = d == null ? String(v) : v.toFixed(d);
  return s.replace('.', ',');
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isoDate(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function addMonths(s, n) {
  const d = parseDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoDate(d);
}

export function dateShort(s) {
  const d = parseDate(s);
  return d ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}` : '';
}

export function dateLong(s) {
  const d = parseDate(s);
  return d ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}` : '—';
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

export function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// Cena z mnożeniem: „2x85”, „2*85,50”, „3 × 12” → { value, qty, unit }; zwykła liczba → { value }
export function priceExpr(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? { value: v } : null;
  const s = String(v).replace(/\s/g, '').replace(/,/g, '.');
  const m = s.match(/^(\d+(?:\.\d+)?)[x×*](\d+(?:\.\d+)?)$/i);
  if (m) {
    const qty = parseFloat(m[1]), unit = parseFloat(m[2]);
    return { value: Math.round(qty * unit * 100) / 100, qty, unit };
  }
  const n = num(v);
  return n == null ? null : { value: n };
}
