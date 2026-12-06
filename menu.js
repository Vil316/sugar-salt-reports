/* Sugar & Salt menu page, for the phone. Reads the menu with menu_get (open, the menu is public) and changes it with
   menu_edit, which needs the menu key (typed once, kept on this phone; the database keeps only its hash).
   The till picks up every change within 5 minutes, or at once with Menu › Refresh menu, and never in the middle of an order.
   Money is in pence. A price is only ever what is typed here. Removing an item hides it, so old sales keep its name. */
{
  var SB = { url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co', key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx' };
  if (window.SSMenuConfig) SB = window.SSMenuConfig;   // tests point it elsewhere
  var ACC = { Breakfast: '#E9BC52', Lunch: '#EE8E6E', Chips: '#A2C27A', Drinks: '#86B7EA', 'Ice cream': '#C9A8EC' };   // the till's tab colours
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
      return call('menu_get').then(function (m) { M = m; got = Date.now(); err = ''; if (!view) view = { tab: (m.tabs.filter(function (t) { return t.id === (new Date().getHours() < 11 ? 'Breakfast' : 'Lunch'); })[0] || m.tabs[0] || {}).id }; });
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
    var md = mode(), acc = md === 'items' ? ACC[view.tab] || '#A2C27A' : '#A2C27A';
    document.documentElement.style.setProperty('--ac', acc);
    $('bnav').innerHTML = [['items', 'Items'], ['extras', 'Extras'], ['lists', 'Choices'], ['log', 'Changes']].map(function (x) { return '<button data-a="mode" data-m="' + x[0] + '"' + (md === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('');
    $('bnav').hidden = !!form;
    var tabs = '', subs = '';
    if (!form && md === 'items') {
      tabs = M.tabs.slice().sort(by).map(function (t) { return '<button data-a="tab" data-t="' + esc(t.id) + '"' + (view.tab === t.id ? ' class="on"' : '') + ' style="--c:' + (ACC[t.id] || 'var(--ac)') + '">' + esc(t.id) + '</button>'; }).join('');
      var cs = curSec(); subs = secsOf(view.tab).map(function (x) { return '<button data-a="sec" data-id="' + x.id + '"' + (cs && x.id === cs.id ? ' class="on"' : '') + '>' + esc(x.name) + '</button>'; }).join('') + '<button class="plus" data-a="newsec" data-tab="' + esc(view.tab) + '" aria-label="Add a section">+</button>';
    }
    if (!form && md === 'extras') { var st = curSet(); subs = M.sets.map(function (x) { return '<button data-a="set" data-id="' + x.id + '"' + (x === st ? ' class="on"' : '') + '>' + esc(short(x.name)) + '</button>'; }).join(''); }
    if (!form && md === 'lists') { var ls = curList(); subs = M.lists.map(function (x) { return '<button data-a="list" data-id="' + x.id + '"' + (x === ls ? ' class="on"' : '') + '>' + esc(x.name) + '</button>'; }).join(''); }
    $('tabs').innerHTML = tabs; $('tabs').hidden = !tabs;
    $('subs').innerHTML = subs; $('subs').hidden = !subs;
    $('main').innerHTML = form ? formHtml() : md === 'extras' ? extrasHtml() : md === 'lists' ? listsHtml() : md === 'log' ? logHtml() : tabHtml();
    var on = $('subs').querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (form && form.focus) { var f = document.querySelector('[name="' + form.focus + '"]'); if (f) f.focus(); form.focus = null; }
  }

  /* ---- one section of a till tab ---- */
  function tabHtml() {
    var s = curSec(), day = today(); if (!s) return '<button class="add" data-a="newsec" data-tab="' + esc(view.tab) + '">+ Add a section</button>';
    var its = itemsOf(s.id), gone = itemsOf(s.id, true), ss = secsOf(view.tab), si = ss.indexOf(s);
    var h = '<div class="rows">' + its.map(function (x) {
      var mark = x.out === day ? '<em class="out">Sold out</em>' : x.price !== x.board ? '<em>Till ' + fmt(x.price) + '</em>' : '';
      return '<button class="row" data-a="item" data-id="' + x.id + '"><b>' + esc(x.name) + '</b>' + mark + '<span class="p">' + fmt(x.board) + '</span></button>';
    }).join('') + '<button class="add" data-a="newitem" data-sec="' + s.id + '"><i>+</i>Add item</button></div>';
    if (view.secTools) h += '<div class="tools"><button data-a="secren" data-id="' + s.id + '">Rename</button>'
      + '<button data-a="secup" data-id="' + s.id + '"' + (si ? '' : ' disabled') + '>Move left</button>'
      + '<button data-a="secdn" data-id="' + s.id + '"' + (si < ss.length - 1 ? '' : ' disabled') + '>Move right</button>'
      + '<button data-a="secdel" data-id="' + s.id + '" class="bad"' + (its.length ? ' disabled' : '') + '>Remove</button></div>'
      + (its.length ? '<p class="hint">A section can be removed once it is empty.</p>' : '');
    else h += '<button class="link" data-a="sectools">Rename, move or remove ' + esc(s.name) + '</button>';
    if (gone.length) h += '<p class="cap2">Removed from ' + esc(s.name) + '</p><div class="rows gone">' + gone.map(function (x) {
      return '<div class="row"><b>' + esc(x.name) + '</b><button class="back" data-a="show" data-id="' + x.id + '">Bring back</button></div>';
    }).join('') + '</div>';
    return h;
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
    var secs = M.tabs.slice().sort(by).reduce(function (a, t) { return a.concat(secsOf(t.id).map(function (s) { return [s.id, t.id + ' › ' + s.name]; })); }, []);
    var more = f.more ? '<label><span>Description line <i>optional</i></span><input name="sub" value="' + esc(v.sub) + '" autocomplete="off" placeholder="e.g. Bacon, lettuce &amp; tomato"></label>'
      + '<label><span>Section</span><select name="section">' + opt(secs, v.section) + '</select></label>'
      + '<label><span>Extras</span><select name="set">' + opt(M.sets.map(function (s) { return [s.id, s.name]; }), v.set, 'No extras') + '</select></label>'
      + '<label><span>Pick one</span><select name="list">' + opt(M.lists.map(function (s) { return [s.id, s.name]; }), v.list, 'Nothing to pick') + '</select></label>'
      + '<label class="chk"><input type="checkbox" name="food"' + (v.food ? ' checked' : '') + '><span>Counts as food</span></label>'
      + '<label><span>Price when the order has food <i>optional</i></span><input name="pfood" inputmode="decimal" value="' + esc(v.pfood) + '" placeholder="Leave empty if the same"></label>'
      : '<button type="button" class="link" data-a="more">More options' + (v.set ? ' · ' + esc(setName(v.set).toLowerCase()) : '') + (v.list ? ' · pick ' + esc(listName(v.list).toLowerCase()) : '') + '</button>';
    var sc = M.sections.filter(function (s) { return s.id === v.section; })[0] || {};
    return '<section class="form"><button class="backbtn" data-a="cancel"><i>‹</i>' + esc((sc.tab ? sc.tab + ' · ' : '') + (sc.name || 'Back')) + '</button>'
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
    if (a === 'tab') { view.tab = d.t; view.secTools = false; paint(); window.scrollTo(0, 0); }
    else if (a === 'mode') { view.mode = d.m; log = null; paint(); window.scrollTo(0, 0); }
    else if (a === 'sec') { (view.sec || (view.sec = {}))[view.tab] = d.id; view.secTools = false; paint(); window.scrollTo(0, 0); }
    else if (a === 'set') { view.set = d.id; paint(); }
    else if (a === 'list') { view.list = d.id; paint(); }
    else if (a === 'sectools') { view.secTools = true; paint(); }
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
    else if (a === 'newsec') { form = { kind: 'text', newTab: d.tab, title: 'New section on ' + d.tab, text: '', op: function (t) { return { k: 'section_add', tab: d.tab, name: t }; }, err: '', focus: 'text' }; paint(); }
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
