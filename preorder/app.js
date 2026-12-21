// Sugar & Salt school pre-orders (6 Dec 2026). Same look and motion as the till.
// Menu, limits and collection times come from the database (preorder_menu). Paying goes to SumUp's own page through the
// Edge Function "preorder"; the page only ever holds an order's code (token), kept on this phone for its QR code.
(function () {
'use strict';
const CFG = window.SSPre || {};
const FN = CFG.fn || (CFG.url + '/functions/v1/preorder');
const A14 = ['Celery','Gluten','Crustaceans','Eggs','Fish','Lupin','Milk','Molluscs','Mustard','Tree nuts','Peanuts','Sesame','Soya','Sulphites'];
const TABS = [
  { t: 'Chips', s: 'Boxed hot', c: '#A2C27A' }, { t: 'Loaded', s: 'Chips with', c: '#A2C27A' },
  { t: 'Lunch', s: 'Wraps, burgers', c: '#EE8E6E' }, { t: 'Pies', s: 'On a roll too', c: '#E9BC52' },
  { t: 'Drinks', s: 'Cans £1', c: '#86B7EA' }];
const SHORT = { 'Upgrade to Peri Peri': 'Peri Peri', 'Add cheese': 'Cheese', 'Make it a cheeseburger': 'Cheese' };
const MINE = 'ss-preorders';            // codes of this phone's orders, newest first
const DAYN = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

let M = null, CATS = [], ALL = {}, SETS = {}, SAUCES = [], skew = 0;
const S = { q: {}, cat: 0, cur: null, slot: null, alg: null, agree: false, view: 'home', pop: null, bump: null, add: null, wipe: false, busy: false, order: null, cancelArm: false };
const $ = id => document.getElementById(id);
const gbp = p => '£' + (p / 100).toFixed(2);
const num = p => (p / 100).toFixed(2);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const dayLabel = d => { const x = new Date(d + 'T12:00:00Z'); return DAYN[x.getUTCDay()] + ' ' + x.getUTCDate() + ' ' + MON[x.getUTCMonth()]; };
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const nowMin = () => { const d = new Date(Date.now() + skew); return d.getHours() * 60 + d.getMinutes(); };
const isToday = () => M && M.day === M.today;
const L = i => (i.left == null ? 99 : i.left);
// The QR code on the shop counter opens this page with ?here: "order now", no collection time, we call the number.
const HERE = (() => { const q = new URLSearchParams(location.search); if (q.has('here')) { try { sessionStorage.setItem('ss-here', '1'); } catch (e) { /* private */ } return true; }
  try { return !q.has('paid') && sessionStorage.getItem('ss-here') === '1'; } catch (e) { return false; } })();
// ?dojo: pay on Dojo's page instead of SumUp (for trying Dojo while SumUp is still the default; the function's PAY_WITH secret switches everyone).
const DOJO = (() => { const q = new URLSearchParams(location.search); if (q.has('dojo')) { try { sessionStorage.setItem('ss-dojo', '1'); } catch (e) { /* private */ } return true; }
  try { return sessionStorage.getItem('ss-dojo') === '1'; } catch (e) { return false; } })();
const shut = () => !M || M.paused || (HERE && !M.now_ok);
const shutText = () => HERE && M && !M.paused && !M.now_ok ? 'Phone orders are off right now. Please order at the counter.' : ((M && M.pause_text) || 'Not taking orders right now.');

// ---------- talking to the shop ----------
async function rpc(fn, args) {
  const r = await fetch(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}
async function call(body) {
  const r = await fetch(FN, { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) { const e = new Error(j.error || 'error'); e.code = j.error || 'error'; e.detail = j.detail; e.order = j.order; throw e; }
  return j;
}
const mine = () => { try { return JSON.parse(localStorage.getItem(MINE) || '[]'); } catch (e) { return []; } };
function remember(token, day) { const m = mine().filter(x => x.t !== token); m.unshift({ t: token, d: day }); localStorage.setItem(MINE, JSON.stringify(m.slice(0, 10))); }

async function loadMenu() {
  M = await rpc('preorder_menu');
  const [h, mi] = M.now.split(':').map(Number), d = new Date(); d.setHours(h, mi, new Date().getSeconds(), 0);
  skew = d.getTime() - Date.now();
  // School lunch prices (21 Dec 2026): a lunch pre-order, or an order from the shop QR during lunch, pays the old prices.
  const LP = !HERE || M.lunch_now, lp = x => (LP && x.lunch != null ? x.lunch : x.price);
  SETS = {}; Object.keys(M.sets || {}).forEach(k => { const st = M.sets[k]; SETS[k] = { ...st, options: (st.options || []).map(o => ({ ...o, price: lp(o) })) }; });
  SAUCES = M.sauces || [];
  ALL = {};
  CATS = TABS.map(t => ({ ...t, items: M.items.filter(i => i.tab === t.t).map(i => (ALL[i.id] = { id: i.id, t: t.t, n: i.name, p: lp(i), left: i.left, set: i.set, a: i.allergens, m: i.may || [], c: t.c })) })).filter(c => c.items.length);
  // keep only lines still on the menu
  Object.keys(S.q).forEach(k => { if (!ALL[bid(k)]) delete S.q[k]; });
  if (S.cat >= CATS.length) S.cat = 0;
}

// ---------- order lines: key = id|sauce|extra+extra ----------
// Salt (free) on the Chips tab, but not on Peri Peri chips: they're salted already (Vilson, 9 Dec 2026).
const salty = i => i.t === 'Chips' && i.id !== 'peri';
const grp = i => { const st = i.set && SETS[i.set]; if (!st && !salty(i)) return null; const ex = ((st && st.options) || []).filter(o => !(i.id === 'peri' && o.name === 'Upgrade to Peri Peri')).map(o => [o.name, o.price]); if (salty(i)) ex.unshift(['Salt', 0]); return { ex, sp: st ? st.sauce : null }; };
const xprice = (id, x) => { const g = grp(ALL[id]); const e = g && g.ex.find(e => e[0] === x); return e ? e[1] : (g && g.sp) || 0; };
const bid = k => k.split('|')[0], sau = k => k.split('|')[1] || '', ext = k => (k.split('|')[2] || '').split('+').filter(Boolean);
const mk = (id, sc, ex) => [id, sc || '', ex.slice().sort().join('+')].join('|').replace(/\|+$/, '');
const unit = k => ALL[bid(k)].p + (sau(k) ? xprice(bid(k), sau(k)) : 0) + ext(k).reduce((a, x) => a + xprice(bid(k), x), 0);
const lsub = k => ext(k).concat(sau(k) ? [sau(k)] : []).join(', ');
const lname = l => l.name + ((l.extras || []).length || l.sauce ? ', ' + (l.extras || []).concat(l.sauce ? [l.sauce] : []).join(', ') : '');
const qOf = id => Object.keys(S.q).filter(k => bid(k) === id).reduce((a, k) => a + S.q[k], 0);
const count = () => Object.values(S.q).reduce((a, b) => a + b, 0);
const total = () => Object.keys(S.q).reduce((a, k) => a + unit(k) * S.q[k], 0);

// ---------- rendering ----------
function renderCats() {
  $('cats').innerHTML = CATS.map((c, i) => `<button style="--c:${c.c}" class="${i === S.cat ? 'on' : ''}${i === S.cat && S.wipe ? ' in' : ''}" data-cat="${i}"><b>${c.t}</b><small>${c.s}</small></button>`).join('');
}
function tile(i) {
  const q = qOf(i.id), out = !L(i), closed = shut();
  const sub = out ? '<small class="so">Sold out</small>' : L(i) <= 3 ? `<small>Only ${L(i)} left</small>` : i.left == null ? '' : `<small>${L(i)} left</small>`;
  return `<button class="tile${q ? ' sel' : ''}${out ? ' out' : ''}${!out && L(i) <= 3 ? ' low' : ''}" style="--ac:${i.c}" data-t="${i.id}" ${out || closed ? 'aria-disabled="true"' : ''}><b>${esc(i.n)}</b>${sub}<span class="p">${num(i.p)}</span>${q ? `<span class="n${S.pop === i.id ? ' pop' : ''}">${q}</span>` : ''}</button>`;
}
function renderSlots2() {
  const l = M.lunch || {};
  $('slots2').innerHTML = HERE ? '' : l.starts ? `<span class="cap" style="display:block;padding:12px 0 2px">Collect</span><div><b>${l.starts} to ${l.ends}</b><span>Any time at lunch</span></div>` : '';
}
function renderPopular() {
  const ids = ['peri', 'cch', 'pie4', 'pwrap'].filter(id => ALL[id]);
  $('popbox').style.display = ids.length ? '' : 'none';
  $('popular').innerHTML = ids.map(id => tile(ALL[id])).join('');
}
function renderOBox() {
  const ks = Object.keys(S.q), n = count();
  $('obox').innerHTML = `<div class="oh"><b>Your order</b><span class="cap">${n} item${n === 1 ? '' : 's'}</span></div>` +
    (n ? ks.map(k => { const i = ALL[bid(k)]; return `<div class="ol${S.bump === k ? ' bump' : ''}${S.add === k ? ' add' : ''}" style="--c:${i.c}"><span class="q">${S.q[k]}</span><span class="n">${esc(i.n)}${lsub(k) ? `<small>${esc(lsub(k))}</small>` : ''}</span><span class="pr">${num(unit(k) * S.q[k])}</span></div>`; }).join('') +
      `<div class="tot"><span class="cap">Total</span><b>${gbp(total())}</b></div><button class="paybig" data-go="details"><b>Continue</b><span><small>${n} item${n === 1 ? '' : 's'}</small><span>${num(total())}</span></span></button>`
      : `<div class="oempty">Tap something to start.</div>`);
}
function renderHeader() {
  const n = S.view === 'done' ? 0 : count();
  $('bkn').textContent = n; $('bkt').textContent = n ? num(total()) : '';
  $('bk').classList.toggle('has', n > 0);
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === S.view));
}
function renderTiles(anim) {
  renderPopular(); renderOBox(); renderHeader();
  const c = CATS[S.cat]; if (!c) return;
  const pn = $('panel'); if (pn.parentNode === $('tiles')) $('tiles').after(pn);
  const cols = matchMedia('(min-width:900px)').matches ? 3 : 2, fill = (cols - c.items.length % cols) % cols;
  $('tiles').innerHTML = c.items.map(tile).join('') + '<div class="tile e"></div>'.repeat(fill);
  $('tiles').style.setProperty('--ac', c.c); $('tiles').style.setProperty('--th', c.t === 'Drinks' ? '108px' : '148px');
  if (anim) { $('tiles').classList.remove('grid-in'); void $('tiles').offsetWidth; $('tiles').classList.add('grid-in'); }
  placePanel();
}
// On a phone the options open right under the row of the item tapped; on a laptop they sit under the grid.
function placePanel(scroll) {
  const p = $('panel'), t = $('tiles'), ph = !matchMedia('(min-width:900px)').matches;
  const btn = ph && S.cur && t.querySelector(`[data-t="${bid(S.cur)}"]`);
  if (!btn) { if (p.parentNode !== t.parentNode) t.after(p); return; }
  const ts = [...t.querySelectorAll('.tile')], ix = ts.indexOf(btn), end = ts[Math.min(ix - ix % 2 + 1, ts.length - 1)];
  if (end.nextSibling !== p) end.after(p);
  if (scroll && p.getBoundingClientRect().top > innerHeight * .55) window.scrollBy({ top: btn.getBoundingClientRect().top - 140, behavior: 'smooth' });
}
function renderPanel(anim) {
  const p = $('panel'); p.classList.toggle('hint', !S.cur);
  const i = S.cur && ALL[bid(S.cur)];
  if (!i) { placePanel(); p.innerHTML = `<div class="ph"><div class="nm" style="color:var(--mu);font-family:var(--sans);font-size:14px;font-weight:400">${shut() ? esc(shutText()) : 'Tap a tile to add it. Its allergens show here.'}</div></div>`; return; }
  const q = S.q[S.cur] || 0, sc = sau(S.cur), ex = ext(S.cur);
  const gp = grp(i), exs = gp ? gp.ex : [], pl = v => v ? (v < 100 ? v + 'p' : '£' + num(v)) : 'free';
  const er = exs.length ? `<div class="arow"><span class="cap">Extras</span><div class="sgrid" style="--sc:${Math.min(exs.length, 4)}">${exs.map(e => `<button data-extra="${esc(e[0])}" class="${ex.includes(e[0]) ? 'on' : ''}">${esc(e[0])}<small>${e[1] ? '+' + pl(e[1]) : 'Free'}</small></button>`).join('')}</div></div>` : '';
  const sr = gp && gp.sp != null && SAUCES.length ? `<div class="arow"><span class="cap">Sauce · ${pl(gp.sp)} · one each</span><div class="sgrid">${SAUCES.map(x => `<button data-sauce="${esc(x)}" class="${sc === x ? 'on' : ''}">${esc(x)}</button>`).join('')}</div></div>` : '';
  const known = Array.isArray(i.a);
  const g = A14.map(x => { const y = known && i.a.includes(x), m = (i.m || []).includes(x); return `<span class="${y ? 'y' : m ? 'm' : ''}">${x}</span>`; }).join('');
  const alg = known ? `<div class="arow"><span class="cap">Allergens</span><div class="agrid">${g}</div></div>
   <div class="akey"><span><i></i>Contains</span><span><i class="o"></i>May contain</span><span>${i.a.length || i.m.length ? '' : 'None of the 14'}</span></div>`
    : `<div class="arow"><span class="cap">Allergens</span><div class="note" style="border:0;padding:4px 14px 14px">Being checked. Ask us in the shop before ordering.</div></div>`;
  p.style.setProperty('--ac', i.c);
  p.innerHTML = `<div class="ph"><div class="nm">${esc(i.n)}${lsub(S.cur) ? `<small>${esc(lsub(S.cur))} · ${num(unit(S.cur))} each</small>` : ''}</div>${q ? `<div class="qty"><button data-dec="${S.cur}" aria-label="One less">−</button><b>${q}</b><button data-inc="${S.cur}" aria-label="One more">+</button></div>` : ''}<button class="done" data-done>Done</button></div>
  ${er}${sr}${alg}`;
  placePanel(anim);
  if (anim) { p.classList.remove('panel-in'); void p.offsetWidth; p.classList.add('panel-in'); }
}
function renderBand() {
  if (!M) return;
  const cut = M.cutoff, lunch = M.lunch || {}, today = isToday();
  document.querySelectorAll('.cut-t').forEach(e => { e.textContent = cut; });
  const left = mins(cut) - nowMin();
  const leftTxt = M.paused ? 'Paused' : today ? (left > 60 ? Math.floor(left / 60) + ' h ' + (left % 60) + ' min left' : left > 0 ? left + ' min left' : 'Closed') : 'For ' + dayLabel(M.day);
  const coll = lunch.starts ? 'collect ' + lunch.starts + ' to ' + lunch.ends : '';
  $('mst').textContent = shut() ? shutText() : HERE ? 'Ordering in the shop · we call your number' : (today ? 'Order by ' + cut : dayLabel(M.day)) + (coll ? ' · ' + coll : '');
  $('mleft').textContent = HERE ? '' : leftTxt;
  document.body.classList.toggle('closed', shut());
  document.body.classList.toggle('here', HERE);
  $('dayt').textContent = (today ? 'Today · ' : 'Next school day · ') + dayLabel(M.day);
  $('h1').textContent = M.paused ? 'Not taking orders' : today ? 'Order by ' + cut : 'Order now for ' + DAYN[new Date(M.day + 'T12:00:00Z').getUTCDay()];
  $('sub').textContent = M.paused ? (M.pause_text || '') : lunch.starts ? 'Collect ' + lunch.starts + ' to ' + lunch.ends + ' at the counter' : '';
  $('left').textContent = leftTxt;
  const open = 7 * 60, close = mins(cut);
  $('ti').style.width = (today ? Math.max(0, Math.min(100, Math.round((nowMin() - open) / (close - open) * 100))) : 0) + '%';
  $('clk').textContent = hhmm(nowMin());
  const w = M.week || [], same = (a, b) => a && b && a.starts === b.starts && a.ends === b.ends;
  const groups = []; w.forEach(d => { const g = groups[groups.length - 1]; if (g && same(g.d, d) && g.last + 1 === d.dow) { g.last = d.dow; } else groups.push({ d, first: d.dow, last: d.dow }); });
  const dn = n => ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][n];
  $('hrs').innerHTML = `<span>Pre-orders</span><span>07:00 to ${cut}</span>` + groups.map(g => `<span>${dn(g.first)}${g.last !== g.first ? (g.last === g.first + 1 ? ' and ' : ' to ') + dn(g.last) : ''}</span><span>${g.d.starts} to ${g.d.ends}</span>`).join('');
}
function renderBar() {
  const n = count(), v = S.view;
  const show = !shut() && (((v === 'menu' || v === 'home') && n > 0) || v === 'details');
  renderHeader();
  $('bar').classList.toggle('on', show);
  $('bcount').textContent = n + (n === 1 ? ' item' : ' items');
  $('btot').textContent = num(total());
  const g = $('go'); g.classList.toggle('busy', S.busy);
  if (v === 'menu' || v === 'home') { $('gol').textContent = 'Continue'; g.disabled = false; }
  if (v === 'details') { $('gol').textContent = S.busy ? 'One moment' : 'Pay'; g.disabled = S.busy || !n || S.alg === 'yes'; }
}
function renderUps() {
  const ks = Object.keys(S.q), has = c => ks.some(k => ALL[bid(k)] && CATS.find(x => x.t === c) && CATS.find(x => x.t === c).items.some(i => i.id === bid(k)));
  const t = [];
  const pl = ks.find(k => { const g = grp(ALL[bid(k)]); return g && g.ex.some(e => e[0] === 'Upgrade to Peri Peri') && !ext(k).includes('Upgrade to Peri Peri'); });
  const upP = pl ? xprice(bid(pl), 'Upgrade to Peri Peri') : 0;
  if (!has('Drinks')) ['irn', 'coke', 'water'].forEach(id => { if (ALL[id] && L(ALL[id]) > qOf(id)) t.push(id); });
  if (!has('Pies') && ALL.pie4 && L(ALL.pie4) > 0) t.push('pie4');
  if (!t.length && !pl) { $('ups').style.display = 'none'; return; }
  $('ups').style.display = '';
  $('ups').innerHTML = `<div class="lab"><b>Add to your order?</b><span class="cap">One tap</span></div>` +
    (pl ? `<button class="upw" data-uperi="${pl}"><span>Make ${esc(ALL[bid(pl)].n)} Peri Peri</span><span class="p">+${num(upP * S.q[pl])}</span></button>` : '') +
    (t.length ? `<div class="upg">${t.map(id => { const i = ALL[id]; return `<button class="up" style="--ac:${i.c}" data-up="${id}"><b>${esc(i.n)}</b><span class="p">+${num(i.p)}</span></button>`; }).join('')}</div>` : '');
}
function renderDetails() {
  renderUps();
  const ks = Object.keys(S.q);
  $('lines').innerHTML = `<div class="oh"><b>${count()} item${count() === 1 ? '' : 's'}</b></div>` + ks.map(k => { const i = ALL[bid(k)]; return `<div class="line${S.bump === k ? ' bump' : ''}${S.add === k ? ' add' : ''}" style="--c:${i.c}"><span class="nm">${esc(i.n)}</span>${lsub(k) ? `<div class="xs">${ext(k).concat(sau(k) ? [sau(k)] : []).map(x => `<button data-rmk="${k}" data-rmx="${esc(x)}" aria-label="Remove ${esc(x)}">${esc(SHORT[x] || x)} ${xprice(bid(k), x) ? ' +' + num(xprice(bid(k), x)) : ''}<i>×</i></button>`).join('')}</div>` : ''}<div class="q"><button data-dec="${k}" aria-label="One less">−</button><b style="color:${i.c}">${S.q[k]}</b><button data-inc="${k}" aria-label="One more">+</button></div><span class="pr">${num(unit(k) * S.q[k])}</span></div>`; }).join('');
  $('tot2').textContent = gbp(total());
  const l = M.lunch || {};
  $('slots').textContent = `For ${dayLabel(M.day)}${l.starts ? ', ' + l.starts + ' to ' + l.ends : ''}: show the QR code or tell us your PIN. Cancel before ${M.cutoff || '10:30'} on the day for a full refund; not collected by the end of lunch means no refund. We keep only your first name and initial, for 30 days.`;
  document.querySelectorAll('#alg button').forEach(b => b.classList.toggle('sel', b.dataset.a === S.alg));
  $('ayes').classList.toggle('on', S.alg === 'yes');
}

// ---------- the order after paying ----------
const WAIT = (t, amt) => `<div class="box"><div class="wait"><div class="rg"><span class="rp"></span><span class="rp r2"></span><svg class="nfc" viewBox="0 0 48 48"><path d="M14 18c3 3.5 3 8.5 0 12"/><path d="M21 14c5 5.5 5 14.5 0 20"/><path d="M28 10c7 7.5 7 20.5 0 28"/><path d="M35 6c9 9.5 9 26.5 0 36"/></svg></div><span class="cap">${t}</span><b>${amt || ''}</b></div></div>`;
function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code for your order"><path fill="#000" d="${d}"/></svg>`;
}
function renderDone() {
  const o = S.order;
  if (!o) { $('dtop').innerHTML = WAIT('Confirming with your bank'); $('dbox').style.display = 'none'; $('dacts').style.display = 'none'; $('dnote').style.display = 'none'; return; }
  const paid = o.status === 'paid', got = o.status === 'collected', pend = o.status === 'pending';
  $('dbox').style.display = paid || got ? '' : 'none';
  $('dnote').style.display = paid ? '' : 'none'; $('dn-l').style.display = o.here ? 'none' : ''; $('dn-h').style.display = o.here ? '' : 'none';
  $('dacts').style.display = '';
  $('cancel').style.display = o.cancellable ? '' : 'none';
  $('cancel').textContent = S.cancelArm ? 'Tap again to cancel and refund' : 'Cancel order';
  $('cancel').classList.toggle('arm', S.cancelArm);
  const title = paid ? (o.here ? 'Paid · we\'ll call your number' : 'Paid · see you at lunch') : got ? 'Collected · enjoy' : o.status === 'cancelled' ? (o.refunded ? 'Cancelled · refunded to your card' : 'Cancelled') : pend ? 'Waiting for the payment' : 'Not paid';
  if (pend) { $('dtop').innerHTML = WAIT('Confirming with your bank', gbp(o.total)); }
  else if (paid || got) $('dtop').innerHTML = `<div class="paid"><svg class="ok" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M15 24.5l6.2 6.2L33.5 18"/></svg><span class="cap" style="color:var(--pist)">${esc(title)}</span><h2>Order P${o.num}</h2><p>${esc(o.name)} · ${o.here ? 'in the shop' : dayLabel(o.day)}</p></div>`;
  else $('dtop').innerHTML = `<div class="box"><div class="lab"><b>${esc(title)}</b></div><div class="note" style="color:var(--mu)">${o.status === 'cancelled' ? 'Your items and collection time are free again.' : 'No money was taken. You can try again.'}</div></div>`;
  if (paid || got) {
    $('qr').innerHTML = qrSvg('SNS:' + o.token);
    $('dkv').innerHTML = `<dt class="cap">Collect</dt><dd>${o.here ? 'When we call P' + o.num : dayLabel(o.day) + ', at lunch'}</dd><dt class="cap">Order</dt><dd>${o.lines.map(l => l.qty + ' × ' + esc(lname(l))).join('<br>')}</dd><dt class="cap">Paid</dt><dd style="font-family:var(--mono)">${gbp(o.total)}</dd>`;
  }
}
async function openOrder(token, fresh) {
  S.order = null; S.cancelArm = false; $('cmsg').classList.remove('on');
  show('done', token);
  for (let n = 0; n < 12; n++) {
    try {
      const r = await call({ action: 'check', token });
      S.order = r.order;
      if (r.order.status !== 'pending' || !fresh) break;
    } catch (e) {
      if (e.code === 'not_found') { S.order = { status: 'failed', total: 0 }; break; }
      if (n > 3) { msg('We could not reach the shop. Your payment is safe: open this page again in a minute.'); break; }
    }
    renderDone();
    await new Promise(r => setTimeout(r, 1500));
  }
  if (S.order && S.order.status === 'paid' && fresh) { S.q = {}; S.cur = null; localStorage.removeItem('ss-basket'); }
  renderDone(); renderHome(); renderBar();
}
/* Pay is always tappable: a missing answer is marked in red and scrolled to, so nobody wonders why nothing happens. */
function missing() {
  const m = [];
  if (!$('fn').value.trim()) m.push('f-fn');
  if (!$('ini').value.trim()) m.push('f-ini');
  if (!HERE && !/^[0-9]{4}$/.test($('pin').value)) m.push('f-pin');
  if (S.alg !== 'no') m.push('algbox');
  return m;
}
function markMissing(m) {
  ['f-fn', 'f-ini', 'f-pin', 'algbox'].forEach(id => $(id).classList.toggle('miss', m.includes(id)));
  $('who').classList.toggle('miss', m.some(id => id !== 'algbox'));
}
async function pay() {
  if (S.busy) return;
  const m = missing();
  if (m.length) {
    markMissing(m);
    const el = $(m[0]); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    const inp = el.querySelector('input'); if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 350);
    return;
  }
  S.busy = true; renderBar();
  const order = { first_name: $('fn').value.trim(), initial: $('ini').value.trim(), mode: HERE ? 'now' : 'lunch', pin: HERE ? '' : $('pin').value, allergies: S.alg,
    lines: Object.keys(S.q).map(k => ({ id: bid(k), qty: S.q[k], extras: ext(k), sauce: sau(k) || null })) };
  try {
    const r = await call({ action: 'place', order, ...(DOJO ? { via: 'dojo' } : {}) });
    remember(r.token, M.day);
    localStorage.setItem('ss-who', JSON.stringify({ fn: order.first_name, ini: order.initial }));
    if (!r.checkout_id && r.url) { location.href = r.url; return; }   // Dojo's own page (or an older SumUp function); it comes back with ?paid=
    S.paying = { token: r.token, checkout: r.checkout_id, url: r.url, total: r.total };
    S.busy = false;
    show('pay');
    mountCard();
  } catch (e) {
    S.busy = false;
    const it = e.detail && ALL[String(e.detail).split(' ')[1]];
    msg({ sold_out: (it ? it.n : 'Something') + ' just sold out. Take it off to carry on.',
      closed: HERE ? 'Phone orders are off right now. Please order at the counter.' : 'Pre-orders are closed right now.', name: 'Type your first name, letters only.', initial: 'Type the first letter of your surname.', pin: 'Pick a PIN of 4 numbers.',
      allergies: 'With an allergy, please order in the shop.' }[e.code] || 'Something went wrong. Nothing was charged. Try again.');
    try { await loadMenu(); renderAll(); } catch (x) { /* keep what we have */ }
  }
  renderBar();
}
// SumUp's card form, inside our page. SumUp checks the card (and any bank check, 3-D Secure) in its own frame.
function loadSdk() {
  return new Promise((ok, no) => {
    if (window.SumUpCard) return ok();
    const t = document.createElement('script'); t.src = CFG.sdk || 'https://gateway.sumup.com/gateway/ecom/card/v2/sdk.js';
    t.onload = () => ok(); t.onerror = () => no(new Error('sdk')); document.head.appendChild(t);
  });
}
async function mountCard() {
  const P = S.paying; if (!P) return;
  $('tot3').textContent = gbp(P.total);
  $('wallet').hidden = !P.url; if (P.url) $('wallet').href = P.url;   // SumUp's page, same tab; its success button brings them back
  $('sumup-card').innerHTML = '<div class="note" style="border:0">Loading the card form</div>';
  try { await loadSdk(); } catch (e) { $('sumup-card').innerHTML = '<div class="note req" style="border:0">Can\'t load the card form. Check your signal and try again.</div>'; return; }
  $('sumup-card').innerHTML = '';
  S.card = window.SumUpCard.mount({
    id: 'sumup-card', checkoutId: P.checkout, currency: 'GBP', locale: 'en-GB', amount: (P.total / 100).toFixed(2), showFooter: false,
    ...(CFG.googlePay ? { googlePay: CFG.googlePay } : {}),   // {merchantId, merchantName} from Google's Pay console
    onResponse: (type) => {
      if (type === 'success') { const t = P.token; S.paying = null; openOrder(t, true); }
      else if (type === 'fail') msg('The payment didn\'t go through. No money was taken. Try again or use another card.');
      else if (type === 'error') msg('SumUp couldn\'t take that payment. Check the card details and try again.');
    }
  });
}
// Paid on SumUp's own page (Apple Pay / Google Pay) and came back without its button: look it up.
async function payCheck() {
  const P = S.paying; if (!P || S.view !== 'pay') return;
  try { const o = await call({ action: 'check', token: P.token }); if (o && o.order && o.order.status === 'paid') { S.paying = null; openOrder(P.token, true); } } catch (e) { /* try again next time */ }
}
async function leavePay() {
  const P = S.paying; S.paying = null;
  try { if (S.card && S.card.unmount) S.card.unmount(); } catch (e) { /* gone */ }
  S.card = null; show('details');
  if (P) { try { await call({ action: 'cancel', token: P.token }); } catch (e) { /* frees itself after 35 min */ } refresh(true); }
}
function msg(t) { const e = $('err'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(msg.h); msg.h = setTimeout(() => e.classList.remove('on'), 6000); }

// ---------- views ----------
function renderHome() {
  const m = mine().filter(x => x.d >= (M ? M.today : ''));
  $('mine').style.display = m.length ? '' : 'none';
  $('mine').innerHTML = m.length ? `<button class="minebtn" data-open="${m[0].t}"><span class="cap" style="color:var(--pist)">Your order</span><b>${dayLabel(m[0].d)}</b><span>Show QR code →</span></button>` : '';
}
function renderAll() { renderBand(); renderSlots2(); renderHome(); renderCats(); renderTiles(); renderPanel(); if (S.view === 'details') renderDetails(); renderBar(); }
function show(v, token) {
  if (v === 'details' && !count()) v = 'menu';
  S.view = v;
  document.body.className = document.body.className.replace(/\bv-\w+/g, '').trim() + ' v-' + v;
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  if (v === 'menu' || v === 'home') { renderCats(); renderTiles(); renderPanel(); renderHome(); }
  if (v === 'details') renderDetails();
  if (v === 'done') renderDone();
  if (v === 'pay' && !S.paying) { show('details'); return; }
  renderBar();
  const h = v === 'done' ? 'order=' + token : v;
  if (location.hash.slice(1) !== h) history.replaceState(null, '', '#' + h);
  window.scrollTo(0, 0);
}
function save() { try { localStorage.setItem('ss-basket', JSON.stringify({ q: S.q, day: M && M.day })); } catch (e) { /* private mode */ } }
function change(id, d) {
  const i = ALL[bid(id)], cur = S.q[id] || 0; if (d > 0 && qOf(i.id) >= L(i)) return; const n = Math.max(0, cur + d);
  S.add = cur ? null : id; S.bump = cur && n ? id : null; S.pop = d > 0 ? i.id : null;
  if (n) S.q[id] = n; else { delete S.q[id]; if (S.cur === id) S.cur = Object.keys(S.q).find(k => bid(k) === i.id) || (qOf(i.id) ? null : i.id); }
  if (S.view === 'details') { if (!count()) { show('menu'); return; } renderDetails(); }
  else { renderTiles(); renderPanel(); }
  renderBar(); save(); S.pop = S.bump = S.add = null;
  const bk = $('bk'); bk.classList.remove('bump'); void bk.offsetWidth; bk.classList.add('bump');
}
function rekey(k, nk) { const q = S.q[k]; delete S.q[k]; S.q[nk] = (S.q[nk] || 0) + q; return nk; }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !M) return; const d = b.dataset;
  if (d.t) { const i = ALL[d.t]; if (S.view === 'home') { S.cat = Math.max(0, CATS.findIndex(c => c.items.includes(i))); show('menu'); }
    if (!L(i) || M.paused) { S.cur = d.t; renderPanel(true); return; } const fresh = !S.cur || bid(S.cur) !== d.t; if (fresh) S.cur = d.t; change(S.cur, 1); if (fresh) renderPanel(true); }
  else if (d.rmk) { const k = d.rmk; if (!S.q[k]) return; const x = d.rmx; rekey(k, sau(k) === x ? mk(bid(k), '', ext(k)) : mk(bid(k), sau(k), ext(k).filter(e => e !== x))); renderDetails(); renderBar(); save(); }
  else if (d.up) { const k = d.up; S.q[k] = (S.q[k] || 0) + 1; renderDetails(); renderBar(); save(); }
  else if (d.uperi) { const k = d.uperi; rekey(k, mk(bid(k), sau(k), ext(k).concat('Upgrade to Peri Peri'))); renderDetails(); renderBar(); save(); }
  else if (d.extra) { const k = S.cur, q = S.q[k] || 0; if (!q) return; let ex = ext(k); ex = ex.includes(d.extra) ? ex.filter(x => x !== d.extra) : ex.concat(d.extra); S.cur = rekey(k, mk(bid(k), sau(k), ex)); renderTiles(); renderPanel(); renderBar(); save(); }
  else if (d.sauce) { const k = S.cur, q = S.q[k] || 0; if (!q) return; S.cur = rekey(k, mk(bid(k), sau(k) === d.sauce ? '' : d.sauce, ext(k))); renderTiles(); renderPanel(); renderBar(); save(); }
  else if (d.cat) { if (+d.cat === S.cat) return; S.cat = +d.cat; S.cur = null; S.wipe = true; renderCats(); S.wipe = false; renderTiles(true); renderPanel(); }
  else if (d.inc) change(d.inc, 1);
  else if (d.dec) change(d.dec, -1);
  else if ('done' in d) { S.cur = null; renderPanel(); }
  else if (d.a) { S.alg = d.a; renderDetails(); renderBar(); }
  else if (d.open) openOrder(d.open, false);
  else if (b.id === 'agree') { S.agree = !S.agree; renderDetails(); renderBar(); }
  else if (d.go) { if (b.id === 'again') { S.order = null; } show(d.go); if (d.go !== 'done') refresh(); }
  else if (b.id === 'bk') { show(count() ? 'details' : 'menu'); }
  else if (b.id === 'go') { if (S.view === 'menu' || S.view === 'home') show('details'); else if (S.view === 'details') pay(); }
  else if (b.id === 'cancel') cancel();
  else if (b.id === 'payback') leavePay();
});
['fn', 'ini', 'pin'].forEach(id => $(id).addEventListener('input', () => { renderBar(); if (document.querySelector('.miss')) markMissing(missing()); }));
$('pin').addEventListener('input', () => { const v = $('pin').value.replace(/\D/g, '').slice(0, 4); if (v !== $('pin').value) $('pin').value = v; renderBar(); });

async function cancel() {
  if (!S.order || !S.order.cancellable) return;
  if (!S.cancelArm) { S.cancelArm = true; renderDone(); setTimeout(() => { if (S.cancelArm) { S.cancelArm = false; renderDone(); } }, 5000); return; }
  S.cancelArm = false; $('cancel').disabled = true; $('cancel').textContent = 'Cancelling';
  try { const r = await call({ action: 'cancel', token: S.order.token }); S.order = r.order; }
  catch (e) { if (e.order) S.order = e.order; msg(e.code === 'too_late' ? 'It\'s past ' + M.cutoff + ', so this order can\'t be cancelled now.' : 'Could not cancel. Try again, or ask us in the shop.'); }
  $('cancel').disabled = false; renderDone();
}
let lastLoad = 0;
async function refresh(now) { if (!now && Date.now() - lastLoad < 20000) return; lastLoad = Date.now(); try { await loadMenu(); renderAll(); } catch (e) { /* offline: keep showing */ } }

async function start() {
  try { const w = JSON.parse(localStorage.getItem('ss-who') || 'null'); if (w) { $('fn').value = w.fn || ''; $('ini').value = w.ini || ''; } } catch (e) { /* none */ }
  try { await loadMenu(); lastLoad = Date.now(); }
  catch (e) { $('load').innerHTML = '<span class="cap" style="color:var(--bad)">Can\'t reach the shop. Check your signal and reload.</span>'; return; }
  try { const b = JSON.parse(localStorage.getItem('ss-basket') || 'null'); if (b && b.day === M.day) Object.keys(b.q || {}).forEach(k => { if (ALL[bid(k)]) S.q[k] = b.q[k]; }); } catch (e) { /* none */ }
  document.body.classList.add('ready');
  renderBand(); renderSlots2();
  const h = location.hash.slice(1), back = new URLSearchParams(location.search).get('paid'), unpaid = new URLSearchParams(location.search).get('unpaid');
  if (unpaid) {   // pressed Back / cancel on Dojo's page: let the held order go and carry on with the same basket
    history.replaceState(null, '', location.pathname);
    show('details'); try { await call({ action: 'cancel', token: unpaid }); } catch (e) { /* frees itself */ } refresh(true);
  } else if (back) { history.replaceState(null, '', location.pathname); openOrder(back, true); }   // back from SumUp's page
  else if (h.startsWith('paid=')) openOrder(h.slice(5), true);
  else if (h.startsWith('order=')) openOrder(h.slice(6), false);
  else show(['home', 'menu', 'details'].includes(h) ? h : HERE ? 'menu' : 'home');
  setInterval(() => { renderBand(); if (S.view === 'home' || S.view === 'menu') refresh(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); payCheck(); } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) payCheck(); });
}
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['home', 'menu', 'details'].includes(h) && h !== S.view) show(h); });
start();
})();
