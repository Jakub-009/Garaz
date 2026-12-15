// Obliczenia: przebieg, spalanie, koszty, terminy
import { num, priceExpr, addMonths, daysBetween, today, fmt, dateLong, plural } from './util.js';

// Pozycje serwisu (nowy zapis: pozycje; starszy: "co" + części)
export function servicePositions(e) {
  if (Array.isArray(e.pozycje)) return e.pozycje;
  const out = [];
  if (e.co) out.push({ nazwa: e.co, cena: null });
  for (const p of e.czesci || []) out.push({ nazwa: p.nazwa, cena: p.cena });
  return out;
}

export function serviceAutoSum(e) {
  const parts = servicePositions(e).reduce((a, p) => a + ((priceExpr(p.cena) || {}).value || 0), 0);
  return parts + (e.typ === 'serwis' && !e.sam ? (num(e.robocizna) || 0) : 0);
}

// Serwis i wydatek: kwota za całość, a gdy jej brak – suma pozycji (+ robocizna)
export function entryTotal(e) {
  if (e.typ === 'serwis' || e.typ === 'wydatek') {
    const manual = num(e.kwota);
    return manual ? manual : serviceAutoSum(e);
  }
  return num(e.kwota) || 0;
}

export function odometer(v, list, reads = []) {
  let max = num(v.startKm) || 0;
  for (const e of list) if (e.km != null && e.km > max) max = e.km;
  for (const r of reads) if (r.km != null && r.km > max) max = r.km;
  return max;
}

// Wszystkie znane stany licznika: start, wpisy z przebiegiem, ręczne odczyty.
export function kmPoints(v, list, reads = []) {
  const pts = [];
  for (const e of list) if (e.km != null && e.data) pts.push({ data: e.data, km: e.km, src: e.typ, id: e.id });
  for (const r of reads) if (r.km != null && r.data) pts.push({ data: r.data, km: r.km, src: 'odczyt', id: r.id });
  if (num(v.startKm) != null) {
    let d = v.startData;
    if (!d) {
      // brak daty dodania: stan początkowy jest najwyższy znany, więc stawiamy go po ostatnim punkcie
      const lastP = pts.reduce((m, p) => (!m || p.data > m ? p.data : m), null);
      d = lastP || null;
    }
    if (d) pts.push({ data: d, km: num(v.startKm), src: 'start', id: 'start' });
  }
  if (v.zakupData && num(v.zakupKm) != null) pts.push({ data: v.zakupData, km: num(v.zakupKm), src: 'zakup', id: 'zakup' });
  return pts.sort((a, b) => (a.data === b.data ? a.km - b.km : a.data < b.data ? -1 : 1));
}

export function hasLpg(v) { return v.paliwo === 'benzyna-lpg'; }

export function baseFuel(v) { return v.paliwo === 'diesel' ? 'diesel' : 'benzyna'; }

export function primaryFuel(v) { return hasLpg(v) ? 'lpg' : baseFuel(v); }

export const FUEL_LABEL = { benzyna: 'Benzyna', diesel: 'Diesel', lpg: 'LPG' };

function sortFills(list) {
  return list.slice().sort((a, b) => (a.data === b.data ? (a.km ?? 0) - (b.km ?? 0) : a.data < b.data ? -1 : 1));
}

// Spalanie metodą "od pełnego do pełnego".
// Tankowanie bez przebiegu albo z oznaczeniem "poprzednie niezapisane" przerywa wyliczenie.
export function consumption(list, fuel) {
  const fills = sortFills(list.filter((e) => e.typ === 'tank' && (e.paliwo || 'benzyna') === fuel));
  let start = null;
  let acc = 0;
  const segs = [];
  for (const f of fills) {
    const l = num(f.litry) || 0;
    if (f.km == null || f.pominiete) {
      start = f.km != null && f.pelna ? f : null;
      acc = 0;
      continue;
    }
    if (!start) {
      if (f.pelna) { start = f; acc = 0; }
      continue;
    }
    acc += l;
    if (f.pelna) {
      const dist = f.km - start.km;
      if (dist > 0) segs.push({ litry: acc, km: dist, end: f });
      start = f;
      acc = 0;
    }
  }
  if (!segs.length) return { avg: null, last: null, count: 0 };
  const L = segs.reduce((a, s) => a + s.litry, 0);
  const K = segs.reduce((a, s) => a + s.km, 0);
  const last = segs[segs.length - 1];
  return { avg: (L / K) * 100, last: (last.litry / last.km) * 100, count: segs.length };
}

// Koszt paliwa na 100 km (wszystkie paliwa razem), od pierwszego do ostatniego tankowania z przebiegiem.
export function fuelCostPer100(list) {
  const fills = sortFills(list.filter((e) => e.typ === 'tank' && e.km != null));
  if (fills.length < 2) return null;
  const dist = fills[fills.length - 1].km - fills[0].km;
  if (dist <= 0) return null;
  const cost = fills.slice(1).reduce((a, f) => a + (num(f.kwota) || 0), 0);
  return (cost / dist) * 100;
}

export function lastPrice(list, fuel) {
  const fills = sortFills(list.filter((e) => e.typ === 'tank' && (e.paliwo || 'benzyna') === fuel && num(e.cena)));
  return fills.length ? num(fills[fills.length - 1].cena) : null;
}

export function sumPeriod(list, prefix) {
  return list.filter((e) => e.data && e.data.startsWith(prefix)).reduce((a, e) => a + entryTotal(e), 0);
}

// --- historia przebiegu ---
const DAY = 86400000;
const t = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// jeden punkt na dzień (najwyższy stan), rosnąco
function dailyPoints(points) {
  const by = new Map();
  for (const p of points) by.set(p.data, Math.max(by.get(p.data) ?? -Infinity, p.km));
  let max = -Infinity;
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([data, km]) => { max = Math.max(max, km); return { data, km: max }; });
}

// stan licznika w danym dniu (liniowo między odczytami); null poza zakresem odczytów
export function kmAt(points, dateStr) {
  const pts = dailyPoints(points);
  if (!pts.length || dateStr < pts[0].data || dateStr > pts[pts.length - 1].data) return null;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].data === dateStr) return { km: pts[i].km, exact: true };
    if (pts[i].data > dateStr) {
      const a = pts[i - 1], b = pts[i];
      const f = (t(dateStr) - t(a.data)) / (t(b.data) - t(a.data));
      return { km: a.km + (b.km - a.km) * f, exact: false };
    }
  }
  return null;
}

// Ile km przybyło w każdym z ostatnich `count` miesięcy. approx = część wyliczona między odczytami.
export function monthlyKm(points, count = 12) {
  const pts = dailyPoints(points);
  if (pts.length < 2) return [];
  const first = pts[0].data, last = pts[pts.length - 1].data;
  const now = new Date();
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const ms = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const me = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
    const m = iso(ms.getTime()).slice(0, 7);
    const prevEnd = iso(ms.getTime() - DAY);
    const a = prevEnd < first ? first : prevEnd;
    const b = iso(me.getTime()) > last ? last : iso(me.getTime());
    if (a > b || b < first || a > last) { out.push({ m, diff: null, approx: false }); continue; }
    const ka = kmAt(pts, a), kb = kmAt(pts, b);
    out.push({ m, diff: Math.round(kb.km - ka.km), approx: !(ka.exact && kb.exact) });
  }
  return out;
}

// punkty do wykresu w oknie ostatnich `count` miesięcy: { x: 0..1, km, real }
export function chartPoints(points, count = 12) {
  const pts = dailyPoints(points);
  if (pts.length < 2) return { pts: [], from: null, to: null };
  const now = new Date();
  const fromMs = new Date(now.getFullYear(), now.getMonth() - count + 1, 1).getTime();
  const toMs = Math.max(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), t(pts[pts.length - 1].data));
  const out = [];
  const start = kmAt(pts, iso(fromMs));
  if (start && !start.exact) out.push({ x: 0, km: start.km, real: false });
  for (const p of pts) if (t(p.data) >= fromMs) out.push({ x: (t(p.data) - fromMs) / (toMs - fromMs), km: p.km, real: true, data: p.data });
  return { pts: out, from: iso(fromMs), to: iso(toMs) };
}

export function avgPerMonth(points) {
  const pts = dailyPoints(points);
  if (pts.length < 2) return null;
  const days = (t(pts[pts.length - 1].data) - t(pts[0].data)) / DAY;
  if (days < 20) return null;
  return (pts[pts.length - 1].km - pts[0].km) / (days / 30.44);
}

// --- zakup / posiadanie ---
export function ownership(v, odo) {
  if (!v.zakupData) return null;
  const days = Math.max(0, daysBetween(v.zakupData, today()));
  const kmDriven = num(v.zakupKm) != null ? Math.max(0, odo - num(v.zakupKm)) : null;
  const perYear = kmDriven != null && days >= 60 ? kmDriven / (days / 365.25) : null;
  return { days, kmDriven, perYear };
}

export function costsSince(v, list, odo) {
  const since = v.zakupData || null;
  const inRange = list.filter((e) => !since || (e.data && e.data >= since));
  const sumOf = (typ) => inRange.filter((e) => e.typ === typ).reduce((a, e) => a + entryTotal(e), 0);
  const fuel = sumOf('tank'), service = sumOf('serwis'), expenses = sumOf('wydatek');
  const other = service + expenses;
  const days = since ? Math.max(0, daysBetween(since, today())) : 0;
  const expPerMonth = days >= 28 ? expenses / (days / 30.44) : null;
  const tanks = inRange.filter((e) => e.typ === 'tank').map((e) => e.data).sort();
  const firstTank = tanks[0] || null;
  const fuelGap = !!since && (!firstTank || daysBetween(since, firstTank) > 31);
  const purchase = num(v.zakupKwota) || 0;
  const kmSince = num(v.zakupKm) != null ? odo - num(v.zakupKm) : null;
  const fuel100 = fuelCostPer100(list);
  const run100 = fuel100 != null && kmSince > 0 ? fuel100 + (other / kmSince) * 100 : null;
  return { purchase, fuel, service, expenses, expPerMonth, fuel100, total: purchase + fuel + other, firstTank, fuelGap, run100 };
}

// --- statystyki kategorii ---
export function sumType(list, typ, sinceDate = null) {
  return list.filter((e) => e.typ === typ && (!sinceDate || (e.data && e.data >= sinceDate))).reduce((a, e) => a + entryTotal(e), 0);
}

export function lastDate(list, typ) {
  return list.filter((e) => e.typ === typ && e.data).map((e) => e.data).sort().pop() || null;
}

// Średnie wydatki na miesiąc: od zakupu, a bez daty zakupu – od pierwszego wpisu pojazdu
export function expensesPerMonth(v, list) {
  const first = list.map((e) => e.data).filter(Boolean).sort()[0] || null;
  const base = v.zakupData || first || v.startData;
  if (!base) return null;
  const days = daysBetween(base, today());
  if (days < 28) return null;
  return sumType(list, 'wydatek', base) / (days / 30.44);
}

// --- terminy ---
// Stan terminu: kiedy następny (data i/lub przebieg), ile zostało, jak pilny.
// Przegląd/OC (rodzaj „doc”) mają tylko datę „ważny do”.
export function monthsText(n) { return `${n} ${plural(n, 'miesiąc', 'miesiące', 'miesięcy')}`; }

export function terminInfo(t, odo) {
  const now = today();
  const doc = t.rodzaj === 'doc';
  const nextDate = doc ? (t.waznyDo || null) : (t.stalaData || (t.ostData && t.coMies ? addMonths(t.ostData, t.coMies) : null));
  const nextKm = !doc && t.ostKm != null && t.coKm ? t.ostKm + t.coKm : null;
  const daysLeft = nextDate ? daysBetween(now, nextDate) : null;
  const kmLeft = nextKm != null ? nextKm - odo : null;

  if (nextDate == null && nextKm == null) {
    return { nextDate, nextKm, daysLeft, kmLeft, state: 'none', score: 1e9, label: 'Uzupełnij', byKm: false, progress: null };
  }
  // pilność: dni / 30 albo km / 1000 – mniejsza wygrywa
  const sDate = daysLeft != null ? daysLeft / 30 : Infinity;
  const sKm = kmLeft != null ? kmLeft / 1000 : Infinity;
  const byKm = sKm < sDate;
  const score = Math.min(sDate, sKm);
  let state = 'ok';
  if ((daysLeft != null && daysLeft < 0) || (kmLeft != null && kmLeft <= 0)) state = 'late';
  else if ((daysLeft != null && daysLeft <= 30) || (kmLeft != null && kmLeft <= 1000)) state = 'soon';

  const dayLabel = daysLeft == null ? null
    : daysLeft > 60 ? dateLong(nextDate)
    : daysLeft > 1 ? `za ${daysLeft} dni`
    : daysLeft === 1 ? 'jutro'
    : daysLeft === 0 ? 'dziś'
    : `${-daysLeft} ${daysLeft === -1 ? 'dzień' : 'dni'} po terminie`;
  const kmLabel = kmLeft == null ? null : kmLeft > 0 ? `za ${fmt(kmLeft)} km` : kmLeft === 0 ? 'Limit osiągnięty' : `${fmt(-kmLeft)} km po terminie`;

  // ile zostało – obie wartości naraz (ekran Terminy)
  const restTime = daysLeft == null || daysLeft < 0 ? null : daysLeft >= 60 ? monthsText(Math.round(daysLeft / 30.44)) : `${daysLeft} ${daysLeft === 1 ? 'dzień' : 'dni'}`;
  const restKm = kmLeft == null || kmLeft <= 0 ? null : `${fmt(kmLeft)} km`;

  // jaka część interwału minęła (0–1); tylko dla eksploatacji liczonej od ostatniego wykonania
  let progress = null;
  if (!doc && !t.stalaData) {
    const fk = t.coKm && t.ostKm != null ? (odo - t.ostKm) / t.coKm : null;
    const fd = t.coMies && t.ostData ? daysBetween(t.ostData, now) / (t.coMies * 30.44) : null;
    const f = Math.max(fk ?? -1, fd ?? -1);
    if (f >= 0) progress = Math.min(1, f);
  }

  return { nextDate, nextKm, daysLeft, kmLeft, state, score, byKm, label: byKm ? kmLabel : dayLabel, dayLabel, kmLabel, restTime, restKm, progress };
}
