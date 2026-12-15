import * as S from './store.js';
import * as N from './native.js';
import { icon } from './icons.js';
import { esc, num, priceExpr, fmt, zl, km, inputNum, today, dateShort, dateLong, MONTHS, cap, isoDate, plural } from './util.js';
import { entryTotal, servicePositions, odometer, kmPoints, kmAt, ownership, costsSince, sumType, lastDate, expensesPerMonth, monthlyKm, chartPoints, avgPerMonth, hasLpg, baseFuel, primaryFuel, FUEL_LABEL, consumption, fuelCostPer100, lastPrice, sumPeriod, terminInfo, monthsText } from './calc.js';

const VERSION = '1.10.0';
const $view = document.getElementById('view');
const $nav = document.getElementById('nav');

// ---------- nawigacja ----------
function parseRoute() {
  const h = (location.hash || '#/start').slice(1);
  const parts = h.split('/').filter(Boolean);
  return { name: parts[0] || 'start', a: parts[1], b: parts[2] };
}

function go(path) {
  const d = (history.state && history.state.d) || 0;
  history.pushState({ d: d + 1 }, '', '#' + path);
  render();
}

function back() {
  if (history.state && history.state.d > 0) history.back();
  else { history.replaceState({ d: 0 }, '', '#/start'); render(); }
}

function switchTab(path) {
  // przejście między zakładkami dolnego paska bez puchnięcia historii
  const d = (history.state && history.state.d) || 0;
  if (d > 0) history.replaceState({ d }, '', '#' + path);
  else history.pushState({ d: 1 }, '', '#' + path);
  render();
}

window.addEventListener('popstate', render);

document.addEventListener('click', (ev) => {
  const g = ev.target.closest('[data-go]');
  if (g) { ev.preventDefault(); go(g.dataset.go); return; }
  const t = ev.target.closest('[data-tab]');
  if (t) { ev.preventDefault(); switchTab(t.dataset.tab); return; }
  const b = ev.target.closest('[data-back]');
  if (b) { ev.preventDefault(); back(); }
});

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

// ---------- motyw: jak w telefonie / jasny / ciemny ----------
function theme() { return S.db().settings.theme || 'auto'; }
const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme() {
  const t = theme();
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && darkMq && darkMq.matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#141619' : '#F2F2F0');
  N.setBarsDark(dark);
}
applyTheme();
if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', applyTheme);

// ---------- przesuwanie palcem między zakładkami ----------
// Ekran ustawia `swipe = { next, prev }`. Brzegi ekranu zostawiamy na systemowy gest „wstecz”.
let swipe = null;
const EDGE = 32;
let touch = null;
document.addEventListener('touchstart', (ev) => {
  touch = null;
  if (!swipe || ev.touches.length !== 1 || document.querySelector('.sheet-wrap')) return;
  const p = ev.touches[0];
  if (p.clientX < EDGE || p.clientX > window.innerWidth - EDGE) return;
  const tg = ev.target;
  if (tg.closest && tg.closest('.noswipe')) return;
  if (tg === document.activeElement && tg.matches('input, textarea')) return; // przesuwanie kursora w polu
  touch = { x: p.clientX, y: p.clientY, t: Date.now() };
}, { passive: true });
document.addEventListener('touchend', (ev) => {
  if (!touch || !swipe) return;
  const p = ev.changedTouches[0];
  const dx = p.clientX - touch.x, dy = p.clientY - touch.y, dt = Date.now() - touch.t;
  touch = null;
  if (dt > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
  const fn = dx < 0 ? swipe.next : swipe.prev;
  if (!fn) return;
  fn();
  const el = $view.querySelector('[data-slide]');
  if (el) el.classList.add(dx < 0 ? 'slide-next' : 'slide-prev');
}, { passive: true });
document.addEventListener('touchcancel', () => { touch = null; }, { passive: true });

// kolejna/poprzednia pozycja listy (bez zawijania)
function stepIn(list, cur, d) {
  const i = list.indexOf(cur) + d;
  return i >= 0 && i < list.length ? list[i] : null;
}

function render() {
  const r = parseRoute();
  window.scrollTo(0, 0);
  closeSheet();
  swipe = null;
  $view.classList.remove('form');
  const views = { start: viewStart, historia: viewHistoria, terminy: viewTerminy, kalkulator: viewKalkulator, ustawienia: viewUstawienia, pojazd: viewPojazd, wpis: (r) => (r.a === 'nowy' || r.a === 'kopia' || r.b === 'edytuj' ? viewWpis(r) : viewPodglad(r)), termin: viewTermin, przebieg: viewPrzebieg };
  (views[r.name] || viewStart)(r);
  renderNav(r.name);
}

function renderNav(name) {
  const main = ['start', 'historia', 'terminy', 'kalkulator', 'ustawienia'];
  if (!main.includes(name)) { $nav.classList.add('hidden'); return; }
  $nav.classList.remove('hidden');
  const it = (tab, ic, label) => `<a href="#/${tab}" data-tab="/${tab}" class="${name === tab ? 'on' : ''}">${icon(ic)}${label}</a>`;
  $nav.innerHTML = `<div class="nav-in">
    ${it('start', 'house', 'Start')}
    ${it('historia', 'list', 'Historia')}
    <div class="fabwrap"><a href="#/wpis/nowy" data-go="/wpis/nowy" class="fab" aria-label="Dodaj wpis">${icon('plus', 26)}</a></div>
    ${it('terminy', 'calendar', 'Terminy')}
    ${it('kalkulator', 'calculator', 'Kalkulator')}
  </div>`;
}

// ---------- wspólne elementy ----------
function vName(v) { return [v.marka, v.model].filter(Boolean).join(' ') || 'Pojazd'; }
function vShort(v) { return v.model || v.marka || 'Pojazd'; }

function avatar(v, cls = '') {
  return `<div class="avatar ${cls} ${v && v.obrazek ? 'img' : ''}">${v && v.obrazek ? `<img src="${v.obrazek}" alt="">` : icon('car', cls ? 34 : 24)}</div>`;
}

function readsOf(v) { return S.readings(v.id); }
function odoOf(v, list = S.entries(v.id)) { return odometer(v, list, readsOf(v)); }
function ptsOf(v) { return kmPoints(v, S.entries(v.id), readsOf(v)); }

// Nagłówek podstron: nazwa pojazdu jako przycisk zmiany pojazdu
function vehicleHead(v, right = '') {
  const meta = [v.rok, v.silnik, km(odoOf(v))].filter(Boolean).join(' · ');
  return `<div class="head">
    ${avatar(v)}
    <div class="head-text">
      <button class="vswitch" data-vswitch aria-label="Zmień pojazd"><span class="title">${esc(vName(v))}</span>${icon('chevronDown', 20)}</button>
      <div class="meta">${esc(meta)}</div>
    </div>
    ${right}
  </div>`;
}

// Duży kafel pojazdu na Starcie
function appBar() {
  const d = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return `<header class="appbar">
    <div class="appbar-text"><h1>Garaż</h1><p>${esc(cap(d))}</p></div>
    <a class="iconbtn" href="#/ustawienia" data-tab="/ustawienia" aria-label="Ustawienia">${icon('settings', 24)}</a>
  </header>`;
}

function sparkline(pts) {
  const c = chartPoints(pts, 12);
  if (c.pts.length < 2) return '';
  const W = 112, H = 52, p = 4;
  let lo = Math.min(...c.pts.map((x) => x.km)), hi = Math.max(...c.pts.map((x) => x.km));
  if (hi === lo) { lo -= 1; hi += 1; }
  const x0 = c.pts[0].x, x1 = c.pts[c.pts.length - 1].x || 1;
  const X = (f) => p + ((f - x0) / ((x1 - x0) || 1)) * (W - 2 * p);
  const Y = (k) => p + (1 - (k - lo) / (hi - lo)) * (H - 2 * p - 2);
  const line = c.pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.x).toFixed(1)},${Y(q.km).toFixed(1)}`).join(' ');
  const first = c.pts[0], last = c.pts[c.pts.length - 1];
  const gain = Math.round(last.km - first.km);
  let since = '12 mies.';
  if (first.x > 0.02 && first.data) {
    const [y, m] = first.data.split('-').map(Number);
    since = `od ${MSHORT[m - 1]} ${y}`;
  }
  return `<button class="spark" data-go="/przebieg" aria-label="Historia przebiegu">
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <path d="${line} L${X(last.x).toFixed(1)},${H - 2} L${X(first.x).toFixed(1)},${H - 2} Z" class="area"/>
      <path d="${line}" class="ln"/>
      <circle cx="${X(last.x).toFixed(1)}" cy="${Y(last.km).toFixed(1)}" r="3.5" class="dot"/>
    </svg>
    <span>+${fmt(gain)} km / ${since}</span>
  </button>`;
}

function hero(v) {
  const pts = ptsOf(v);
  const last = pts.length ? pts[pts.length - 1].data : null;
  const meta = [v.rok, v.silnik, S.FUELS[v.paliwo]].filter(Boolean).join(' · ');
  const spark = sparkline(pts);
  return `<section class="card hero">
    <div class="hero-top">
      <div class="hero-logo ${v.obrazek ? 'img' : ''}">${v.obrazek ? `<img src="${v.obrazek}" alt="">` : icon('car', 32)}</div>
      <div class="head-text">
        <button class="vswitch" data-vswitch aria-label="Zmień pojazd"><span class="hero-name">${esc(vName(v))}</span>${icon('chevronDown', 22)}</button>
        <div class="meta">${esc(meta)}</div>
      </div>
    </div>
    <div class="hero-main">
      <button class="hero-km" data-go="/przebieg">
        <span class="hero-label">Przebieg</span>
        <span class="hero-val">${fmt(odoOf(v))}<small> km</small></span>
        <span class="hero-sub">${last ? `ostatni odczyt: ${dateLong(last)}` : ''}</span>
      </button>
      ${spark}
    </div>
    <div class="hero-actions">
      <button class="btn soft small" id="upd-km">${icon('gauge', 20)}Wpisz przebieg</button>
      ${spark ? '' : `<button class="btn light small sq" data-go="/przebieg" aria-label="Historia przebiegu">${icon('chartLine', 22)}</button>`}
    </div>
  </section>`;
}

// --- arkusz wysuwany od dołu ---
let sheetSeq = 0;
let sheetFocus = null; // element, który miał fokus przed otwarciem arkusza

function closeSheet() {
  document.querySelectorAll('.sheet-wrap').forEach((w) => { if (w._cancel) w._cancel(); w.remove(); });
  if (sheetFocus && document.body.contains(sheetFocus)) { try { sheetFocus.focus({ preventScroll: true }); } catch (e) { /* nic */ } }
  sheetFocus = null;
}

// nazwa arkusza dla czytnika ekranu = jego nagłówek
function sheetLayer(html, cls = '') {
  const w = document.createElement('div');
  w.className = `sheet-wrap ${cls}`.trim();
  const id = `sheet-t${++sheetSeq}`;
  w.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet" role="${cls ? 'alertdialog' : 'dialog'}" aria-modal="true" tabindex="-1"><div class="sheet-grip"></div>${html}</div>`;
  const t = w.querySelector('.sheet-title');
  if (t) { t.id = id; w.querySelector('.sheet').setAttribute('aria-labelledby', id); }
  document.body.appendChild(w);
  requestAnimationFrame(() => w.classList.add('open'));
  return w;
}

function openSheet(html, bind) {
  closeSheet();
  sheetFocus = document.activeElement;
  const w = sheetLayer(html);
  w.querySelector('[data-close]').addEventListener('click', closeSheet);
  setTimeout(() => { if (!w.contains(document.activeElement)) w.querySelector('.sheet').focus({ preventScroll: true }); }, 50);
  if (bind) bind(w);
  return w;
}

// Okno potwierdzenia zamiast systemowego confirm(): tytuł, opcjonalna treść, dwa przyciski.
// Otwiera się nad arkuszem (np. nad „Wpisz przebieg”), więc nie gubi wpisanych danych.
// Zwraca Promise<boolean>. Bez `cancel` – okno informacyjne z jednym przyciskiem.
function ask({ title, text = '', ok = 'OK', cancel = 'Anuluj', danger = false }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const w = sheetLayer(`<h2 class="sheet-title">${esc(title)}</h2>
      ${text ? `<p class="dlg-text">${esc(text)}</p>` : ''}
      <div class="dlg-actions">
        ${cancel ? `<button class="btn light" data-no>${esc(cancel)}</button>` : ''}
        <button class="btn ${danger ? 'warn' : ''}" data-yes>${esc(ok)}</button>
      </div>`, 'dlg');
    const done = (val) => {
      w._cancel = null;
      w.remove();
      if (prevFocus && document.body.contains(prevFocus)) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* nic */ } }
      resolve(val);
    };
    w._cancel = () => resolve(false);
    w.querySelector('[data-close]').addEventListener('click', () => done(false));
    const no = w.querySelector('[data-no]');
    if (no) no.addEventListener('click', () => done(false));
    w.querySelector('[data-yes]').addEventListener('click', () => done(true));
    setTimeout(() => w.querySelector('[data-yes]').focus({ preventScroll: true }), 50);
  });
}

const inform = (title, text = '') => ask({ title, text, ok: 'Zamknij', cancel: null });

// systemowe „wstecz”: najpierw okno potwierdzenia, potem arkusz
function closeTop() {
  const d = [...document.querySelectorAll('.sheet-wrap.dlg')].pop();
  if (d) { d.querySelector('[data-close]').click(); return; }
  closeSheet();
}

S.setSaveErrorHandler(() => { inform('Nie udało się zapisać danych', 'Sprawdź wolne miejsce w telefonie i spróbuj ponownie.'); });

function openVehicleSheet(onPick) {
  const cur = S.currentVehicle();
  const edit = !onPick; // w formularzu wpisu bez „Edytuj”, żeby nie zgubić wpisanych danych
  openSheet(`<h2 class="sheet-title">Wybierz pojazd</h2>
    ${S.vehicles().map((v) => `<div class="lrow vrow">
        <button class="vpickrow" data-pick="${v.id}">
          ${avatar(v)}
          <span class="etext"><span class="etitle">${esc(vName(v))}</span><span class="esub">${esc(km(odoOf(v)))}</span></span>
          ${cur && v.id === cur.id ? `<span class="chev" style="color:var(--accent)">${icon('check', 22)}</span>` : ''}
        </button>
        ${edit ? `<button class="iconbtn" data-editv="${v.id}" aria-label="Edytuj ${esc(vName(v))}">${icon('pencil', 20)}</button>` : ''}
      </div>`).join('')}
    <button class="lrow" data-addv><span class="ic-l">${icon('plus', 20)}</span><span class="etext"><span class="etitle">Dodaj pojazd</span></span></button>`,
  (w) => {
    w.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      S.setCurrentVehicle(b.dataset.pick);
      closeSheet();
      onPick ? onPick(b.dataset.pick) : render();
    }));
    w.querySelectorAll('[data-editv]').forEach((b) => b.addEventListener('click', () => { closeSheet(); go(`/pojazd/${b.dataset.editv}`); }));
    w.querySelector('[data-addv]').addEventListener('click', () => { closeSheet(); go('/pojazd/nowy'); });
  });
}

function bindSwitch(onPick) {
  $view.querySelectorAll('[data-vswitch]').forEach((b) => b.addEventListener('click', () => {
    if (!onPick || S.vehicles().length > 1) openVehicleSheet(onPick);
  }));
}

function openKmSheet(v) {
  const odo = odoOf(v);
  openSheet(`<h2 class="sheet-title">Wpisz przebieg</h2>
    <div class="form-body">
      <div class="grid2">
        <label class="field">Przebieg (km)<input id="r-km" type="text" inputmode="numeric" placeholder="${fmt(odo)}"></label>
        <label class="field">Data<input id="r-data" type="date" value="${today()}"></label>
      </div>
      <button class="btn" id="r-save">Zapisz</button>
    </div>`,
  (w) => {
    const inp = w.querySelector('#r-km');
    setTimeout(() => inp.focus(), 250);
    w.querySelector('#r-save').addEventListener('click', async () => {
      const n = num(inp.value);
      if (n == null || n <= 0) { toast('Wpisz przebieg'); return; }
      const val = Math.round(n);
      if (val < odo && !(await ask({ title: 'Zapisać mniejszy przebieg?', text: `Ostatni przebieg: ${km(odo)}.`, ok: 'Zapisz mimo to' }))) return;
      S.addReading(v.id, w.querySelector('#r-data').value || today(), val);
      closeSheet();
      toast('Zapisano');
      render();
    });
  });
}

function noVehicle(title) {
  $view.innerHTML = `<div class="head"><div class="head-text"><h1 class="title">${title}</h1></div>
    <a class="iconbtn" href="#/ustawienia" data-tab="/ustawienia" aria-label="Ustawienia">${icon('settings', 22)}</a></div>
    <div class="card empty">Dodaj pierwszy pojazd, żeby zacząć.<br><button class="btn small" data-go="/pojazd/nowy">${icon('plus', 20)}Dodaj pojazd</button></div>`;
}

function zlx(v) { return v == null ? '—' : zl(v, Math.round(v * 100) % 100 === 0 ? 0 : 2); }

function sortEntriesDesc(list) {
  return list.slice().sort((a, b) => (a.data === b.data ? (b.km ?? 0) - (a.km ?? 0) : a.data < b.data ? 1 : -1));
}

function entryTitle(e) {
  if (e.typ === 'tank') return e.paliwo === 'lpg' ? 'Tankowanie LPG' : 'Tankowanie';
  if (e.typ === 'serwis' || e.typ === 'wydatek') {
    const names = servicePositions(e).map((p) => (p.nazwa || '').trim()).filter(Boolean);
    if (!names.length) return e.typ === 'serwis' ? 'Serwis' : 'Wydatek';
    const more = names.length - 1;
    return more ? `${names[0]} i ${more} ${plural(more, 'inna', 'inne', 'innych')}` : names[0];
  }
  return e.co || 'Wydatek';
}

function entryRow(e) {
  const ic = e.typ === 'tank' ? 'fuel' : e.typ === 'serwis' ? 'wrench' : 'wallet';
  const sub = [dateShort(e.data)];
  if (e.typ === 'tank' && num(e.litry)) sub.push(`${fmt(num(e.litry), 1)} l`);
  if (e.typ === 'serwis') sub.push(e.sam ? 'samemu' : (e.warsztat || ''));
  if (e.typ === 'wydatek' && e.gdzie) sub.push(e.gdzie);
  if (e.km != null) sub.push(km(e.km));
  return `<button class="erow" data-go="/wpis/${e.id}">
    <span class="eico">${icon(ic, 18)}</span>
    <span class="etext"><span class="etitle">${esc(entryTitle(e))}</span><span class="esub">${esc(sub.filter(Boolean).join(' · '))}</span></span>
    <span class="eamt">${zlx(entryTotal(e))}</span>
  </button>`;
}

function badge(info) {
  const cls = info.state === 'ok' ? '' : info.state;
  return `<span class="badge ${cls}">${esc(info.label)}</span>`;
}

// Terminy widoczne dla pojazdu (Przegląd/OC można wyłączyć w ustawieniach pojazdu)
function visibleTerminy(v) {
  return v.terminy.filter((t) => !(t.rodzaj === 'doc' && v.bezDok));
}

function sortedTerminy(v, odo) {
  return visibleTerminy(v).map((t) => ({ t, i: terminInfo(t, odo) })).sort((a, b) => a.i.score - b.i.score);
}

// Na Start: Przegląd i OC zawsze, do tego 2 najpilniejsze z eksploatacji
function startTerminy(v, odo) {
  const all = sortedTerminy(v, odo);
  const docs = all.filter((x) => x.t.rodzaj === 'doc').sort((a, b) => (a.t.kod === 'przeglad' ? -1 : 1));
  return [...docs, ...all.filter((x) => x.t.rodzaj !== 'doc').slice(0, 2)];
}

// ---------- START ----------
function viewStart() {
  const v = S.currentVehicle();
  if (!v) return noVehicle('Garaż');
  const list = S.entries(v.id);
  const odo = odoOf(v, list);
  const terms = startTerminy(v, odo);

  const pf = primaryFuel(v);
  const c = consumption(list, pf);
  let sub = c.last != null ? `ostatnio ${fmt(c.last, 1)}` : 'za mało danych';
  if (hasLpg(v)) {
    const cb = consumption(list, 'benzyna');
    if (cb.avg != null) sub += ` · benzyna ${fmt(cb.avg, 1)}`;
  }
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sumPeriod(list, ym);
  const year = sumPeriod(list, String(now.getFullYear()));
  const recent = sortEntriesDesc(list).slice(0, 4);

  $view.innerHTML = `
    ${appBar()}
    <div class="stack">
      ${notices()}
      ${hero(v)}
      <section class="card">
        <div class="card-head"><h2>Terminy</h2><a class="link" href="#/terminy" data-tab="/terminy">Wszystkie</a></div>
        ${terms.length ? terms.map(({ t, i }) => `<button class="trow tbtn" data-go="/termin/${t.id}"><span class="name">${esc(t.nazwa)}</span>${badge(i)}</button>`).join('')
          : `<div class="esub" style="padding:8px 0">Brak terminów</div>`}
      </section>
      <div class="stats">
        <section class="card stat">
          <div class="label">${hasLpg(v) ? 'Spalanie LPG' : 'Spalanie'}</div>
          <div class="bigrow"><span class="big">${c.avg != null ? fmt(c.avg, 1) : '—'}</span><span class="unit">l/100 km</span></div>
          <div class="sub">${esc(sub)}</div>
        </section>
        <section class="card stat">
          <div class="label">${cap(MONTHS[now.getMonth()])}</div>
          <div class="bigrow"><span class="big">${fmt(Math.round(month))}</span><span class="unit">zł</span></div>
          <div class="sub">w ${now.getFullYear()}: ${zl(Math.round(year))}</div>
        </section>
      </div>
      <section class="card">
        <div class="card-head"><h2>Ostatnie wpisy</h2>${list.length > recent.length ? `<a class="link" href="#/historia" data-tab="/historia">Historia</a>` : ''}</div>
        ${recent.length ? recent.map(entryRow).join('') : `<div class="esub" style="padding:8px 0 4px">Brak wpisów. Dodaj pierwszy przyciskiem +.</div>`}
      </section>
    </div>`;
  bindSwitch();
  $view.querySelector('#upd-km').addEventListener('click', () => openKmSheet(v));
  const pw = $view.querySelector('#pwa-ok');
  if (pw) pw.addEventListener('click', () => { S.db().settings.pwaNoteHidden = true; S.save(); render(); });
}

// Komunikaty na Starcie: nowa wersja, nieudana kopia, wersja przeglądarkowa
function notices() {
  const out = [];
  const st = S.db().settings;
  if (N.isNative()) {
    const u = N.updateInfo(VERSION);
    if (u) out.push(`<section class="card notice">${icon('download', 22)}<div class="ntext"><b>Nowa wersja ${esc(u.version)}</b><span>Pobierz i zainstaluj bez odinstalowywania aplikacji. Dane zostaną.</span></div><a class="btn soft small" href="${esc(u.url)}">Pobierz</a></section>`);
    const ab = st.autoBackup;
    if (ab && !ab.ok) out.push(`<section class="card notice warn">${icon('x', 22)}<div class="ntext"><b>Nie udało się zapisać kopii automatycznej</b><span>Zrób kopię ręcznie.</span></div><a class="btn light small" href="#/ustawienia" data-tab="/ustawienia">Ustawienia</a></section>`);
  } else if (!st.pwaNoteHidden) {
    out.push(`<section class="card notice">${icon('settings', 22)}<div class="ntext"><b>Wersja w przeglądarce</b><span>Dane z przeglądarki i aplikacji na Androida są zapisywane osobno. Możesz je przenieść za pomocą kopii zapasowej.</span></div><button class="btn light small" id="pwa-ok">Rozumiem</button></section>`);
  }
  return out.join('');
}

// ---------- OD ZAKUPU ----------
function durationText(days) {
  const months = Math.floor(days / 30.44);
  if (months < 1) return `${days} ${plural(days, 'dzień', 'dni', 'dni')}`;
  const y = Math.floor(months / 12), m = months % 12;
  const ys = y ? `${y} ${plural(y, 'rok', 'lata', 'lat')}` : '';
  const ms = m ? monthsText(m) : '';
  return [ys, ms].filter(Boolean).join(' ');
}

// ---------- HISTORIA ----------
let histFilter = 'all';

function histStats(v, list) {
  const y = String(new Date().getFullYear());
  const short = (d) => (d ? dateShort(d) + '.' + d.slice(2, 4) : '—');
  const zr = (x) => (x == null ? '—' : zl(Math.round(x)));
  if (histFilter === 'tank') {
    const c = consumption(list, primaryFuel(v));
    const p100 = fuelCostPer100(list);
    return [
      ['Spalanie', c.avg != null ? `${fmt(c.avg, 1)} l/100` : '—'],
      ['Na 100 km', p100 != null ? zl(p100, 0) : '—'],
      [`W ${y}`, zr(sumPeriodType(list, y, 'tank'))]
    ];
  }
  if (histFilter === 'serwis') {
    return [
      [`W ${y}`, zr(sumPeriodType(list, y, 'serwis'))],
      [v.zakupData ? 'Od zakupu' : 'Łącznie', zr(sumType(list, 'serwis', v.zakupData || null))],
      ['Ostatni', short(lastDate(list, 'serwis'))]
    ];
  }
  if (histFilter === 'wydatek') {
    const pm = expensesPerMonth(v, list);
    return [
      ['Miesięcznie', pm != null ? `≈ ${zl(Math.round(pm))}` : '—'],
      [`W ${y}`, zr(sumPeriodType(list, y, 'wydatek'))],
      ['Ostatni', short(lastDate(list, 'wydatek'))]
    ];
  }
  return [];
}

function sumPeriodType(list, prefix, typ) {
  return sumPeriod(list.filter((e) => e.typ === typ), prefix);
}

const HIST_TABS = ['all', 'tank', 'serwis', 'wydatek'];
let histQuery = '';
let histSearch = false;

// porównywanie bez wielkości liter i polskich znaków: „plyn” znajdzie „Płyn”
function fold(x) {
  return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
}

function entryText(e) {
  const typ = { tank: 'tankowanie paliwo', serwis: 'serwis', wydatek: 'wydatek' }[e.typ] || '';
  const poz = e.typ === 'tank' ? [FUEL_LABEL[e.paliwo] || ''] : servicePositions(e).map((p) => p.nazwa);
  return fold([typ, entryTitle(e), ...poz, e.warsztat, e.gdzie, e.notatka, dateLong(e.data), e.sam ? 'samemu' : ''].filter(Boolean).join(' '));
}

function histMatches(list) {
  const words = fold(histQuery).split(/\s+/).filter(Boolean);
  const byTab = list.filter((e) => histFilter === 'all' || e.typ === histFilter);
  if (!words.length) return byTab;
  return byTab.filter((e) => { const t = entryText(e); return words.every((w) => t.includes(w)); });
}

function histBody(v, list) {
  const shown = sortEntriesDesc(histMatches(list));
  const q = histQuery.trim();
  const groups = [];
  for (const e of shown) {
    const k = (e.data || '').slice(0, 7);
    let g = groups[groups.length - 1];
    if (!g || g.k !== k) { g = { k, items: [] }; groups.push(g); }
    g.items.push(e);
  }
  let top = '';
  if (q) {
    const total = shown.reduce((a, e) => a + entryTotal(e), 0);
    top = `<div class="found">${shown.length} ${plural(shown.length, 'wpis', 'wpisy', 'wpisów')}${shown.length ? ` · razem <b>${zlx(total)}</b>` : ''}</div>`;
  } else {
    const stats = histStats(v, list);
    if (stats.length) top = `<div class="tiles">${stats.map(([l, val]) => `<div class="tile"><div class="tl">${l}</div><div class="tv">${esc(val)}</div></div>`).join('')}</div>`;
  }
  const emptyText = q ? `Brak wyników dla „${esc(q)}”.` : { all: 'Brak wpisów.', tank: 'Brak tankowań.', serwis: 'Brak wpisów serwisowych.', wydatek: 'Brak wydatków.' }[histFilter];
  const sums = histFilter !== 'all' || !!q;
  return top + (groups.length ? groups.map((g) => {
    const [yy, mm] = g.k.split('-');
    const sum = sums ? `<b>${zlx(g.items.reduce((a, e) => a + entryTotal(e), 0))}</b>` : '';
    return `<div class="month"><span>${cap(MONTHS[Number(mm) - 1] || '')} ${yy || ''}</span>${sum}</div>
      <section class="card" style="padding:6px 18px">${g.items.map(entryRow).join('')}</section>`;
  }).join('') : `<div class="empty">${emptyText}</div>`);
}

function viewHistoria() {
  const v = S.currentVehicle();
  if (!v) return noVehicle('Historia');
  const list = S.entries(v.id);
  const f = (id, label) => `<button class="${histFilter === id ? 'on' : ''}" data-f="${id}">${label}</button>`;
  const searchBtn = `<button class="iconbtn" id="h-search" aria-label="Szukaj">${icon('search', 22)}</button>`;

  $view.innerHTML = `
    ${vehicleHead(v, histSearch ? '' : searchBtn)}
    ${histSearch ? `<div class="search">${icon('search', 20)}<input id="h-q" type="search" enterkeyhint="search" placeholder="Szukaj, np. olej, myjnia, warsztat" value="${esc(histQuery)}" autocomplete="off"><button class="iconbtn" id="h-qx" aria-label="Zamknij wyszukiwanie">${icon('x', 20)}</button></div>` : ''}
    <div class="seg four">${f('all', 'Wszystko')}${f('tank', 'Paliwo')}${f('serwis', 'Serwis')}${f('wydatek', 'Wydatki')}</div>
    <div id="hbody" data-slide>${histBody(v, list)}</div>`;
  bindSwitch();
  const setTab = (id) => { if (!id) return; histFilter = id; render(); };
  $view.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.f)));
  swipe = { next: () => setTab(stepIn(HIST_TABS, histFilter, 1)), prev: () => setTab(stepIn(HIST_TABS, histFilter, -1)) };
  const sb = $view.querySelector('#h-search');
  if (sb) sb.addEventListener('click', () => { histSearch = true; render(); $view.querySelector('#h-q').focus(); });
  const qi = $view.querySelector('#h-q');
  if (qi) {
    qi.addEventListener('input', () => { histQuery = qi.value; $view.querySelector('#hbody').innerHTML = histBody(v, list); });
    qi.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') qi.blur(); });
    $view.querySelector('#h-qx').addEventListener('click', () => { histSearch = false; histQuery = ''; render(); });
  }
}

// ---------- TERMINY ----------
function terminDesc(t) {
  const every = [t.coKm ? `${fmt(t.coKm)} km` : '', t.coMies ? monthsText(t.coMies) : ''].filter(Boolean).join(' albo ');
  const parts = [];
  if (t.stalaData) parts.push(`do ${dateLong(t.stalaData)}`);
  else if (every) parts.push(`co ${every}`);
  if (t.ostData || t.ostKm != null) parts.push(`ostatnio ${[t.ostData ? dateLong(t.ostData) : '', t.ostKm != null ? km(t.ostKm) : ''].filter(Boolean).join(', ')}`);
  return parts.join(' · ');
}

function terminRow(t, i) {
  if (t.rodzaj === 'doc') {
    const sub = t.waznyDo ? `ważny do ${dateLong(t.waznyDo)}` : 'wpisz datę ważności';
    return `<button class="lrow" data-go="/termin/${t.id}">
      <span class="etext"><span class="etitle">${esc(t.nazwa)}</span><span class="esub">${esc(sub)}</span></span>
      ${badge(i)}
    </button>`;
  }
  const parts = [];
  if (i.restKm) parts.push(i.byKm ? `<b>${i.restKm}</b>` : i.restKm);
  if (i.restTime) parts.push(!i.byKm ? `<b>${i.restTime}</b>` : i.restTime);
  // „zostało …” tylko przed terminem; opis interwału zawsze (bez powtarzania go dwa razy)
  const rest = parts.length ? `zostało ${parts.join(' albo ')}` : '';
  const desc = terminDesc(t) || 'brak danych';
  const pct = i.progress != null ? Math.round(i.progress * 100) : null;
  return `<button class="lrow trm" data-go="/termin/${t.id}">
    <span class="etext">
      <span class="etitle">${esc(t.nazwa)}</span>
      ${rest ? `<span class="esub">${rest}</span>` : ''}
      <span class="esub wrap">${esc(desc)}</span>
    </span>
    ${badge(i)}
    ${pct != null ? `<span class="tbar ${i.state}"><span style="width:${pct}%"></span></span>` : ''}
  </button>`;
}

function viewTerminy() {
  const v = S.currentVehicle();
  if (!v) return noVehicle('Terminy');
  const list = S.entries(v.id);
  const odo = odoOf(v, list);
  const all = sortedTerminy(v, odo);
  const docs = all.filter((x) => x.t.rodzaj === 'doc').sort((a) => (a.t.kod === 'przeglad' ? -1 : 1));
  const eks = all.filter((x) => x.t.rodzaj !== 'doc');
  $view.innerHTML = `
    ${vehicleHead(v)}
    ${docs.length ? `<div class="month"><span>Przegląd i OC</span></div>
    <section class="card" style="padding:6px 18px">${docs.map(({ t, i }) => terminRow(t, i)).join('')}</section>` : ''}
    <div class="month"><span>Eksploatacja</span></div>
    <section class="card" style="padding:6px 18px">
      ${eks.length ? eks.map(({ t, i }) => terminRow(t, i)).join('') : `<div class="esub" style="padding:12px 0">Brak terminów eksploatacji.</div>`}
    </section>
    <div style="padding-top:12px"><button class="btn light" style="width:100%" data-go="/termin/nowy">${icon('plus', 20)}Dodaj termin</button></div>
    <p class="hint">Przy dodawaniu serwisu albo wydatku zaznacz termin w polu „Powiązane terminy”, żeby obliczyć następny.</p>`;
  bindSwitch();
}

function viewTerminDoc(v, src) {
  const t = { ...src };
  $view.classList.add('form');
  const isOc = t.kod === 'oc';
  $view.innerHTML = `
    <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
      <h1 class="title">${esc(t.nazwa)}</h1><span class="meta">${esc(vShort(v))}</span></div>
    <div class="form-body">
      <label class="field">Ważny do<input id="t-wazny" type="date" value="${t.waznyDo || ''}"></label>
      <p class="hint">${isOc
        ? 'Wpisz datę końca polisy. Po dodaniu wydatku OC z zaznaczonym terminem data przesunie się o 12 miesięcy – sprawdź, czy zgadza się z polisą.'
        : 'Wpisz datę następnego badania technicznego. Po dodaniu przeglądu z zaznaczonym terminem data ustawi się na rok od dnia przeglądu – sprawdź ją w dowodzie rejestracyjnym.'}</p>
    </div>
    <div class="actions"><div class="actions-in"><button class="btn" id="t-save">Zapisz</button></div></div>`;
  $view.querySelector('#t-save').addEventListener('click', () => {
    t.waznyDo = $view.querySelector('#t-wazny').value || null;
    S.upsertTermin(v.id, t);
    toast('Zapisano');
    back();
  });
}

// gotowe terminy: [co ile km, co ile miesięcy]
const PRESETS = { 'Olej': [10000, 12], 'Olej w skrzyni': [60000, null], 'Płyn hamulcowy': [null, 24], 'Płyn chłodniczy': [null, 48], 'Filtr kabinowy': [15000, 12], 'Rozrząd': [120000, 60], 'Zmiana opon': [null, 6] };

function lastMatchingEntry(v, name) {
  return sortEntriesDesc(S.entries(v.id).filter((e) => e.typ !== 'tank' && termMatch(name, servicePositions(e).map((p) => p.nazwa))))[0] || null;
}

function viewTermin(r) {
  const v = S.currentVehicle();
  if (!v) return back();
  const isNew = r.a === 'nowy';
  const src = isNew ? { id: S.uid(), nazwa: '', coKm: null, coMies: null, ostData: null, ostKm: null, stalaData: null } : v.terminy.find((t) => t.id === r.a);
  if (!src) return back();
  if (src.rodzaj === 'doc') return viewTerminDoc(v, src);
  const t = { ...src };
  $view.classList.add('form');
  const names = Object.keys(PRESETS);
  $view.innerHTML = `
    <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
      <h1 class="title">${isNew ? 'Nowy termin' : 'Edytuj termin'}</h1><span class="meta">${esc(vShort(v))}</span></div>
    <div class="form-body">
      <label class="field">Nazwa<input id="t-nazwa" type="text" value="${esc(t.nazwa)}" autocomplete="off"></label>
      ${isNew ? `<div class="chips">${names.map((n) => `<button class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
      <div class="grid2">
        <label class="field">Co ile km<input id="t-km" type="text" inputmode="numeric" value="${t.coKm ?? ''}" placeholder="np. 10000"></label>
        <label class="field">Co ile miesięcy<input id="t-mies" type="text" inputmode="numeric" value="${t.coMies ?? ''}" placeholder="np. 12"></label>
      </div>
      <div class="grid2">
        <label class="field">Ostatnio (data)<input id="t-od" type="date" value="${t.ostData || ''}"></label>
        <label class="field">Ostatnio (km)<input id="t-okm" type="text" inputmode="numeric" value="${t.ostKm ?? ''}"></label>
      </div>
      <div id="t-hist"></div>
      <label class="field">Albo stała data<input id="t-stala" type="date" value="${t.stalaData || ''}"></label>
      <p class="hint">Termin przypada po osiągnięciu pierwszego z limitów: czasu albo przebiegu. Stała data ma pierwszeństwo.</p>
    </div>
    <div class="actions"><div class="actions-in">
      ${isNew ? '' : `<button class="btn danger" id="t-del" aria-label="Usuń termin">${icon('trash', 22)}</button>`}
      <button class="btn" id="t-save">Zapisz</button>
    </div></div>`;
  // „Ostatnio w historii”: najnowszy pasujący wpis, gdy termin nie ma jeszcze danych albo ma starsze
  const histBox = $view.querySelector('#t-hist');
  const showHist = () => {
    const name = $view.querySelector('#t-nazwa').value.trim();
    const cur = $view.querySelector('#t-od').value;
    const e = name ? lastMatchingEntry(v, name) : null;
    if (!e || (cur && cur >= e.data)) { histBox.innerHTML = ''; return; }
    histBox.innerHTML = `<button type="button" class="histsug" id="t-use">
      <span class="etext"><span class="esub">Ostatnio w historii</span><span class="etitle">${esc(entryTitle(e))}</span><span class="esub">${esc([dateLong(e.data), e.km != null ? km(e.km) : ''].filter(Boolean).join(' · '))}</span></span>
      <span class="use">Użyj</span></button>`;
    histBox.querySelector('#t-use').addEventListener('click', () => {
      $view.querySelector('#t-od').value = e.data;
      if (e.km != null) $view.querySelector('#t-okm').value = e.km;
      histBox.innerHTML = '';
    });
  };
  showHist();
  $view.querySelector('#t-nazwa').addEventListener('input', showHist);
  $view.querySelector('#t-od').addEventListener('change', showHist);
  $view.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.n;
    $view.querySelector('#t-nazwa').value = n;
    const preset = PRESETS[n];
    if (preset) {
      $view.querySelector('#t-km').value = preset[0] ?? '';
      $view.querySelector('#t-mies').value = preset[1] ?? '';
    }
    showHist();
  }));
  $view.querySelector('#t-save').addEventListener('click', () => {
    const val = (id) => $view.querySelector(id).value.trim();
    t.nazwa = val('#t-nazwa');
    if (!t.nazwa) { toast('Wpisz nazwę terminu'); return; }
    const toInt = (s) => { const n = num(s); return n == null ? null : Math.round(n); };
    t.coKm = toInt(val('#t-km')) || null;
    t.coMies = toInt(val('#t-mies')) || null;
    t.ostData = val('#t-od') || null;
    t.ostKm = toInt(val('#t-okm'));
    t.stalaData = val('#t-stala') || null;
    S.upsertTermin(v.id, t);
    toast('Zapisano');
    back();
  });
  const del = $view.querySelector('#t-del');
  if (del) del.addEventListener('click', async () => {
    if (await ask({ title: `Usunąć termin „${t.nazwa}”?`, text: 'Wpisy w historii zostaną.', ok: 'Usuń', danger: true })) { S.deleteTermin(v.id, t.id); toast('Usunięto'); back(); }
  });
}

// ---------- KALKULATOR ----------
const kalk = { vehId: null, km: '', tam: true, spal: '', cena: '', d2: '', l2: '' };

function kalkPrefill(v) {
  kalk.vehId = v.id;
  const list = S.entries(v.id);
  const pf = primaryFuel(v);
  const c = consumption(list, pf);
  kalk.spal = c.avg != null ? inputNum(Math.round(c.avg * 10) / 10) : '';
  const p = lastPrice(list, pf);
  kalk.cena = p != null ? inputNum(p) : '';
}

function viewKalkulator() {
  const v = S.currentVehicle();
  if (v && kalk.vehId !== v.id) kalkPrefill(v);
  $view.innerHTML = `
    <h1 class="sec-title" style="padding-top:22px">${icon('route', 22)}Koszt podróży</h1>
    ${v ? `<button class="vpick" data-vswitch>Dane z: <b>${esc(vName(v))}</b>${S.vehicles().length > 1 ? icon('chevronDown', 18) : ''}</button>` : '<div style="height:12px"></div>'}
    <div class="stack">
      <div class="result">
        <div><div class="rl">Koszt paliwa</div><div class="rv" id="k-koszt">—</div></div>
        <div class="rs" id="k-litry"></div>
      </div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end">
        <label class="field">Dystans (km)<input id="k-km" type="text" inputmode="decimal" value="${esc(kalk.km)}"></label>
        <button id="k-tam" class="toggle-btn ${kalk.tam ? 'on' : ''}" aria-pressed="${kalk.tam}">Tam i z powrotem</button>
      </div>
      <div class="grid2">
        <label class="field">Spalanie (l/100 km)<input id="k-spal" type="text" inputmode="decimal" value="${esc(kalk.spal)}"></label>
        <label class="field">Cena za litr (zł)<input id="k-cena" type="text" inputmode="decimal" value="${esc(kalk.cena)}"></label>
      </div>
      <div class="divider"></div>
      <div>
        <h2 class="sec-title" style="padding-top:6px">${icon('gauge', 22)}Kalkulator spalania</h2>
        <div class="hint" style="padding:2px 0 0">Oblicz spalanie z przejechanego dystansu i ilości zużytego paliwa.</div>
      </div>
      <div class="grid2">
        <label class="field">Dystans (km)<input id="k-d2" type="text" inputmode="decimal" value="${esc(kalk.d2)}"></label>
        <label class="field">Zużyte paliwo (l)<input id="k-l2" type="text" inputmode="decimal" value="${esc(kalk.l2)}"></label>
      </div>
      <div class="sumbox"><span>Spalanie</span><span class="v" id="k-wynik">—</span></div>
    </div>`;
  const upd = () => {
    const dist = (num(kalk.km) || 0) * (kalk.tam ? 2 : 1);
    const l = dist * (num(kalk.spal) || 0) / 100;
    const cena = num(kalk.cena);
    $view.querySelector('#k-koszt').textContent = dist && l && cena ? zl(l * cena, 2) : '—';
    $view.querySelector('#k-litry').textContent = dist && l ? `${fmt(l, 1)} l · ${fmt(dist)} km` : '';
    const d2 = num(kalk.d2), l2 = num(kalk.l2);
    $view.querySelector('#k-wynik').textContent = d2 && l2 ? `${fmt(l2 / d2 * 100, 1)} l/100 km` : '—';
  };
  ['km', 'spal', 'cena', 'd2', 'l2'].forEach((k) => $view.querySelector('#k-' + k).addEventListener('input', (e) => { kalk[k] = e.target.value; upd(); }));
  $view.querySelector('#k-tam').addEventListener('click', (e) => {
    kalk.tam = !kalk.tam;
    e.currentTarget.classList.toggle('on', kalk.tam);
    e.currentTarget.setAttribute('aria-pressed', kalk.tam);
    upd();
  });
  bindSwitch((id) => { kalkPrefill(S.vehicle(id)); render(); });
  upd();
}

// ---------- PRZEBIEG ----------
const MSHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const SRC = { zakup: 'Zakup', odczyt: 'Wpis ręczny', tank: 'Tankowanie', serwis: 'Serwis', wydatek: 'Wydatek', start: 'Stan początkowy' };

function kmChart(points) {
  const c = chartPoints(points, 12);
  if (c.pts.length < 2) return `<div class="empty" style="padding:28px 8px">Wykres pojawi się po drugim odczycie przebiegu.</div>`;
  const W = 340, H = 180, pl = 4, pr = 4, pt = 22, pb = 26;
  let lo = Math.min(...c.pts.map((p) => p.km)), hi = Math.max(...c.pts.map((p) => p.km));
  if (hi - lo < 200) { lo -= 100; hi += 100; }
  const padY = (hi - lo) * 0.08; lo -= padY; hi += padY;
  const X = (f) => pl + f * (W - pl - pr);
  const Y = (k) => pt + (1 - (k - lo) / (hi - lo)) * (H - pt - pb);
  const line = c.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.km).toFixed(1)}`).join(' ');
  const area = `${line} L${X(c.pts[c.pts.length - 1].x).toFixed(1)},${H - pb} L${X(c.pts[0].x).toFixed(1)},${H - pb} Z`;
  const fromMs = new Date(c.from).getTime(), toMs = new Date(c.to).getTime();
  const [fy, fm] = c.from.split('-').map(Number);
  const ticks = [];
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(fy, fm - 1 + i, 1);
    const f = (d.getTime() - fromMs) / (toMs - fromMs);
    if (f >= 0 && f <= 1 && i % 2 === 0) ticks.push(`<text x="${X(f).toFixed(1)}" y="${H - 8}" class="ax">${MSHORT[d.getMonth()]}</text><line x1="${X(f).toFixed(1)}" x2="${X(f).toFixed(1)}" y1="${pt}" y2="${H - pb}" class="gl"/>`);
  }
  const grid = [hi - padY, (hi + lo) / 2, lo + padY].map((k) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(k).toFixed(1)}" y2="${Y(k).toFixed(1)}" class="gl"/><text x="${pl + 2}" y="${(Y(k) - 5).toFixed(1)}" class="ay">${fmt(Math.round(k / 100) * 100)}</text>`).join('');
  const dots = c.pts.filter((p) => p.real).map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.km).toFixed(1)}" r="3.5" class="dot"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Przebieg w ostatnich 12 miesiącach">
    ${grid}${ticks.join('')}<path d="${area}" class="area"/><path d="${line}" class="ln"/>${dots}</svg>`;
}

// Koszty pojazdu – każda kategoria osobno, bez wspólnej sumy
function costsCard(v) {
  const list = S.entries(v.id);
  if (!list.length && !num(v.zakupKwota)) return '';
  const row = (name, val, sub) => `<div class="crow"><span class="name">${name}</span><span class="cval"><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>`;
  const since = v.zakupData || null;
  const service = sumType(list, 'serwis', since);
  const expTotal = sumType(list, 'wydatek', since);
  const pm = expensesPerMonth(v, list);
  const p100 = fuelCostPer100(list);
  const c = consumption(list, primaryFuel(v));
  return `<section class="card" style="padding:10px 18px 6px">
    <div class="card-head" style="padding-top:4px"><h2>Koszty</h2></div>
    ${num(v.zakupKwota) ? row('Zakup', zlx(num(v.zakupKwota))) : ''}
    ${row(`Serwis <span class="esub">${since ? 'od zakupu' : 'łącznie'}</span>`, zlx(service))}
    ${row('Wydatki', pm != null ? `≈ ${zl(Math.round(pm))} miesięcznie` : zlx(expTotal), pm != null ? `łącznie ${zlx(expTotal)}` : '')}
    ${row('Paliwo', p100 != null ? `${zl(p100, 0)} / 100 km` : '—', c.avg != null ? `${fmt(c.avg, 1)} l/100 km` : (p100 == null ? 'za mało tankowań' : ''))}
  </section>`;
}

// Rok po roku: każda kategoria osobno, bez wspólnej sumy; km z odczytów (≈ gdy częściowo szacowane)
function yearsCard(v) {
  const list = S.entries(v.id);
  const years = [...new Set(list.map((e) => (e.data || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  if (!years.length) return '';
  const pts = ptsOf(v).filter((p) => p.data).sort((a, b) => (a.data < b.data ? -1 : 1));
  const kmYear = (y) => {
    if (pts.length < 2) return null;
    const first = pts[0].data, last = pts[pts.length - 1].data;
    const a0 = `${Number(y) - 1}-12-31`, b0 = `${y}-12-31`;
    const a = a0 < first ? first : a0, b = b0 > last ? last : b0;
    if (a >= b) return null;
    const ka = kmAt(pts, a), kb = kmAt(pts, b);
    if (!ka || !kb) return null;
    return { km: Math.round(kb.km - ka.km), approx: !(ka.exact && kb.exact) || a !== a0 || b !== b0 };
  };
  const n = (x) => (x ? fmt(Math.round(x)) : '<span class="esub">—</span>');
  const cur = String(new Date().getFullYear());
  return `<section class="card" style="padding:10px 18px">
    <div class="card-head" style="padding-top:4px"><h2>Rok po roku</h2><span class="esub">zł</span></div>
    <div class="yrow yh"><span></span><span>Paliwo</span><span>Serwis</span><span>Wydatki</span></div>
    ${years.map((y) => {
      const k = kmYear(y);
      const sub = k && k.km > 0 ? `${k.approx ? '≈ ' : ''}${fmt(k.km)} km` : (y === cur ? 'do dziś' : '');
      return `<div class="yrow"><span class="yy">${y}${sub ? `<small>${sub}</small>` : ''}</span>
        <span>${n(sumPeriodType(list, y, 'tank'))}</span><span>${n(sumPeriodType(list, y, 'serwis'))}</span><span>${n(sumPeriodType(list, y, 'wydatek'))}</span></div>`;
    }).join('')}
  </section>`;
}

function viewPrzebieg() {
  const v = S.currentVehicle();
  if (!v) return back();
  const pts = ptsOf(v);
  const months = monthlyKm(pts, 12).filter((m) => m.diff != null).reverse();
  const avg = avgPerMonth(pts);
  const own = ownership(v, odoOf(v));
  const rows = pts.slice().reverse().slice(0, 40);
  $view.innerHTML = `
    <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
      <h1 class="title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(vName(v))}</h1>
      ${S.vehicles().length > 1 ? `<button class="vpick small" data-vswitch>Zmień${icon('chevronDown', 18)}</button>` : ''}</div>
    <div class="stack">
      <section class="card">
        <div class="hero-label">Przebieg</div>
        <div class="hero-val">${fmt(odoOf(v))}<small> km</small></div>
        ${avg != null ? `<div class="meta">Średnio ${fmt(Math.round(avg / 10) * 10)} km miesięcznie</div>` : ''}
        <div style="margin-top:12px">${kmChart(pts)}</div>
        <button class="btn soft small" id="upd-km" style="width:100%;margin-top:8px">${icon('gauge', 20)}Wpisz przebieg</button>
      </section>
      ${own ? `<section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Od zakupu</h2><span class="esub">${dateLong(v.zakupData)}</span></div>
        <div class="trow"><span class="name">Czas posiadania</span><span class="eamt">${durationText(own.days)}</span></div>
        ${own.kmDriven != null ? `<div class="trow"><span class="name">Przejechane</span><span class="eamt">${fmt(own.kmDriven)} km</span></div>` : ''}
        ${own.perYear != null ? `<div class="trow"><span class="name">Rocznie</span><span class="eamt">${own.days < 365 ? '≈ ' : ''}${fmt(Math.round(own.perYear / 100) * 100)} km</span></div>` : ''}
      </section>` : ''}
      ${costsCard(v)}
      ${yearsCard(v)}
      ${months.length ? `<section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Przejechane</h2></div>
        ${months.map((m) => { const [y, mm] = m.m.split('-'); return `<div class="trow"><span class="name">${cap(MONTHS[Number(mm) - 1])} ${y}</span><span class="eamt">${m.approx ? '≈ ' : ''}${fmt(m.diff)} km</span></div>`; }).join('')}
        <p class="hint" style="padding:6px 0 4px">≈ oznacza szacunek. Im częściej wpisujesz przebieg, tym dokładniejsze wyniki.</p>
      </section>` : ''}
      <section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Odczyty</h2></div>
        ${rows.length ? rows.map((p) => `<div class="lrow">
            <span class="etext"><span class="etitle">${fmt(p.km)} km</span><span class="esub">${dateLong(p.data)} · ${SRC[p.src] || ''}</span></span>
            ${p.src === 'odczyt' ? `<button class="iconbtn" data-delr="${p.id}" data-delinfo="${esc(`${km(p.km)} · ${dateLong(p.data)}`)}" aria-label="Usuń odczyt">${icon('x', 18)}</button>` : ''}
          </div>`).join('') : `<div class="esub" style="padding:8px 0">Brak odczytów.</div>`}
      </section>
    </div>`;
  bindSwitch();
  $view.querySelector('#upd-km').addEventListener('click', () => openKmSheet(v));
  $view.querySelectorAll('[data-delr]').forEach((b) => b.addEventListener('click', async () => {
    if (await ask({ title: 'Usunąć odczyt?', text: b.dataset.delinfo, ok: 'Usuń', danger: true })) { S.deleteReading(b.dataset.delr); render(); }
  }));
}

// ---------- USTAWIENIA ----------
function viewUstawienia() {
  const vs = S.vehicles();
  const last = S.db().settings.lastExport;
  $view.innerHTML = `
    <div class="head"><div class="head-text"><h1 class="title">Ustawienia</h1></div></div>
    <div class="stack">
      <section class="card" style="padding:12px 18px">
        <div class="card-head"><h2>Pojazdy</h2></div>
        ${vs.map((v) => `<button class="lrow" data-go="/pojazd/${v.id}">
            ${avatar(v)}
            <span class="etext"><span class="etitle">${esc(vName(v))}</span><span class="esub">${esc([v.rok, v.silnik, S.FUELS[v.paliwo]].filter(Boolean).join(' · '))}</span></span>
            <span class="chev">${icon('chevronRight', 20)}</span>
          </button>`).join('')}
        <button class="lrow" data-go="/pojazd/nowy"><span class="ic-l">${icon('plus', 20)}</span><span class="etext"><span class="etitle">Dodaj pojazd</span></span></button>
      </section>
      ${N.isNative() ? notifyCard() : ''}
      <section class="card" style="padding:12px 18px">
        <div class="card-head"><h2>Wygląd</h2></div>
        <div class="choice three" style="padding:4px 0 6px">${[['auto', 'Systemowy'], ['light', 'Jasny'], ['dark', 'Ciemny']].map(([k, l]) => `<button type="button" class="${theme() === k ? 'on' : ''}" data-theme="${k}">${l}</button>`).join('')}</div>
        <div class="esub wrap">Systemowy – tak jak w telefonie.</div>
      </section>
      <section class="card" style="padding:12px 18px">
        <div class="card-head"><h2>Kopia zapasowa</h2></div>
        <div class="esub wrap" style="padding-bottom:6px">${N.isNative()
          ? `Dane są zapisane w telefonie. ${last ? `Ostatnia kopia ręczna: ${dateLong(last.slice(0, 10))}.` : 'Nie masz jeszcze kopii ręcznej.'}`
          : `Dane w przeglądarce są zapisywane osobno od aplikacji na Androida.${last ? ` Ostatnia kopia: ${dateLong(last.slice(0, 10))}.` : ''}`}</div>
        ${N.isNative() ? autoBackupRow() : ''}
        <button class="lrow" id="exp"><span class="ic-l">${icon('download', 20)}</span><span class="etext"><span class="etitle">Zrób kopię</span><span class="esub wrap">${N.isNative() ? 'Zapisz plik na Dysku Google albo wyślij go mailem.' : 'Zapisz plik w chmurze albo na komputerze.'}</span></span></button>
        <button class="lrow" id="imp"><span class="ic-l">${icon('upload', 20)}</span><span class="etext"><span class="etitle">Wczytaj kopię</span><span class="esub wrap">Zastępuje obecne dane</span></span></button>
        <input type="file" id="impfile" accept="application/json,.json" hidden>
      </section>
      <p class="hint" style="text-align:center">Garaż ${VERSION}${N.isNative() ? ' · Android' : ''}</p>
      ${N.canCheckUpdates() ? `<button class="btn light small" id="upd-check" style="align-self:center">Sprawdź aktualizacje</button>` : ''}
    </div>`;
  $view.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => { S.db().settings.theme = b.dataset.theme; S.save(); applyTheme(); render(); }));
  const uc = $view.querySelector('#upd-check');
  if (uc) uc.addEventListener('click', async () => {
    uc.disabled = true; uc.textContent = 'Sprawdzam…';
    try {
      await N.checkUpdate(VERSION, { force: true });
      const u = N.updateInfo(VERSION);
      if (u) { go('/start'); } else { uc.textContent = 'Masz najnowszą wersję'; }
    } catch (e) {
      console.error('Aktualizacje:', e);
      uc.disabled = false; uc.textContent = 'Sprawdź aktualizacje';
      toast('Nie udało się sprawdzić aktualizacji');
    }
  });
  const ab = $view.querySelector('#ab-now');
  if (ab) ab.addEventListener('click', async () => {
    const r = await N.autoBackup({ force: true });
    toast(r && r.ok ? 'Zapisano kopię w Dokumentach' : 'Nie udało się zapisać kopii automatycznej');
    render();
  });
  $view.querySelector('#exp').addEventListener('click', async () => {
    if (N.isNative()) {
      try {
        await N.shareBackup(`garaz-kopia-${today()}.json`, S.exportJson());
        S.markExported(); // data kopii dopiero po wybraniu miejsca zapisu; anulowanie jej nie zmienia
        render();
      } catch (e) {
        if (/cancel/i.test((e && e.message) || '')) return;
        console.error('Kopia:', e);
        if (e && e.code === 'noPlugins') inform('Zapisywanie kopii nie jest dostępne w tej wersji aplikacji');
        else inform('Nie udało się zapisać kopii', 'Spróbuj ponownie.');
      }
      return;
    }
    const blob = new Blob([S.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `garaz-kopia-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    S.markExported();
    toast('Pobrano kopię');
    render();
  });
  const file = $view.querySelector('#impfile');
  $view.querySelector('#imp').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = ''; // ten sam plik można wybrać ponownie
    if (!f) return;
    // 1. odczyt i sprawdzenie pliku – obecne dane jeszcze nietknięte
    let d, info;
    try {
      d = JSON.parse(await f.text());
      info = S.checkBackup(d);
    } catch (e) {
      console.error('Wczytywanie kopii:', e);
      if (e && e.code === 'notBackup') inform('To nie jest kopia zapasowa Garażu', 'Wybierz plik zapisany przyciskiem „Zrób kopię”.');
      else inform('Nie udało się wczytać kopii', 'Sprawdź plik i spróbuj ponownie.');
      return;
    }
    // 2. potwierdzenie
    const n = info.vehicles, m = info.entries;
    const ok = await ask({
      title: 'Zastąpić dane?',
      text: `Kopia zawiera ${n} ${plural(n, 'pojazd', 'pojazdy', 'pojazdów')} i ${m} ${plural(m, 'wpis', 'wpisy', 'wpisów')}. Wszystkie obecne dane zostaną zastąpione.`,
      ok: 'Zastąp', danger: true
    });
    if (!ok) return;
    // 3. zapis – po błędzie zostają obecne dane, a komunikat pokazuje S.save()
    try { S.replaceAll(d); } catch (e) { return; }
    applyTheme();
    kalk.vehId = null;
    toast('Wczytano kopię');
    render();
  });
  if (N.isNative()) bindNotifyCard();
}

function autoBackupRow() {
  const ab = S.db().settings.autoBackup;
  const sub = !ab ? 'Co 7 dni przy otwarciu aplikacji.'
    : ab.ok ? `Ostatnia: ${dateLong(ab.last)} · zostają 4 ostatnie pliki`
    : '<b style="color:var(--late-text)">Ostatnia próba się nie udała.</b> Dotknij, żeby spróbować ponownie.';
  return `<button class="lrow" id="ab-now"><span class="ic-l">${icon(ab && !ab.ok ? 'x' : 'check', 20)}</span><span class="etext"><span class="etitle">Kopia automatyczna: Dokumenty/${N.AUTO_DIR}</span><span class="esub wrap">${sub}</span></span></button>`;
}

// ---------- POWIADOMIENIA (tylko aplikacja) ----------
function notifyCard() {
  const cfg = N.notifySettings();
  const hours = [];
  for (let h = 6; h <= 22; h++) hours.push(`<option value="${h}" ${cfg.hour === h ? 'selected' : ''}>${h}:00</option>`);
  const sw = (id, on, label, hint) => `<button type="button" class="switch" role="switch" aria-checked="${!!on}" id="${id}"><span class="st"><span class="sl">${label}</span>${hint ? `<span class="sh">${hint}</span>` : ''}</span><span class="track"></span></button>`;
  const BEF = { 30: '30 dni przed', 7: 'Tydzień przed', 1: 'Dzień przed', 0: 'W dniu terminu' };
  const sub = (label) => `<div class="nsub">${label}</div>`;
  return `<section class="card" style="padding:12px 18px">
    <div class="card-head"><h2>Przypomnienia</h2></div>
    <div class="switches flat">${sw('n-on', cfg.on, 'Włącz przypomnienia', 'Najwyżej jedno powiadomienie dziennie')}</div>
    ${cfg.on ? `
    <label class="field" style="margin:6px 0 4px">Godzina przypomnienia<select id="n-hour">${hours.join('')}</select></label>
    ${sub('Kiedy przypomnieć o terminie')}
    <div class="choice small">${N.BEFORE.map((d) => `<button type="button" class="${cfg.before.includes(d) ? 'on' : ''}" data-before="${d}" aria-pressed="${cfg.before.includes(d)}">${BEF[d]}</button>`).join('')}</div>
    <div class="switches flat">${sw('n-late', cfg.late, 'Po terminie', 'Co tydzień, jeśli termin nadal jest przekroczony')}</div>
    ${sub('Przypomnij o przebiegu, gdy nie był wpisany przez')}
    <div class="choice small">${[[14, '14 dni'], [30, '30 dni'], [0, 'Wyłączone']].map(([d, l]) => `<button type="button" class="${cfg.kmDays === d ? 'on' : ''}" data-kmdays="${d}">${l}</button>`).join('')}</div>
    <div class="switches flat">
      ${sw('n-backup', cfg.backup, 'Kopia zapasowa', 'Co 30 dni, jeśli nie zrobisz kopii ręcznie')}
      ${sw('n-sum', cfg.summary, 'Podsumowanie miesiąca', 'Pierwszego dnia miesiąca: koszty z poprzedniego miesiąca')}
    </div>
    <p class="hint" style="padding:4px 0 0">Przypomnienia możesz wyłączyć w ustawieniach pojazdu. Telefon może je wysłać z opóźnieniem.</p>
    <div class="esub" id="n-status" style="padding:6px 0;white-space:normal"></div>
    <button class="lrow" id="n-test"><span class="ic-l">${icon('bell', 20)}</span><span class="etext"><span class="etitle">Wyślij powiadomienie testowe</span></span></button>` : ''}
  </section>`;
}

function bindNotifyCard() {
  const cfg = N.notifySettings();
  const q = (x) => $view.querySelector(x);
  const keep = () => { const y = window.scrollY; S.save(); render(); window.scrollTo(0, y); };
  q('#n-on').addEventListener('click', async () => {
    cfg.on = !cfg.on;
    if (cfg.on && (await N.permissionState()) !== 'granted') await N.askPermission();
    keep();
  });
  const hour = q('#n-hour');
  if (hour) hour.addEventListener('change', () => { cfg.hour = Number(hour.value); S.save(); });
  $view.querySelectorAll('[data-before]').forEach((b) => b.addEventListener('click', () => {
    const d = Number(b.dataset.before);
    cfg.before = cfg.before.includes(d) ? cfg.before.filter((x) => x !== d) : [...cfg.before, d].sort((a, c) => c - a);
    keep();
  }));
  $view.querySelectorAll('[data-kmdays]').forEach((b) => b.addEventListener('click', () => { cfg.kmDays = Number(b.dataset.kmdays); keep(); }));
  [['#n-late', 'late'], ['#n-backup', 'backup'], ['#n-sum', 'summary']].forEach(([id, k]) => {
    const el = q(id);
    if (el) el.addEventListener('click', () => { cfg[k] = !cfg[k]; keep(); });
  });
  const test = q('#n-test');
  if (test) test.addEventListener('click', async () => {
    if ((await N.permissionState()) !== 'granted' && (await N.askPermission()) !== 'granted') { render(); return; }
    await N.testNotification();
    toast('Wysłano powiadomienie testowe');
  });
  const st = q('#n-status');
  if (st) N.permissionState().then((p) => {
    if (p === 'granted') {
      const next = N.buildPlan()[0];
      st.textContent = next ? `Najbliższe: ${dateLong(isoDate(next.at))} – ${next.labels[0]}${next.labels.length > 1 ? ` i ${next.labels.length - 1} więcej` : ''}` : 'Brak zaplanowanych przypomnień';
    } else {
      st.innerHTML = '<b style="color:var(--late-text)">Powiadomienia są wyłączone w telefonie.</b> Włącz je w ustawieniach: Aplikacje → Garaż → Powiadomienia.';
    }
  });
}

// ---------- POJAZD ----------
function resizeImage(fileObj, max = 256) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        let url = c.toDataURL('image/webp', 0.85);
        if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
        resolve(url);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(fileObj);
  });
}

function viewPojazd(r) {
  const isNew = r.a === 'nowy';
  const src = isNew ? { id: S.uid(), marka: '', model: '', rok: '', silnik: '', paliwo: 'benzyna', startKm: null, startData: today(), lpgOdKm: null, obrazek: null, terminy: S.defaultTerminy() } : S.vehicle(r.a);
  if (!src) return back();
  const v = { ...src, terminy: src.terminy.slice() };
  $view.classList.add('form');
  const draw = () => {
    $view.innerHTML = `
      <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
        <h1 class="title">${isNew ? 'Nowy pojazd' : 'Edytuj pojazd'}</h1></div>
      <div class="form-body">
        <div class="imgrow">
          <button class="imgpick" id="p-img">${avatar(v, 'lg')}<span class="t">${v.obrazek ? 'Zmień obrazek' : 'Wybierz obrazek'}</span></button>
          ${v.obrazek ? `<button class="imgpick" id="p-imgdel"><span class="avatar lg" style="background:transparent">${icon('x', 28)}</span><span class="t">Usuń obrazek</span></button>` : ''}
        </div>
        <input type="file" id="p-file" accept="image/*" hidden>
        <div class="grid2">
          <label class="field">Marka<input id="p-marka" type="text" value="${esc(v.marka)}" placeholder="np. Honda" autocomplete="off"></label>
          <label class="field">Model<input id="p-model" type="text" value="${esc(v.model)}" placeholder="np. CR-V" autocomplete="off"></label>
        </div>
        <div class="grid2">
          <label class="field">Rok produkcji<input id="p-rok" type="text" inputmode="numeric" value="${esc(v.rok)}" placeholder="np. 2005"></label>
          <label class="field">Silnik<input id="p-silnik" type="text" value="${esc(v.silnik)}" placeholder="np. 2.0 i-VTEC" autocomplete="off"></label>
        </div>
        <label class="field">${isNew ? 'Obecny przebieg (km)' : 'Przebieg początkowy (km)'}<input id="p-km" type="text" inputmode="numeric" value="${v.startKm ?? ''}"></label>
        <div class="field">Paliwo
          <div class="choice">${Object.entries(S.FUELS).map(([k, l]) => `<button type="button" class="${v.paliwo === k ? 'on' : ''}" data-fuel="${k}">${l}</button>`).join('')}</div>
        </div>
        ${hasLpg(v) ? `<label class="field">Przebieg przy montażu LPG (km)<input id="p-lpg" type="text" inputmode="numeric" value="${v.lpgOdKm ?? ''}"></label>` : ''}
        <h2 style="font-size:16px;font-weight:650;margin:10px 0 -4px">Zakup <span class="esub" style="font-weight:400">· opcjonalnie</span></h2>
        <div class="grid2">
          <label class="field">Data zakupu<input id="p-zdata" type="date" value="${v.zakupData || ''}"></label>
          <label class="field">Cena (zł)<input id="p-zkwota" type="text" inputmode="decimal" value="${v.zakupKwota != null ? inputNum(v.zakupKwota) : ''}"></label>
        </div>
        <label class="field">Przebieg przy zakupie (km)<input id="p-zkm" type="text" inputmode="numeric" value="${v.zakupKm ?? ''}"></label>
        <div class="switches" style="margin-top:6px"><button type="button" class="switch" role="switch" aria-checked="${!v.bezDok}" id="p-dok"><span class="st"><span class="sl">Przegląd i OC</span><span class="sh">Wyłącz, jeśli nie chcesz śledzić tych terminów.</span></span><span class="track"></span></button>
          ${N.isNative() ? `<button type="button" class="switch" role="switch" aria-checked="${v.notify !== false}" id="p-not"><span class="st"><span class="sl">Przypomnienia</span><span class="sh">Terminy, przebieg i podsumowanie kosztów tego pojazdu. Wyłącz np. poza sezonem.</span></span><span class="track"></span></button>` : ''}</div>
      </div>
      <div class="actions"><div class="actions-in">
        ${isNew ? '' : `<button class="btn danger" id="p-del" aria-label="Usuń pojazd">${icon('trash', 22)}</button>`}
        <button class="btn" id="p-save">Zapisz</button>
      </div></div>`;
    const q = (s) => $view.querySelector(s);
    const keep = () => {
      v.marka = q('#p-marka').value.trim();
      v.model = q('#p-model').value.trim();
      v.rok = q('#p-rok').value.trim();
      v.silnik = q('#p-silnik').value.trim();
      v.startKm = num(q('#p-km').value) != null ? Math.round(num(q('#p-km').value)) : null;
      if (q('#p-lpg')) v.lpgOdKm = num(q('#p-lpg').value) != null ? Math.round(num(q('#p-lpg').value)) : null;
      v.zakupData = q('#p-zdata').value || null;
      v.zakupKwota = num(q('#p-zkwota').value);
      v.zakupKm = num(q('#p-zkm').value) != null ? Math.round(num(q('#p-zkm').value)) : null;
    };
    $view.querySelectorAll('[data-fuel]').forEach((b) => b.addEventListener('click', () => { keep(); v.paliwo = b.dataset.fuel; draw(); }));
    q('#p-img').addEventListener('click', () => q('#p-file').click());
    q('#p-file').addEventListener('change', async () => {
      const f = q('#p-file').files[0];
      if (!f) return;
      keep();
      try { v.obrazek = await resizeImage(f); draw(); } catch { toast('Nie udało się wczytać obrazka'); }
    });
    if (q('#p-imgdel')) q('#p-imgdel').addEventListener('click', () => { keep(); v.obrazek = null; draw(); });
    q('#p-dok').addEventListener('click', () => { keep(); v.bezDok = !v.bezDok; draw(); });
    if (q('#p-not')) q('#p-not').addEventListener('click', () => { keep(); v.notify = v.notify === false; draw(); });
    q('#p-save').addEventListener('click', () => {
      keep();
      if (!v.marka && !v.model) { toast('Wpisz markę albo model'); return; }
      S.upsertVehicle(v);
      kalk.vehId = null;
      toast('Zapisano');
      back();
    });
    if (q('#p-del')) q('#p-del').addEventListener('click', async () => {
      const ok = await ask({ title: 'Usunąć pojazd?', text: `${vName(src)} oraz wszystkie jego wpisy, odczyty i terminy zostaną usunięte. Tego nie da się cofnąć.`, ok: 'Usuń', danger: true });
      if (ok) { S.deleteVehicle(v.id); toast('Usunięto'); back(); }
    });
  };
  draw();
}

// ---------- PODGLĄD WPISU ----------
function viewPodglad(r) {
  const e = S.entry(r.a);
  if (!e) return back();
  const v = S.vehicle(e.vehicleId);
  if (!v) return back();
  const typName = { tank: 'Tankowanie', serwis: 'Serwis', wydatek: 'Wydatek' }[e.typ];
  const ic = e.typ === 'tank' ? 'fuel' : e.typ === 'serwis' ? 'wrench' : 'wallet';
  const row = (l, val) => `<div class="drow"><span class="dl">${l}</span><span class="dv">${val}</span></div>`;
  const sub = [dateLong(e.data), e.km != null ? km(e.km) : ''].filter(Boolean).join(' · ');

  let details = '';
  if (e.typ === 'tank') {
    details = `<section class="card dcard">
      ${hasLpg(v) || e.paliwo === 'lpg' ? row('Paliwo', FUEL_LABEL[e.paliwo] || 'Benzyna') : ''}
      ${row('Litry', `${fmt(num(e.litry), 2)} l`)}
      ${row('Cena za litr', num(e.cena) != null ? zl(num(e.cena), 2) : '—')}
      ${row('Do pełna', e.pelna ? 'tak' : 'nie')}
      ${e.pominiete ? row('Pominięte tankowanie', 'tak') : ''}
    </section>`;
  } else {
    const poz = servicePositions(e).filter((p) => (p.nazwa || '').trim() || num(p.cena));
    const rob = e.typ === 'serwis' && !e.sam ? num(e.robocizna) : null;
    details = `<section class="card dcard">
      <div class="card-head" style="padding-top:2px"><h2>${e.typ === 'serwis' ? 'Co zrobiono' : 'Na co'}</h2></div>
      ${poz.map((p) => `<div class="drow"><span class="dl strong">${esc(p.nazwa || '—')}${p.ilosc && p.cenaJ ? `<small>${fmt(p.ilosc, p.ilosc % 1 ? 1 : 0)} × ${zl(p.cenaJ, p.cenaJ % 1 ? 2 : 0)}</small>` : ''}</span><span class="dv">${num(p.cena) ? zlx(num(p.cena)) : '<span class="esub">—</span>'}</span></div>`).join('')}
      ${rob ? row('Robocizna', zlx(rob)) : ''}
      ${num(e.kwota) ? row('Kwota za całość', `<b>${zlx(num(e.kwota))}</b>`) : ''}
    </section>`;
  }
  const where = e.typ === 'serwis' ? (e.sam ? 'Zrobione samemu' : (e.warsztat ? `Warsztat: ${esc(e.warsztat)}` : '')) : e.typ === 'wydatek' && e.gdzie ? `Gdzie: ${esc(e.gdzie)}` : '';
  const ids = Array.isArray(e.terminIds) ? e.terminIds : (e.terminId ? [e.terminId] : []);
  const terms = ids.map((id) => v.terminy.find((t) => t.id === id)).filter(Boolean).map((t) => t.nazwa);

  $view.classList.add('form');
  $view.innerHTML = `
    <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
      <h1 class="title">${typName}</h1><span class="meta">${esc(vShort(v))}</span></div>
    <div class="stack">
      <section class="card">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="eico" style="width:44px;height:44px">${icon(ic, 22)}</span>
          <div style="min-width:0"><div class="dtotal">${zlx(entryTotal(e))}</div><div class="meta">${esc(sub)}</div></div>
        </div>
        ${where ? `<div class="dwhere">${where}</div>` : ''}
      </section>
      ${details}
      ${terms.length || e.notatka ? `<section class="card dcard">
        ${terms.length ? row('Powiązane terminy', esc(terms.join(', '))) : ''}
        ${e.notatka ? `<div class="dnote"><span class="dl">Notatka</span>${esc(e.notatka)}</div>` : ''}
      </section>` : ''}
    </div>
    <div class="actions"><div class="actions-in">
      <button class="btn danger" id="d-del" aria-label="Usuń wpis">${icon('trash', 22)}</button>
      <button class="btn light" data-go="/wpis/kopia/${e.id}">Powiel</button>
      <button class="btn" data-go="/wpis/${e.id}/edytuj">Edytuj</button>
    </div></div>`;
  $view.querySelector('#d-del').addEventListener('click', async () => {
    if (await ask({ title: 'Usunąć wpis?', text: 'Tego nie da się cofnąć.', ok: 'Usuń', danger: true })) { S.deleteEntry(e.id); toast('Usunięto'); back(); }
  });
}

// ---------- WPIS ----------
function textHistory(typ) {
  const seen = new Map();
  for (const e of sortEntriesDesc(S.db().entries)) {
    if (e.typ !== typ) continue;
    const names = servicePositions(e).map((p) => p.nazwa);
    for (const n of names) {
      const t = (n || '').trim();
      if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    }
  }
  return [...seen.values()];
}

// Podpowiedzi: ostatnio używane (krótkie) + stałe, bez tych, które już są na liście
function suggestions(typ, exclude = []) {
  const def = typ === 'serwis' ? ['Wymiana oleju', 'Filtr oleju', 'Filtr powietrza', 'Opony', 'Hamulce', 'Przegląd'] : ['OC', 'Myjnia', 'Parking', 'Akcesoria', 'Autostrada'];
  const ex = new Set(exclude.map((x) => (x || '').trim().toLowerCase()).filter(Boolean));
  const out = [];
  const add = (x) => { const k = x.toLowerCase(); if (!ex.has(k) && !out.some((y) => y.toLowerCase() === k)) out.push(x); };
  textHistory(typ).filter((x) => x.length <= 32).slice(0, 4).forEach(add);
  for (const d of def) if (out.length < 6) add(d);
  return out.slice(0, 6);
}

function workshops() {
  return [...new Set(sortEntriesDesc(S.db().entries).filter((e) => e.warsztat).map((e) => e.warsztat))].slice(0, 4);
}

function places() {
  return [...new Set(sortEntriesDesc(S.db().entries).filter((e) => e.gdzie).map((e) => e.gdzie))].slice(0, 4);
}

// cena pozycji do pola: z mnożeniem, jeśli było
function priceInput(p) {
  if (p.ilosc && p.cenaJ) return `${inputNum(p.ilosc)}x${inputNum(p.cenaJ)}`;
  return typeof p.cena === 'number' && p.cena ? inputNum(p.cena) : (p.cena || '');
}

function priceHint(v) {
  const r = priceExpr(v);
  return r && r.qty ? `${fmt(r.qty, r.qty % 1 ? 1 : 0)} × ${zl(r.unit, r.unit % 1 ? 2 : 0)} = ${zl(r.value, r.value % 1 ? 2 : 0)}` : '';
}

// Dopasowanie terminu do opisu z uwzględnieniem odmiany: „Płyn hamulcowy” ↔ „wymiana płynu hamulcowego”
// Słowa w nazwie terminu, które nic nie mówią („Zmiana opon” ma pasować do „Opony zimowe”)
const TERM_STOP = ['wymiana', 'zmiana', 'kontrola', 'sprawdzenie', 'serwis', 'przegląd'];

function termMatch(name, texts) {
  const words = (x) => (x || '').toLowerCase().split(/[^a-ząćęłńóśźż0-9]+/).filter(Boolean);
  const ts = texts.map(words).filter((w) => w.length);
  let tw = words(name);
  const core = tw.filter((x) => !TERM_STOP.includes(x));
  if (core.length) tw = core;
  if (!tw.length) return false;
  return ts.some((w) => tw.every((x) => (x.length < 4
    ? w.includes(x)
    : w.some((y) => y.startsWith(x.slice(0, Math.max(4, x.length - 2)))))));
}

function matchTermins(v, texts) {
  return visibleTerminy(v).filter((t) => termMatch(t.nazwa, texts)).map((t) => t.id);
}

function viewWpis(r) {
  const isCopy = r.a === 'kopia';
  const isNew = r.a === 'nowy' || isCopy;
  let e;
  if (r.a === 'nowy') {
    const v0 = S.currentVehicle();
    if (!v0) return noVehicle('Nowy wpis');
    e = { id: S.uid(), vehicleId: v0.id, typ: r.b && ['tank', 'serwis', 'wydatek'].includes(r.b) ? r.b : 'tank', data: today(), km: null,
      paliwo: primaryFuel(v0), litry: '', cena: '', kwota: '', pelna: true, pominiete: false,
      co: '', pozycje: [{ nazwa: '', cena: '' }], sam: false, warsztat: '', robocizna: '', kwotaS: '', gdzie: '', terminIds: [], notatka: '' };
    const p = lastPrice(S.entries(v0.id), e.paliwo);
    if (p != null) e.cena = inputNum(p);
  } else {
    const src = S.entry(isCopy ? r.b : r.a);
    if (!src) return back();
    e = JSON.parse(JSON.stringify(src));
    ['litry', 'cena', 'kwota', 'robocizna'].forEach((k) => { if (typeof e[k] === 'number') e[k] = inputNum(e[k]); });
    e.pozycje = servicePositions(src).map((p) => ({ nazwa: p.nazwa || '', cena: priceInput(p) }));
    if (!e.pozycje.length) e.pozycje = [{ nazwa: '', cena: '' }];
    e.kwotaS = e.typ !== 'tank' && num(src.kwota) ? inputNum(num(src.kwota)) : '';
    e.gdzie = src.gdzie || '';
    e.terminIds = Array.isArray(src.terminIds) ? src.terminIds.slice() : (src.terminId ? [src.terminId] : []);
    if (e.typ !== 'tank') { e.co = ''; e.kwota = ''; }
    if (isCopy) { e.id = S.uid(); e.data = today(); e.km = null; e.terminIds = []; e.pominiete = false; }
  }
  let terminTouched = !isNew;
  let lastMoney = r.a === 'nowy' ? 'cena' : 'kwota';
  $view.classList.add('form');

  const texts = () => e.pozycje.map((p) => p.nazwa);
  const terminHint = () => `Zaznacz, aby zaktualizować termin na podstawie tego wpisu (${[dateLong(e.data), e.km != null ? km(e.km) : ''].filter(Boolean).join(', ')}).`;
  const updTerminHint = () => { const h = q('#w-thint'); if (h) h.textContent = terminHint(); };
  const TYPES = ['tank', 'serwis', 'wydatek'];
  const setTyp = (t) => { if (!t) return; e.typ = t; autoTermins(S.vehicle(e.vehicleId)); draw(); };
  const autoTermins = (v) => { if (!terminTouched) e.terminIds = matchTermins(v, texts()); };
  if (isCopy && e.typ !== 'tank') autoTermins(S.vehicle(e.vehicleId));

  const draw = () => {
    const v = S.vehicle(e.vehicleId);
    const list = S.entries(v.id).filter((x) => x.id !== e.id);
    const odo = odometer(v, list, readsOf(v));
    const tab = (t, l) => `<button class="${e.typ === t ? 'on' : ''}" data-typ="${t}">${l}</button>`;
    const kmField = (opt) => `<label class="field">Przebieg (km)<input id="w-km" type="text" inputmode="numeric" value="${e.km ?? ''}" placeholder="${opt ? 'opcjonalnie' : `ostatnio ${fmt(odo)}`}"></label>`;
    const dateField = `<label class="field">Data<input id="w-data" type="date" value="${e.data}"></label>`;
    const chips = (items, attr) => items.length ? `<div class="chips">${items.map((s) => `<button type="button" class="chip" ${attr}="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '';
    const terminChoice = () => visibleTerminy(v).length ? `<div class="field">Powiązane terminy
        <span class="fhint" id="w-thint">${esc(terminHint())}</span>
        <div class="choice">${visibleTerminy(v).map((t) => `<button type="button" class="${e.terminIds.includes(t.id) ? 'on' : ''}" data-tid="${t.id}" aria-pressed="${e.terminIds.includes(t.id)}">${esc(t.nazwa)}</button>`).join('')}</div></div>` : '';
    const note = `<label class="field">Notatka<input id="w-note" type="text" value="${esc(e.notatka || '')}" placeholder="opcjonalnie"></label>`;
    const sw = (id, on, label, hint) => `<button type="button" class="switch" role="switch" aria-checked="${!!on}" id="${id}"><span class="st"><span class="sl">${label}</span>${hint ? `<span class="sh">${hint}</span>` : ''}</span><span class="track"></span></button>`;

    let body = '';
    if (e.typ === 'tank') {
      const fuels = hasLpg(v) ? [baseFuel(v), 'lpg'] : [];
      body = `
        ${fuels.length ? `<div class="field">Paliwo<div class="choice two">${fuels.map((f) => `<button type="button" class="${e.paliwo === f ? 'on' : ''}" data-paliwo="${f}">${FUEL_LABEL[f]}</button>`).join('')}</div></div>` : ''}
        <div class="grid2">${dateField}${kmField(false)}</div>
        <div class="grid2">
          <label class="field">Litry<input id="w-litry" type="text" inputmode="decimal" value="${esc(e.litry)}"></label>
          <label class="field">Cena za litr (zł)<input id="w-cena" type="text" inputmode="decimal" value="${esc(e.cena)}"></label>
        </div>
        <label class="field">Kwota (zł)<input id="w-kwota" type="text" inputmode="decimal" value="${esc(e.kwota)}"></label>
        <div class="switches">
          ${sw('w-pelna', e.pelna, 'Do pełna', 'Wyłącz, jeśli nie tankujesz do pełna.')}
          ${sw('w-pom', e.pominiete, 'Pominięte tankowanie', 'Włącz, jeśli od ostatniego wpisu było niezapisane tankowanie.')}
        </div>
        ${note}`;
    } else {
      const isS = e.typ === 'serwis';
      body = `
        <div class="parts"><div class="ph">${isS ? 'Co zrobiono' : 'Na co'}</div>
          ${e.pozycje.map((p, i) => `<div class="prow">
              <textarea data-pn="${i}" rows="1" placeholder="${isS ? 'np. wymiana oleju' : 'np. myjnia'}" aria-label="Nazwa pozycji">${esc(p.nazwa)}</textarea>
              <input data-pc="${i}" type="text" inputmode="text" value="${esc(p.cena)}" placeholder="zł" aria-label="Cena pozycji">
              <button type="button" class="iconbtn" data-prm="${i}" aria-label="Usuń pozycję">${icon('x', 18)}</button>
              <div class="pcalc" data-ph="${i}">${esc(priceHint(p.cena))}</div>
            </div>`).join('')}
          <button type="button" class="addpart" id="w-addpart">${icon('plus', 18)}Dodaj pozycję</button>
        </div>
        ${chips(suggestions(e.typ, e.pozycje.map((p) => p.nazwa)), 'data-sug')}
        <div class="grid2">${dateField}${kmField(!isS)}</div>
        ${isS ? `<div class="switches">${sw('w-sam', e.sam, 'Zrobione samemu')}</div>
        ${e.sam ? '' : `<div class="grid2" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)">
          <label class="field">Warsztat<input id="w-warsztat" type="text" value="${esc(e.warsztat)}" autocomplete="off"></label>
          <label class="field">Robocizna<input id="w-rob" type="text" inputmode="decimal" value="${esc(e.robocizna)}" placeholder="zł"></label>
        </div>
        ${chips(workshops(), 'data-ws')}`}` : `<label class="field">Gdzie<input id="w-gdzie" type="text" value="${esc(e.gdzie)}" placeholder="opcjonalnie, np. ubezpieczyciel, sklep" autocomplete="off"></label>
        ${chips(places(), 'data-gd')}`}
        <label class="field">Kwota za całość (zł)<input id="w-razem" type="text" inputmode="decimal" value="${esc(e.kwotaS)}" placeholder="opcjonalnie"></label>
        <div class="sumbox"><span>Razem</span><span class="v" id="w-sum"></span></div>
        <p class="hint" style="margin:-6px 0 0">Ceny pozycji są opcjonalne. Możesz wpisać np. 2x85. Znasz tylko sumę? Wpisz ją w „Kwota za całość”.</p>
        ${terminChoice()}
        ${note}`;
    }

    $view.innerHTML = `
      <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
        <h1 class="title">${isCopy ? 'Kopia wpisu' : isNew ? 'Nowy wpis' : 'Edytuj wpis'}</h1>
        ${isNew && S.vehicles().length > 1 ? `<button class="vpick small" data-vswitch>${esc(vShort(v))}${icon('chevronDown', 18)}</button>` : `<span class="meta">${esc(vShort(v))}</span>`}</div>
      ${isNew ? `<div class="seg">${tab('tank', 'Tankowanie')}${tab('serwis', 'Serwis')}${tab('wydatek', 'Wydatek')}</div>` : ''}
      <div class="form-body" data-slide>${body}</div>
      <div class="actions"><div class="actions-in">
        ${isNew ? '' : `<button class="btn danger" id="w-del" aria-label="Usuń wpis">${icon('trash', 22)}</button>`}
        <button class="btn" id="w-save">Zapisz</button>
      </div></div>`;
    bind(v);
  };

  const q = (s) => $view.querySelector(s);
  const svc = () => ({ typ: e.typ, pozycje: e.pozycje, sam: e.sam, robocizna: e.robocizna, kwota: e.kwotaS });
  const updSum = () => {
    const el = q('#w-sum');
    if (el) el.textContent = zl(entryTotal(svc()), 2);
  };
  const syncTerminButtons = () => {
    $view.querySelectorAll('[data-tid]').forEach((b) => {
      const on = e.terminIds.includes(b.dataset.tid);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  };

  const bind = (v) => {
    $view.querySelectorAll('[data-typ]').forEach((b) => b.addEventListener('click', () => setTyp(b.dataset.typ)));
    swipe = isNew ? { next: () => setTyp(stepIn(TYPES, e.typ, 1)), prev: () => setTyp(stepIn(TYPES, e.typ, -1)) } : null;
    bindSwitch((id) => {
      e.vehicleId = id;
      const nv = S.vehicle(e.vehicleId);
      e.paliwo = primaryFuel(nv);
      const p = lastPrice(S.entries(nv.id), e.paliwo);
      if (p != null && e.typ === 'tank') { e.cena = inputNum(p); recalcKwota(); }
      terminTouched = false;
      autoTermins(nv);
      draw();
    });
    $view.querySelectorAll('[data-paliwo]').forEach((b) => b.addEventListener('click', () => {
      e.paliwo = b.dataset.paliwo;
      const p = lastPrice(S.entries(v.id), e.paliwo);
      if (p != null) { e.cena = inputNum(p); recalcKwota(); }
      draw();
    }));
    const on = (id, fn, ev = 'input') => { const el = q(id); if (el) el.addEventListener(ev, fn); };
    on('#w-data', (x) => { e.data = x.target.value || today(); updTerminHint(); });
    on('#w-km', (x) => { const n = num(x.target.value); e.km = n == null ? null : Math.round(n); updTerminHint(); });
    on('#w-note', (x) => { e.notatka = x.target.value; });
    on('#w-litry', (x) => { e.litry = x.target.value; if (lastMoney === 'kwota') recalcCena(); else recalcKwota(); });
    on('#w-cena', (x) => { e.cena = x.target.value; lastMoney = 'cena'; recalcKwota(); });
    on('#w-kwota', (x) => { e.kwota = x.target.value; if (e.typ === 'tank') { lastMoney = 'kwota'; recalcCena(); } });
    on('#w-pelna', () => { e.pelna = !e.pelna; q('#w-pelna').setAttribute('aria-checked', e.pelna); }, 'click');
    on('#w-pom', () => { e.pominiete = !e.pominiete; q('#w-pom').setAttribute('aria-checked', e.pominiete); }, 'click');
    $view.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => {
      const empty = e.pozycje.findIndex((p) => !p.nazwa.trim());
      if (empty >= 0) e.pozycje[empty].nazwa = b.dataset.sug;
      else e.pozycje.push({ nazwa: b.dataset.sug, cena: '' });
      autoTermins(v);
      draw();
    }));
    $view.querySelectorAll('[data-ws]').forEach((b) => b.addEventListener('click', () => { e.warsztat = b.dataset.ws; q('#w-warsztat').value = e.warsztat; }));
    $view.querySelectorAll('[data-gd]').forEach((b) => b.addEventListener('click', () => { e.gdzie = b.dataset.gd; q('#w-gdzie').value = e.gdzie; }));
    on('#w-gdzie', (x) => { e.gdzie = x.target.value; });
    $view.querySelectorAll('[data-tid]').forEach((b) => b.addEventListener('click', () => {
      terminTouched = true;
      const id = b.dataset.tid;
      e.terminIds = e.terminIds.includes(id) ? e.terminIds.filter((x) => x !== id) : [...e.terminIds, id];
      syncTerminButtons();
    }));
    on('#w-sam', () => { e.sam = !e.sam; draw(); }, 'click');
    on('#w-warsztat', (x) => { e.warsztat = x.target.value; });
    on('#w-rob', (x) => { e.robocizna = x.target.value; updSum(); });
    on('#w-razem', (x) => { e.kwotaS = x.target.value; updSum(); });
    const grow = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
    $view.querySelectorAll('[data-pn]').forEach((el) => {
      grow(el);
      el.addEventListener('input', () => {
        el.value = el.value.replace(/\n/g, ' ');
        grow(el);
        e.pozycje[+el.dataset.pn].nazwa = el.value; autoTermins(v); syncTerminButtons();
      });
    });
    $view.querySelectorAll('[data-pc]').forEach((el) => el.addEventListener('input', () => {
      e.pozycje[+el.dataset.pc].cena = el.value;
      const h = q(`[data-ph="${el.dataset.pc}"]`); if (h) h.textContent = priceHint(el.value);
      updSum();
    }));
    $view.querySelectorAll('[data-prm]').forEach((b) => b.addEventListener('click', () => {
      e.pozycje.splice(+b.dataset.prm, 1);
      if (!e.pozycje.length) e.pozycje.push({ nazwa: '', cena: '' });
      autoTermins(v);
      draw();
    }));
    on('#w-addpart', () => {
      e.pozycje.push({ nazwa: '', cena: '' });
      draw();
      const ins = $view.querySelectorAll('[data-pn]');
      ins[ins.length - 1].focus();
    }, 'click');
    on('#w-save', saveEntry, 'click');
    on('#w-del', async () => {
      if (await ask({ title: 'Usunąć wpis?', text: 'Tego nie da się cofnąć.', ok: 'Usuń', danger: true })) { S.deleteEntry(e.id); toast('Usunięto'); back(); }
    }, 'click');
    updSum();
  };

  function recalcKwota() {
    const l = num(e.litry), c = num(e.cena);
    if (l && c) { e.kwota = inputNum(Math.round(l * c * 100) / 100, 2); const k = q('#w-kwota'); if (k) k.value = e.kwota; }
  }
  function recalcCena() {
    const l = num(e.litry), k = num(e.kwota);
    if (l && k) { e.cena = inputNum(Math.round(k / l * 100) / 100, 2); const c = q('#w-cena'); if (c) c.value = e.cena; }
  }

  async function saveEntry() {
    const v = S.vehicle(e.vehicleId);
    const out = { id: e.id, vehicleId: e.vehicleId, typ: e.typ, data: e.data || today(), km: e.km, notatka: (e.notatka || '').trim() };
    if (e.typ === 'tank') {
      Object.assign(out, { paliwo: e.paliwo, litry: num(e.litry), cena: num(e.cena), kwota: num(e.kwota), pelna: !!e.pelna, pominiete: !!e.pominiete });
      if (!out.litry || !out.kwota) { toast('Wpisz liczbę litrów i kwotę'); return; }
      if (out.cena == null) out.cena = Math.round(out.kwota / out.litry * 100) / 100;
    } else {
      const ids = e.terminIds.filter((id) => v.terminy.some((t) => t.id === id));
      const poz = e.pozycje.map((p) => {
        const r = priceExpr(p.cena);
        const o = { nazwa: p.nazwa.trim(), cena: r ? r.value : null };
        if (r && r.qty) { o.ilosc = r.qty; o.cenaJ = r.unit; }
        return o;
      }).filter((p) => p.nazwa || p.cena);
      if (!poz.some((p) => p.nazwa)) { toast(e.typ === 'serwis' ? 'Wpisz, co zrobiono' : 'Wpisz, na co był wydatek'); return; }
      Object.assign(out, {
        pozycje: poz,
        co: poz.map((p) => p.nazwa).filter(Boolean).join(', '),
        kwota: num(e.kwotaS) || null,
        terminIds: ids
      });
      if (e.typ === 'serwis') {
        Object.assign(out, { sam: !!e.sam, warsztat: e.sam ? '' : (e.warsztat || '').trim(), robocizna: e.sam ? 0 : (num(e.robocizna) || 0) });
      } else {
        out.gdzie = (e.gdzie || '').trim();
        if (!entryTotal(out)) { toast('Wpisz kwotę'); return; }
      }
    }
    if (e.typ === 'tank' && out.km == null) {
      const ok = await ask({ title: 'Zapisać bez przebiegu?', text: 'Bez przebiegu nie obliczysz spalania ani kosztu na 100 km dla tego tankowania.', ok: 'Zapisz mimo to', cancel: 'Wpisz przebieg' });
      if (!ok) { const k = q('#w-km'); if (k) k.focus(); return; }
    }
    if (out.km != null) {
      const before = S.entries(v.id).filter((x) => x.id !== out.id && x.km != null && x.data && x.data <= out.data).reduce((m, x) => Math.max(m, x.km), -Infinity);
      if (out.km < before) {
        const ok = await ask({ title: 'Zapisać mniejszy przebieg?', text: `Nowy przebieg: ${km(out.km)}. Wcześniejszy: ${km(before)}.`, ok: 'Zapisz mimo to' });
        if (!ok) { const k = q('#w-km'); if (k) k.focus(); return; }
      }
    }
    S.upsertEntry(out);
    toast('Zapisano');
    back();
  }

  draw();
}

// ---------- start ----------
if (!history.state) history.replaceState({ d: 0 }, '', location.hash || '#/start');
render();

if (N.isNative()) {
  S.onSave(N.rescheduleSoon);
  N.setupApp({
    // systemowy przycisk wstecz: zamknij okienko → cofnij ekran → zamknij aplikację
    onBack: (exit) => {
      if (document.querySelector('.sheet-wrap')) { closeTop(); return; }
      if (history.state && history.state.d > 0) { history.back(); return; }
      if (parseRoute().name !== 'start') { history.replaceState({ d: 0 }, '', '#/start'); render(); return; }
      exit();
    },
    // po powrocie do aplikacji odśwież „za X dni” (ale nie przerywaj wypełniania formularza)
    onResume: () => {
      if (['start', 'historia', 'terminy', 'przebieg'].includes(parseRoute().name) && !document.querySelector('.sheet-wrap')) render();
      N.rescheduleSoon();
      background();
    }
  });
  // kopia do Dokumentów i sprawdzenie nowej wersji – po starcie, bez blokowania ekranu
  const background = () => setTimeout(async () => {
    const before = JSON.stringify([S.db().settings.autoBackup && S.db().settings.autoBackup.ok, N.updateInfo(VERSION)]);
    try { await N.autoBackup(); } catch (e) { console.error(e); }
    try { await N.checkUpdate(VERSION); } catch (e) { /* bez internetu – spróbujemy później */ }
    const after = JSON.stringify([S.db().settings.autoBackup && S.db().settings.autoBackup.ok, N.updateInfo(VERSION)]);
    if (before !== after && parseRoute().name === 'start' && !document.querySelector('.sheet-wrap')) render();
  }, 2500);
  background();
  N.onNotificationTap((x) => {
    if (x.vehicleId && S.vehicle(x.vehicleId)) S.setCurrentVehicle(x.vehicleId);
    if (x.route) go(x.route);
    if (x.open === 'km' && S.currentVehicle()) setTimeout(() => openKmSheet(S.currentVehicle()), 300);
  });
  const st0 = S.db().settings;
  if (!st0.firstUse) st0.firstUse = today();
  const first = !st0.notify;
  N.notifySettings();
  if (first) {
    S.save();
    N.askPermission().then(() => N.rescheduleSoon());
  } else {
    N.rescheduleSoon();
  }
}
