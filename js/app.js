import * as S from './store.js';
import * as N from './native.js';
import { icon } from './icons.js';
import { esc, num, priceExpr, fmt, zl, km, inputNum, today, dateShort, dateLong, MONTHS, cap , isoDate } from './util.js';
import { entryTotal, servicePositions, odometer, kmPoints, ownership, costsSince, sumType, lastDate, expensesPerMonth, monthlyKm, chartPoints, avgPerMonth, hasLpg, baseFuel, primaryFuel, FUEL_LABEL, consumption, fuelCostPer100, lastPrice, sumPeriod, terminInfo } from './calc.js';

const VERSION = '1.8.0';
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

function render() {
  const r = parseRoute();
  window.scrollTo(0, 0);
  closeSheet();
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
  return `<div class="avatar ${cls}">${v && v.obrazek ? `<img src="${v.obrazek}" alt="">` : icon('car', cls ? 34 : 24)}</div>`;
}

function readsOf(v) { return S.readings(v.id); }
function odoOf(v, list = S.entries(v.id)) { return odometer(v, list, readsOf(v)); }
function ptsOf(v) { return kmPoints(v, S.entries(v.id), readsOf(v)); }

// Nagłówek podstron: nazwa pojazdu jako przycisk zmiany pojazdu
function vehicleHead(v) {
  const meta = [v.rok, v.silnik, km(odoOf(v))].filter(Boolean).join(' · ');
  return `<div class="head">
    ${avatar(v)}
    <div class="head-text">
      <button class="vswitch" data-vswitch aria-label="Zmień pojazd"><span class="title">${esc(vName(v))}</span>${S.vehicles().length > 1 ? icon('chevronDown', 20) : ''}</button>
      <div class="meta">${esc(meta)}</div>
    </div>
  </div>`;
}

// Duży kafel pojazdu na Starcie
function appBar() {
  const d = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return `<header class="appbar">
    <div class="appbar-text"><h1>Garaż</h1><p>${esc(cap(d))}</p></div>
    <a class="iconbtn" href="#/ustawienia" data-tab="/ustawienia" aria-label="Ustawienia aplikacji">${icon('settings', 24)}</a>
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
      <div class="hero-logo">${v.obrazek ? `<img src="${v.obrazek}" alt="">` : icon('car', 32)}</div>
      <div class="head-text">
        <button class="vswitch" data-vswitch aria-label="Zmień pojazd"><span class="hero-name">${esc(vName(v))}</span>${S.vehicles().length > 1 ? icon('chevronDown', 22) : ''}</button>
        <div class="meta">${esc(meta)}</div>
      </div>
    </div>
    <div class="hero-main">
      <button class="hero-km" data-go="/przebieg">
        <span class="hero-label">Przebieg</span>
        <span class="hero-val">${fmt(odoOf(v))}<small> km</small></span>
        <span class="hero-sub">${last ? `stan z ${dateLong(last)}` : ''}</span>
      </button>
      ${spark}
    </div>
    <div class="hero-actions">
      <button class="btn soft small" id="upd-km">${icon('gauge', 20)}Aktualizuj przebieg</button>
      ${spark ? '' : `<button class="btn light small sq" data-go="/przebieg" aria-label="Historia przebiegu">${icon('chartLine', 22)}</button>`}
    </div>
  </section>`;
}

// --- arkusz wysuwany od dołu ---
function closeSheet() {
  document.querySelectorAll('.sheet-wrap').forEach((w) => w.remove());
}

function openSheet(html, bind) {
  closeSheet();
  const w = document.createElement('div');
  w.className = 'sheet-wrap';
  w.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div>${html}</div>`;
  document.body.appendChild(w);
  requestAnimationFrame(() => w.classList.add('open'));
  w.querySelector('[data-close]').addEventListener('click', closeSheet);
  if (bind) bind(w);
  return w;
}

function openVehicleSheet(onPick) {
  const cur = S.currentVehicle();
  openSheet(`<h2 class="sheet-title">Pojazd</h2>
    ${S.vehicles().map((v) => `<button class="lrow" data-pick="${v.id}">
        ${avatar(v)}
        <span class="etext"><span class="etitle">${esc(vName(v))}</span><span class="esub">${esc(km(odoOf(v)))}</span></span>
        ${cur && v.id === cur.id ? `<span class="chev" style="color:var(--accent)">${icon('check', 22)}</span>` : ''}
      </button>`).join('')}
    <button class="lrow" data-addv><span class="ic-l">${icon('plus', 20)}</span><span class="etext"><span class="etitle">Dodaj pojazd</span></span></button>`,
  (w) => {
    w.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      S.setCurrentVehicle(b.dataset.pick);
      closeSheet();
      onPick ? onPick(b.dataset.pick) : render();
    }));
    w.querySelector('[data-addv]').addEventListener('click', () => { closeSheet(); go('/pojazd/nowy'); });
  });
}

function bindSwitch(onPick) {
  $view.querySelectorAll('[data-vswitch]').forEach((b) => b.addEventListener('click', () => {
    if (S.vehicles().length > 1) openVehicleSheet(onPick);
  }));
}

function openKmSheet(v) {
  const odo = odoOf(v);
  openSheet(`<h2 class="sheet-title">Aktualizuj przebieg</h2>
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
    w.querySelector('#r-save').addEventListener('click', () => {
      const n = num(inp.value);
      if (n == null || n <= 0) { toast('Podaj przebieg'); return; }
      const val = Math.round(n);
      if (val < odo && !confirm(`To mniej niż ostatni stan (${fmt(odo)} km). Zapisać mimo to?`)) return;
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
}

// ---------- OD ZAKUPU ----------
function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

function durationText(days) {
  const months = Math.floor(days / 30.44);
  if (months < 1) return `${days} ${plural(days, 'dzień', 'dni', 'dni')}`;
  const y = Math.floor(months / 12), m = months % 12;
  const ys = y ? `${y} ${plural(y, 'rok', 'lata', 'lat')}` : '';
  const ms = m ? `${m} mies.` : '';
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

function viewHistoria() {
  const v = S.currentVehicle();
  if (!v) return noVehicle('Historia');
  const list = S.entries(v.id);
  const shown = sortEntriesDesc(list.filter((e) => histFilter === 'all' || e.typ === histFilter));
  const stats = histStats(v, list);

  const groups = [];
  for (const e of shown) {
    const k = (e.data || '').slice(0, 7);
    let g = groups[groups.length - 1];
    if (!g || g.k !== k) { g = { k, items: [] }; groups.push(g); }
    g.items.push(e);
  }
  const f = (id, label) => `<button class="${histFilter === id ? 'on' : ''}" data-f="${id}">${label}</button>`;
  const emptyText = { all: 'Brak wpisów.', tank: 'Brak tankowań.', serwis: 'Brak serwisów.', wydatek: 'Brak wydatków.' }[histFilter];

  $view.innerHTML = `
    ${vehicleHead(v)}
    <div class="seg four">${f('all', 'Wszystko')}${f('tank', 'Paliwo')}${f('serwis', 'Serwis')}${f('wydatek', 'Wydatki')}</div>
    ${stats.length ? `<div class="tiles">${stats.map(([l, val]) => `<div class="tile"><div class="tl">${l}</div><div class="tv">${esc(val)}</div></div>`).join('')}</div>` : ''}
    ${groups.length ? groups.map((g) => {
      const [yy, mm] = g.k.split('-');
      const sum = histFilter === 'all' ? '' : `<b>${zlx(g.items.reduce((a, e) => a + entryTotal(e), 0))}</b>`;
      return `<div class="month"><span>${cap(MONTHS[Number(mm) - 1] || '')} ${yy || ''}</span>${sum}</div>
        <section class="card" style="padding:6px 18px">${g.items.map(entryRow).join('')}</section>`;
    }).join('') : `<div class="empty">${emptyText}</div>`}`;
  bindSwitch();
  $view.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { histFilter = b.dataset.f; render(); }));
}

// ---------- TERMINY ----------
function terminDesc(t) {
  const every = [t.coKm ? `${fmt(t.coKm)} km` : '', t.coMies ? `${t.coMies} mies.` : ''].filter(Boolean).join(' lub ');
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
  const rest = parts.length ? `zostało ${parts.join(' lub ')}` : esc(terminDesc(t) || 'brak danych');
  const pct = i.progress != null ? Math.round(i.progress * 100) : null;
  return `<button class="lrow trm" data-go="/termin/${t.id}">
    <span class="etext">
      <span class="etitle">${esc(t.nazwa)}</span>
      <span class="esub">${rest}</span>
      <span class="esub">${esc(terminDesc(t))}</span>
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
    <p class="hint">Termin przestawia się sam, gdy przy wpisie serwisu lub wydatku zaznaczysz „Przestaw termin”.</p>`;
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
        ? 'Data końca polisy. Po dodaniu wydatku „OC” z zaznaczonym terminem przesunie się sama o 12 miesięcy.'
        : 'Data następnego badania z dowodu rejestracyjnego. Po dodaniu wpisu „Przegląd” z zaznaczonym terminem ustawi się sama na rok od dnia przeglądu.'}</p>
    </div>
    <div class="actions"><div class="actions-in"><button class="btn" id="t-save">Zapisz</button></div></div>`;
  $view.querySelector('#t-save').addEventListener('click', () => {
    t.waznyDo = $view.querySelector('#t-wazny').value || null;
    S.upsertTermin(v.id, t);
    toast('Zapisano');
    back();
  });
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
  const names = ['Olej', 'Olej w skrzyni', 'Płyn hamulcowy', 'Płyn chłodniczy', 'Filtr kabinowy', 'Rozrząd'];
  $view.innerHTML = `
    <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
      <h1 class="title">${isNew ? 'Nowy termin' : 'Termin'}</h1><span class="meta">${esc(vShort(v))}</span></div>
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
      <label class="field">Albo stała data<input id="t-stala" type="date" value="${t.stalaData || ''}"></label>
      <p class="hint">Liczy się od ostatniego wykonania – co pierwsze nastąpi: km czy miesiące. Stała data ma pierwszeństwo (np. ważność gaśnicy).</p>
    </div>
    <div class="actions"><div class="actions-in">
      ${isNew ? '' : `<button class="btn danger" id="t-del" aria-label="Usuń termin">${icon('trash', 22)}</button>`}
      <button class="btn" id="t-save">Zapisz</button>
    </div></div>`;
  $view.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.n;
    $view.querySelector('#t-nazwa').value = n;
    const preset = { 'Olej': [10000, 12], 'Olej w skrzyni': [60000, null], 'Płyn hamulcowy': [null, 24], 'Płyn chłodniczy': [null, 48], 'Filtr kabinowy': [15000, 12], 'Rozrząd': [120000, 60] }[n];
    if (preset) {
      $view.querySelector('#t-km').value = preset[0] ?? '';
      $view.querySelector('#t-mies').value = preset[1] ?? '';
    }
  }));
  $view.querySelector('#t-save').addEventListener('click', () => {
    const val = (id) => $view.querySelector(id).value.trim();
    t.nazwa = val('#t-nazwa');
    if (!t.nazwa) { toast('Podaj nazwę'); return; }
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
  if (del) del.addEventListener('click', () => {
    if (confirm(`Usunąć termin „${t.nazwa}”?`)) { S.deleteTermin(v.id, t.id); toast('Usunięto'); back(); }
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
        <label class="field">Spalanie l/100<input id="k-spal" type="text" inputmode="decimal" value="${esc(kalk.spal)}"></label>
        <label class="field">Cena za litr<input id="k-cena" type="text" inputmode="decimal" value="${esc(kalk.cena)}"></label>
      </div>
      <div class="divider"></div>
      <div>
        <h2 class="sec-title" style="padding-top:6px">${icon('gauge', 22)}Kalkulator spalania</h2>
        <div class="hint" style="padding:2px 0 0">Rzeczywiste spalanie z dystansu i zużytego paliwa</div>
      </div>
      <div class="grid2">
        <label class="field">Przejechane (km)<input id="k-d2" type="text" inputmode="decimal" value="${esc(kalk.d2)}"></label>
        <label class="field">Zatankowane (l)<input id="k-l2" type="text" inputmode="decimal" value="${esc(kalk.l2)}"></label>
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
const SRC = { zakup: 'Zakup', odczyt: 'Aktualizacja', tank: 'Tankowanie', serwis: 'Serwis', wydatek: 'Wydatek', start: 'Stan początkowy' };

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
    ${row('Wydatki', pm != null ? `≈ ${zl(Math.round(pm))} / mies.` : zlx(expTotal), pm != null ? `łącznie ${zlx(expTotal)}` : '')}
    ${row('Paliwo', p100 != null ? `${zl(p100, 0)} / 100 km` : '—', c.avg != null ? `${fmt(c.avg, 1)} l/100 km` : (p100 == null ? 'za mało tankowań' : ''))}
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
        <button class="btn soft small" id="upd-km" style="width:100%;margin-top:8px">${icon('gauge', 20)}Aktualizuj przebieg</button>
      </section>
      ${own ? `<section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Od zakupu</h2><span class="esub">${dateLong(v.zakupData)}</span></div>
        <div class="trow"><span class="name">Masz go</span><span class="eamt">${durationText(own.days)}</span></div>
        ${own.kmDriven != null ? `<div class="trow"><span class="name">Przejechane</span><span class="eamt">${fmt(own.kmDriven)} km</span></div>` : ''}
        ${own.perYear != null ? `<div class="trow"><span class="name">Rocznie</span><span class="eamt">${own.days < 365 ? '≈ ' : ''}${fmt(Math.round(own.perYear / 100) * 100)} km</span></div>` : ''}
      </section>` : ''}
      ${costsCard(v)}
      ${months.length ? `<section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Przejechane</h2></div>
        ${months.map((m) => { const [y, mm] = m.m.split('-'); return `<div class="trow"><span class="name">${cap(MONTHS[Number(mm) - 1])} ${y}</span><span class="eamt">${m.approx ? '≈ ' : ''}${fmt(m.diff)} km</span></div>`; }).join('')}
        <p class="hint" style="padding:6px 0 4px">≈ – rozłożone między odczytami. Im częściej aktualizujesz, tym dokładniej.</p>
      </section>` : ''}
      <section class="card" style="padding:10px 18px">
        <div class="card-head" style="padding-top:4px"><h2>Odczyty</h2></div>
        ${rows.length ? rows.map((p) => `<div class="lrow">
            <span class="etext"><span class="etitle">${fmt(p.km)} km</span><span class="esub">${dateLong(p.data)} · ${SRC[p.src] || ''}</span></span>
            ${p.src === 'odczyt' ? `<button class="iconbtn" data-delr="${p.id}" aria-label="Usuń odczyt">${icon('x', 18)}</button>` : ''}
          </div>`).join('') : `<div class="esub" style="padding:8px 0">Brak odczytów.</div>`}
      </section>
    </div>`;
  bindSwitch();
  $view.querySelector('#upd-km').addEventListener('click', () => openKmSheet(v));
  $view.querySelectorAll('[data-delr]').forEach((b) => b.addEventListener('click', () => {
    if (confirm('Usunąć ten odczyt?')) { S.deleteReading(b.dataset.delr); render(); }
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
        <div class="card-head"><h2>Kopia danych</h2></div>
        <div class="esub wrap" style="padding-bottom:6px">Dane są zapisane tylko w tym telefonie. ${last ? `Ostatnia kopia: ${dateLong(last.slice(0, 10))}.` : 'Kopii jeszcze nie było.'}</div>
        <button class="lrow" id="exp"><span class="ic-l">${icon('download', 20)}</span><span class="etext"><span class="etitle">Zapisz kopię</span><span class="esub wrap">${N.isNative() ? 'Plik .json – wyślij na Dysk Google, do plików albo mailem' : 'Plik .json do schowania w chmurze lub na komputerze'}</span></span></button>
        <button class="lrow" id="imp"><span class="ic-l">${icon('upload', 20)}</span><span class="etext"><span class="etitle">Wczytaj kopię</span><span class="esub wrap">Zastępuje obecne dane</span></span></button>
        <input type="file" id="impfile" accept="application/json,.json" hidden>
      </section>
      <p class="hint" style="text-align:center">Garaż ${VERSION}${N.isNative() ? ' · aplikacja' : ''}</p>
    </div>`;
  $view.querySelector('#exp').addEventListener('click', async () => {
    if (N.isNative()) {
      try { await N.shareBackup(`garaz-kopia-${today()}.json`, S.exportJson()); render(); }
      catch (e) { if (!/cancel/i.test(e && e.message || '')) alert('Nie udało się zapisać kopii. ' + (e.message || '')); }
      return;
    }
    const blob = new Blob([S.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `garaz-kopia-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Kopia zapisana');
    render();
  });
  const file = $view.querySelector('#impfile');
  $view.querySelector('#imp').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const n = (d.vehicles || []).length, m = (d.entries || []).length;
      if (!confirm(`Wczytać kopię (${n} pojazdy, ${m} wpisów)? Obecne dane zostaną zastąpione.`)) return;
      S.replaceAll(d);
      kalk.vehId = null;
      toast('Wczytano kopię');
      render();
    } catch (e) {
      alert('Nie udało się wczytać pliku. ' + (e.message || ''));
    }
  });
  if (N.isNative()) bindNotifyCard();
}

// ---------- POWIADOMIENIA (tylko aplikacja) ----------
function notifyCard() {
  const cfg = N.notifySettings();
  const hours = [];
  for (let h = 6; h <= 22; h++) hours.push(`<option value="${h}" ${cfg.hour === h ? 'selected' : ''}>${h}:00</option>`);
  return `<section class="card" style="padding:12px 18px">
    <div class="card-head"><h2>Powiadomienia</h2></div>
    <div class="switches" style="padding:0;background:none"><button type="button" class="switch" role="switch" aria-checked="${!!cfg.on}" id="n-on"><span class="st"><span class="sl">Przypomnienia o terminach</span><span class="sh">30 dni i 7 dni przed oraz w dniu terminu</span></span><span class="track"></span></button></div>
    ${cfg.on ? `<label class="field" style="margin:6px 0 4px">Godzina przypomnień<select id="n-hour">${hours.join('')}</select></label>
    <div class="esub" id="n-status" style="padding:6px 0;white-space:normal"></div>
    <button class="lrow" id="n-test"><span class="ic-l">${icon('check', 20)}</span><span class="etext"><span class="etitle">Wyślij próbne powiadomienie</span></span></button>` : ''}
  </section>`;
}

function bindNotifyCard() {
  const cfg = N.notifySettings();
  const q = (x) => $view.querySelector(x);
  q('#n-on').addEventListener('click', async () => {
    cfg.on = !cfg.on;
    if (cfg.on && (await N.permissionState()) !== 'granted') await N.askPermission();
    S.save();
    render();
  });
  const hour = q('#n-hour');
  if (hour) hour.addEventListener('change', () => { cfg.hour = Number(hour.value); S.save(); toast('Zapisano'); });
  const test = q('#n-test');
  if (test) test.addEventListener('click', async () => {
    if ((await N.permissionState()) !== 'granted' && (await N.askPermission()) !== 'granted') { render(); return; }
    await N.testNotification();
    toast('Wysłano');
  });
  const st = q('#n-status');
  if (st) N.permissionState().then((p) => {
    if (p === 'granted') {
      const next = N.buildPlan()[0];
      st.textContent = next ? `Najbliższe: ${dateLong(isoDate(next.at))} – ${next.lines[0]}${next.lines.length > 1 ? ` i ${next.lines.length - 1} więcej` : ''}` : 'Brak zaplanowanych przypomnień – uzupełnij daty w Terminach.';
    } else {
      st.innerHTML = '<b style="color:var(--late-text)">Brak zgody na powiadomienia.</b> Włącz je w ustawieniach telefonu: Aplikacje → Garaż → Powiadomienia.';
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
        <h1 class="title">${isNew ? 'Nowy pojazd' : 'Pojazd'}</h1></div>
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
        <label class="field">${isNew ? 'Obecny przebieg (km)' : 'Przebieg na start (km)'}<input id="p-km" type="text" inputmode="numeric" value="${v.startKm ?? ''}"></label>
        <div class="field">Paliwo
          <div class="choice">${Object.entries(S.FUELS).map(([k, l]) => `<button type="button" class="${v.paliwo === k ? 'on' : ''}" data-fuel="${k}">${l}</button>`).join('')}</div>
        </div>
        ${hasLpg(v) ? `<label class="field">LPG od przebiegu (km)<input id="p-lpg" type="text" inputmode="numeric" value="${v.lpgOdKm ?? ''}" placeholder="przy montażu instalacji"></label>` : ''}
        <h2 style="font-size:16px;font-weight:650;margin:10px 0 -4px">Zakup <span class="esub" style="font-weight:400">· opcjonalnie</span></h2>
        <div class="grid2">
          <label class="field">Data zakupu<input id="p-zdata" type="date" value="${v.zakupData || ''}"></label>
          <label class="field">Cena (zł)<input id="p-zkwota" type="text" inputmode="decimal" value="${v.zakupKwota != null ? inputNum(v.zakupKwota) : ''}"></label>
        </div>
        <label class="field">Przebieg przy zakupie (km)<input id="p-zkm" type="text" inputmode="numeric" value="${v.zakupKm ?? ''}"></label>
        <div class="switches" style="margin-top:6px"><button type="button" class="switch" role="switch" aria-checked="${!v.bezDok}" id="p-dok"><span class="st"><span class="sl">Przegląd i OC</span><span class="sh">Wyłącz, jeśli pojazd nie jest zarejestrowany</span></span><span class="track"></span></button></div>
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
    q('#p-save').addEventListener('click', () => {
      keep();
      if (!v.marka && !v.model) { toast('Podaj markę lub model'); return; }
      S.upsertVehicle(v);
      kalk.vehId = null;
      toast('Zapisano');
      back();
    });
    if (q('#p-del')) q('#p-del').addEventListener('click', () => {
      const n = S.entries(v.id).length;
      if (confirm(`Usunąć ${vName(v)}${n ? ` i ${n} wpisów` : ''}? Tego nie da się cofnąć.`)) { S.deleteVehicle(v.id); toast('Usunięto'); back(); }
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
      ${e.pominiete ? row('Poprzednie niezapisane', 'tak') : ''}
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
        ${terms.length ? row('Przestawione terminy', esc(terms.join(', '))) : ''}
        ${e.notatka ? `<div class="dnote"><span class="dl">Notatka</span>${esc(e.notatka)}</div>` : ''}
      </section>` : ''}
    </div>
    <div class="actions"><div class="actions-in">
      <button class="btn danger" id="d-del" aria-label="Usuń wpis">${icon('trash', 22)}</button>
      <button class="btn light" data-go="/wpis/kopia/${e.id}">Powiel</button>
      <button class="btn" data-go="/wpis/${e.id}/edytuj">Edytuj</button>
    </div></div>`;
  $view.querySelector('#d-del').addEventListener('click', () => {
    if (confirm('Usunąć ten wpis?')) { S.deleteEntry(e.id); toast('Usunięto'); back(); }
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
function matchTermins(v, texts) {
  const words = (s) => (s || '').toLowerCase().split(/[^a-ząćęłńóśźż0-9]+/).filter(Boolean);
  const ts = texts.map(words).filter((w) => w.length);
  return visibleTerminy(v).filter((t) => {
    const tw = words(t.nazwa);
    if (!tw.length) return false;
    return ts.some((w) => tw.every((x) => (x.length < 4
      ? w.includes(x)
      : w.some((y) => y.startsWith(x.slice(0, Math.max(4, x.length - 2)))))));
  }).map((t) => t.id);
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
  const autoTermins = (v) => { if (!terminTouched) e.terminIds = matchTermins(v, texts()); };
  if (isCopy && e.typ !== 'tank') autoTermins(S.vehicle(e.vehicleId));

  const draw = () => {
    const v = S.vehicle(e.vehicleId);
    const list = S.entries(v.id).filter((x) => x.id !== e.id);
    const odo = odometer(v, list, readsOf(v));
    const tab = (t, l) => `<button class="${e.typ === t ? 'on' : ''}" data-typ="${t}">${l}</button>`;
    const kmField = (opt) => `<label class="field">Przebieg (km)<input id="w-km" type="text" inputmode="numeric" value="${e.km ?? ''}" placeholder="${opt ? 'opcjonalnie' : fmt(odo)}"></label>`;
    const dateField = `<label class="field">Data<input id="w-data" type="date" value="${e.data}"></label>`;
    const chips = (items, attr) => items.length ? `<div class="chips">${items.map((s) => `<button type="button" class="chip" ${attr}="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '';
    const terminChoice = () => visibleTerminy(v).length ? `<div class="field">Przestaw termin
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
          <label class="field">Cena za litr<input id="w-cena" type="text" inputmode="decimal" value="${esc(e.cena)}"></label>
        </div>
        <label class="field">Kwota (zł)<input id="w-kwota" type="text" inputmode="decimal" value="${esc(e.kwota)}"></label>
        <div class="switches">
          ${sw('w-pelna', e.pelna, 'Do pełna', 'Wyłącz przy dolewaniu')}
          ${sw('w-pom', e.pominiete, 'Poprzednie niezapisane', 'Gdy jakieś tankowanie przepadło')}
        </div>
        ${note}`;
    } else {
      const isS = e.typ === 'serwis';
      body = `
        <div class="parts"><div class="ph">${isS ? 'Co zrobiono' : 'Na co'}</div>
          ${e.pozycje.map((p, i) => `<div class="prow">
              <textarea data-pn="${i}" rows="1" placeholder="${isS ? 'np. wymiana oleju' : 'np. myjnia'}" aria-label="Pozycja">${esc(p.nazwa)}</textarea>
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
        <p class="hint" style="margin:-6px 0 0">Ceny pozycji są opcjonalne, można wpisać np. 2x85. Znasz tylko sumę? Wpisz ją w „Kwota za całość”.</p>
        ${terminChoice()}
        ${note}`;
    }

    $view.innerHTML = `
      <div class="topbar"><button class="iconbtn back" data-back aria-label="Wróć">${icon('chevronLeft')}</button>
        <h1 class="title">${isCopy ? 'Kopia wpisu' : isNew ? 'Nowy wpis' : 'Edycja wpisu'}</h1>
        ${isNew && S.vehicles().length > 1 ? `<button class="vpick small" data-vswitch>${esc(vShort(v))}${icon('chevronDown', 18)}</button>` : `<span class="meta">${esc(vShort(v))}</span>`}</div>
      ${isNew ? `<div class="seg">${tab('tank', 'Tankowanie')}${tab('serwis', 'Serwis')}${tab('wydatek', 'Wydatek')}</div>` : ''}
      <div class="form-body">${body}</div>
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
    $view.querySelectorAll('[data-typ]').forEach((b) => b.addEventListener('click', () => { e.typ = b.dataset.typ; autoTermins(v); draw(); }));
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
    on('#w-data', (x) => { e.data = x.target.value || today(); });
    on('#w-km', (x) => { const n = num(x.target.value); e.km = n == null ? null : Math.round(n); });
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
    on('#w-del', () => {
      if (confirm('Usunąć ten wpis?')) { S.deleteEntry(e.id); toast('Usunięto'); back(); }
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

  function saveEntry() {
    const v = S.vehicle(e.vehicleId);
    const out = { id: e.id, vehicleId: e.vehicleId, typ: e.typ, data: e.data || today(), km: e.km, notatka: (e.notatka || '').trim() };
    if (e.typ === 'tank') {
      Object.assign(out, { paliwo: e.paliwo, litry: num(e.litry), cena: num(e.cena), kwota: num(e.kwota), pelna: !!e.pelna, pominiete: !!e.pominiete });
      if (!out.litry || !out.kwota) { toast('Podaj litry i kwotę'); return; }
      if (out.cena == null) out.cena = Math.round(out.kwota / out.litry * 100) / 100;
    } else {
      const ids = e.terminIds.filter((id) => v.terminy.some((t) => t.id === id));
      const poz = e.pozycje.map((p) => {
        const r = priceExpr(p.cena);
        const o = { nazwa: p.nazwa.trim(), cena: r ? r.value : null };
        if (r && r.qty) { o.ilosc = r.qty; o.cenaJ = r.unit; }
        return o;
      }).filter((p) => p.nazwa || p.cena);
      if (!poz.some((p) => p.nazwa)) { toast(e.typ === 'serwis' ? 'Wpisz, co zrobiono' : 'Wpisz, na co'); return; }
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
        if (!entryTotal(out)) { toast('Podaj kwotę'); return; }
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
      if (document.querySelector('.sheet-wrap')) { closeSheet(); return; }
      if (history.state && history.state.d > 0) { history.back(); return; }
      if (parseRoute().name !== 'start') { history.replaceState({ d: 0 }, '', '#/start'); render(); return; }
      exit();
    },
    // po powrocie do aplikacji odśwież „za X dni” (ale nie przerywaj wypełniania formularza)
    onResume: () => {
      if (['start', 'historia', 'terminy', 'przebieg'].includes(parseRoute().name) && !document.querySelector('.sheet-wrap')) render();
      N.rescheduleSoon();
    }
  });
  const first = !S.db().settings.notify;
  N.notifySettings();
  if (first) {
    S.save();
    N.askPermission().then(() => N.rescheduleSoon());
  } else {
    N.rescheduleSoon();
  }
}
