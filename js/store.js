// Przechowywanie danych: wszystko lokalnie w przeglądarce (localStorage).
const KEY = 'garaz.v1';
const SCHEMA = 1;

export const FUELS = {
  benzyna: 'Benzyna',
  diesel: 'Diesel',
  'benzyna-lpg': 'Benzyna + LPG',
  hybryda: 'Hybryda'
};

function empty() {
  return { schema: SCHEMA, vehicles: [], entries: [], readings: [], settings: { currentVehicle: null, lastExport: null } };
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// identyfikator zaczyna się od znacznika czasu utworzenia – z niego odtwarzamy datę dodania pojazdu
function idDate(id) {
  const ts = parseInt(String(id || '').slice(0, -6), 36);
  if (!ts || ts < 1577836800000 || ts > 4102444800000) return null;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalize(d) {
  const base = empty();
  if (!d || typeof d !== 'object') return base;
  return {
    schema: SCHEMA,
    vehicles: Array.isArray(d.vehicles) ? d.vehicles.map((v) => ({ terminy: [], ...v, startData: v.startData || idDate(v.id), terminy: Array.isArray(v.terminy) ? v.terminy : [] })) : [],
    entries: Array.isArray(d.entries) ? d.entries : [],
    readings: Array.isArray(d.readings) ? d.readings : [],
    settings: { ...base.settings, ...(d.settings || {}) }
  };
}

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalize(JSON.parse(raw)) : empty();
  } catch (e) {
    console.error('Błąd odczytu danych', e);
    return empty();
  }
}

export function db() { return data; }

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    alert('Nie udało się zapisać danych (brak miejsca?). Zrób kopię w Ustawieniach.');
    throw e;
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist(); }).catch(() => {});
  }
}

export function replaceAll(newData) {
  const n = normalize(newData);
  if (!Array.isArray(newData.vehicles) || !Array.isArray(newData.entries)) throw new Error('To nie jest plik kopii Garażu.');
  data = n;
  save();
}

export function exportJson() {
  data.settings.lastExport = new Date().toISOString();
  save();
  return JSON.stringify({ app: 'garaz', exportedAt: data.settings.lastExport, ...data }, null, 2);
}

// --- pojazdy ---
export function vehicles() { return data.vehicles; }
export function vehicle(id) { return data.vehicles.find((v) => v.id === id) || null; }

export function currentVehicle() {
  let v = vehicle(data.settings.currentVehicle);
  if (!v && data.vehicles.length) { v = data.vehicles[0]; data.settings.currentVehicle = v.id; }
  return v;
}

export function setCurrentVehicle(id) { data.settings.currentVehicle = id; save(); }

export function defaultTerminy() {
  return [
    { id: uid(), nazwa: 'Przegląd', coKm: null, coMies: 12, ostData: null, ostKm: null, stalaData: null },
    { id: uid(), nazwa: 'OC', coKm: null, coMies: 12, ostData: null, ostKm: null, stalaData: null },
    { id: uid(), nazwa: 'Olej', coKm: 15000, coMies: 12, ostData: null, ostKm: null, stalaData: null }
  ];
}

export function upsertVehicle(v) {
  const i = data.vehicles.findIndex((x) => x.id === v.id);
  if (i >= 0) data.vehicles[i] = v; else { data.vehicles.push(v); data.settings.currentVehicle = v.id; }
  save();
}

export function deleteVehicle(id) {
  data.vehicles = data.vehicles.filter((v) => v.id !== id);
  data.entries = data.entries.filter((e) => e.vehicleId !== id);
  data.readings = data.readings.filter((r) => r.vehicleId !== id);
  if (data.settings.currentVehicle === id) data.settings.currentVehicle = data.vehicles[0]?.id || null;
  save();
}

// --- wpisy ---
export function entries(vehicleId) {
  return data.entries.filter((e) => e.vehicleId === vehicleId);
}
export function entry(id) { return data.entries.find((e) => e.id === id) || null; }

export function upsertEntry(e) {
  const i = data.entries.findIndex((x) => x.id === e.id);
  if (i >= 0) data.entries[i] = e; else data.entries.push(e);
  // przestawienie terminu
  const ids = Array.isArray(e.terminIds) ? e.terminIds : (e.terminId ? [e.terminId] : []);
  const v = vehicle(e.vehicleId);
  for (const tid of ids) {
    const t = v && v.terminy.find((x) => x.id === tid);
    if (t) {
      const newer = !t.ostData || e.data >= t.ostData;
      if (newer) {
        t.ostData = e.data;
        if (e.km != null) t.ostKm = e.km;
        t.stalaData = null;
      }
    }
  }
  save();
}

export function deleteEntry(id) {
  data.entries = data.entries.filter((e) => e.id !== id);
  save();
}

// --- terminy ---
export function upsertTermin(vehicleId, t) {
  const v = vehicle(vehicleId);
  if (!v) return;
  const i = v.terminy.findIndex((x) => x.id === t.id);
  if (i >= 0) v.terminy[i] = t; else v.terminy.push(t);
  save();
}

export function deleteTermin(vehicleId, id) {
  const v = vehicle(vehicleId);
  if (!v) return;
  v.terminy = v.terminy.filter((t) => t.id !== id);
  data.entries.forEach((e) => {
    if (e.vehicleId !== vehicleId) return;
    if (e.terminId === id) e.terminId = null;
    if (Array.isArray(e.terminIds)) e.terminIds = e.terminIds.filter((x) => x !== id);
  });
  save();
}

// --- odczyty przebiegu ---
export function readings(vehicleId) {
  return data.readings.filter((r) => r.vehicleId === vehicleId);
}

export function addReading(vehicleId, dataStr, kmVal) {
  data.readings.push({ id: uid(), vehicleId, data: dataStr, km: kmVal });
  save();
}

export function deleteReading(id) {
  data.readings = data.readings.filter((r) => r.id !== id);
  save();
}
