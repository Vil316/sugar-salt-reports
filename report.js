/* Sugar & Salt sales reports. Reads the till's cloud backup (Supabase) through one read-only function, till_report,
   which needs the report key. The report key can read sales but can't change them; the till's own secret is never here.
   Money is in pence, like the till. Days are calendar days (the till rolls its day over at midnight too). */
{
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx', till: 'sugar-salt' };
  var CFG = window.SSReportConfig || {};
  var DAY = 86400000;
  var st = { p: 'day', at: midnight(new Date()), sort: 'q', all: false, rows: null, busy: false, err: '', got: 0 };
  var cache = {};
  var $ = function (id) { return document.getElementById(id); };

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function repKey() { return CFG.secret || store('ssrKey'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(p) { var n = Math.abs(p || 0); return (p < 0 ? '−' : '') + '£' + Math.floor(n / 100).toLocaleString('en-GB') + '.' + String(n % 100).padStart(2, '0'); }
  function fmt0(p) { return '£' + Math.round((p || 0) / 100).toLocaleString('en-GB'); }
  function midnight(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); }
  function addDays(t, n) { var d = new Date(t); d.setDate(d.getDate() + n); return midnight(d); }
  function hhmm(t) { var d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function hourName(h) { return (h % 12 || 12) + (h < 12 ? 'am' : 'pm'); }

  /* The period on screen: [a, b) and the one before it, for the comparison. */
  function period() {
    var a, b, pa, label, today = midnight(new Date());
    if (st.p === 'day') {
      a = st.at; b = addDays(a, 1); pa = addDays(a, -7);
      label = a === today ? 'Today' : a === addDays(today, -1) ? 'Yesterday' : new Date(a).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
      return { a: a, b: b, pa: pa, pb: addDays(pa, 1), from: addDays(a, -13), vs: 'last ' + new Date(a).toLocaleDateString('en-GB', { weekday: 'long' }), label: label };
    }
    if (st.p === 'week') {
      var d = new Date(st.at); a = addDays(st.at, -((d.getDay() + 6) % 7)); b = addDays(a, 7);
      label = a <= today && today < b ? 'This week' : 'Week of ' + new Date(a).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return { a: a, b: b, pa: addDays(a, -7), pb: a, from: addDays(a, -7), vs: 'last week', label: label };
    }
    var m = new Date(st.at); a = new Date(m.getFullYear(), m.getMonth(), 1).getTime(); b = new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime();
    pa = new Date(m.getFullYear(), m.getMonth() - 1, 1).getTime();
    label = a <= today && today < b ? 'This month' : new Date(a).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    return { a: a, b: b, pa: pa, pb: a, from: pa, vs: 'last month', label: label };
  }

  function sales() { return st.rows ? st.rows.sales : []; }
  /* Same sums as the till's Today screen: voids don't count, refunds count on the day they were given. */
  /* Uber Eats / Just Eat orders (till 1.34): paid on the app, so not cash and not card */
  var APPS = { uber: 'Uber Eats', je: 'Just Eat' };
  function sum(a, b) {
    var r = { n: 0, sales: 0, cash: 0, card: 0, ref: 0, refN: 0, refCash: 0, voidN: 0, voidAmt: 0, disc: 0, discN: 0, items: {}, hours: {}, orders: [] };
    sales().forEach(function (s) {
      if (s.t >= a && s.t < b) {
        r.orders.push(s);
        if (s.void) { r.voidN++; r.voidAmt += s.total; }
        else {
          var c = s.pay === 'cash' ? s.total : s.pay === 'split' ? (s.cash || 0) : 0;
          r.n++; r.sales += s.total; r.cash += c; if (APPS[s.pay]) { var ak = s.pay + (s.coll ? 'C' : 'D'); r[ak] = (r[ak] || 0) + s.total; r[ak + 'N'] = (r[ak + 'N'] || 0) + 1; } else r.card += s.total - c; if (s.pay === 'online') r.online = (r.online || 0) + s.total;
          if (s.disc) { r.discN++; r.disc += s.disc; }
          var h = new Date(s.t).getHours(), e = r.hours[h] || (r.hours[h] = { n: 0, amt: 0 }); e.n++; e.amt += s.total;
          (s.items || []).forEach(function (i) { if (i.n === 'Carrier bag') return; var x = r.items[i.n] || (r.items[i.n] = { q: 0, amt: 0 }); x.q += i.q; x.amt += i.amt; });
        }
      }
      (s.refunds || []).forEach(function (f) {
        if (f.t < a || f.t >= b) return;
        r.refN++; r.ref += f.amt; if (f.pay === 'cash') { r.refCash += f.amt; r.cash -= f.amt; } else if (APPS[f.pay]) { var fk = f.pay + (s.coll ? 'C' : 'D'); r[fk] = (r[fk] || 0) - f.amt; } else r.card -= f.amt;
        (f.items || []).forEach(function (y) { var it = (s.items || [])[y.i]; if (!it || it.n === 'Carrier bag' || !r.items[it.n]) return; r.items[it.n].q -= y.q; r.items[it.n].amt -= Math.round(it.amt * y.q / it.q); });
      });
    });
    r.total = r.sales - r.ref;
    return r;
  }

  function load(force) {
    var p = period(), to = Math.min(p.b, Date.now() + DAY), ck = p.from + '-' + p.b, k = repKey();
    if (!k) { showKey(''); return; }
    if (cache[ck] && !force && Date.now() - cache[ck].got < 120000) { st.rows = cache[ck]; st.got = cache[ck].got; st.err = ''; render(); return; }
    st.busy = true; render();
    fetch(SB.url + '/rest/v1/rpc/till_report', { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_till: SB.till, p_key: k, p_from: new Date(p.from).toISOString(), p_to: new Date(to).toISOString() }) })
      .then(function (r) { return r.text().then(function (x) { if (!r.ok) throw new Error(/report key/.test(x) ? 'key' : 'HTTP ' + r.status); return JSON.parse(x); }); })
      .then(function (rows) {
        var seen = {}, list = [];
        rows.forEach(function (r) { if (r.kind !== 'sale' || !r.data || r.data.t == null) return; seen[r.data.t] = r.data; });
        Object.keys(seen).forEach(function (t) { list.push(seen[t]); });
        list.sort(function (x, y) { return x.t - y.t; });
        cache[ck] = { sales: list, got: Date.now() }; st.rows = cache[ck]; st.got = cache[ck].got; st.err = ''; st.busy = false;
        try { store('ssrLast', JSON.stringify({ ck: ck, sales: list, got: st.got })); } catch (e) { }
        render();
      })
      .catch(function (e) {
        st.busy = false;
        if (e.message === 'key' && !CFG.secret) { store('ssrKey', null); showKey('That key didn\'t work. Check it and try again.'); return; }
        st.err = e.message === 'key' ? 'The report key in this app was turned down.' : 'Couldn\'t reach the sales backup. Check the phone\'s internet.';
        render();
      });
  }

  function showKey(msg) { $('keybox').hidden = false; $('main').innerHTML = ''; $('keyerr').textContent = msg; $('upd').textContent = ''; }

  function render() {
    var p = period(), today = midnight(new Date());
    $('label').textContent = p.label;
    $('next').disabled = p.b > today;
    $('refresh').classList.toggle('spin', st.busy);
    $('upd').textContent = st.busy ? 'Loading…' : st.got ? 'Updated ' + hhmm(st.got) : '';
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.p === st.p); });
    if (st.err && !st.rows) { $('main').innerHTML = '<div class="msg"><b>No connection</b>' + esc(st.err) + '<br><button data-act="retry">Try again</button></div>'; return; }
    if (!st.rows) { $('main').innerHTML = '<div class="empty">Loading sales…</div>'; return; }
    var r = sum(p.a, p.b), now = Date.now(), live = p.a <= now && now < p.b;
    /* while the period is still going, compare with the same point of the last one */
    var cut = live ? p.pa + (now - p.a) : p.pb, pr = sum(p.pa, Math.min(p.pb, cut)), diff = r.total - pr.total;
    var chg = pr.total ? (diff >= 0 ? '▲ ' : '▼ ') + fmt(Math.abs(diff)) + ' (' + Math.round(Math.abs(diff) * 100 / pr.total) + '%) on ' + p.vs + (live ? ' so far' : '') : pr.n === 0 && r.n ? 'Nothing on ' + p.vs + ' to compare' : '';
    var h = (st.err ? '<div class="msg err" style="padding:12px 18px">' + esc(st.err) + '</div>' : '')
      + '<section class="hero"><div class="cap">Taken' + (live ? ' so far' : '') + '</div><div class="big">' + fmt(r.total) + '</div><div class="chg ' + (pr.total ? (diff >= 0 ? 'up' : 'dn') : '') + '">' + esc(chg) + '</div></section>';
    var cashP = r.total > 0 ? Math.max(0, Math.round(r.cash * 100 / (r.cash + r.card || 1))) : 0;
    h += '<div class="kf"><div><span>Orders</span><b>' + r.n + '</b><small>' + (pr.n ? pr.n + ' ' + esc(p.vs) : '&nbsp;') + '</small></div>'
      + '<div><span>Average order</span><b>' + fmt(r.n ? Math.round(r.sales / r.n) : 0) + '</b><small>' + (pr.n ? fmt(Math.round(pr.sales / pr.n)) + ' before' : '&nbsp;') + '</small></div>'
      + '<div><span>Cash</span><b>' + fmt(r.cash) + '</b><div class="mix"><i style="width:' + cashP + '%;background:var(--amb)"></i></div></div>'
      + '<div><span>' + (r.online ? 'Card &amp; online' : 'Card') + '</span><b>' + fmt(r.card) + '</b><div class="mix"><i style="width:' + (r.total > 0 ? 100 - cashP : 0) + '%;background:var(--ac)"></i></div></div>'
      + '<div><span>Refunds</span><b' + (r.refN ? ' class="warn"' : '') + '>' + fmt(r.ref) + '</b><small>' + r.refN + (r.refN === 1 ? ' refund' : ' refunds') + '</small></div>'
      + '<div><span>Voids · discounts</span><b>' + r.voidN + ' · ' + fmt(r.disc) + '</b><small>' + fmt(r.voidAmt) + ' voided</small></div>'
      + ['uberD', 'uberC', 'jeD', 'jeC'].filter(function (k) { return r[k + 'N'] || r[k]; }).map(function (k) { var q = r[k + 'N'] || 0; return '<div><span>' + APPS[k.slice(0, -1)] + (k.slice(-1) === 'C' ? ' collection' : ' delivery') + '</span><b>' + fmt(r[k] || 0) + '</b><small>' + q + (q === 1 ? ' order' : ' orders') + '</small></div>'; }).join('') + '</div>';
    h += profit(r, p);
    h += daysChart(p, today) + hoursChart(r) + sellers(r) + (st.p === 'day' ? orders(r) : '');
    h += '<p class="foot">From the till\'s cloud backup. A sale shows here within a minute when the till has internet.</p>';
    $('main').innerHTML = h;
  }

  function daysChart(p, today) {
    var a = st.p === 'day' ? p.from : p.a, b = st.p === 'day' ? p.b : p.b, ds = [], max = 1;
    for (var t = a; t < b; t = addDays(t, 1)) { var v = t > today ? null : sum(t, addDays(t, 1)).total; ds.push({ t: t, v: v }); if (v > max) max = v; }
    var lab = function (d) { var x = new Date(d.t); return st.p === 'month' ? (x.getDate() === 1 || x.getDate() % 5 === 0 ? x.getDate() : '') : x.toLocaleDateString('en-GB', { weekday: 'narrow' }); };
    var best = ds.reduce(function (m, d) { return d.v > (m ? m.v : -1) ? d : m; }, null);
    return '<section class="sec"><h2>Takings by day<span>' + (best && best.v ? 'Best ' + new Date(best.t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) + ' · ' + fmt0(best.v) : '') + '</span></h2>'
      + '<p class="sub">' + (st.p === 'day' ? 'Last 14 days. Tap a day to open it.' : 'Tap a day to open it.') + '</p>'
      + '<div class="days">' + ds.map(function (d) { return '<button data-day="' + d.t + '" class="' + (st.p === 'day' && d.t === st.at ? 'sel' : st.p !== 'day' ? 'sel' : '') + (d.t === today ? ' today' : '') + '" aria-label="' + esc(new Date(d.t).toDateString() + ' ' + fmt(d.v || 0)) + '"' + (d.v == null ? ' disabled' : '') + '><i style="height:' + (d.v ? Math.max(2, Math.round(d.v * 100 / max)) : 0) + '%"></i></button>'; }).join('') + '</div>'
      + '<div class="daylab">' + ds.map(function (d) { return '<span class="' + (d.t === st.at && st.p === 'day' ? 'sel' : '') + '">' + lab(d) + '</span>'; }).join('') + '</div></section>';
  }

  function hoursChart(r) {
    var hs = Object.keys(r.hours).map(Number);
    if (!hs.length) return '<section class="sec"><h2>Busy hours</h2><p class="sub">No sales in this period yet.</p></section>';
    var lo = Math.min(7, Math.min.apply(null, hs)), hi = Math.max(17, Math.max.apply(null, hs)), max = 1, top = null, out = '';
    for (var h = lo; h <= hi; h++) { var e = r.hours[h]; if (e && e.n > max) max = e.n; if (e && (!top || e.n > r.hours[top].n)) top = h; }
    for (h = lo; h <= hi; h++) {
      var x = r.hours[h] || { n: 0, amt: 0 };
      out += '<span class="h">' + hourName(h) + '</span><div class="bar"><i class="' + (h === top ? 'top' : '') + '" style="width:' + Math.round(x.n * 100 / max) + '%"></i></div><span class="v">' + x.n + '<em>' + fmt0(x.amt) + '</em></span>';
    }
    return '<section class="sec"><h2>Busy hours<span>Busiest ' + hourName(top) + '–' + hourName(top + 1) + '</span></h2><p class="sub">Orders started in each hour' + (st.p === 'day' ? '' : ', all days added up') + '.</p><div class="hrs">' + out + '</div></section>';
  }

  function sellers(r) {
    var list = Object.keys(r.items).map(function (n) { return { n: n, q: r.items[n].q, amt: r.items[n].amt }; }).filter(function (x) { return x.q > 0; });
    list.sort(function (x, y) { return st.sort === 'q' ? y.q - x.q || y.amt - x.amt : y.amt - x.amt || y.q - x.q; });
    var shown = list.slice(0, 15);
    return '<section class="sec"><h2>Best sellers<span>' + list.length + ' items sold</span></h2>'
      + '<div class="sw"><button data-sort="q" class="' + (st.sort === 'q' ? 'on' : '') + '">Most sold</button><button data-sort="amt" class="' + (st.sort === 'amt' ? 'on' : '') + '">Most money</button></div>'
      + (shown.length ? '<table>' + shown.map(function (x, i) { return '<tr><td class="n">' + (i + 1) + '</td><td>' + esc(x.n) + '</td><td class="r">' + x.q + '</td><td class="r">' + fmt(x.amt) + '</td></tr>'; }).join('') + '</table>' : '<p class="sub">Nothing sold yet.</p>') + '</section>';
  }

  function orders(r) {
    var os = r.orders.slice().reverse(), shown = st.all ? os : os.slice(0, 12);
    if (!os.length) return '';
    var pay = function (s) { return APPS[s.pay] ? APPS[s.pay] + (s.coll ? ' collection' : ' delivery') : (s.pay === 'card' ? 'Card' : s.pay === 'split' ? 'Split' : s.pay === 'online' ? 'Online' : 'Cash'); };
    return '<section class="sec"><h2>Orders<span>' + os.length + '</span></h2><table class="ord">' + shown.map(function (s) {
      var items = (s.items || []).map(function (i) { return (i.q > 1 ? i.q + '× ' : '') + i.n; }).join(', ');
      var rf = (s.refunds || []).reduce(function (a, f) { return a + f.amt; }, 0);
      return '<tr class="' + (s.void ? 'void' : '') + '"><td class="n">' + esc((s.pno ? 'P' + s.pno : s.lt ? 'L' + s.no : s.no)) + ' · ' + hhmm(s.t) + '</td><td>' + esc(items) + '<small>' + pay(s) + (s.void ? ' · void' : '') + (rf ? ' · ' + fmt(rf) + ' refunded' : '') + (s.note ? ' · ' + esc(s.note) : '') + '</small></td><td class="r">' + fmt(s.total) + '</td></tr>';
    }).join('') + '</table>' + (os.length > shown.length ? '<button class="more" data-act="all">Show all ' + os.length + ' orders</button>' : '') + '</section>';
  }

  /* Profit: sales from the till minus the rough costs from the Profit Plan sheet (profit_costs_get, report key).
     Weekly overheads, boss and wage are counted per shop day (Mon to Sat, closed days too, up to today); what was
     bought counts on the day it was bought. Hidden until the costs have been copied over. */
  var pl = { d: null, at: 0, busy: false };
  function iso(t) { var d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function plLoad() {
    var k = repKey(); if (!k || pl.busy) return;
    pl.busy = true;
    fetch(SB.url + '/rest/v1/rpc/profit_costs_get', { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_till: SB.till, p_key: k }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (x) { if (x && x.data && x.data.v === 1) { pl.d = x.data; pl.at = Date.parse(x.saved_at); } })
      .catch(function () { })
      .then(function () { pl.busy = false; if (st.rows) render(); });
  }
  /* One-off changes to the bills, [day, pence off, why]: e.g. December 2026 counts as half a month (Vilson, 1 Jan) */
  function billsOff(c, a0, b0) { return (c.adjust || []).reduce(function (s, x) { return s + (x[0] >= a0 && x[0] < b0 && x[0] >= c.start ? x[1] : 0); }, 0); }
  /* Week and Month (19 Dec, Vilson): the whole period's costs first (every Mon-Sat of it: bills, boss, shopping so far,
     1.2% on card so far), then how much shop sales have covered, then what's left for him against his wage target.
     Same rules as the sheet's Profit & loss tab. Day keeps the day-by-day sum below. */
  function costsFirst(r, p) {
    var c = pl.d, a0 = iso(p.a), b0 = iso(p.b), days = 0, hol = 0;
    var s0 = new Date(c.start + 'T00:00:00').getTime(); if (p.a < s0) r = sum(s0, p.b); /* sales before the takeover don't count */
    for (var t = p.a; t < p.b; t = addDays(t, 1)) {
      var ds = iso(t); if (ds < c.start || new Date(t).getDay() === 0) continue;
      days++; if (c.holidays.some(function (h) { return h[0] <= ds && ds <= h[1]; })) hol++;
    }
    if (!days) return '';
    var bought = 0, buyN = 0, pay = 0;
    c.buys.forEach(function (b) { if (b[0] >= a0 && b[0] < b0 && b[0] >= c.start) { bought += b[1]; buyN++; } });
    (c.payouts || []).forEach(function (x) { if (x[0] >= a0 && x[0] < b0 && x[0] >= c.start) pay += x[1]; });
    var app = ['uberD', 'uberC', 'jeD', 'jeC'].reduce(function (s, k) { return s + (r[k] || 0); }, 0);
    var bills = c.weekly.reduce(function (s, w) { return s + w[1]; }, 0) * days / 6 - billsOff(c, a0, b0);
    var fees = Math.max(0, r.card - (r.online || 0)) * c.cardPct / 100;
    var boss = ((days - hol) * c.bossTerm + hol * c.bossHol) / 6, wage = Math.round(c.wage * days / 6);
    var costs = Math.round(bills + fees + boss + bought); bills = Math.round(bills); fees = Math.round(fees); boss = Math.round(boss);
    var shop = r.total - app, got = shop + pay, left = got - costs;
    var wk = st.p === 'week', line = function (n, v, sub, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + n + (sub ? '<small>' + sub + '</small>' : '') + '</td><td class="r">' + fmt(v) + '</td></tr>'; };
    return '<section class="sec pl"><h2>' + (wk ? 'Week' : 'Month') + '\u2019s costs first<span>' + days + ' shop days</span></h2><table>'
      + line('Bills', -bills, 'Rent, power, water, internet, Dojo, insurance, repairs')
      + line('Card fees', -fees, c.cardPct + '% of card sales so far')
      + line('Boss', -boss, hol ? hol + ' holiday ' + (hol === 1 ? 'day' : 'days') : '')
      + line('Shopping', -bought, buyN + (buyN === 1 ? ' buy' : ' buys') + ' so far')
      + line('Costs', -costs, '', 'sum')
      + line('Shop sales', shop, app ? 'Uber Eats and Just Eat left out' : 'So far')
      + (pay ? line('App payouts', pay, 'From invoices') : '')
      + (left < 0
        ? '<tr class="net"><td>Still to cover<small>Then your wage target ' + fmt(wage) + '</small></td><td class="r neg">' + fmt(-left) + '</td></tr>'
        : '<tr class="net"><td>Left for you<small>Your wage target ' + fmt(wage) + (left >= wage ? ', plus ' + fmt(left - wage) + ' profit' : ', ' + fmt(wage - left) + ' to go') + '</small></td><td class="r">' + fmt(left) + '</td></tr>')
      + '</table><p class="sub plf">Rough costs from your Profit Plan sheet' + (pl.at ? ', copied ' + new Date(pl.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + hhmm(pl.at) : '') + '.</p></section>';
  }

  function profit(r, p) {
    var c = pl.d; if (!c) return '';
    if (st.p !== 'day') return costsFirst(r, p);
    /* today counts once the first sale is in, so the morning doesn't start with a day of costs and no takings */
    var today = midnight(new Date()), end = sales().some(function (s) { return s.t >= today; }) ? today : addDays(today, -1);
    var days = 0, hol = 0, a0 = iso(p.a), b0 = iso(p.b);
    for (var t = p.a; t < p.b && t <= end; t = addDays(t, 1)) {
      var ds = iso(t); if (ds < c.start || new Date(t).getDay() === 0) continue;
      days++; if (c.holidays.some(function (h) { return h[0] <= ds && ds <= h[1]; })) hol++;
    }
    var bought = 0, buyN = 0;
    c.buys.forEach(function (b) { if (b[0] >= a0 && b[0] < b0 && b[0] >= c.start) { bought += b[1]; buyN++; } });
    if (!days && !bought) return '';
    var app = ['uberD', 'uberC', 'jeD', 'jeC'].reduce(function (s, k) { return s + (r[k] || 0); }, 0);
    var shopCard = Math.max(0, r.card - (r.online || 0));
    var over = Math.round(c.weekly.reduce(function (s, w) { return s + w[1]; }, 0) * days / 6 + shopCard * c.cardPct / 100 - billsOff(c, a0, iso(addDays(Math.min(end, addDays(p.b, -1)), 1))));
    /* 19 Dec: Uber Eats and Just Eat are left out of profit (sales and commission) until Vilson has their invoices, as in the sheet */
    var shop = r.total - app, pay = 0;
    (c.payouts || []).forEach(function (x) { if (x[0] >= a0 && x[0] < b0 && x[0] >= c.start) pay += x[1]; });
    var boss = Math.round(((days - hol) * c.bossTerm + hol * c.bossHol) / 6), wage = Math.round(c.wage * days / 6);
    var exp = bought + over + boss, net = shop + pay - exp - wage;
    var line = function (n, v, sub, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + n + (sub ? '<small>' + sub + '</small>' : '') + '</td><td class="r">' + fmt(v) + '</td></tr>'; };
    return '<section class="sec pl"><h2>Profit<span>' + days + (days === 1 ? ' shop day' : ' shop days') + '</span></h2><table>'
      + line(app ? 'Shop sales' : 'Sales', shop, app ? 'Uber Eats and Just Eat left out' : '')
      + (pay ? line('App payouts', pay, 'Uber Eats and Just Eat, from invoices') : '')
      + line('Stuff bought', -bought, buyN + (buyN === 1 ? ' purchase' : ' purchases'))
      + line('Overheads', -over, 'Rent, bills, card fees, repairs')
      + line('Boss', -boss, hol ? hol + ' holiday ' + (hol === 1 ? 'day' : 'days') : '')
      + line('Expenses', -exp, '', 'sum')
      + line('Your wages', -wage)
      + '<tr class="net"><td>Profit</td><td class="r' + (net < 0 ? ' neg' : '') + '">' + fmt(net) + '</td></tr></table>'
      + '<p class="sub plf">Rough costs from your Profit Plan sheet' + (pl.at ? ', copied ' + new Date(pl.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + hhmm(pl.at) : '') + '.</p></section>';
  }

  function move(n) {
    if (st.p === 'day') st.at = addDays(st.at, n);
    else if (st.p === 'week') st.at = addDays(st.at, 7 * n);
    else { var d = new Date(st.at); st.at = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); }
    if (st.at > midnight(new Date())) st.at = midnight(new Date());
    st.all = false; load();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.p) { st.p = b.dataset.p; if (st.p !== 'day' && st.at > midnight(new Date())) st.at = midnight(new Date()); load(); }
    else if (b.id === 'prev') move(-1);
    else if (b.id === 'next') move(1);
    else if (b.id === 'refresh' || b.dataset.act === 'retry') { load(true); plLoad(); }
    else if (b.dataset.day) { st.p = 'day'; st.at = Number(b.dataset.day); st.all = false; load(); }
    else if (b.dataset.sort) { st.sort = b.dataset.sort; render(); }
    else if (b.dataset.act === 'all') { st.all = true; render(); }
  });
  $('keyform').addEventListener('submit', function (e) {
    e.preventDefault(); var v = $('keyin').value.trim(); if (!v) return;
    store('ssrKey', v); $('keybox').hidden = true; load(true); liveLoad(); plLoad();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && repKey()) { if (midnight(new Date()) !== midnight(st.got || Date.now()) && st.p === 'day') st.at = midnight(new Date()); load(); } });
  setInterval(function () { if (!document.hidden && repKey() && !st.busy) load(true); }, 120000);


  /* Live: the order open on the till right now (till_live, read with the same report key). Only on today's Day page,
     asked for every 5 seconds while the page is on screen. It is never counted in any total. */
  var lv = { d: null, at: 0, skew: 0, busy: false, err: false };
  function liveOn() { return st.p === 'day' && st.at === midnight(new Date()) && !!repKey(); }
  function liveLoad() {
    if (!liveOn() || document.hidden || lv.busy) { liveRender(); return; }
    lv.busy = true;
    fetch(SB.url + '/rest/v1/rpc/till_live', { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_till: SB.till, p_key: repKey() }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) { var x = rows && rows[0]; lv.d = x ? x.data : null; lv.at = x ? Date.parse(x.updated_at) : 0; lv.skew = x ? Date.now() - Date.parse(x.now) : 0; lv.err = false; })
      .catch(function () { lv.err = true; })
      .then(function () { lv.busy = false; liveRender(); });
  }
  function ago(ms) { var s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h'; }
  function liveLines(ls) {
    return '<table class="lvl">' + ls.map(function (l) { return '<tr><td class="q">' + l.q + '</td><td>' + esc(l.n) + (l.sub ? '<small>' + esc(l.sub) + '</small>' : '') + '</td><td class="r">' + fmt(l.amt) + '</td></tr>'; }).join('') + '</table>';
  }
  function liveRender() {
    var box = $('live');
    if (!liveOn()) { box.hidden = true; return; }
    box.hidden = false;
    var d = lv.d, now = Date.now() - lv.skew, old = !lv.at || now - lv.at > 150000;
    var state = lv.err && !d ? '<span class="st">No signal</span>' : !d ? '<span class="st">Waiting</span>'
      : old ? '<span class="st off">Offline since ' + hhmm(lv.at) + '</span>' : '<span class="st on"><i></i>Live</span>';
    var h = '<div class="lvh"><h2>On the till now</h2>' + state + '</div>';
    if (d && !old) {
      if (d.lines && d.lines.length) {
        var n = d.lines.reduce(function (a, l) { return a + l.q; }, 0);
        h += '<div class="lvo"><div class="lvm">Order ' + esc(d.no) + ' · ' + n + (n === 1 ? ' item' : ' items') + (d.since ? ' · started ' + ago(now - d.since) + ' ago' : '') + '</div>'
          + liveLines(d.lines)
          + (d.disc ? '<div class="lvx"><span>Discount</span><span>−' + fmt(d.disc) + '</span></div>' : '')
          + (d.note ? '<div class="lvx"><span>Note</span><span class="nt">' + esc(d.note) + '</span></div>' : '')
          + '<div class="lvt"><span>Total</span><b>' + fmt(d.total) + '</b></div></div>';
      } else h += '<p class="lve">Order panel is empty.</p>';
      if (d.held && d.held.length) h += '<div class="lvhd"><h3>Held<span>' + d.held.length + '</span></h3>' + d.held.map(function (x) {
        return '<div class="hrow"><span class="n">' + hhmm(x.t) + '</span><span class="it">' + esc(x.lines.map(function (l) { return (l.q > 1 ? l.q + '× ' : '') + l.n; }).join(', ')) + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span><span class="r">' + fmt(x.total) + '</span></div>'; }).join('') + '</div>';
    }
    box.innerHTML = h;
  }
  setInterval(liveLoad, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) liveLoad(); });
  document.addEventListener('click', function () { setTimeout(liveLoad, 50); });
  window.SSLiveSet = function (d, agoMs) { lv.d = d; lv.at = Date.now() - (agoMs || 2000); lv.skew = 0; lv.err = false; liveRender(); };

  /* show the last copy straight away while the fresh one loads */
  try { var last = JSON.parse(store('ssrLast') || 'null'); var p0 = period(); if (last && last.ck === p0.from + '-' + p0.b) { st.rows = { sales: last.sales, got: last.got }; st.got = last.got; } } catch (e) { }
  window.SSReportSet = function (rows) { st.rows = { sales: rows, got: Date.now() }; st.got = st.rows.got; render(); };
  window.SSProfitSet = function (d) { pl.d = d; pl.at = Date.now(); render(); };
  load(true); liveLoad(); plLoad();
}
