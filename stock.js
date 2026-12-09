/* Sugar & Salt stock count, for the phone (9 Dec 2026). Made for the opening stock take on Saturday 12 Dec 2026.
   The whole count lives on this phone first (localStorage) and is copied to Supabase (stock_save, checked with the
   menu key the Menu page already keeps) a second after each change, so nothing is lost if the signal drops.
   Each item is counted as full packs plus loose units; its value is packs x pack price + loose x price per unit.
   Money is in pence. Prices start from the Stock tab of Vilson's Profit Plan sheet (stock-list.js). */
(function () {
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx' };
  if (window.SSStockConfig) SB = window.SSStockConfig;   // tests point it elsewhere
  var LS = 'ssStock1';
  /* Items whose price Vilson's sheet marks as assumed. Shown with "check price" until he saves the item once. */
  var CHECK = { 'chicken-tikka': 1, 'doner-meat': 1, 'milk': 1, 'salad-boxes': 1, 'coffee-cups': 1, 'wooden-coffee-stirrers': 1, 'soup-cups-lids-16oz': 1, 'sauce-pots-lids': 1, 'napkins': 1 };
  function needsCheck(it) { return CHECK[it.k] && !it.ok && !it.added; }
  var $ = function (id) { return document.getElementById(id); };
  var S = null, C = null, view = { tab: 'count', cat: null, edit: null }, sync = { state: 'idle', at: null, err: '' }, timer = 0;

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function key() { return store('ssmKey'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(p) { var neg = p < 0; p = Math.abs(Math.round(p)); var s = String(Math.floor(p / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (neg ? '-' : '') + '£' + s + '.' + ('0' + p % 100).slice(-2); }
  function num(n) { return n == null ? '' : String(Math.round(n * 1000) / 1000); }
  function plural(u, n) { if (u === 'each') return n === 1 ? 'item' : 'items'; if (u === 'kg') return u; if (n === 1) return u; return /(sh|ch|s|x)$/.test(u) ? u + 'es' : u + 's'; }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item'; }
  function dayName(d) { var t = new Date(d + 'T12:00:00'); return isNaN(t) ? d : t.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
  function call(fn, body) {
    return fetch(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { } if (!r.ok) throw new Error(j && j.message || 'HTTP ' + r.status); return j; }); });
  }

  /* ---------- the count ---------- */
  function fresh(id, title, date) {
    var seen = {};
    var items = (window.SSStockList || []).map(function (r) {
      var k = slug(r[0]); while (seen[k]) k += '-2'; seen[k] = 1;
      return { k: k, name: r[0], cat: r[1], sup: r[2] || '', pp: r[3], per: r[4], unit: r[5], note: r[6] || '', packs: null, loose: null };
    });
    return { id: id, title: title, date: date, by: 'Vilson', witness: '', note: '', items: items, changed: items.length ? Date.now() : 0, saved: 0, blank: !items.length };
  }
  function unitCost(it) { return it.per > 0 ? it.pp / it.per : 0; }
  function value(it) { return (it.packs || 0) * it.pp + (it.loose || 0) * unitCost(it); }
  function counted(it) { return it.packs != null || it.loose != null; }
  function live() { return C.items.filter(function (it) { return !it.gone; }); }
  function total() { return Math.round(live().reduce(function (a, it) { return a + value(it); }, 0)); }
  function cats() { var o = []; live().forEach(function (it) { if (o.indexOf(it.cat) < 0) o.push(it.cat); }); return o; }
  function inCat(c) { return live().filter(function (it) { return it.cat === c; }); }

  function load() {
    try { S = JSON.parse(store(LS) || 'null'); } catch (e) { S = null; }
    if (!S || !S.counts) S = { counts: {}, cur: null };
    if (!S.cur || !S.counts[S.cur]) { var c = fresh('opening-2026-12-12', 'Opening stock', '2026-12-12'); S.counts[c.id] = c; S.cur = c.id; }
    C = S.counts[S.cur];
    view.cat = cats()[0];
  }
  function saveLocal() { C.blank = false; C.changed = Date.now(); C.total = total(); store(LS, JSON.stringify(S)); queue(); }
  function queue() { clearTimeout(timer); timer = setTimeout(push, 1200); paintSync(); }
  function push() {
    if (!key()) { sync.state = 'nokey'; paintSync(); return; }
    if (C.blank) return;
    if (C.saved >= C.changed) { sync.state = 'ok'; paintSync(); return; }
    var c = C, at = c.changed; sync.state = 'busy'; paintSync();
    var data = JSON.parse(JSON.stringify(c)); data.total = total();
    call('stock_save', { p_key: key(), p_id: c.id, p_data: data }).then(function () {
      c.saved = at; store(LS, JSON.stringify(S)); sync.state = 'ok'; sync.at = new Date(); sync.err = '';
      if (c.changed > at) queue(); else paintSync();
    }, function (e) { sync.state = 'off'; sync.err = e.message; paintSync(); clearTimeout(timer); timer = setTimeout(push, 15000); });
  }
  /* On opening: if the online copy is newer than this phone's (counted on another phone), take it. */
  function pull() {
    if (!key()) { sync.state = 'nokey'; paintSync(); return; }
    call('stock_get', { p_key: key() }).then(function (rows) {
      (rows || []).forEach(function (r) {
        var mine = S.counts[r.id], theirs = r.data;
        if (!theirs || !theirs.items) return;
        if (!mine || mine.blank || (mine.saved >= mine.changed && (theirs.changed || 0) > mine.changed)) { theirs.saved = theirs.changed; S.counts[r.id] = theirs; }
      });
      C = S.counts[S.cur]; store(LS, JSON.stringify(S));
      if (cats().indexOf(view.cat) < 0) view.cat = cats()[0];
      sync.state = C.saved >= C.changed ? 'ok' : 'busy'; if (sync.state === 'busy') queue();
      sync.at = new Date(); paint();
    }, function (e) { if (/menu key/i.test(e.message)) { store('ssmKey', null); toast('That key is not right', true); } sync.state = 'off'; sync.err = e.message; paint(); });
  }

  /* ---------- painting ---------- */
  function paintSync() {
    var b = $('sync'), t = $('upd'); if (!b) return;
    b.className = sync.state === 'off' || sync.state === 'nokey' ? 'off' : sync.state === 'busy' ? 'spin' : '';
    t.textContent = sync.state === 'busy' ? 'Saving' : sync.state === 'ok' ? 'Backed up' : sync.state === 'nokey' ? 'On this phone' : sync.state === 'off' ? 'On this phone' : '';
  }
  function paint() {
    paintSync();
    var n = live().length, done = live().filter(counted).length;
    $('hero').innerHTML = '<div class="cap">' + esc(C.title) + ' · ' + esc(dayName(C.date)) + '</div>' +
      '<div class="big">' + money(total()) + '</div>' +
      '<div class="prog"><span>' + done + ' of ' + n + ' counted</span><i style="width:' + (n ? Math.round(done / n * 100) : 0) + '%"></i></div>';
    $('bnav').innerHTML = [['count', 'Count'], ['check', 'Check'], ['finish', 'Finish']].map(function (b) {
      return '<button data-tab="' + b[0] + '"' + (view.tab === b[0] && !view.edit ? ' class="on"' : '') + '>' + b[1] + '</button>';
    }).join('');
    var subs = $('subs');
    if (view.tab === 'count' && !view.edit) {
      subs.hidden = false;
      subs.innerHTML = cats().map(function (c) {
        var its = inCat(c), d = its.filter(counted).length;
        return '<button data-cat="' + esc(c) + '"' + (c === view.cat ? ' class="on"' : '') + '>' + esc(c) + '<small' + (d === its.length ? ' class="all"' : '') + '>' + d + '/' + its.length + '</small></button>';
      }).join('') + '<button class="plus" data-newcat="1" aria-label="New group">+</button>';
      var on = subs.querySelector('.on'); if (on && on.scrollIntoView) { var l = on.offsetLeft - 18; if (l < subs.scrollLeft || on.offsetLeft + on.offsetWidth > subs.scrollLeft + subs.clientWidth) subs.scrollLeft = Math.max(0, l); }
    } else subs.hidden = true;
    if (C.blank && !view.edit) { $('subs').hidden = true; $('main').innerHTML = '<div class="form"><p class="hint flat">' + (key() ? (sync.state === 'off' ? 'No signal. The stock list needs the internet the first time; after that it works offline.' : 'Loading the stock list…') : 'Type the menu key once (the same key as the Menu page). It stays on this phone.') + '</p>' + (key() ? '' : '<form id="kf" class="addc" style="padding:16px 0 0"><input id="kin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Menu key"><button>Open</button></form>') + '</div>'; return; }
    $('main').innerHTML = view.edit ? editor() : view.tab === 'check' ? check() : view.tab === 'finish' ? finish() : list();
  }
  function stepper(it, f, label) {
    var v = it[f];
    var fr = '';
    if (f === 'packs') { var part = v == null ? -1 : Math.round((v - Math.floor(v)) * 100) / 100;
      fr = '<em class="fr">' + [[0.25, '¼'], [0.5, '½'], [0.75, '¾']].map(function (x) { return '<button data-k="' + it.k + '" data-frac="' + x[0] + '"' + (part === x[0] ? ' class="on"' : '') + ' aria-label="' + x[1] + ' of a pack">' + x[1] + '</button>'; }).join('') + '</em>'; }
    return '<div class="stp' + (v == null ? ' nil' : '') + '"><span>' + esc(label) + fr + '</span>' +
      '<div><button data-k="' + it.k + '" data-f="' + f + '" data-d="-1" aria-label="Less">−</button>' +
      '<input inputmode="decimal" data-k="' + it.k + '" data-f="' + f + '" value="' + num(v) + '" placeholder="–" aria-label="' + esc(it.name + ' ' + label) + '">' +
      '<button data-k="' + it.k + '" data-f="' + f + '" data-d="1" aria-label="More">+</button></div></div>';
  }
  function itemRow(it) {
    var one = it.per === 1;
    return '<div class="it' + (counted(it) ? ' done' : '') + '" id="it-' + it.k + '">' +
      '<button class="nm" data-edit="' + it.k + '"><b>' + esc(it.name) + '</b><span>' + (needsCheck(it) ? '<em class="chk">Check price</em>' : '') +
        (one ? esc(money(it.pp)) + ' a ' + esc(it.unit === 'each' ? 'item' : it.unit) : 'Pack of ' + num(it.per) + ' ' + esc(it.unit === 'each' ? '' : plural(it.unit, it.per)) + ' · ' + money(it.pp)) +
      '</span></button>' +
      '<div class="val">' + (counted(it) ? money(value(it)) : '') + '</div>' +
      '<div class="stps' + (one ? ' one' : '') + '">' + stepper(it, 'packs', one ? (it.unit === 'each' ? 'Count' : plural(it.unit, 2)) : 'Packs') +
        (one ? '' : stepper(it, 'loose', 'Loose ' + (it.unit === 'each' ? 'items' : plural(it.unit, 2)))) + '</div></div>';
  }
  function list() {
    var q = (view.q || '').trim().toLowerCase();
    var sb = '<div class="srch"><input id="q" type="search" placeholder="Find an item" value="' + esc(view.q || '') + '" autocomplete="off">' + (q ? '<button data-clear="1" aria-label="Clear">×</button>' : '') + '</div>';
    if (q) { var hits = live().filter(function (it) { return (it.name + ' ' + it.sup).toLowerCase().indexOf(q) >= 0; });
      return sb + '<div class="its" id="its">' + (hits.length ? hits.map(itemRow).join('') : '<p class="hint">Nothing called that. Add it with + in its group.</p>') + '</div>'; }
    return sb + '<div class="its" id="its">' + inCat(view.cat).map(itemRow).join('') + '</div>' +
      '<button class="add" data-add="1"><i>+</i>Add an item to ' + esc(view.cat) + '</button>';
  }
  function check() {
    var h = '<p class="cap2 first">Value by group</p><table class="byc">';
    cats().forEach(function (c) {
      var its = inCat(c), d = its.filter(counted).length, v = its.reduce(function (a, it) { return a + value(it); }, 0);
      h += '<tr data-go="' + esc(c) + '"><td><b>' + esc(c) + '</b><small' + (d === its.length ? ' class="all"' : '') + '>' + d + ' of ' + its.length + '</small></td><td>' + money(v) + '</td></tr>';
    });
    h += '<tr class="tot"><td><b>Total</b></td><td>' + money(total()) + '</td></tr></table>';
    var miss = live().filter(function (it) { return !counted(it); });
    h += '<p class="cap2">' + (miss.length ? 'Not counted yet · ' + miss.length : 'Everything is counted') + '</p>';
    if (miss.length) {
      h += '<div class="miss">' + miss.map(function (it) {
        return '<button class="row" data-jump="' + it.k + '"><b>' + esc(it.name) + '</b><em class="mu">' + esc(it.cat) + '</em></button>';
      }).join('') + '</div>' +
      '<div class="btns pad"><button data-none="1">Mark the rest as none</button></div>';
    }
    return h;
  }
  function finish() {
    return '<div class="form">' +
      '<label><span>Name of this count</span><input data-c="title" value="' + esc(C.title) + '"></label>' +
      '<label><span>Date</span><input type="date" data-c="date" value="' + esc(C.date) + '"></label>' +
      '<label><span>Counted by</span><input data-c="by" value="' + esc(C.by) + '"></label>' +
      '<label><span>Checked with <i>(the seller, if they are there)</i></span><input data-c="witness" value="' + esc(C.witness) + '"></label>' +
      '<label><span>Notes</span><input data-c="note" value="' + esc(C.note) + '" placeholder="Anything to remember"></label>' +
      '<div class="btns two"><button class="go wide" data-pdf="1">Save as PDF</button><button data-csv="1">Spreadsheet</button><button data-copy="1">Copy summary</button></div>' +
      '<p class="hint flat">The PDF lists every item counted, its value and the total, with lines for both of you to sign.</p>' +
      '<button class="link" data-newcount="1">Start a new count</button></div>';
  }
  function editor() {
    var it = view.edit === 'new' ? null : C.items.filter(function (x) { return x.k === view.edit; })[0];
    var f = it || { name: '', cat: view.cat, sup: '', pp: null, per: 1, unit: 'each', note: '' };
    var units = ['each', 'kg', 'litre', 'can', 'bottle', 'tin', 'jar', 'slice', 'roll', 'box', 'bag', 'case'];
    if (units.indexOf(f.unit) < 0) units.push(f.unit);
    return '<form class="form" id="ed"><button type="button" class="backbtn" data-back="1"><i>‹</i>Back</button>' +
      '<h2>' + (it ? esc(it.name) : 'New item') + '</h2>' + (it && needsCheck(it) ? '<p class="note">Your sheet says this price is a guess. Check it against an invoice, then press Save.</p>' : '') +
      '<label><span>Name</span><input name="name" value="' + esc(f.name) + '" required></label>' +
      '<label><span>Group</span><select name="cat">' + cats().concat(cats().indexOf(f.cat) < 0 ? [f.cat] : []).map(function (c) { return '<option' + (c === f.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label class="money"><span>Price of one pack</span><b>£</b><input name="pp" inputmode="decimal" value="' + (f.pp == null ? '' : (f.pp / 100).toFixed(2)) + '"></label>' +
      '<div class="two"><label><span>Units in a pack</span><input name="per" inputmode="decimal" value="' + num(f.per) + '"></label>' +
      '<label><span>Unit</span><select name="unit">' + units.map(function (u) { return '<option' + (u === f.unit ? ' selected' : '') + '>' + esc(u) + '</option>'; }).join('') + '</select></label></div>' +
      '<label><span>Supplier</span><input name="sup" value="' + esc(f.sup) + '"></label>' +
      '<label><span>Note</span><input name="note" value="' + esc(f.note) + '"></label>' +
      '<div class="btns"><button type="submit" class="go">Save</button></div>' +
      (it ? '<div class="btns two"><button type="button" class="wide bad" data-remove="' + it.k + '">Remove from this count</button></div>' : '') +
      '</form>';
  }

  /* ---------- the PDF (printed page) and the spreadsheet ---------- */
  function paper() {
    var h = '<div class="ph"><div><b>Sugar &amp; Salt</b><span>' + esc(C.title) + '</span></div><div class="pd">' + esc(dayName(C.date)) + '</div></div>';
    h += '<table class="pt"><thead><tr><th>Item</th><th>Supplier</th><th class="r">Packs</th><th class="r">Loose</th><th class="r">Pack price</th><th class="r">Value</th></tr></thead>';
    cats().forEach(function (c) {
      var its = inCat(c).filter(function (it) { return value(it) > 0 || (counted(it) && ((it.packs || 0) + (it.loose || 0)) > 0); });
      if (!its.length) return;
      var v = its.reduce(function (a, it) { return a + value(it); }, 0);
      h += '<tbody><tr class="pc"><td colspan="5">' + esc(c) + '</td><td class="r">' + money(v) + '</td></tr>';
      its.forEach(function (it) {
        h += '<tr><td>' + esc(it.name) + (it.per !== 1 ? '<small>pack of ' + num(it.per) + ' ' + esc(it.unit) + '</small>' : '') + '</td><td>' + esc(it.sup) + '</td><td class="r">' + num(it.packs || 0) + '</td><td class="r">' + (it.per !== 1 ? num(it.loose || 0) : '') + '</td><td class="r">' + money(it.pp) + '</td><td class="r">' + money(value(it)) + '</td></tr>';
      });
      h += '</tbody>';
    });
    h += '<tfoot><tr><td colspan="5">Total stock at cost</td><td class="r">' + money(total()) + '</td></tr></tfoot></table>';
    var miss = live().filter(function (it) { return !counted(it); }).length;
    h += '<p class="pn">' + live().filter(counted).length + ' items counted' + (miss ? ', ' + miss + ' not counted' : '') + '. Valued at what each pack cost to buy. Loose units are valued at the pack price divided by the units in a pack.' + (C.note ? ' Note: ' + esc(C.note) : '') + '</p>';
    h += '<div class="sig"><div><span>Counted by</span><b>' + esc(C.by) + '</b><i></i><small>Signature and date</small></div><div><span>Checked with</span><b>' + esc(C.witness) + '</b><i></i><small>Signature and date</small></div></div>';
    return h;
  }
  function csv() {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var rows = [['Group', 'Item', 'Supplier', 'Unit', 'Units in a pack', 'Pack price (£)', 'Full packs', 'Loose units', 'Value (£)', 'Note']];
    cats().forEach(function (c) {
      inCat(c).forEach(function (it) {
        rows.push([c, it.name, it.sup, it.unit, num(it.per), (it.pp / 100).toFixed(2), counted(it) ? num(it.packs || 0) : 'not counted', counted(it) ? num(it.loose || 0) : '', (value(it) / 100).toFixed(2), it.note]);
      });
    });
    rows.push([]); rows.push(['', 'Total stock at cost', '', '', '', '', '', '', (total() / 100).toFixed(2)]);
    rows.push(['', C.title + ', ' + C.date + ', counted by ' + C.by + (C.witness ? ', checked with ' + C.witness : '')]);
    return '﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n');
  }
  function download(name, text, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function summary() {
    var t = 'Sugar & Salt · ' + C.title + ' · ' + dayName(C.date) + '\n';
    cats().forEach(function (c) { t += c + ': ' + money(inCat(c).reduce(function (a, it) { return a + value(it); }, 0)) + '\n'; });
    return t + 'Total at cost: ' + money(total()) + '\n' + live().filter(counted).length + ' of ' + live().length + ' items counted';
  }
  function toast(t, bad) { var el = $('toast'); el.textContent = t; el.className = bad ? 'bad' : ''; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3200); }

  /* ---------- input ---------- */
  function find(k) { return C.items.filter(function (x) { return x.k === k; })[0]; }
  function setQty(it, f, v) {
    it[f] = v;
    if (v != null && it.per !== 1) { var o = f === 'packs' ? 'loose' : 'packs'; if (it[o] == null) it[o] = 0; }
    if (it.packs == null && it.loose == null) { it.packs = null; it.loose = null; }
    saveLocal();
    var row = $('it-' + it.k);
    if (row) { var tmp = document.createElement('div'); tmp.innerHTML = itemRow(it); var nw = tmp.firstChild, foc = document.activeElement, fk = foc && foc.dataset ? foc.dataset.f : null, inRow = foc && row.contains(foc);
      if (inRow && foc.tagName === 'INPUT') { // typing: keep the field, change the rest
        row.className = nw.className; row.querySelector('.val').innerHTML = nw.querySelector('.val').innerHTML;
        Array.prototype.forEach.call(row.querySelectorAll('input'), function (inp) { if (inp !== foc) inp.value = num(it[inp.dataset.f]); inp.parentNode.parentNode.className = 'stp' + (it[inp.dataset.f] == null ? ' nil' : ''); });
      } else row.parentNode.replaceChild(nw, row);
    }
    paintHead();
  }
  function paintHead() { var keep = view; var subsScroll = $('subs').scrollLeft; var main = $('main').innerHTML; // repaint hero + subs only
    var n = live().length, done = live().filter(counted).length;
    $('hero').querySelector('.big').textContent = money(total());
    $('hero').querySelector('.prog span').textContent = done + ' of ' + n + ' counted';
    $('hero').querySelector('.prog i').style.width = (n ? Math.round(done / n * 100) : 0) + '%';
    Array.prototype.forEach.call($('subs').querySelectorAll('[data-cat]'), function (b) { var its = inCat(b.dataset.cat), d = its.filter(counted).length, s = b.querySelector('small'); s.textContent = d + '/' + its.length; s.className = d === its.length ? 'all' : ''; });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,tr[data-go]'); if (!t) return;
    var d = t.dataset;
    if (d.tab) { view.tab = d.tab; view.edit = null; paint(); window.scrollTo(0, 0); return; }
    if (d.clear) { view.q = ''; paint(); return; }
    if (d.cat) { view.q = ''; view.cat = d.cat; paint(); window.scrollTo(0, $('subs').offsetTop - 0 > window.scrollY ? window.scrollY : 0); return; }
    if (d.frac) { var fi = find(d.k), whole = Math.floor(fi.packs || 0), was = fi.packs == null ? -1 : Math.round(((fi.packs || 0) - whole) * 100) / 100, fv = +d.frac; setQty(fi, 'packs', was === fv ? whole : whole + fv); return; }
    if (d.f && d.d) { var it = find(d.k), cur = it[d.f]; var nv = cur == null ? (+d.d > 0 ? 1 : 0) : Math.max(0, Math.round((cur + +d.d) * 1000) / 1000); setQty(it, d.f, nv); return; }
    if (d.edit) { view.edit = d.edit; paint(); window.scrollTo(0, 0); return; }
    if (d.add) { view.edit = 'new'; paint(); window.scrollTo(0, 0); return; }
    if (d.back) { var k = view.edit; view.edit = null; paint(); var r = k && $('it-' + k); if (r) r.scrollIntoView({ block: 'center' }); return; }
    if (d.newcat) { var name = (prompt('Name of the new group', '') || '').trim(); if (!name) return; view.cat = name; view.edit = 'new'; view.newCat = name; paint(); return; }
    if (d.remove) { if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Tap again to remove'; return; } find(d.remove).gone = true; view.edit = null; saveLocal(); if (cats().indexOf(view.cat) < 0) view.cat = cats()[0]; paint(); toast('Removed from this count'); return; }
    if (d.go || (t.tagName === 'TR' && t.dataset.go)) { view.tab = 'count'; view.cat = t.dataset.go; paint(); window.scrollTo(0, 0); return; }
    if (d.jump) { var j = find(d.jump); view.tab = 'count'; view.cat = j.cat; paint(); var el = $('it-' + j.k); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); } return; }
    if (d.none) { if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Tap again: set every uncounted item to 0'; return; } live().forEach(function (it) { if (!counted(it)) { it.packs = 0; if (it.per !== 1) it.loose = 0; } }); saveLocal(); paint(); return; }
    if (d.pdf) { $('paper').innerHTML = paper(); window.print(); return; }
    if (d.csv) { download(C.id + '.csv', csv(), 'text/csv;charset=utf-8'); return; }
    if (d.copy) { var s = summary(); if (navigator.clipboard) navigator.clipboard.writeText(s).then(function () { toast('Summary copied'); }, function () { toast('Could not copy', true); }); return; }
    if (d.newcount) {
      if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Tap again to start a new count (this one stays saved)'; return; }
      var today = new Date(), iso = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
      var id = 'count-' + iso; if (S.counts[id]) id += '-' + Date.now() % 10000;
      var c = fresh(id, 'Stock count', iso);
      c.items = C.items.filter(function (x) { return !x.gone; }).map(function (x) { var y = JSON.parse(JSON.stringify(x)); y.packs = null; y.loose = null; return y; });
      S.counts[id] = c; S.cur = id; C = c; view = { tab: 'count', cat: cats()[0], edit: null }; saveLocal(); paint(); return;
    }
    if (t.id === 'sync') { if (!key()) { var k2 = (prompt('Type the menu key to back up this count online. It is the same key as the Menu page.', '') || '').trim(); if (k2) { store('ssmKey', k2); pull(); push(); } return; } C.saved = 0; push(); return; }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'q') { view.q = t.value; var tmp = document.createElement('div'); tmp.innerHTML = list(); $('its').outerHTML = tmp.querySelector('#its').outerHTML; var add = $('main').querySelector('.add'); if (add) add.hidden = !!view.q.trim(); var srch = $('main').querySelector('.srch'); var cl = srch.querySelector('button'); if (view.q.trim() && !cl) srch.insertAdjacentHTML('beforeend', '<button data-clear="1" aria-label="Clear">×</button>'); if (!view.q.trim() && cl) cl.remove(); return; }
    if (t.dataset.f) { var raw = t.value.replace(',', '.').trim(); var v = raw === '' ? null : parseFloat(raw); if (raw !== '' && (isNaN(v) || v < 0)) return; setQty(find(t.dataset.k), t.dataset.f, v); return; }
    if (t.dataset.c) { C[t.dataset.c] = t.value; saveLocal(); if (t.dataset.c === 'title' || t.dataset.c === 'date') { var cap = $('hero').querySelector('.cap'); cap.textContent = C.title + ' · ' + dayName(C.date); } }
  });
  document.addEventListener('focusin', function (e) { if (e.target.dataset && e.target.dataset.f) setTimeout(function () { try { e.target.select(); } catch (x) { } }, 0); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f) { e.preventDefault(); var all = Array.prototype.slice.call(document.querySelectorAll('input[data-f]')); var nx = all[all.indexOf(e.target) + 1]; if (nx) nx.focus(); else e.target.blur(); } });
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'kf') { e.preventDefault(); var kv = $('kin').value.trim(); if (kv) { store('ssmKey', kv); paint(); pull(); } return; }
    if (e.target.id !== 'ed') return; e.preventDefault();
    var f = e.target.elements, name = f.name.value.trim(); if (!name) return;
    var pp = Math.round(parseFloat(String(f.pp.value).replace(/[£,\s]/g, '')) * 100); if (isNaN(pp) || pp < 0) { toast('Type the price of one pack', true); return; }
    var per = parseFloat(String(f.per.value).replace(',', '.')); if (!(per > 0)) { toast('Units in a pack must be more than 0', true); return; }
    var it = view.edit === 'new' ? null : find(view.edit);
    if (!it) { var k = slug(name); while (find(k)) k += '-2'; it = { k: k, packs: null, loose: null, added: true }; C.items.push(it); }
    it.ok = true; it.name = name; it.cat = f.cat.value; it.pp = pp; it.per = per; it.unit = f.unit.value; it.sup = f.sup.value.trim(); it.note = f.note.value.trim();
    view.cat = it.cat; view.edit = null; view.newCat = null; saveLocal(); paint();
    var r = $('it-' + it.k); if (r) r.scrollIntoView({ block: 'center' }); toast('Saved');
  });
  window.addEventListener('online', function () { push(); });
  window.addEventListener('beforeprint', function () { $('paper').innerHTML = paper(); });

  load();
  /* a new group picked from "+" is not in cats() until an item is in it: the editor's select still offers it */
  var _cats = cats; cats = function () { var c = _cats(); if (view.newCat && c.indexOf(view.newCat) < 0) c.push(view.newCat); return c; };
  paint(); pull(); if (C.saved < C.changed) queue();
})();
