// Przechowywanie danych: wszystko lokalnie w przeglądarce (localStorage).
import { addMonths, daysBetween } from './util.js';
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

// --- Przegląd i OC: stałe terminy „ważny do” ---
export const DOCS = { przeglad: 'Przegląd', oc: 'OC' };

function docTermin(kod, waznyDo = null, id = null) {
  return { id: id || uid(), rodzaj: 'doc', kod, nazwa: DOCS[kod], waznyDo };
}

// Zamienia dawne terminy „Przegląd”/„OC” (interwał) na stałe i dokłada brakujące; stałe zawsze na początku.
function withDocs(list) {
  const out = [];
  const docs = {};
  for (const t of list) {
    if (t.rodzaj === 'doc' && DOCS[t.kod]) { if (!docs[t.kod]) docs[t.kod] = t; continue; }
    const n = (t.nazwa || '').trim().toLowerCase();
    const kod = /^przegl/.test(n) ? 'przeglad' : n === 'oc' ? 'oc' : null;
    if (kod && !docs[kod]) {
      const waznyDo = t.stalaData || (t.ostData && t.coMies ? addMonths(t.ostData, t.coMies) : null);
      docs[kod] = docTermin(kod, waznyDo, t.id);
      continue;
    }
    out.push(t);
  }
  return [docs.przeglad || docTermin('przeglad'), docs.oc || docTermin('oc'), ...out];
}

function normalize(d) {
  const base = empty();
  if (!d || typeof d !== 'object') return base;
  return {
    schema: SCHEMA,
    vehicles: Array.isArray(d.vehicles) ? d.vehicles.map((v) => ({ ...v, startData: v.startData || idDate(v.id), terminy: withDocs(Array.isArray(v.terminy) ? v.terminy : []) })) : [],
    entries: Array.isArray(d.entries) ? d.entries : [],
    readings: Array.isArray(d.readings) ? d.readings : [],
    settings: { ...base.settings, ...(d.settings || {}) }
  };
}

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const d = normalize(JSON.parse(raw));
    const out = JSON.stringify(d);
    if (out !== raw) { try { localStorage.setItem(KEY, out); } catch (e) { /* zapisze się przy najbliższej zmianie */ } }
    return d;
  } catch (e) {
    console.error('Błąd odczytu danych', e);
    return empty();
  }
}

export function db() { return data; }

const listeners = [];
export function onSave(fn) { listeners.push(fn); }

// Błąd zapisu pokazuje ekran aplikacji (własne okno zamiast systemowego alert()).
let onSaveError = (e) => console.error('Nie udało się zapisać danych', e);
export function setSaveErrorHandler(fn) { onSaveError = fn; }

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Zapis danych:', e);
    try { onSaveError(e); } catch (x) { /* nic */ }
    throw e;
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist(); }).catch(() => {});
  }
  listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}

// Sprawdza plik kopii przed zastąpieniem danych. Zwraca liczbę pojazdów i wpisów albo rzuca błąd z kodem 'notBackup'.
export function checkBackup(d) {
  const ok = d && typeof d === 'object' && !Array.isArray(d)
    && (d.app === undefined || d.app === 'garaz')
    && Array.isArray(d.vehicles) && Array.isArray(d.entries)
    && (d.readings === undefined || Array.isArray(d.readings));
  if (!ok) { const e = new Error('Plik nie jest kopią Garażu'); e.code = 'notBackup'; throw e; }
  return { vehicles: d.vehicles.length, entries: d.entries.length };
}

export function replaceAll(newData) {
  checkBackup(newData);
  const prev = data;
  data = normalize(newData);
  try { save(); } catch (e) { data = prev; throw e; } // po błędzie zapisu zostają obecne dane
}

// Kopia do pliku bez zmiany daty „ostatniej kopii ręcznej” (automatyczna kopia w Dokumentach)
export function backupJson() {
  return JSON.stringify({ app: 'garaz', exportedAt: new Date().toISOString(), auto: true, ...data }, null, 2);
}

// Kopia ręczna: plik powstaje tutaj, a datę zapisuje markExported() – dopiero po udanym udostępnieniu/pobraniu.
export function exportJson() {
  return JSON.stringify({ app: 'garaz', exportedAt: new Date().toISOString(), ...data }, null, 2);
}

export function markExported() {
  data.settings.lastExport = new Date().toISOString();
  save();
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
  return withDocs([
    { id: uid(), nazwa: 'Olej', coKm: 10000, coMies: 12, ostData: null, ostKm: null, stalaData: null }
  ]);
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
    if (t && t.rodzaj === 'doc') {
      applyDoc(t, e.data);
    } else if (t) {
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

// Nowa data ważności po wpisie. Bezpieczne przy ponownym zapisie tego samego wpisu.
function applyDoc(t, date) {
  if (t.kod === 'oc') {
    // polisa przedłuża się od końca poprzedniej; jeśli już przedłużona – nic nie rób
    if (t.waznyDo && daysBetween(date, t.waznyDo) > 60) return;
    const base = t.waznyDo && Math.abs(daysBetween(date, t.waznyDo)) <= 60 ? t.waznyDo : date;
    t.waznyDo = addMonths(base, 12);
  } else {
    const next = addMonths(date, 12);
    if (!t.waznyDo || next > t.waznyDo) t.waznyDo = next;
  }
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
