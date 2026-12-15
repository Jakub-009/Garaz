// Funkcje dostępne tylko w aplikacji Android (Capacitor). W przeglądarce nic nie robią.
import * as S from './store.js';
import { terminInfo, odometer, kmPoints, avgPerMonth, entryTotal } from './calc.js';
import { today, parseDate, isoDate, dateLong, fmt, zl, MONTHS, daysBetween } from './util.js';

export const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = (name) => (window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null);

// Uzupełniane przy budowaniu APK (scripts/build-web.mjs): repozytorium GitHuba i numer budowania.
const REPO = '__GITHUB_REPO__';
const BUILD = '__BUILD__';

// ---------- ustawienia powiadomień ----------
const CHANNEL = 'terminy';
export const BEFORE = [30, 7, 1, 0]; // możliwe „ile dni przed terminem”
const DEFAULTS = { on: true, hour: 9, before: [30, 7, 0], late: true, kmDays: 14, backup: true, summary: false };

export function notifySettings() {
  const s = S.db().settings;
  if (!s.notify) s.notify = {};
  for (const [k, v] of Object.entries(DEFAULTS)) if (s.notify[k] === undefined) s.notify[k] = Array.isArray(v) ? v.slice() : v;
  return s.notify;
}

export async function permissionState() {
  const ln = plugin('LocalNotifications');
  if (!ln) return 'unavailable';
  try { return (await ln.checkPermissions()).display; } catch { return 'unavailable'; }
}

export async function askPermission() {
  const ln = plugin('LocalNotifications');
  if (!ln) return 'unavailable';
  try { return (await ln.requestPermissions()).display; } catch { return 'denied'; }
}

let channelReady = false;
async function ensureChannel(ln) {
  if (channelReady) return;
  try {
    await ln.createChannel({ id: CHANNEL, name: 'Przypomnienia', description: 'Terminy, przebieg, kopia zapasowa i podsumowanie miesiąca', importance: 4, visibility: 1 });
  } catch (e) { /* kanał domyślny też zadziała */ }
  channelReady = true;
}

function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

// Kolejne daty co `step` dni od `base`, tylko przyszłe (od jutra), najwyżej `count`.
function nextEvery(base, step, count, now) {
  const out = [];
  if (!base || !step) return out;
  const passed = Math.max(0, daysBetween(base, isoDate(now)));
  let k = Math.max(1, Math.floor(passed / step));
  const t = isoDate(now);
  while (out.length < count && k < 1000) {
    const d = addDays(base, k * step);
    if (d >= t) out.push(d);
    k += 1;
  }
  return out;
}

const vName = (v) => [v.marka, v.model].filter(Boolean).join(' ') || 'Pojazd';

// Plan przypomnień: najwyżej jedno powiadomienie dziennie.
// Tytuł = najważniejsza sprawa, treść = jej szczegóły, a pod nimi pozostałe sprawy z tego dnia (po jednej w linii).
// msg: { title, body, label } – label to krótka linia z pojazdem (stan „Najbliższe” w Ustawieniach),
// line – pełna linia, gdy sprawa nie jest najważniejsza tego dnia.
// prio: im mniejsze, tym ważniejsze (decyduje o kolejności i o tym, co otworzy dotknięcie).
export function buildPlan(now = new Date()) {
  const cfg = notifySettings();
  const horizon = new Date(now.getTime() + 400 * 86400000);
  const days = new Map();
  const add = (dateStr, msg, prio, extra) => {
    const at = parseDate(dateStr);
    at.setHours(cfg.hour, 0, 0, 0);
    if (at <= now || at > horizon) return;
    const key = isoDate(at);
    if (!days.has(key)) days.set(key, { at, items: [] });
    const day = days.get(key);
    const line = msg.line || `${msg.title} – ${msg.body}`;
    if (!day.items.some((x) => x.label === msg.label)) day.items.push({ ...msg, line, prio, extra });
  };
  const todayStr = isoDate(now);

  for (const v of S.vehicles()) {
    if (v.notify === false) continue;
    const list = S.entries(v.id);
    const reads = S.readings(v.id);
    const odo = odometer(v, list, reads);
    const pts = kmPoints(v, list, reads);
    const avg = avgPerMonth(pts);
    const name = vName(v);

    // --- terminy ---
    for (const t of v.terminy) {
      if (t.rodzaj === 'doc' && v.bezDok) continue;
      const i = terminInfo(t, odo);
      const extra = { route: `/termin/${t.id}`, vehicleId: v.id };
      const kmLate = i.nextKm != null && i.kmLeft <= 0;
      if (i.nextDate) {
        // gdy limit km już minął, „za 30 dni” byłoby mylące – zostają przypomnienia „po terminie”
        if (!kmLate) {
          for (const off of cfg.before) {
            const when = off === 30 ? 'za 30 dni' : off === 7 ? 'za tydzień' : off === 1 ? 'jutro' : 'dziś';
            const title = `${t.nazwa} ${when}`;
            add(addDays(i.nextDate, -off), { title, body: off >= 7 ? `${name} · ${dateLong(i.nextDate)}` : name, label: `${title} (${name})` },
              off === 0 ? 1 : off === 1 ? 2 : off === 7 ? 3 : 4, extra);
          }
        }
        if (cfg.late) {
          for (let w = 1; w <= 4; w++) {
            const title = `${t.nazwa}: ${7 * w} dni po terminie`;
            add(addDays(i.nextDate, 7 * w), { title, body: `${name} · termin minął ${dateLong(i.nextDate)}`, label: `${title} (${name})` }, 0, extra);
          }
        }
      }
      // terminy w km: szacunek ze średniego przebiegu
      const perDay = avg > 0 ? avg / 30.44 : 0;
      if (i.nextKm != null && !kmLate && perDay) {
        const daysTo = Math.round(i.kmLeft / perDay);
        if (daysTo > 7 && daysTo < 400) {
          const title = `Zbliża się termin: ${t.nazwa}`;
          add(addDays(todayStr, daysTo - 7), { title, body: `${name} · limit: ${fmt(i.nextKm)} km. Sprawdź licznik.`, label: `${title} (${name})` }, 3, extra);
        }
      }
      if (kmLate && cfg.late) {
        // limit już minął: co tydzień od szacowanego dnia przekroczenia (do 4 razy, ale zawsze przynajmniej jedno najbliższe)
        const crossed = perDay ? addDays(todayStr, -Math.round(-i.kmLeft / perDay)) : todayStr;
        const left = Math.max(1, 4 - Math.floor(Math.max(0, daysBetween(crossed, todayStr)) / 7));
        const title = `${t.nazwa}: limit przebiegu osiągnięty`;
        for (const d of nextEvery(crossed, 7, left, now)) add(d, { title, body: `${name} · limit: ${fmt(i.nextKm)} km`, label: `${title} (${name})` }, 0, extra);
      }
    }

    // --- przebieg: gdy od dawna nie było żadnego stanu licznika ---
    if (cfg.kmDays && pts.length) {
      const last = pts[pts.length - 1].data;
      for (const d of nextEvery(last, cfg.kmDays, 3, now)) {
        add(d, { title: 'Wpisz przebieg', body: `${name} · ostatni odczyt: ${dateLong(last)}`, label: `Wpisz przebieg (${name})` }, 5, { route: '/start', vehicleId: v.id, open: 'km' });
      }
    }
  }

  // --- kopia zapasowa (ręczna) ---
  const st = S.db().settings;
  if (cfg.backup && S.db().entries.length) {
    const last = st.lastExport ? st.lastExport.slice(0, 10) : null;
    const base = last || st.firstUse || todayStr;
    for (const d of nextEvery(base, 30, 2, now)) {
      add(d, { title: 'Zrób kopię zapasową', body: last ? `Ostatnia kopia ręczna: ${dateLong(last)}.` : 'Nie masz jeszcze kopii ręcznej.', label: 'Zrób kopię zapasową' }, 6, { route: '/ustawienia' });
    }
  }

  // --- podsumowanie miesiąca: 1. dnia, koszty z poprzedniego miesiąca ---
  if (cfg.summary) {
    const summary = (y, m) => {
      const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
      const parts = [];
      for (const v of S.vehicles()) {
        if (v.notify === false) continue;
        const list = S.entries(v.id).filter((e) => e.data && e.data.startsWith(ym));
        const sum = (typ) => list.filter((e) => e.typ === typ).reduce((a, e) => a + entryTotal(e), 0);
        const p = [['paliwo', sum('tank')], ['serwis', sum('serwis')], ['wydatki', sum('wydatek')]].filter(([, x]) => x > 0);
        if (p.length) parts.push(`${vName(v)}: ${p.map(([l, x]) => `${l} ${zl(Math.round(x))}`).join(', ')}`);
      }
      if (!parts.length) return null;
      const title = `Koszty – ${MONTHS[m]}`;
      return { title, body: parts.join('\n'), label: title, line: `${title}: ${parts.join('; ')}` };
    };
    const y = now.getFullYear(), m = now.getMonth();
    const prev = summary(m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1);
    if (prev) add(isoDate(new Date(y, m, 1)), prev, 7, { route: '/historia' });
    const cur = summary(y, m);
    if (cur) add(isoDate(new Date(y, m + 1, 1)), cur, 7, { route: '/historia' });
  }

  return [...days.values()]
    .sort((a, b) => a.at - b.at)
    .slice(0, 64)
    .map((d) => {
      const items = d.items.slice().sort((a, b) => a.prio - b.prio);
      const [top, ...rest] = items;
      return {
        at: d.at,
        title: top.title,
        body: [top.body, ...rest.map((x) => x.line)].join('\n'),
        labels: items.map((x) => x.label),
        extra: top.extra || {}
      };
    });
}

export async function rescheduleNotifications() {
  if (!isNative()) return;
  const ln = plugin('LocalNotifications');
  if (!ln) return;
  const pending = await ln.getPending();
  if (pending.notifications && pending.notifications.length) {
    await ln.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  }
  const cfg = notifySettings();
  if (!cfg.on) return;
  if ((await permissionState()) !== 'granted') return;
  await ensureChannel(ln);
  const plan = buildPlan();
  if (!plan.length) return;
  await ln.schedule({
    notifications: plan.map((d) => ({
      id: Number(isoDate(d.at).replace(/-/g, '')),
      title: d.title,
      body: d.body,
      largeBody: d.body,
      channelId: CHANNEL,
      smallIcon: 'ic_stat_garaz',
      iconColor: '#B8520F',
      isExactNotification: false,
      extra: d.extra,
      schedule: { at: d.at, allowWhileIdle: true }
    }))
  });
}

let timer;
export function rescheduleSoon() {
  if (!isNative()) return;
  clearTimeout(timer);
  timer = setTimeout(() => { rescheduleNotifications().catch((e) => console.error('Powiadomienia:', e)); }, 800);
}

export async function testNotification() {
  const ln = plugin('LocalNotifications');
  if (!ln) return;
  await ensureChannel(ln);
  await ln.schedule({
    notifications: [{
      id: 1,
      title: 'Powiadomienie testowe',
      body: 'Tak będą wyglądać przypomnienia.',
      channelId: CHANNEL,
      smallIcon: 'ic_stat_garaz',
      iconColor: '#B8520F',
      isExactNotification: false,
      extra: { route: '/ustawienia' }
    }]
  });
}

// dotknięcie powiadomienia → otwórz właściwe miejsce
export function onNotificationTap(fn) {
  const ln = plugin('LocalNotifications');
  if (!ln || !ln.addListener) return;
  try {
    ln.addListener('localNotificationActionPerformed', (a) => fn((a && a.notification && a.notification.extra) || {}));
  } catch (e) { console.error('Powiadomienia:', e); }
}

// ---------- kopia danych: systemowe „Udostępnij” ----------
export async function shareBackup(fileName, json) {
  const fs = plugin('Filesystem');
  const share = plugin('Share');
  if (!fs || !share) { const e = new Error('Brak wtyczek Filesystem/Share'); e.code = 'noPlugins'; throw e; }
  const res = await fs.writeFile({ path: fileName, data: json, directory: 'CACHE', encoding: 'utf8' });
  await share.share({ title: 'Kopia zapasowa Garażu', dialogTitle: 'Zapisz albo wyślij kopię', files: [res.uri] });
}

// ---------- automatyczna kopia do Dokumenty/Garaż ----------
// Plik zostaje w telefonie nawet po odinstalowaniu aplikacji. Robi się przy otwarciu aplikacji,
// gdy od poprzedniej minęło 7 dni (aplikacja nie działa w tle). Trzymamy 4 ostatnie pliki.
export const AUTO_DIR = 'Garaż';
const AUTO_KEEP = 4;

export async function autoBackup({ force = false } = {}) {
  if (!isNative() || !S.vehicles().length) return null;
  const fs = plugin('Filesystem');
  if (!fs) return null;
  const st = S.db().settings;
  const prev = st.autoBackup || {};
  const t = today();
  if (!force) {
    if (prev.ok && prev.last && daysBetween(prev.last, t) < 7) return null;
    if (!prev.ok && prev.tried === t) return null; // po błędzie próbujemy raz dziennie
  }
  const now = new Date();
  const name = `garaz-auto-${t}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}.json`;
  try {
    await fs.writeFile({ path: `${AUTO_DIR}/${name}`, data: S.backupJson(), directory: 'DOCUMENTS', encoding: 'utf8', recursive: true });
    try {
      const r = await fs.readdir({ path: AUTO_DIR, directory: 'DOCUMENTS' });
      const files = (r.files || []).map((f) => (typeof f === 'string' ? f : f.name)).filter((n) => /^garaz-auto-.*\.json$/.test(n)).sort();
      for (const old of files.slice(0, Math.max(0, files.length - AUTO_KEEP))) {
        try { await fs.deleteFile({ path: `${AUTO_DIR}/${old}`, directory: 'DOCUMENTS' }); } catch (e) { /* plik po poprzedniej instalacji – zostaje */ }
      }
    } catch (e) { /* sprzątanie nieobowiązkowe */ }
    st.autoBackup = { last: t, ok: true, err: null, tried: t, file: name };
  } catch (e) {
    console.error('Kopia automatyczna:', e); // szczegóły tylko w logu, na ekranie zwykły komunikat
    st.autoBackup = { last: prev.last || null, ok: false, err: (e && e.message) || 'nieznany błąd', tried: t, file: prev.file || null };
  }
  S.save();
  return st.autoBackup;
}

// ---------- nowa wersja na GitHubie ----------
function parseVer(s) {
  const m = String(s || '').match(/^v?(\d+)\.(\d+)\.(\d+)(?:-(\d+))?/);
  return m ? { v: [Number(m[1]), Number(m[2]), Number(m[3])], b: m[4] ? Number(m[4]) : null } : null;
}

export function isNewer(tag, current) {
  const a = parseVer(tag), c = parseVer(current);
  if (!a || !c) return false;
  for (let i = 0; i < 3; i++) if (a.v[i] !== c.v[i]) return a.v[i] > c.v[i];
  const myBuild = /^\d+$/.test(BUILD) ? Number(BUILD) : null;
  return a.b != null && myBuild != null && a.b > myBuild;
}

export const canCheckUpdates = () => isNative() && /^[\w.-]+\/[\w.-]+$/.test(REPO);

export async function checkUpdate(current, { force = false } = {}) {
  if (!canCheckUpdates()) return null;
  const st = S.db().settings;
  const prev = st.update || {};
  if (!force && prev.checked && Date.now() - new Date(prev.checked).getTime() < 12 * 3600000) return prev;
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    const j = await r.json();
    st.update = { checked: new Date().toISOString(), tag: j.tag_name || '', url: j.html_url || `https://github.com/${REPO}/releases/latest` };
    S.save();
    return st.update;
  } finally {
    clearTimeout(tm);
  }
}

export function updateInfo(current) {
  const u = S.db().settings.update;
  if (!u || !u.tag || !isNewer(u.tag, current)) return null;
  const p = parseVer(u.tag);
  return { version: p.v.join('.'), url: u.url };
}

// ---------- pasek stanu: ciemne/jasne ikony zależnie od motywu ----------
export function setBarsDark(dark) {
  const sb = plugin('SystemBars');
  if (!sb || !sb.setStyle) return;
  sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
}

// ---------- przycisk wstecz i powrót do aplikacji ----------
export function setupApp({ onBack, onResume }) {
  const app = plugin('App');
  if (!app) return;
  app.addListener('backButton', () => onBack(() => app.exitApp()));
  app.addListener('appStateChange', (s) => { if (s.isActive) onResume(); });
}
