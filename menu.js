/* Sugar & Salt menu page, for the phone. Reads the menu with menu_get (open, the menu is public) and changes it with
   menu_edit, which needs the menu key (typed once, kept on this phone; the database keeps only its hash).
   The till picks up every change within 5 minutes, or at once with Menu › Refresh menu, and never in the middle of an order.
   Money is in pence. A price is only ever what is typed here. Removing an item hides it, so old sales keep its name. */
{
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx' };
  if (window.SSMenuConfig) SB = window.SSMenuConfig;   // tests point it elsewhere
  /* The till's tab colours. A tab stores the name of one; the till keeps the dark and light shades. */
  var PAL = { amber: '#E9BC52', coral: '#EE8E6E', green: '#A2C27A', blue: '#86B7EA', lilac: '#C9A8EC' };
  var PALN = [['amber', 'Amber'], ['coral', 'Coral'], ['green', 'Green'], ['blue', 'Blue'], ['lilac', 'Lilac']];
  var M = null, view = null, form = null, busy = false, err = '', got = 0;
  var $ = function (id) { return document.getElementById(id); };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function key() { return store('ssmKey'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(p) { return '£' + Math.floor(p / 100) + '.' + String(p % 100).padStart(2, '0'); }
  function money(p) { return p === 0 ? 'Free' : p < 100 ? p + 'p' : fmt(p); }
  /* "3.95", "£3.95", "3" or "95p" to pence; null if it is not a price. Never rounds: "3.955" is refused. */
  function pence(s) {
    s = String(s || '').trim().replace(/^£/, '');
    var m = /^(\d+)p$/.exec(s); if (m) return +m[1];
    m = /^(\d*)(?:\.(\d{1,2}))?$/.exec(s); if (!m || (!m[1] && !m[2])) return null;
    return (+m[1] || 0) * 100 + (m[2] ? +(m[2] + '0').slice(0, 2) : 0);
  }
  function hhmm(t) { var d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function by(a, b) { return (a.sort || 0) - (b.sort || 0); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function call(fn, body) {
    return fetch(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { } if (!r.ok) throw new Error(j && j.message || 'HTTP ' + r.status); return j; }); });
  }
  function load() {
    if (!key()) return showKey('');
    busy = true; paint();
    call('menu_key_ok', { p_key: key() }).then(function (ok) {
      if (!ok) { store('ssmKey', null); return showKey('That key is not right.'); }
      return call('menu_get').then(function (m) { M = m; got = Date.now(); err = ''; if (!view) view = { tab: (tabs().filter(function (t) { return t.id === (new Date().getHours() < 11 ? 'Breakfast' : 'Lunch'); })[0] || tabs()[0] || {}).id }; });
    }).catch(function (e) { err = e.message; }).then(function () { busy = false; paint(); });
  }
  /* Every change goes through here: all of ops happen, or none does. */
  function edit(ops, done) {
    busy = true; paint();
    return call('menu_edit', { p_key: key(), p_ops: ops }).then(function (m) {
      M = m; got = Date.now(); err = ''; busy = false; if (done) done(); paint(); toast('Saved. The till has it within 5 minutes.');
    }, function (e) { busy = false; if (form) form.err = e.message; else toast(e.message, true); paint(); });
  }
  function toast(t, bad) { var el = $('toast'); el.textContent = t; el.className = bad ? 'bad' : ''; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3200); }
  function showKey(msg) { $('keybox').hidden = false; $('main').innerHTML = ''; $('tabs').innerHTML = ''; $('subs').innerHTML = ''; $('bnav').hidden = true; $('keyerr').textContent = msg; $('upd').textContent = ''; }

  function tabs(hidden) { return M.tabs.filter(function (t) { return !!t.hidden === !!hidden; }).sort(by); }
  function tab(id) { return M.tabs.filter(function (t) { return t.id === id; })[0] || { id: id, name: id, sub: '', colour: 'green' }; }
  function tname(id) { return tab(id).name || id; }
  function tcol(id) { return PAL[tab(id).colour] || PAL.green; }
  function secsOf(tab) { return M.sections.filter(function (s) { return s.tab === tab && !s.hidden; }).sort(by); }
  function itemsOf(sec, hidden) { return M.items.filter(function (x) { return x.section === sec && !!x.hidden === !!hidden; }).sort(by); }
  function setName(id) { var s = M.sets.filter(function (x) { return x.id === id; })[0]; return s ? s.name : ''; }
  function listName(id) { var s = M.lists.filter(function (x) { return x.id === id; })[0]; return s ? s.name : ''; }
  function item(id) { return M.items.filter(function (x) { return x.id === id; })[0]; }

  /* One thing on screen at a time, like the till: a till tab, then one of its sections, then one item.
     Bottom bar: Items, Extras, Choices, Changes. The row under the header picks the section, set of extras or list. */
  function mode() { return view.mode || 'items'; }
  function curSec() { var ss = secsOf(view.tab), id = (view.sec || {})[view.tab]; return ss.filter(function (x) { return x.id === id; })[0] || ss[0]; }
  function curSet() { return M.sets.filter(function (x) { return x.id === view.set; })[0] || M.sets[0]; }
  function curList() { return M.lists.filter(function (x) { return x.id === view.list; })[0] || M.lists[0]; }
  function short(n) { return n; }
  function paint() {
    $('refresh').className = busy ? 'spin' : '';
    $('upd').textContent = busy ? 'Saving' : err ? 'Offline' : got ? hhmm(got) : ''; $('refresh').classList.toggle('off', !!err);
    if (!M) { $('main').innerHTML = err ? '<div class="msg"><b>Could not load the menu</b>' + esc(err) + '<br><button data-a="reload">Try again</button></div>' : ''; return; }
    if (!tabs().some(function (t) { return t.id === view.tab; })) view.tab = (tabs()[0] || {}).id;
    var md = mode(), acc = form && form.kind === 'tab' ? PAL[form.v.colour] || PAL.green : md === 'items' ? tcol(view.tab) : PAL.green;
    document.documentElement.style.setProperty('--ac', acc);
    $('bnav').innerHTML = [['items', 'Items'], ['extras', 'Extras'], ['lists', 'Choices'], ['log', 'Changes']].map(function (x) { return '<button data-a="mode" data-m="' + x[0] + '"' + (md === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('');
    $('bnav').hidden = !!form;
    var tabsH = '', subs = '';
    if (!form && md === 'items') {
      var tl = tabs(); tabsH = tl.map(function (t) { return '<button data-a="tab" data-t="' + esc(t.id) + '"' + (view.tab === t.id ? ' class="on"' : '') + ' style="--c:' + tcol(t.id) + '">' + esc(t.name || t.id) + '</button>'; }).join('')
        + '<button class="plus" data-a="newtab" aria-label="Add a tab">+</button>';
      $('tabs').style.gridTemplateColumns = 'repeat(' + tl.length + ',minmax(0,1fr)) 44px';
      var cs = curSec(); subs = secsOf(view.tab).map(function (x) { return '<button data-a="sec" data-id="' + x.id + '"' + (cs && x.id === cs.id ? ' class="on"' : '') + '>' + esc(x.name) + '</button>'; }).join('') + '<button class="plus" data-a="newsec" data-tab="' + esc(view.tab) + '" aria-label="Add a section">+</button>';
    }
    if (!form && md === 'extras') { var st = curSet(); subs = M.sets.map(function (x) { return '<button data-a="set" data-id="' + x.id + '"' + (x === st ? ' class="on"' : '') + '>' + esc(short(x.name)) + '</button>'; }).join(''); }
    if (!form && md === 'lists') { var ls = curList(); subs = M.lists.map(function (x) { return '<button data-a="list" data-id="' + x.id + '"' + (x === ls ? ' class="on"' : '') + '>' + esc(x.name) + '</button>'; }).join(''); }
    $('tabs').innerHTML = tabsH; $('tabs').hidden = !tabsH;
    $('subs').innerHTML = subs; $('subs').hidden = !subs;
    $('main').innerHTML = form ? formHtml() : md === 'extras' ? extrasHtml() : md === 'lists' ? listsHtml() : md === 'log' ? logHtml() : tabHtml();
    var on = $('subs').querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (form && form.focus) { var f = document.querySelector('[name="' + form.focus + '"]'); if (f) f.focus(); form.focus = null; }
  }

  /* ---- one section of a till tab ---- */
  function tabHtml() {
    var s = curSec(), day = today(); if (!s) return '<button class="add" data-a="newsec" data-tab="' + esc(view.tab) + '">+ Add a section</button>';
    var its = itemsOf(s.id), gone = itemsOf(s.id, true), ss = secsOf(view.tab), si = ss.indexOf(s);
    if (view.arrange) return arrangeHtml(s, its, ss, si);
    var h = '<div class="rows">' + its.map(function (x) {
      var mark = x.out === day ? '<em class="out">Sold out</em>' : x.price !== x.board ? '<em>Till ' + fmt(x.price) + '</em>' : '';
      return '<button class="row" data-a="item" data-id="' + x.id + '"><b>' + esc(x.name) + '</b>' + mark + '<span class="p">' + fmt(x.board) + '</span></button>';
    }).join('') + '<button class="add" data-a="newitem" data-sec="' + s.id + '"><i>+</i>Add item</button></div>';
    if (!view.secTools) h += '<div class="trio"><button data-a="arrange"' + (its.length > 1 || ss.length > 1 ? '' : ' disabled') + '>Reorder</button><button data-a="sectools">Section</button><button data-a="tabedit" data-t="' + esc(view.tab) + '">Tab</button></div>';
    if (view.secTools) h = '<p class="cap2 first">Section · ' + esc(s.name) + '</p><div class="tools sticky1"><button data-a="secren" data-id="' + s.id + '">Rename</button>'
      + '<button data-a="secup" data-id="' + s.id + '"' + (si ? '' : ' disabled') + '>Move left</button>'
      + '<button data-a="secdn" data-id="' + s.id + '"' + (si < ss.length - 1 ? '' : ' disabled') + '>Move right</button>'
      + '<button data-a="secdel" data-id="' + s.id + '" class="bad"' + (its.length ? ' disabled' : '') + '>Remove</button>'
      + '<button class="wide" data-a="sectools">Done</button></div>'
      + (its.length ? '<p class="hint">A section can be removed once it is empty.</p>' : '') + h;
    
    if (gone.length) h += '<p class="cap2">Removed from ' + esc(s.name) + '</p><div class="rows gone">' + gone.map(function (x) {
      return '<div class="row"><b>' + esc(x.name) + '</b><button class="back" data-a="show" data-id="' + x.id + '">Bring back</button></div>';
    }).join('') + '</div>';
    return h;
  }

  /* ---- reorder: drag the handle on the right of a row up or down; letting go saves the new order ---- */
  var GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h12M2 8h12M2 11h12"/></svg>';
  function grip(id) { return '<span class="grip" data-id="' + esc(id) + '" aria-label="Drag to move">' + GRIP + '</span>'; }
  var drag = null;
  document.addEventListener('pointerdown', function (e) {
    var g = e.target.closest && e.target.closest('.grip'); if (!g || busy) return;
    var row = g.closest('.row'), box = row.parentNode, rows = Array.prototype.slice.call(box.children).filter(function (r) { return r.classList.contains('row'); });
    if (rows.length < 2) return;
    e.preventDefault();
    drag = { row: row, box: box, rows: rows, from: rows.indexOf(row), to: rows.indexOf(row), y: e.clientY, h: row.getBoundingClientRect().height, id: e.pointerId };
    try { g.setPointerCapture(e.pointerId); } catch (x) { }
    row.classList.add('lift'); box.classList.add('dragging');
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    var dy = e.clientY - drag.y, n = drag.rows.length, to;
    dy = Math.max(-drag.from * drag.h, Math.min((n - 1 - drag.from) * drag.h, dy));
    to = Math.max(0, Math.min(n - 1, drag.from + Math.round(dy / drag.h)));
    drag.row.style.transform = 'translateY(' + dy + 'px)'; drag.to = to;
    drag.rows.forEach(function (r, i) {
      if (r === drag.row) return;
      var sh = drag.from < to && i > drag.from && i <= to ? -drag.h : drag.from > to && i < drag.from && i >= to ? drag.h : 0;
      r.style.transform = sh ? 'translateY(' + sh + 'px)' : '';
    });
  }, { passive: false });
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    var ids = d.rows.map(function (r) { return r.querySelector('.grip').dataset.id; }), id = ids.splice(d.from, 1)[0]; ids.splice(d.to, 0, id);
    d.rows.forEach(function (r) { r.style.transform = ''; }); d.row.classList.remove('lift'); d.box.classList.remove('dragging');
    if (d.to !== d.from) edit([{ k: 'order', what: d.box.dataset.what, ids: ids.map(String) }]); else paint();
  }
  document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
  function arrangeHtml(s, its, ss) {
    var tl = tabs();
    return '<p class="cap2 first">Items in ' + esc(s.name) + '</p><div class="rows" data-what="items">' + its.map(function (x) { return '<div class="row ar"><b>' + esc(x.name) + '</b>' + grip(x.id) + '</div>'; }).join('') + '</div>'
      + (ss.length > 1 ? '<p class="cap2">Sections on ' + esc(tname(view.tab)) + '</p><div class="rows" data-what="sections">' + ss.map(function (x) { return '<div class="row ar"><b>' + esc(x.name) + '</b>' + grip(x.id) + '</div>'; }).join('') + '</div>' : '')
      + '<p class="cap2">Tabs</p><div class="rows" data-what="tabs">' + tl.map(function (t) { return '<div class="row ar"><b style="color:' + tcol(t.id) + '">' + esc(t.name || t.id) + '</b>' + grip(t.id) + '</div>'; }).join('') + '</div>'
      + '<p class="hint">Hold the handle on the right and drag. It saves when you let go.</p>'
      + '<div class="btns pad"><button class="go" data-a="arranged">Done</button></div>';
  }
  /* ---- a till tab: name, small text, colour ---- */
  function tabForm(id) {
    var t = id ? tab(id) : { name: '', sub: '', colour: '' };
    form = { kind: 'tab', id: id, v: { name: t.name || t.id || '', sub: t.sub || '', colour: t.colour || '' }, err: '', focus: id ? null : 'name' }; paint(); window.scrollTo(0, 0);
  }
  function tabFormHtml() {
    var f = form, v = f.v, tl = tabs(), i = f.id ? tl.map(function (t) { return t.id; }).indexOf(f.id) : -1, gone = tabs(true);
    return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>' + (f.id ? esc(tname(f.id)) : 'Back') + '</button><h2>' + (f.id ? 'Tab' : 'New tab') + '</h2>'
      + '<label><span>Name</span><input name="name" value="' + esc(v.name) + '" autocomplete="off" maxlength="18"></label>'
      + '<label><span>Small text <i>under the name on the till</i></span><input name="sub" value="' + esc(v.sub) + '" autocomplete="off" maxlength="32" placeholder="e.g. Rolls, baguettes, boxes"></label>'
      + '<div class="swc"><span>Colour</span><div>' + PALN.map(function (c) { return '<button type="button" data-a="colour" data-c="' + c[0] + '" style="--c:' + PAL[c[0]] + '"' + (v.colour === c[0] ? ' class="on"' : '') + ' aria-label="' + c[1] + '"><i></i><small>' + c[1] + '</small></button>'; }).join('') + '</div></div>'
      + (f.err ? '<p class="err">' + esc(f.err) + '</p>' : '')
      + '<div class="btns"><button class="go" data-a="tabsave">' + (f.id ? 'Save' : 'Add tab') + '</button></div>'
      + (f.id ? '<div class="btns two"><button data-a="tabmv" data-d="-1"' + (i > 0 ? '' : ' disabled') + '>Move left</button><button data-a="tabmv" data-d="1"' + (i < tl.length - 1 ? '' : ' disabled') + '>Move right</button>'
        + '<button class="bad wide' + (f.sure ? ' sure' : '') + '" data-a="tabhide">' + (f.sure ? 'Tap again to remove ' + esc(tname(f.id)) : 'Remove tab') + '</button></div>'
        + '<p class="hint flat">Removing a tab hides it and everything on it from the till. It can be brought back.</p>'
        : '<p class="hint flat">The new tab shows on the till once it has a section with an item.</p>'
          + (gone.length ? '<p class="cap2 flat">Removed tabs</p><div class="rows gone">' + gone.map(function (t) { return '<div class="row"><b>' + esc(t.name || t.id) + '</b><button class="back" data-a="tabshow" data-t="' + esc(t.id) + '">Bring back</button></div>'; }).join('') + '</div>' : ''))
      + '</section>';
  }

  /* ---- add or change one item ---- */
  function openItem(id, sec) {
    var x = id ? item(id) : { name: '', sub: '', board: null, pfood: null, food: true, set: null, list: null, section: sec };
    if (!id) { var sib = itemsOf(sec)[0]; if (sib) { x.set = sib.set; x.list = sib.list; x.food = sib.food; } }
    form = { kind: 'item', id: id, v: { name: x.name, sub: x.sub || '', price: x.board ? (x.board / 100).toFixed(2) : '', pfood: x.pfood ? (x.pfood / 100).toFixed(2) : '', food: x.food !== false, set: x.set || '', list: x.list || '', section: x.section }, err: '', focus: id ? null : 'name' };
    paint(); window.scrollTo(0, 0);
  }
  function opt(list, val, none) { return (none ? '<option value="">' + none + '</option>' : '') + list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function formHtml() {
    var f = form, v = f.v;
    if (f.kind === 'tab') return tabFormHtml();
    if (f.kind === 'text') return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>Back</button><h2>' + esc(f.title) + '</h2><label><span>Name</span><input name="text" value="' + esc(f.text) + '" autocomplete="off"></label>'
      + (f.err ? '<p class="err">' + esc(f.err) + '</p>' : '') + '<div class="btns"><button class="go" data-a="textsave">Save</button><button data-a="cancel">Cancel</button></div></section>';
    if (f.kind === 'option') return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>Back</button><h2>' + esc(f.id ? 'Change extra' : 'Add an extra to ' + setName(f.set)) + '</h2>'
      + '<label><span>Name</span><input name="name" value="' + esc(v.name) + '" autocomplete="off"></label>'
      + '<label class="money"><span>Price</span><b>£</b><input name="price" inputmode="decimal" value="' + esc(v.price) + '" placeholder="0.50, or 0 for free"></label>'
      + (f.err ? '<p class="err">' + esc(f.err) + '</p>' : '') + '<div class="btns"><button class="go" data-a="optsave">Save</button><button data-a="cancel">Cancel</button>'
      + (f.id ? '<button class="bad" data-a="optdel">Remove extra</button>' : '') + '</div></section>';
    if (f.kind === 'sauce') return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>Back</button><h2>Sauce on ' + esc(setName(f.id)) + '</h2>'
      + '<label class="money"><span>Price of sauce on it</span><b>£</b><input name="price" inputmode="decimal" value="' + esc(v.price) + '" placeholder="Empty: no sauce offered"></label>'
      + '<p class="note">0 makes it free. Empty means no sauce is offered. A pot of sauce is always 50p.</p>'
      + (f.err ? '<p class="err">' + esc(f.err) + '</p>' : '') + '<div class="btns"><button class="go" data-a="saucesave">Save</button><button data-a="cancel">Cancel</button></div></section>';
    var x = f.id && item(f.id), day = today();
    var secs = M.tabs.slice().sort(by).reduce(function (a, t) { return a.concat(secsOf(t.id).map(function (s) { return [s.id, (t.name || t.id) + ' › ' + s.name]; })); }, []);
    var more = f.more ? '<label><span>Description line <i>optional</i></span><input name="sub" value="' + esc(v.sub) + '" autocomplete="off" placeholder="e.g. Bacon, lettuce &amp; tomato"></label>'
      + '<label><span>Section</span><select name="section">' + opt(secs, v.section) + '</select></label>'
      + '<label><span>Extras</span><select name="set">' + opt(M.sets.map(function (s) { return [s.id, s.name]; }), v.set, 'No extras') + '</select></label>'
      + '<label><span>Pick one</span><select name="list">' + opt(M.lists.map(function (s) { return [s.id, s.name]; }), v.list, 'Nothing to pick') + '</select></label>'
      + '<label class="chk"><input type="checkbox" name="food"' + (v.food ? ' checked' : '') + '><span>Counts as food</span></label>'
      + '<label><span>Price when the order has food <i>optional</i></span><input name="pfood" inputmode="decimal" value="' + esc(v.pfood) + '" placeholder="Leave empty if the same"></label>'
      : '<button type="button" class="link" data-a="more">More options' + (v.set ? ' · ' + esc(setName(v.set).toLowerCase()) : '') + (v.list ? ' · pick ' + esc(listName(v.list).toLowerCase()) : '') + '</button>';
    var sc = M.sections.filter(function (s) { return s.id === v.section; })[0] || {};
    return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>' + esc((sc.tab ? tname(sc.tab) + ' · ' : '') + (sc.name || 'Back')) + '</button>'
      + '<h2>' + (x ? esc(x.name) : 'New item') + '</h2>'
      + '<label><span>Name</span><input name="name" value="' + esc(v.name) + '" autocomplete="off"></label>'
      + '<label class="money"><span>Price</span><b>£</b><input name="price" inputmode="decimal" value="' + esc(v.price) + '" placeholder="3.95"></label>'
      + (x && x.price !== x.board ? '<p class="note">The till is charging ' + fmt(x.price) + ' today. Saving sets both.</p>' : '')
      + more
      + (f.err ? '<p class="err">' + esc(f.err) + '</p>' : '')
      + '<div class="btns"><button class="go" data-a="itemsave">' + (x ? 'Save' : 'Add item') + '</button></div>'
      + (x ? '<div class="btns two"><button data-a="out" data-on="' + (x.out === day ? '0' : '1') + '"' + (x.out === day ? ' class="on"' : '') + '>' + (x.out === day ? 'Back on sale' : 'Sold out today') + '</button>'
        + '<button class="bad' + (f.sure ? ' sure' : '') + '" data-a="hide">' + (f.sure ? 'Tap again to remove' : 'Remove') + '</button>'
        + '<button data-a="up">Move up</button><button data-a="dn">Move down</button></div>' : '')
      + '</section>';
  }
  function readForm() { document.querySelectorAll('#main [name]').forEach(function (el) { if (form.kind === 'text') form.text = el.value; else form.v[el.name] = el.type === 'checkbox' ? el.checked : el.value; }); }
  function saveItem() {
    readForm(); var v = form.v, p = pence(v.price), pf = v.pfood.trim() ? pence(v.pfood) : 0;
    if (!v.name.trim()) { form.err = 'Type a name.'; return paint(); }
    if (!p) { form.err = 'Type the price, like 3.95.'; return paint(); }
    if (pf === null) { form.err = 'The price with food is not a price. Leave it empty if there isn\'t one.'; return paint(); }
    var o = { name: v.name.trim(), sub: v.sub.trim(), price: p, pfood: pf, food: !!v.food, set: v.set, list: v.list, section: v.section };
    if (form.id) { var x = item(form.id), ch = { k: 'item_set', id: form.id }; Object.keys(o).forEach(function (k) { var was = k === 'price' ? x.board : k === 'pfood' ? (x.pfood || 0) : k === 'set' || k === 'list' ? (x[k] || '') : x[k]; if (was !== o[k]) ch[k] = o[k]; }); if (Object.keys(ch).length === 2) { form = null; return paint(); } edit([ch], function () { form = null; }); }
    else { o.k = 'item_add'; edit([o], function () { form = null; }); }
  }
  function move(list, id, d, what) {
    var ids = list.map(function (x) { return x.id; }), i = ids.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids[i] = ids[j]; ids[j] = id; edit([{ k: 'order', what: what, ids: ids.map(String) }]);
  }

  /* ---- extras and pick-one lists, one at a time ---- */
  function extrasHtml() {
    var s = curSet(), os = M.options.filter(function (o) { return o.set === s.id; }).sort(by);
    var used = M.items.filter(function (x) { return x.set === s.id && !x.hidden; }).map(function (x) { return x.name; });
    return '<div class="rows">' + os.map(function (o) { return '<button class="row" data-a="opt" data-id="' + o.id + '"><b>' + esc(o.name) + '</b><span class="p">' + money(o.price) + '</span></button>'; }).join('')
      + '<button class="row" data-a="sauce" data-id="' + s.id + '"><b>Sauce</b><em class="mu">' + (s.sauce == null ? 'None' : s.sauce ? s.sauce + 'p each' : 'Free') + '</em><span class="p">›</span></button>'
      + '<button class="add" data-a="newopt" data-set="' + s.id + '"><i>+</i>Add extra</button></div>'
      + '<p class="hint">On ' + (used.length ? esc(used.slice(0, 4).join(', ')) + (used.length > 4 ? ' and ' + (used.length - 4) + ' more' : '') : 'no items yet') + '.</p>';
  }
  function listsHtml() {
    var l = curList(), cs = M.choices.filter(function (c) { return c.list === l.id; }).sort(by);
    return '<div class="rows">' + cs.map(function (c) { return '<div class="row"><b>' + esc(c.name) + '</b><button class="x" data-a="choicedel" data-id="' + c.id + '" aria-label="Remove ' + esc(c.name) + '">Remove</button></div>'; }).join('') + '</div>'
      + '<form class="addc" data-list="' + l.id + '"><input placeholder="Add to ' + esc(l.name.toLowerCase()) + '" autocomplete="off"><button>Add</button></form>';
  }
  var log = null;
  function logHtml() {
    if (!log) { call('menu_log', { p_key: key() }).then(function (r) { log = r; paint(); }, function (e) { toast(e.message, true); }); return '<div class="empty">Loading…</div>'; }
    if (!log.length) return '<div class="empty">No changes yet.</div>';
    return '<table class="log">' + log.map(function (c) {
      var x = c.item && item(c.item), n = x ? x.name : (c.new && (c.new.name || c.new.id)) || '', d = c.what === 'price' ? fmt(+c.old) + ' → ' + fmt(+c.new) : c.what === 'changed' && c.new && c.new.price != null ? 'price ' + fmt(c.new.price) : '';
      return '<tr><td class="n">' + new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + hhmm(c.at) + '</td><td>' + esc(c.what) + ' <b>' + esc(n) + '</b>' + (d ? '<small>' + esc(d) + '</small>' : '') + '</td><td class="r">' + esc(c.source) + '</td></tr>';
    }).join('') + '</table>';
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b || busy) return;
    var a = b.dataset.a, d = b.dataset;
    if (a === 'tab' && view.tab === d.t && !view.arrange) tabForm(d.t);
    else if (a === 'tab') { view.tab = d.t; view.secTools = false; view.arrange = false; paint(); window.scrollTo(0, 0); }
    else if (a === 'arrange') { view.arrange = true; view.secTools = false; paint(); window.scrollTo(0, 0); }
    else if (a === 'arranged') { view.arrange = false; paint(); }
    else if (a === 'tabedit') tabForm(d.t);
    else if (a === 'newtab') tabForm(null);
    else if (a === 'colour') { readForm(); form.v.colour = d.c; form.err = ''; paint(); }
    else if (a === 'tabmv') move(tabs(), form.id, +d.d, 'tabs');
    else if (a === 'tabshow') { var bt = d.t; edit([{ k: 'tab_show', id: bt }], function () { form = null; view.tab = bt; }); }
    else if (a === 'tabhide') { if (form.sure) edit([{ k: 'tab_hide', id: form.id }], function () { form = null; }); else { readForm(); form.sure = true; paint(); } }
    else if (a === 'tabsave') {
      readForm(); var tv = form.v;
      if (!tv.name.trim()) { form.err = 'Type a name.'; return paint(); }
      if (!tv.colour) { form.err = 'Pick a colour.'; return paint(); }
      if (form.id) { var ot = tab(form.id), tc = { k: 'tab_set', id: form.id }; if (tv.name.trim() !== (ot.name || ot.id)) tc.name = tv.name.trim(); if (tv.sub.trim() !== (ot.sub || '')) tc.sub = tv.sub.trim(); if (tv.colour !== ot.colour) tc.colour = tv.colour; if (Object.keys(tc).length === 2) { form = null; return paint(); } edit([tc], function () { form = null; }); }
      else { var nn = tv.name.trim(); edit([{ k: 'tab_add', name: nn, sub: tv.sub.trim(), colour: tv.colour }], function () { form = null; var nt2 = M.tabs.filter(function (t) { return t.name === nn && !t.hidden; })[0]; if (nt2) view.tab = nt2.id; }); }
    }
    else if (a === 'mode') { view.mode = d.m; log = null; paint(); window.scrollTo(0, 0); }
    else if (a === 'sec' && curSec() && curSec().id === d.id && !view.arrange) { view.secTools = !view.secTools; paint(); }
    else if (a === 'sec') { (view.sec || (view.sec = {}))[view.tab] = d.id; view.secTools = false; paint(); window.scrollTo(0, 0); }
    else if (a === 'set') { view.set = d.id; paint(); }
    else if (a === 'list') { view.list = d.id; paint(); }
    else if (a === 'sectools') { view.secTools = !view.secTools; paint(); window.scrollTo(0, 0); }
    else if (a === 'more') { readForm(); form.more = true; paint(); }
    else if (a === 'reload') load();
    else if (a === 'item') openItem(d.id);
    else if (a === 'newitem') openItem(null, d.sec);
    else if (a === 'cancel') { form = null; paint(); }
    else if (a === 'itemsave') saveItem();
    else if (a === 'out') edit([{ k: 'item_out', id: form.id, on: d.on === '1' }], function () { form = null; });
    else if (a === 'hide') { if (form.sure) edit([{ k: 'item_hide', id: form.id }], function () { form = null; }); else { form.sure = true; readForm(); paint(); } }
    else if (a === 'up' || a === 'dn') { var x = item(form.id); move(itemsOf(x.section), x.id, a === 'up' ? -1 : 1, 'items'); }
    else if (a === 'show') edit([{ k: 'item_show', id: d.id }]);
    else if (a === 'secup' || a === 'secdn') { var s = M.sections.filter(function (y) { return y.id === d.id; })[0]; move(secsOf(s.tab), s.id, a === 'secup' ? -1 : 1, 'sections'); }
    else if (a === 'secren') { var s2 = M.sections.filter(function (y) { return y.id === d.id; })[0]; form = { kind: 'text', title: 'Rename ' + s2.name, text: s2.name, op: function (t) { return { k: 'section_set', id: s2.id, name: t }; }, err: '', focus: 'text' }; paint(); }
    else if (a === 'newsec') { form = { kind: 'text', newTab: d.tab, title: 'New section on ' + tname(d.tab), text: '', op: function (t) { return { k: 'section_add', tab: d.tab, name: t }; }, err: '', focus: 'text' }; paint(); }
    else if (a === 'secdel') edit([{ k: 'section_hide', id: d.id }]);
    else if (a === 'textsave') { readForm(); if (!form.text.trim()) { form.err = 'Type a name.'; return paint(); } var nt = form.newTab; edit([form.op(form.text.trim())], function () { form = null; if (nt) { var ss = secsOf(nt); (view.sec || (view.sec = {}))[nt] = ss[ss.length - 1].id; } }); }
    else if (a === 'opt') { var o = M.options.filter(function (y) { return String(y.id) === d.id; })[0]; form = { kind: 'option', id: o.id, set: o.set, v: { name: o.name, price: (o.price / 100).toFixed(2) }, err: '' }; paint(); }
    else if (a === 'newopt') { form = { kind: 'option', id: null, set: d.set, v: { name: '', price: '' }, err: '', focus: 'name' }; paint(); }
    else if (a === 'optsave') {
      readForm(); var p = pence(form.v.price);
      if (!form.v.name.trim()) { form.err = 'Type a name.'; return paint(); }
      if (p === null) { form.err = 'Type the price, like 0.50, or 0 for free.'; return paint(); }
      edit([form.id ? { k: 'option_set', id: form.id, name: form.v.name.trim(), price: p } : { k: 'option_add', set: form.set, name: form.v.name.trim(), price: p }], function () { form = null; });
    }
    else if (a === 'optdel') edit([{ k: 'option_del', id: form.id }], function () { form = null; });
    else if (a === 'sauce') { var st = M.sets.filter(function (y) { return y.id === d.id; })[0]; form = { kind: 'sauce', id: st.id, v: { price: st.sauce == null ? '' : (st.sauce / 100).toFixed(2) }, err: '', focus: 'price' }; paint(); }
    else if (a === 'saucesave') {
      readForm(); var t = form.v.price.trim(), sp = t ? pence(t) : null;
      if (t && sp === null) { form.err = 'Type the price, like 0.50, 0 for free, or leave it empty.'; return paint(); }
      edit([{ k: 'set_sauce', id: form.id, sauce: sp }], function () { form = null; });
    }
    else if (a === 'choicedel') edit([{ k: 'choice_del', id: +d.id }]);
  });
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.id === 'keyform') { var v = $('keyin').value.trim(); if (!v) return; store('ssmKey', v); $('keybox').hidden = true; load(); return; }
    if (e.target.classList.contains('addc')) { var t = e.target.querySelector('input').value.trim(); if (t) edit([{ k: 'choice_add', list: e.target.dataset.list, name: t }]); }
  });
  $('refresh').addEventListener('click', function () { if (!busy) { form = null; log = null; load(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !form && !busy && Date.now() - got > 60000) load(); });
  load();
}
