/* Sugar & Salt buys, for the phone (16 Dec 2026). What Vilson buys each day: an item from his stock list (its rough
   price from the Profit Plan sheet fills in, and he can change it) or anything typed, like a run to Kohenoor.
   Saved to Supabase (buy_add, checked with the menu key the Menu and Stock pages keep). If there's no signal the buy
   waits on the phone and goes as soon as it can. Claude copies the buys into the sheet's Purchases tab every day, and
   the Sales page's profit counts them straight away. Money is in pence. */
(function () {
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx' };
  var SHOPS = ['Kohenoor', 'Bestway Dundee', 'ASDA', 'Rough & Fraser', 'Farmfoods', 'Other'];
  var $ = function (id) { return document.getElementById(id); };
  var START = '2026-12-14';
  var st = { mode: 'day', day: today(), rows: [], week: [], every: [], sheet: [], stock: [], pick: null, packs: 1, shop: '', open: null, busy: false, err: '' };

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function key() { return store('ssmKey'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(p) { var n = Math.abs(Math.round(p || 0)); return (p < 0 ? '−' : '') + '£' + Math.floor(n / 100).toLocaleString('en-GB') + '.' + String(n % 100).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return iso(new Date()); }
  function shift(day, n) { var d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function monday(day) { var d = new Date(day + 'T12:00:00'); return shift(day, -((d.getDay() + 6) % 7)); }
  function call(fn, body) {
    return fetch(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { } if (!r.ok) throw new Error(j && j.message || 'HTTP ' + r.status); return j; }); });
  }
  function toast(m) { var t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2600); }

  /* buys typed with no signal wait here, oldest first */
  function queue(q) { if (q === undefined) { try { return JSON.parse(store('ssBuyQ') || '[]'); } catch (e) { return []; } } store('ssBuyQ', JSON.stringify(q)); }
  function flush() {
    var q = queue(); if (!q.length || !key() || flush.on) return Promise.resolve();
    flush.on = true;
    return call('buy_add', { p_key: key(), p: q[0] }).then(function () { queue(queue().slice(1)); flush.on = false; return flush(); },
      function (e) { flush.on = false; if (/menu key/i.test(e.message)) { store('ssmKey', null); showKey(); } throw e; });
  }

  function load() {
    if (!key()) { showKey(); return; }
    st.busy = true; paint();
    var wk = monday(st.day);
    flush().catch(function () { }).then(function () {
      return call('buy_list', { p_key: key(), p_from: START, p_to: shift(st.day > shift(wk, 6) ? st.day : shift(wk, 6), 1) });
    }).then(function (rows) {
      rows = (rows || []).filter(function (r) { return !r.deleted_at; });
      st.every = rows;
      st.week = rows.filter(function (r) { return r.day >= wk && r.day <= st.day; });
      st.rows = rows.filter(function (r) { return r.day === st.day; }); st.err = ''; st.got = new Date();
    }, function (e) { st.err = /menu key/i.test(e.message) ? '' : 'No signal. Buys you add will wait on this phone.'; if (/menu key/i.test(e.message)) { store('ssmKey', null); showKey(); } })
      .then(function () { st.busy = false; paint(); });
    if (!st.stock.length) loadStock();
    loadSheet();
  }
  /* purchases logged in the sheet's Purchases tab (receipts, messages): read with the Sales page's report key from the
     costs copy. Sheet rows carry 4 fields, phone buys merged in carry 3, so only the sheet's are kept here. */
  function loadSheet() {
    var rk = store('ssrKey'); if (!rk) return;
    call('profit_costs_get', { p_till: 'sugar-salt', p_key: rk }).then(function (r) {
      var b = r && r.data && r.data.buys || [];
      st.sheet = b.filter(function (x) { return x.length >= 4; }).map(function (x) {
        var n = String(x[4] || ''), photo = /Photo:/i.test(n);
        n = n.replace(/\.?\s*Photo:\s*\S+/gi, '').replace(/^\s*[.;,]\s*|\s*[.;,]\s*$/g, '').trim();
        return { sheet: true, day: x[0], paid_p: x[1], item: x[2], supplier: x[3] || '', note: n, photo: photo, rough: !!x[5] };
      });
      store('ssBuySheet', JSON.stringify(st.sheet)); paint();
    }).catch(function () { });
  }

  function loadStock() {
    try { st.stock = JSON.parse(store('ssBuyStock') || '[]'); } catch (e) { }
    call('stock_get', { p_key: key() }).then(function (counts) {
      var c = (counts || []).filter(function (x) { return x.data && x.data.items && x.data.items.length; })[0];
      if (!c) return;
      st.stock = c.data.items.filter(function (it) { return !it.gone; }).map(function (it) { return { name: it.name, sup: it.sup || '', pp: it.pp, per: it.per, unit: it.unit, note: it.note || '' }; });
      store('ssBuyStock', JSON.stringify(st.stock));
    }).catch(function () { });
  }

  function paint() {
    var t = today();
    if (!st.sheet.length) { try { st.sheet = JSON.parse(store('ssBuySheet') || '[]'); } catch (e) { } }
    if (st.mode === 'week') return paintWeek();
    var wk0 = monday(st.day), sh = st.sheet.filter(function (r) { return r.day === st.day; });
    $('tabs').innerHTML = tabs(); $('add').hidden = !key(); $('copy').hidden = true;
    $('label').textContent = st.day === t ? 'Today' : st.day === shift(t, -1) ? 'Yesterday' : new Date(st.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    $('next').disabled = st.day >= t;
    $('refresh').classList.toggle('spin', st.busy);
    $('refresh').classList.toggle('off', !!st.err);
    var q = queue().filter(function (b) { return b.day === st.day; });
    $('upd').textContent = st.busy ? 'Loading' : q.length ? q.length + ' waiting' : st.got ? 'Saved' : '';
    var all = sh.concat(st.rows).concat(q.map(function (b) { return { wait: true, item: b.item, supplier: b.supplier, packs: b.packs, paid_p: b.paid_p, note: b.note, stock_item: b.stock_item }; }));
    $('total').textContent = money(all.reduce(function (a, r) { return a + r.paid_p; }, 0));
    var wk = st.week.reduce(function (a, r) { return a + r.paid_p; }, 0) + queue().filter(function (b) { return b.day >= monday(st.day) && b.day <= st.day && b.day !== st.day; }).reduce(function (a, b) { return a + b.paid_p; }, 0) + q.reduce(function (a, b) { return a + b.paid_p; }, 0)
      + st.sheet.filter(function (r) { return r.day >= wk0 && r.day <= st.day; }).reduce(function (a, r) { return a + r.paid_p; }, 0);
    $('week').textContent = 'This week ' + money(wk);
    $('list').innerHTML = (st.err ? '<p class="none err">' + esc(st.err) + '</p>' : '') + (all.length ? all.map(row).join('') : '<p class="none">Nothing bought ' + (st.day === t ? 'today' : 'this day') + ' yet.</p>');
    paintShops();
    paintForm();
  }

  function tabs() { return '<button data-mode="day"' + (st.mode === 'day' ? ' class="on"' : '') + '>Day</button><button data-mode="week"' + (st.mode === 'week' ? ' class="on"' : '') + '>Week</button>'; }
  function waiting() { return queue().map(function (b) { return { wait: true, day: b.day, item: b.item, supplier: b.supplier, packs: b.packs, paid_p: b.paid_p, note: b.note, stock_item: b.stock_item }; }); }
  function dlabel(day, o) { return new Date(day + 'T12:00:00').toLocaleDateString('en-GB', o || { weekday: 'short', day: 'numeric', month: 'short' }); }

  /* Week (19 Dec, Vilson: "a proper list of everything bought in a week to close it"): every buy Monday to Sunday from
     the phone and from the sheet's Purchases tab, by day, each with its shop and where it came from; prices nobody gave
     are marked. The total is the Shopping line of the Sales page's Week view. */
  function weekRows() {
    var a = monday(st.day), b = shift(a, 6);
    return st.sheet.concat(st.every).concat(waiting()).filter(function (r) { return r.day >= a && r.day <= b && r.day >= START; })
      .sort(function (x, y) { return x.day < y.day ? -1 : x.day > y.day ? 1 : (y.paid_p - x.paid_p); });
  }
  function paintWeek() {
    var t = today(), a = monday(st.day), b = shift(a, 6), rows = weekRows();
    $('tabs').innerHTML = tabs(); $('add').hidden = true; $('copy').hidden = !rows.length;
    $('label').textContent = a === monday(t) ? 'This week' : 'Week of ' + dlabel(a, { day: 'numeric', month: 'short' });
    $('next').disabled = a >= monday(t);
    $('refresh').classList.toggle('spin', st.busy); $('refresh').classList.toggle('off', !!st.err);
    $('upd').textContent = st.busy ? 'Loading' : '';
    var tot = rows.reduce(function (s, r) { return s + r.paid_p; }, 0), rough = rows.filter(function (r) { return r.rough; });
    $('total').textContent = money(tot);
    $('week').textContent = dlabel(a, { day: 'numeric', month: 'short' }) + ' to ' + dlabel(b, { day: 'numeric', month: 'short' }) + ' · ' + rows.length + (rows.length === 1 ? ' buy' : ' buys')
      + (rough.length ? ' · ' + rough.length + ' at rough price (' + money(rough.reduce(function (s, r) { return s + r.paid_p; }, 0)) + ')' : '');
    var h = st.err ? '<p class="none err">' + esc(st.err) + '</p>' : '', day = '';
    rows.forEach(function (r) {
      if (r.day !== day) {
        day = r.day; var dt = rows.filter(function (x) { return x.day === day; }).reduce(function (s, x) { return s + x.paid_p; }, 0);
        h += '<div class="dhead"><b>' + esc(dlabel(day, { weekday: 'long', day: 'numeric', month: 'short' })) + '</b><span>' + money(dt) + '</span></div>';
      }
      h += row(r);
    });
    $('list').innerHTML = h || '<p class="none">Nothing bought this week yet.</p>';
    paintShops();
  }
  function row(r) {
    var bits = [r.supplier || 'Shop not given', r.stock_item && r.packs ? r.packs + (Number(r.packs) === 1 ? ' pack' : ' packs') : '', r.note, r.rough ? 'rough price, none given' : '', r.photo ? 'receipt kept' : '', r.wait ? 'waiting for signal' : '', r.sheet ? 'in your sheet' : 'added on phone'].filter(Boolean).join(' · ');
    var open = r.id && st.open === r.id;
    return '<div class="brow' + (open ? ' open' : '') + (r.wait ? ' wait' : '') + (r.rough ? ' rough' : '') + '"' + (r.id ? ' data-row="' + esc(r.id) + '" role="button" tabindex="0"' : '') + '><b>' + esc(r.item) + '</b><span class="r">' + money(r.paid_p) + '</span><small>' + esc(bits) + '</small>'
      + (open ? '<button class="del" data-del="' + esc(r.id) + '">Remove this buy</button>' : '') + '</div>';
  }
  function copyWeek() {
    var a = monday(st.day), rows = weekRows(), day = '', out = ['Sugar & Salt buys, week of ' + dlabel(a, { day: 'numeric', month: 'long', year: 'numeric' }), ''];
    rows.forEach(function (r) {
      if (r.day !== day) { day = r.day; out.push(dlabel(day, { weekday: 'long', day: 'numeric', month: 'short' })); }
      out.push('  ' + r.item + ', ' + (r.supplier || 'shop not given') + ', ' + money(r.paid_p) + (r.rough ? ' (rough price)' : ''));
    });
    out.push('', 'Total ' + money(rows.reduce(function (s, r) { return s + r.paid_p; }, 0)));
    var txt = out.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Week list copied'); }, function () { toast('Could not copy'); });
  }

  /* what went to each shop (Boss counts as a shop): this week and since the takeover, phone buys + sheet + waiting */
  function paintShops() {
    var wk0 = monday(st.day), wk1 = shift(wk0, 6), m = {};
    st.every.concat(st.sheet).concat(queue()).forEach(function (r) {
      if (r.day < START) return;
      var n = (r.supplier || '').trim() || 'Shop not given'; if (n === 'Bestway Dundee') n = 'Bestway';
      var k = n.toLowerCase(), e = m[k] || (m[k] = { n: n, w: 0, all: 0 });
      e.all += r.paid_p; if (r.day >= wk0 && r.day <= wk1) e.w += r.paid_p;
    });
    var rows = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.all - a.all; });
    $('byshop').innerHTML = rows.length ? '<h3>By shop</h3><div class="srow sh"><span></span><span>This week</span><span>Since 14 Dec</span></div>'
      + rows.map(function (e) { return '<div class="srow"><b>' + esc(e.n) + '</b><span>' + money(e.w) + '</span><span>' + money(e.all) + '</span></div>'; }).join('') : '';
  }

  function rough() { var it = st.pick; return it ? Math.round(it.pp * st.packs) : 0; }
  function paintForm() {
    var it = st.pick;
    $('shops').innerHTML = SHOPS.map(function (s) { var on = s === 'Other' ? st.shop && SHOPS.indexOf(st.shop) < 0 || st.other : st.shop === s && !st.other; return '<button data-shop="' + esc(s) + '" class="' + (on ? 'on' : '') + '">' + esc(s === 'Bestway Dundee' ? 'Bestway' : s) + '</button>'; }).join('');
    $('shop').hidden = !st.other;
    $('packbox').hidden = !it;
    if (it) { $('packs').textContent = st.packs; $('packof').textContent = 'pack = ' + it.per + ' ' + it.unit + (it.note ? ' (' + it.note + ')' : ''); }
    $('rough').textContent = it ? 'Rough price ' + money(rough()) : '';
    var hits = '';
    if (it) hits = '<div class="picked"><span>From your stock list</span><button data-act="unpick">Not this</button></div>';
    else {
      var q = $('item').value.trim().toLowerCase();
      if (q.length >= 2) hits = st.stock.filter(function (s) { return s.name.toLowerCase().indexOf(q) >= 0; }).slice(0, 6)
        .map(function (s) { return '<button data-pick="' + esc(s.name) + '">' + esc(s.name) + '<span>' + money(s.pp) + '</span></button>'; }).join('');
    }
    $('hits').innerHTML = hits;
  }

  function pick(name) {
    var it = st.stock.filter(function (s) { return s.name === name; })[0]; if (!it) return;
    st.pick = it; st.packs = 1; $('item').value = it.name;
    if (it.sup && !st.shop) { st.shop = it.sup; st.other = SHOPS.indexOf(it.sup) < 0; if (st.other) $('shop').value = it.sup; }
    $('paid').value = (rough() / 100).toFixed(2); paintForm();
  }

  function save() {
    var item = $('item').value.trim(), paid = Math.round(parseFloat(($('paid').value || '').replace(/[£,\s]/g, '')) * 100);
    var shop = st.other ? $('shop').value.trim() : st.shop;
    if (!item) { $('err').textContent = 'Type what you bought.'; $('item').focus(); return; }
    if (!(paid >= 0) || isNaN(paid)) { $('err').textContent = 'Type what you paid.'; $('paid').focus(); return; }
    $('err').textContent = '';
    var b = { day: st.day, item: item, stock_item: st.pick ? st.pick.name : '', packs: st.pick ? st.packs : '', paid_p: paid, supplier: shop || '', note: $('note').value.trim() };
    queue(queue().concat([b]));
    st.pick = null; st.packs = 1; $('item').value = ''; $('paid').value = ''; $('note').value = '';
    toast('Added ' + item + ' · ' + money(paid)); paint();
    flush().then(load, function () { st.err = 'No signal. Buys you add will wait on this phone.'; paint(); });
  }

  function showKey() { $('keybox').hidden = false; $('add').hidden = true; }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button,[data-row]'); if (!b || b.disabled) return;
    if (b.dataset.mode) { st.mode = b.dataset.mode; if (st.mode === 'day') st.day = monday(st.day) === monday(today()) ? today() : st.day; st.open = null; paint(); }
    else if (b.id === 'copy') copyWeek();
    else if (b.id === 'prev') { st.day = shift(st.day, st.mode === 'week' ? -7 : -1); st.open = null; load(); }
    else if (b.id === 'next') { st.day = shift(st.day, st.mode === 'week' ? 7 : 1); if (st.day > today()) st.day = today(); st.open = null; load(); }
    else if (b.id === 'refresh') load();
    else if (b.id === 'save') save();
    else if (b.dataset.pick) pick(b.dataset.pick);
    else if (b.dataset.act === 'unpick') { st.pick = null; $('item').value = ''; $('paid').value = ''; paintForm(); $('item').focus(); }
    else if (b.dataset.shop) { if (b.dataset.shop === 'Other') { st.other = true; st.shop = ''; paintForm(); $('shop').focus(); } else { st.other = false; st.shop = b.dataset.shop; paintForm(); } }
    else if (b.dataset.step) { var sp = Number(b.dataset.step); st.packs = sp > 0 ? (st.packs < 1 ? 1 : st.packs + 1) : (st.packs <= 1 ? 0.5 : st.packs - 1); $('paid').value = (rough() / 100).toFixed(2); paintForm(); }
    else if (b.dataset.del) {
      var id = b.dataset.del; b.disabled = true;
      call('buy_delete', { p_key: key(), p_id: id }).then(function () { st.open = null; toast('Removed'); load(); }, function () { b.disabled = false; toast('No signal. Try again.'); });
    }
    else if (b.dataset.row) { st.open = st.open === b.dataset.row ? null : b.dataset.row; paint(); }
  });
  $('item').addEventListener('input', function () { if (st.pick && $('item').value !== st.pick.name) st.pick = null; paintForm(); });
  $('keyform').addEventListener('submit', function (e) { e.preventDefault(); var v = $('keyin').value.trim(); if (!v) return; store('ssmKey', v); $('keybox').hidden = true; $('add').hidden = false; load(); });
  window.addEventListener('online', function () { flush().then(load, function () { }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && key()) { if (st.day > today()) st.day = today(); load(); } });
  window.SSBuysSet = function (rows, stock) { st.rows = rows.filter(function (r) { return r.day === st.day; }); st.week = rows; st.stock = stock || st.stock; paint(); };
  paint(); load();
})();
