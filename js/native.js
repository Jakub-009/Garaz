// Funkcje dostępne tylko w aplikacji Android (Capacitor). W przeglądarce nic nie robią.
import * as S from './store.js';
import { terminInfo, odometer, kmPoints, avgPerMonth } from './calc.js';
import { today, parseDate, isoDate, dateLong, fmt } from './util.js';

export const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = (name) => (window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null);

// ---------- powiadomienia ----------
const CHANNEL = 'terminy';
const OFFSETS = [30, 7, 0]; // dni przed terminem

export function notifySettings() {
  const s = S.db().settings;
  if (!s.notify) s.notify = { on: true, hour: 9 };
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
    await ln.createChannel({ id: CHANNEL, name: 'Terminy', description: 'Przegląd, OC, olej i inne terminy', importance: 4, visibility: 1 });
  } catch (e) { /* kanał domyślny też zadziała */ }
  channelReady = true;
}

function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

// Plan przypomnień: jedno powiadomienie na dzień, z listą wszystkich terminów z tego dnia.
export function buildPlan(now = new Date()) {
  const cfg = notifySettings();
  const horizon = new Date(now.getTime() + 400 * 86400000);
  const days = new Map();
  const add = (dateStr, line) => {
    const at = parseDate(dateStr);
    at.setHours(cfg.hour, 0, 0, 0);
    if (at <= now || at > horizon) return;
    const key = isoDate(at);
    if (!days.has(key)) days.set(key, { at, lines: [] });
    const day = days.get(key);
    if (!day.lines.includes(line)) day.lines.push(line);
  };

  for (const v of S.vehicles()) {
    const list = S.entries(v.id);
    const reads = S.readings(v.id);
    const odo = odometer(v, list, reads);
    const avg = avgPerMonth(kmPoints(v, list, reads));
    const name = [v.marka, v.model].filter(Boolean).join(' ') || 'Pojazd';
    for (const t of v.terminy) {
      if (t.rodzaj === 'doc' && v.bezDok) continue;
      const i = terminInfo(t, odo);
      if (i.nextDate) {
        for (const off of OFFSETS) {
          const when = off === 30 ? `za 30 dni (${dateLong(i.nextDate)})` : off === 7 ? `za tydzień (${dateLong(i.nextDate)})` : 'dziś';
          add(addDays(i.nextDate, -off), `${name}: ${t.nazwa} – ${when}`);
        }
      }
      // terminy w km: szacunek z średniego przebiegu, tydzień przed osiągnięciem limitu
      if (i.nextKm != null && i.kmLeft > 0 && avg > 0) {
        const daysTo = Math.round(i.kmLeft / (avg / 30.44));
        if (daysTo > 7 && daysTo < 400) {
          add(addDays(today(), daysTo - 7), `${name}: ${t.nazwa} – za ok. tydzień (${fmt(i.nextKm)} km), sprawdź licznik`);
        }
      }
    }
  }
  return [...days.values()].sort((a, b) => a.at - b.at).slice(0, 60);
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
      title: d.lines.length === 1 ? 'Garaż – przypomnienie' : `Garaż – ${d.lines.length} przypomnienia`,
      body: d.lines.join('\n'),
      largeBody: d.lines.join('\n'),
      channelId: CHANNEL,
      smallIcon: 'ic_stat_garaz',
      iconColor: '#B8520F',
      isExactNotification: false,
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
      title: 'Garaż – próba',
      body: 'Tak będą wyglądać przypomnienia o terminach.',
      channelId: CHANNEL,
      smallIcon: 'ic_stat_garaz',
      iconColor: '#B8520F',
      isExactNotification: false
    }]
  });
}

// ---------- kopia danych: systemowe „Udostępnij” ----------
export async function shareBackup(fileName, json) {
  const fs = plugin('Filesystem');
  const share = plugin('Share');
  if (!fs || !share) throw new Error('Brak wtyczek do zapisu pliku.');
  const res = await fs.writeFile({ path: fileName, data: json, directory: 'CACHE', encoding: 'utf8' });
  await share.share({ title: 'Kopia danych Garażu', dialogTitle: 'Zapisz kopię', files: [res.uri] });
}

// ---------- przycisk wstecz i powrót do aplikacji ----------
export function setupApp({ onBack, onResume }) {
  const app = plugin('App');
  if (!app) return;
  app.addListener('backButton', () => onBack(() => app.exitApp()));
  app.addListener('appStateChange', (s) => { if (s.isActive) onResume(); });
}
