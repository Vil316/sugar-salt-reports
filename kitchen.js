/* Sugar & Salt kitchen screen (8 Dec 2026), for the iPad by the fryer.
   Left: what to cook for every open order, added up from the recipes in recipes.js (tap a line once it's cooking).
   Right: the orders, oldest first, with how long they've waited; Done takes one off the screen.
   Reads, every few seconds, with the report key (the same read-only key as the phone sales page):
     till_report  today's sales from the till's cloud backup (an order is open while the till hasn't completed it),
     till_live    the order being rung up on the till right now (shown greyed, not paid yet),
     kitchen_feed today's school lunch pre-orders and the kitchen's own Done ticks (supabase/kitchen.sql),
     menu_get     the menu, to know each item's extras and which items are drinks.
   It never changes a sale. Done here is only a kitchen tick (kitchen_mark); completing on the till also clears it. */
(function () {
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx', till: 'sugar-salt' };
  var CFG = window.SSKitchenConfig || {};
  if (CFG.url) SB.url = CFG.url; if (CFG.key) SB.key = CFG.key;
  var R = window.SSRecipes;
  var POLL = CFG.poll || 4000, AMBER = 3 * 60000, LATE = 5 * 60000, DBL = 500;
  var BELL = CFG.bell || { 1: '13:10', 2: '13:10', 3: '13:10', 4: '12:20', 5: '12:20' };   // school lunch bell by weekday
  var STATIONS = [['grill', 'Grill'], ['fryer', 'Fryer'], ['hot', 'Hot pots'], ['oven', 'Oven'], ['cold', 'Cold'], ['bread', 'Bread']];
  var PAY = { cash: 'Cash', card: 'Card', split: 'Split', online: 'Shop QR', uber: 'Uber Eats', je: 'Just Eat' };

  var st = { sales: [], live: null, pre: [], done: {}, pend: {}, menu: null, ok: true, feedOk: true, lastOk: 0, busy: false, showDone: false,
    seen: {}, contrib: {}, ticks: {}, day: '', toast: null, layout: null };
  var $ = function (id) { return document.getElementById(id); };

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function repKey() { return CFG.secret || store('ssrKey'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function midnight() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function hhmm(t) { var d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function mmss(ms) { var x = Math.max(0, Math.round(ms / 1000)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); }
  function num(x) {
    var w = Math.floor(x + 1e-9), f = x - w;
    if (f < 0.01) return String(w);
    if (Math.abs(f - 0.5) < 0.01) return (w ? w : '') + '½';
    return (Math.round(x * 10) / 10).toString();
  }
  function now() { return Date.now() + (st.skew || 0); }

  function rpc(name, args) {
    return fetch(SB.url + '/rest/v1/rpc/' + name, { method: 'POST', cache: 'no-store',
      headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { } if (!r.ok) { var e2 = new Error((j && (j.message || j.hint)) || ('HTTP ' + r.status)); e2.status = r.status; throw e2; } return j; }); });
  }

  /* ---------- the menu: names, extras sets, drinks ---------- */
  function menuInfo() {
    var m = st.menu, out = { set: {}, list: {}, byName: {}, drink: {} };
    if (!m) return out;
    var tabOf = {}; (m.sections || []).forEach(function (s) { tabOf[s.id] = s.tab; });
    (m.items || []).forEach(function (i) {
      out.set[i.id] = i.set; out.list[i.id] = i.list; out.byName[i.name] = i.id;
      var tab = String(tabOf[i.section] || '').toLowerCase();
      if (tab.indexOf('drink') >= 0 || tab.indexOf('ice') >= 0) out.drink[i.id] = 1;
    });
    return out;
  }
  function loadMenu() {
    rpc('menu_get', {}).then(function (m) { if (m && m.items) { st.menu = m; render(); } }, function () { });
  }

  /* ---------- orders from the three sources, in one shape ---------- */
  function splitMods(s) { return String(s || '').split(/\s*(?:,|·)\s*/).filter(Boolean); }
  function saleLines(s) {
    if (s.raw && s.raw.length) return s.raw.map(function (l) { return { id: l.id, n: l.n, ch: l.ch || '', q: l.q, mods: (l.mods || []).map(function (m) { return m.n; }) }; });
    return (s.items || []).map(function (i) {
      var n = String(i.n || ''), ch = i.ch || '';
      if (ch && n.slice(-(ch.length + 3)) === ' · ' + ch) n = n.slice(0, -(ch.length + 3));
      return { id: i.id, n: n, ch: ch, q: i.q, mods: splitMods(i.mods) };
    });
  }
  function liveLines(ls, M) {
    return (ls || []).map(function (l) {
      var id = M.byName[l.n] || (/^Pot of /.test(l.n) ? 'pot' : ''), parts = String(l.sub || '').split(' · '), ch = '';
      if (id && M.list[id] && parts.length) ch = parts.shift();
      return { id: id, n: l.n, ch: ch, q: l.q, mods: splitMods(parts.join(', ')) };
    });
  }
  function preLines(o) { return (o.lines || []).map(function (l) { return { id: l.id, n: l.name, ch: '', q: l.qty || 1, mods: (l.extras || []).concat(l.sauce ? [l.sauce] : []) }; }); }

  function bellToday() {
    var b = BELL[new Date().getDay()]; if (!b) return null;
    var p = b.split(':'), d = new Date(); d.setHours(+p[0], +p[1], 0, 0); return d.getTime();
  }
  // Pre-orders join the prep list from 30 minutes before the bell to the end of lunch (50 minutes after).
  function lunchCooking() { var b = bellToday(); if (!b) return true; var t = now(); return t >= b - 30 * 60000 && t <= b + 50 * 60000; }

  function orders() {
    var M = menuInfo(), out = [], gone = [];
    st.sales.forEach(function (s) {
      if (s.void || s.done !== false) return;
      var ref = 's' + s.t, o = { ref: ref, kind: 'sale', no: s.pno ? 'P' + s.pno : String(s.no), t: s.t, note: s.note || '',
        tag: s.pay === 'online' ? 'Shop QR' + (s.web ? ' · ' + s.web : '') : (s.hand ? 'Card by hand' : (PAY[s.pay] || s.pay || '') + (s.coll ? ' · Collection' : (s.pay === 'uber' || s.pay === 'je') ? ' · Delivery' : '')),
        lines: saleLines(s).filter(function (l) { return l.id !== 'bag' && l.n !== 'Carrier bag'; }) };
      if (st.done[ref]) gone.push(o); else out.push(o);
    });
    out.sort(function (a, b) { return a.t - b.t; });
    var pre = [], preGone = [];
    st.pre.forEach(function (p) {
      if (p.status !== 'paid') return;
      var o = { ref: 'p' + p.id, kind: 'pre', no: p.num ? 'P' + p.num : 'P', name: p.name, t: p.paid_at ? Date.parse(p.paid_at) : now(), lines: preLines(p) };
      if (st.done[o.ref]) preGone.push(o); else pre.push(o);
    });
    var lv = st.live, till = null;
    if (lv && lv.data && lv.data.lines && lv.data.lines.length && now() - Date.parse(lv.updated_at) < 3 * 60000)
      till = { ref: 'live', kind: 'till', no: String(lv.data.no || ''), t: lv.data.since || now(), note: lv.data.note || '', lines: liveLines(lv.data.lines, M) };
    return { list: out, pre: pre, till: till, gone: gone.concat(preGone), M: M };
  }

  /* ---------- recipes: order lines -> things to cook ---------- */
  function ingDef(k) {
    if (R.ING[k]) return R.ING[k];
    if (k.indexOf('fill:') === 0) return { n: k.slice(5), u: 'portions', st: 'cold', o: 10 };
    if (k.indexOf('pot:') === 0) return { n: k.slice(4) + ' pot', u: '', st: 'cold', o: 30 };
    return { n: k, u: '', st: 'cold', o: 99 };
  }
  function lineIngs(l, M) {
    var out = [], id = l.id, set = M.set[id] || R.SET[id] || '';
    function add(list) {
      (list || []).forEach(function (x) {
        var k = x[0];
        if (k === '@choice') { if (!l.ch) return; if (R.CHOICE[l.ch]) { R.CHOICE[l.ch].forEach(function (y) { out.push([y[0], y[1] * x[1]]); }); return; } k = 'fill:' + l.ch; }
        else if (k.indexOf('@fill:') === 0) k = 'fill:' + k.slice(6);
        out.push([k, x[1]]);
      });
    }
    if (id === 'pot') out.push(['pot:' + String(l.n).replace(/^Pot of /, ''), 1]);
    else add(R.ITEM[id]);
    l.mods.forEach(function (m) { add(R.MOD[set + '|' + m] || R.MOD['*|' + m]); });
    return out.map(function (x) { return [x[0], x[1] * (l.q || 1)]; });
  }
  function prep(O) {
    var tot = {}, cooking = lunchCooking(), src = O.list.slice();
    if (cooking) src = src.concat(O.pre);
    if (O.till) src.push(O.till);
    var contrib = {};
    src.forEach(function (o) {
      var c = contrib[o.ref] = {};
      o.lines.forEach(function (l) {
        lineIngs(l, O.M).forEach(function (x) {
          var k = x[0], e = tot[k] || (tot[k] = { k: k, q: 0, who: {}, till: 0, order: [] });
          e.q += x[1]; c[k] = (c[k] || 0) + x[1];
          if (o.kind === 'till') e.till += x[1];
          else { if (!(o.no in e.who)) e.order.push(o.no); e.who[o.no] = (e.who[o.no] || 0) + x[1]; }
        });
      });
    });
    // An order that left the screen takes its share out of what was already ticked.
    Object.keys(st.contrib).forEach(function (ref) {
      if (contrib[ref]) return;
      var c = st.contrib[ref]; Object.keys(c).forEach(function (k) { if (st.ticks[k]) st.ticks[k] = Math.max(0, st.ticks[k] - c[k]); });
    });
    st.contrib = contrib;
    Object.keys(st.ticks).forEach(function (k) { if (!tot[k]) delete st.ticks[k]; else st.ticks[k] = Math.min(st.ticks[k], tot[k].q); });
    saveTicks();
    return tot;
  }
  function saveTicks() { store('kTicks', JSON.stringify({ day: dayKey(), ticks: st.ticks, contrib: st.contrib })); }
  function loadTicks() { try { var j = JSON.parse(store('kTicks') || 'null'); if (j && j.day === dayKey()) { st.ticks = j.ticks || {}; st.contrib = j.contrib || {}; } } catch (e) { } }

  /* ---------- drawing ---------- */
  function renderPrep(O) {
    var tot = prep(O), html = '', boxes = 0;
    STATIONS.forEach(function (S) {
      var rows = Object.keys(tot).map(function (k) { return tot[k]; }).filter(function (e) { return ingDef(e.k).st === S[0] && e.q > 0.001; });
      if (!rows.length) return;
      rows.sort(function (a, b) {
        var da = (st.ticks[a.k] || 0) >= a.q - 1e-9, db = (st.ticks[b.k] || 0) >= b.q - 1e-9;
        if (da !== db) return da ? 1 : -1;
        return ingDef(a.k).o - ingDef(b.k).o || ingDef(a.k).n.localeCompare(ingDef(b.k).n);
      });
      var colour = R.COLOUR[S[0]] || 'amber', right = '';
      if (S[0] === 'fryer') { var ch = tot.chips ? tot.chips.q : 0; if (ch) right = '≈ ' + (Math.round(ch * 0.25 * 10) / 10) + ' kg'; }
      html += '<div class="st box"><div class="bh"><span class="cap">' + S[1] + '</span><span class="cap">' + esc(right) + '</span></div>';
      rows.forEach(function (e) {
        var d = ingDef(e.k), tk = st.ticks[e.k] || 0, left = e.q - tk, ok = left < 1e-9, part = tk > 0 && !ok;
        html += '<button class="ing' + (ok ? ' ok' : '') + (part ? ' part' : '') + '" data-act="tick" data-k="' + esc(e.k) + '">'
          + '<span class="big c-' + colour + '">' + num(ok ? e.q : left) + (part ? '<small>/' + num(e.q) + '</small>' : '') + '</span>'
          + '<span class="nm">' + esc(d.n) + (d.u ? '<small>' + esc(d.u) + '</small>' : '') + '</span>'
          + (e.till && !ok ? '<span class="tl">+' + num(e.till) + '</span>' : '') + '</button>';
      });
      html += '</div>'; boxes++;
    });
    $('prep').innerHTML = boxes ? html : '<div class="empty">Nothing to cook</div>';
  }

  function lineHtml(l, M) {
    var drink = M.drink[l.id] || (!R.ITEM[l.id] && l.id !== 'pot' && !l.ch && !l.mods.length && st.menu && !M.set[l.id]);
    var sub = [l.ch].concat(l.mods).filter(Boolean).join(' · ');
    return '<li' + (drink ? ' class="dr"' : '') + '><span class="q">' + esc(l.q) + '</span><div><div class="nm">' + esc(l.n) + '</div>'
      + (sub ? '<div class="op">' + esc(sub) + '</div>' : '') + '</div></li>';
  }
  function orderHtml(o, M, extra) {
    var age = now() - o.t, isNew = !st.seen[o.ref]; st.seen[o.ref] = 1;
    var cls = 'od' + (o.kind === 'till' ? ' till' : '') + (o.kind === 'pre' ? ' pre' : '') + (o.kind !== 'till' && !extra && age >= LATE ? ' late' : '') + (extra ? ' gone' : '') + (isNew ? ' in' : '');
    var tag = o.kind === 'till' ? 'On the till' : o.tag || '';
    var t = o.kind === 'till' ? '—' : extra ? hhmm(o.t) : mmss(age);
    var tc = o.kind !== 'till' && !extra && age >= AMBER && age < LATE ? ' warn' : '';
    var h = '<div class="' + cls + '" data-ref="' + esc(o.ref) + '" data-t="' + o.t + '"><div class="h"><div><span class="cap">' + esc(tag) + '</span>'
      + '<span class="n">' + esc(o.no) + (o.name ? '<small>' + esc(o.name) + '</small>' : '') + '</span></div><span class="t' + tc + '">' + t + '</span></div>'
      + '<ul>' + o.lines.map(function (l) { return lineHtml(l, M); }).join('') + '</ul>'
      + (o.note ? '<div class="nt">' + esc(o.note) + '</div>' : '');
    if (extra) h += '<button class="back" data-act="undone" data-ref="' + esc(o.ref) + '">Bring back</button>';
    else if (o.kind === 'till') h += '<div class="foot cap">Not paid yet</div>';
    else h += '<button class="done" data-act="done" data-ref="' + esc(o.ref) + '">Done</button>';
    return h + '</div>';
  }
  function preBlock(O) {
    if (!O.pre.length) return '';
    var b = bellToday(), agg = {}, keys = [];
    O.pre.forEach(function (o) { o.lines.forEach(function (l) {
      var k = l.n + (l.mods.length ? ' · ' + l.mods.join(' · ') : '');
      if (!agg[k]) { agg[k] = { id: l.id, n: l.n, ch: '', q: 0, mods: l.mods }; keys.push(k); } agg[k].q += l.q;
    }); });
    keys.sort(function (a, c) { return agg[c].q - agg[a].q; });
    var o = { ref: 'pre', kind: 'pre', no: 'Lunch', name: '', t: now(), tag: O.pre.length + ' pre-order' + (O.pre.length === 1 ? '' : 's') + (b ? ' · bell ' + hhmm(b) : ''), lines: keys.map(function (k) { return agg[k]; }) };
    var h = orderHtml(o, O.M, false);
    return h.replace('<span class="t">0:00</span>', '')
      .replace(/ late/, '').replace('data-act="done" data-ref="pre"', 'data-act="predone"').replace('>Done<', '>All packed<');
  }
  // Busy: more orders than fit as big tickets. Then either every order as a small ticket on one screen ('grid'),
  // or one cook list for all orders with the order numbers beside it ('batch').
  function layout() { return st.layout || store('kLayout') || CFG.layout || 'list'; }
  function busy(O) { return !st.showDone && O.list.length + (O.pre.length ? 1 : 0) + (O.till ? 1 : 0) > 4; }
  function smallHtml(o, M) {
    var age = now() - o.t, till = o.kind === 'till', isNew = !st.seen[o.ref]; st.seen[o.ref] = 1;
    var cls = 'od' + (till ? ' till' : '') + (o.kind === 'pre' ? ' pre' : '') + (!till && o.ref !== 'pre' && age >= LATE ? ' late' : '') + (isNew ? ' in' : '');
    var t = till ? '—' : o.ref === 'pre' ? '' : mmss(age), tc = !till && age >= AMBER && age < LATE ? ' warn' : '';
    var act = till ? '' : o.ref === 'pre' ? ' data-act="predone"' : ' data-act="done" data-ref="' + esc(o.ref) + '"';
    return '<button class="' + cls + '"' + act + (o.ref !== 'pre' && !till ? ' data-t="' + o.t + '"' : '') + '><div class="h"><span class="n">' + esc(o.no) + '</span><span class="t' + tc + '">' + t + '</span></div><ul>'
      + o.lines.map(function (l) {
        var drink = M.drink[l.id], sub = [l.ch].concat(l.mods).filter(Boolean).join(' · ');
        return '<li' + (drink ? ' class="dr"' : '') + '><b>' + esc(l.q) + '</b> ' + esc(l.n) + (sub ? ' <i>' + esc(sub) + '</i>' : '') + '</li>';
      }).join('') + '</ul>' + (o.note ? '<div class="nt">' + esc(o.note) + '</div>' : '') + '</button>';
  }
  function allTickets(O) {
    var pre = O.pre.length ? [preTicket(O)] : [];
    return O.list.concat(lunchCooking() ? pre : []).concat(O.till ? [O.till] : []).concat(lunchCooking() ? [] : pre);
  }
  function preTicket(O) {
    var agg = {}, keys = [];
    O.pre.forEach(function (o) { o.lines.forEach(function (l) {
      var k = l.n + (l.mods.length ? ' · ' + l.mods.join(' · ') : '');
      if (!agg[k]) { agg[k] = { id: l.id, n: l.n, ch: '', q: 0, mods: l.mods }; keys.push(k); } agg[k].q += l.q;
    }); });
    keys.sort(function (a, c) { return agg[c].q - agg[a].q; });
    return { ref: 'pre', kind: 'pre', no: 'Lunch · ' + O.pre.length, t: now(), lines: keys.map(function (k) { return agg[k]; }) };
  }
  function gridHtml(O) {
    var T = allTickets(O), n = T.length, cols = n <= 8 ? 4 : n <= 15 ? 5 : n <= 24 ? 6 : 7, rows = Math.ceil(n / cols);
    return { cls: 'queue dense r' + Math.min(rows, 6), style: 'grid-template-columns:repeat(' + cols + ',minmax(0,1fr));grid-template-rows:repeat(' + rows + ',minmax(0,1fr))',
      html: T.map(function (o) { return smallHtml(o, O.M); }).join('') };
  }
  function batchHtml(O) {
    var T = allTickets(O).filter(function (o) { return o.ref !== 'pre'; }), items = {}, keys = [];
    var src = T.concat(lunchCooking() ? O.pre : []);
    src.forEach(function (o) {
      if (o.kind === 'till') return;
      o.lines.forEach(function (l) {
        if (O.M.drink[l.id]) return;
        var sub = [l.ch].concat(l.mods).filter(Boolean).join(' · '), k = l.n + '|' + sub;
        var e = items[k] || (items[k] = { n: l.n, sub: sub, q: 0, who: {}, order: [], late: {} });
        if (!items[k].q && !e.order.length) keys.push(k);
        e.q += l.q; if (!(o.no in e.who)) e.order.push(o.no); e.who[o.no] = (e.who[o.no] || 0) + l.q;
        if (now() - o.t >= LATE && o.kind !== 'pre') e.late[o.no] = 1;
      });
    });
    keys.sort(function (a, b) { return items[b].q - items[a].q || items[a].n.localeCompare(items[b].n); });
    var left = '<div class="bb box">' + (keys.length ? keys.map(function (k) {
      var e = items[k];
      return '<div class="bi"><span class="big">' + num(e.q) + '</span><div class="w"><b>' + esc(e.n) + (e.sub ? '<small>' + esc(e.sub) + '</small>' : '') + '</b>'
        + '<span class="who">' + e.order.map(function (no) { return '<i' + (e.late[no] ? ' class="bad"' : '') + '>' + esc(no) + (e.who[no] > 1 ? '×' + e.who[no] : '') + '</i>'; }).join('') + '</span></div></div>';
    }).join('') : '<div class="qe">Nothing to cook</div>') + '</div>';
    var nums = allTickets(O).map(function (o) {
      var age = now() - o.t, till = o.kind === 'till', pre = o.ref === 'pre';
      var cls = 'nb' + (till ? ' till' : '') + (pre ? ' pre' : '') + (!till && !pre && age >= LATE ? ' late' : '');
      var act = till ? '' : pre ? ' data-act="predone"' : ' data-act="done" data-ref="' + esc(o.ref) + '"';
      return '<button class="' + cls + '"' + act + (!till && !pre ? ' data-t="' + o.t + '"' : '') + '><span class="n">' + esc(pre ? 'Lunch' : o.no) + '</span><span class="t' + (!till && !pre && age >= AMBER && age < LATE ? ' warn' : '') + '">' + (till ? 'till' : pre ? '\u00d7' + O.pre.length : mmss(age)) + '</span></button>';
    }).join('');
    return { cls: 'queue batch', style: '', html: left + '<div class="nums box">' + nums + '</div>' };
  }
  // List: one row per order, like the cook list: big order number, what's in it, how long it's waited. Tap a row = Done.
  function listHtml(O) {
    var T = allTickets(O), n = T.length, cols = n <= 10 ? 1 : n <= 22 ? 2 : 3;
    var rows = T.map(function (o) {
      var age = now() - o.t, till = o.kind === 'till', pre = o.ref === 'pre', late = !till && !pre && age >= LATE;
      var act = till ? '' : pre ? ' data-act="predone"' : ' data-act="done" data-ref="' + esc(o.ref) + '"';
      var items = o.lines.map(function (l) {
        var sub = [l.ch].concat(l.mods).filter(Boolean).join(', ');
        return '<span' + (O.M.drink[l.id] ? ' class="dr"' : '') + '><em>' + esc(l.q) + '</em> ' + esc(l.n) + (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</span>';
      }).join('');
      var meta = till ? 'On the till' : pre ? O.pre.length + ' pre-orders' : (o.tag || '');
      return '<button class="lr' + (till ? ' till' : '') + (pre ? ' pre' : '') + (late ? ' late' : '') + '"' + act + (!till && !pre ? ' data-t="' + o.t + '"' : '') + '>'
        + '<span class="n">' + esc(pre ? 'Lunch' : o.no) + '</span><span class="w"><span class="it">' + items + '</span>'
        + (o.note ? '<span class="nt">' + esc(o.note) + '</span>' : '')
        + '<span class="m"><span class="t' + (!till && !pre && age >= AMBER && age < LATE ? ' warn' : '') + '">' + (till || pre ? '' : mmss(age)) + '</span>' + esc(meta) + '</span></span></button>';
    }).join('');
    return { cls: 'queue lst c' + cols, style: '', html: '<div class="lb box">' + rows + '</div>' };
  }
  function renderQueue(O) {
    var html, n = O.list.length + O.pre.length, q = $('queue'), y = q.scrollTop, x = q.scrollLeft, cls = 'queue' + (st.showDone ? ' list' : ''), style = '';
    $('app').className = busy(O) ? 'busy' : '';
    if (st.showDone) {
      var g = O.gone.slice().sort(function (a, b) { return b.t - a.t; });
      html = '<div class="qh"><span class="cap">Done here today</span><button class="cap" data-act="showdone" style="color:var(--tx)">Back</button></div>'
        + (g.length ? g.map(function (o) { return orderHtml(o, O.M, true); }).join('') : '<div class="qe">None yet</div>');
    } else if (busy(O)) {
      var lay = layout(), r = lay === 'batch' ? batchHtml(O) : lay === 'grid' ? gridHtml(O) : listHtml(O); html = r.html; cls = r.cls; style = r.style;
    } else {
      html = O.list.map(function (o) { return orderHtml(o, O.M, false); }).join('')
        + (lunchCooking() ? preBlock(O) : '')
        + (O.till ? orderHtml(O.till, O.M, false) : '')
        + (!lunchCooking() ? preBlock(O) : '')
        + (!n && !O.till ? '<div class="qe">No orders</div>' : '');
    }
    q.className = cls; q.setAttribute('style', style); q.innerHTML = html; q.scrollTop = y; q.scrollLeft = x;
  }
  function renderTop(O) {
    $('cook').innerHTML = '<b>' + O.list.length + '</b> to cook';
    $('ontill').innerHTML = '<b>' + (O.till ? 1 : 0) + '</b> on the till';
    $('donebtn').innerHTML = st.showDone ? '<b>' + O.gone.length + '</b> done' : '<b>' + O.gone.length + '</b> done';
    var net = $('net');
    if (!st.ok) { net.className = 'k off'; net.textContent = 'Offline' + (st.lastOk ? ' since ' + hhmm(st.lastOk) : ''); net.hidden = false; }
    else if (!st.feedOk) { net.className = 'k off'; net.textContent = 'Pre-orders not set up'; net.hidden = false; }
    else net.hidden = true;
  }
  function render() {
    if (st.day !== dayKey()) { st.day = dayKey(); st.ticks = {}; st.contrib = {}; st.seen = {}; }
    var O = orders();
    renderPrep(O); renderQueue(O); renderTop(O);
  }
  // Timers and colours change every second without redrawing the screen.
  function tick() {
    $('clock').textContent = hhmm(now());
    var els = document.querySelectorAll('[data-t]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i]; if (/\b(till|gone|pre)\b/.test(el.className) || el.closest('.list')) continue;
      var age = now() - +el.getAttribute('data-t'), t = el.querySelector('.t');
      if (t) { t.textContent = mmss(age); t.className = 't' + (age >= AMBER && age < LATE ? ' warn' : ''); }
      if (age >= LATE && el.className.indexOf(' late') < 0) el.className += ' late';
    }
  }

  /* ---------- reading ---------- */
  function poll() {
    if (st.busy || !repKey()) return;
    st.busy = true;
    var k = repKey(), from = new Date(midnight()).toISOString(), to = new Date(midnight() + 86400000 + 3600000).toISOString();
    Promise.all([
      rpc('till_report', { p_till: SB.till, p_key: k, p_from: from, p_to: to }),
      rpc('till_live', { p_till: SB.till, p_key: k }).catch(function () { return null; }),
      rpc('kitchen_feed', { p_till: SB.till, p_key: k }).then(function (f) { st.feedOk = true; return f; }, function (e) { if (/bad report key/.test(e.message)) throw e; st.feedOk = false; return null; })
    ]).then(function (r) {
      var m0 = midnight();
      st.sales = (r[0] || []).filter(function (x) { return x.kind === 'sale' && x.data && x.data.t >= m0; }).map(function (x) { return x.data; });
      var lv = r[1] && r[1][0]; st.live = lv || null;
      if (lv && lv.now) st.skew = Date.parse(lv.now) - Date.now();
      var f = r[2];
      st.pre = f ? f.pre || [] : [];
      var done = {}; (f ? f.done || [] : Object.keys(st.done)).forEach(function (x) { done[x] = 1; });
      Object.keys(st.pend).forEach(function (x) { if (st.pend[x]) done[x] = 1; else delete done[x]; });
      st.done = done;
      st.ok = true; st.lastOk = Date.now(); st.busy = false; $('keyscreen').hidden = true;
      render();
    }, function (e) {
      st.busy = false;
      if (/bad report key/.test(e.message)) { store('ssrKey', null); showKey('That key didn’t work.'); return; }
      st.ok = false; renderTop(orders());
    });
  }
  function mark(ref, on) {
    st.pend[ref] = on; if (on) st.done[ref] = 1; else delete st.done[ref];
    rpc('kitchen_mark', { p_till: SB.till, p_key: repKey(), p_ref: ref, p_done: on })
      .then(function () { delete st.pend[ref]; }, function () { setTimeout(function () { if (ref in st.pend) mark(ref, st.pend[ref]); }, 5000); });
  }

  /* ---------- touch ---------- */
  function toast(text, undo) {
    var el = $('toast'); clearTimeout(st.toast);
    el.innerHTML = '<span>' + esc(text) + '</span>' + (undo ? '<button data-act="undo">Undo</button>' : '');
    el.hidden = false; st.undo = undo;
    st.toast = setTimeout(function () { el.hidden = true; st.undo = null; }, 6000);
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]'); if (!b) return;
    var a = b.getAttribute('data-act'), ref = b.getAttribute('data-ref');
    wake();
    /* Done needs a double tap, so a stray touch by the fryer never clears an order. */
    if (a === 'done' || a === 'predone') {
      var key = a + '|' + (ref || ''), t0 = Date.now();
      if (!st.arm || st.arm.key !== key || t0 - st.arm.at > DBL) {
        clearTimeout(st.armT); document.querySelectorAll('.armed').forEach(function (e) { e.classList.remove('armed'); });
        st.arm = { key: key, at: t0 }; b.classList.add('armed');
        st.armT = setTimeout(function () { st.arm = null; b.classList.remove('armed'); }, DBL);
        return;
      }
      clearTimeout(st.armT); st.arm = null;
    }
    if (a === 'tick') {
      var k = b.getAttribute('data-k'), O = orders(), tot = prep(O), e = tot[k]; if (!e) return;
      st.ticks[k] = (st.ticks[k] || 0) >= e.q - 1e-9 ? 0 : e.q; saveTicks(); render();
    } else if (a === 'done') {
      var o = orders().list.filter(function (x) { return x.ref === ref; })[0];
      mark(ref, true); render(); toast((o ? o.no : 'Order') + ' done', [ref]);
    } else if (a === 'predone') {
      var refs = orders().pre.map(function (x) { return x.ref; });
      refs.forEach(function (r) { mark(r, true); }); render(); toast('Lunch pre-orders packed', refs);
    } else if (a === 'undo') {
      (st.undo || []).forEach(function (r) { mark(r, false); }); $('toast').hidden = true; st.undo = null; render();
    } else if (a === 'undone') { mark(ref, false); render(); }
    else if (a === 'showdone') { st.showDone = !st.showDone; render(); }
  });

  /* Keep the iPad awake while the screen is open (Safari 16.4 and later). */
  var lock = null;
  function wake() { try { if (navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () { }); } catch (e) { } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { wake(); poll(); } });

  function showKey(msg) { $('keyscreen').hidden = false; $('keyerr').textContent = msg || ''; setTimeout(function () { $('keyin').focus(); }, 50); }
  $('keyform').addEventListener('submit', function (ev) {
    ev.preventDefault(); var v = $('keyin').value.trim(); if (!v) return;
    store('ssrKey', v); $('keyerr').textContent = ''; poll();
  });

  loadTicks(); st.day = dayKey();
  if (!repKey()) showKey(); else poll();
  loadMenu(); render(); tick();
  setInterval(poll, POLL); setInterval(tick, 1000); setInterval(loadMenu, 10 * 60000);
  wake();
})();
