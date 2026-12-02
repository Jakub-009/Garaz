// Obliczenia: przebieg, spalanie, koszty, terminy
import { num, addMonths, daysBetween, today, fmt, dateLong } from './util.js';

export function entryTotal(e) {
  if (e.typ === 'serwis') {
    const parts = (e.czesci || []).reduce((a, p) => a + (num(p.cena) || 0), 0);
    return parts + (e.sam ? 0 : (num(e.robocizna) || 0));
  }
  return num(e.kwota) || 0;
}

export function odometer(v, list) {
  let max = num(v.startKm) || 0;
  for (const e of list) if (e.km != null && e.km > max) max = e.km;
  return max;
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

// --- terminy ---
// Zwraca stan terminu: kiedy następny (data i/lub przebieg), ile zostało i jak pilny.
export function terminInfo(t, odo) {
  const now = today();
  const nextDate = t.stalaData || (t.ostData && t.coMies ? addMonths(t.ostData, t.coMies) : null);
  const nextKm = t.ostKm != null && t.coKm ? t.ostKm + t.coKm : null;
  const daysLeft = nextDate ? daysBetween(now, nextDate) : null;
  const kmLeft = nextKm != null ? nextKm - odo : null;

  if (nextDate == null && nextKm == null) {
    return { nextDate, nextKm, daysLeft, kmLeft, state: 'none', score: 1e9, label: 'Uzupełnij' };
  }
  // pilność: dni / 30 albo km / 1000 – mniejsza wygrywa
  const sDate = daysLeft != null ? daysLeft / 30 : Infinity;
  const sKm = kmLeft != null ? kmLeft / 1000 : Infinity;
  const byKm = sKm < sDate;
  const score = Math.min(sDate, sKm);
  let state = 'ok';
  if ((daysLeft != null && daysLeft < 0) || (kmLeft != null && kmLeft <= 0)) state = 'late';
  else if ((daysLeft != null && daysLeft <= 30) || (kmLeft != null && kmLeft <= 1000)) state = 'soon';

  let label;
  if (byKm) {
    label = kmLeft <= 0 ? `${fmt(-kmLeft)} km po` : `za ${fmt(kmLeft)} km`;
  } else {
    label = daysLeft < 0 ? `minął ${dateLong(nextDate)}` : dateLong(nextDate);
  }
  return { nextDate, nextKm, daysLeft, kmLeft, state, score, label };
}
