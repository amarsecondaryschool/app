/* AMAR SECONDARY SCHOOL - app logic.
   Real access control is done by the database (Row Level Security).
   Hiding a button here is only a convenience, never the protection. */
(function () {
  'use strict';

  var SCHOOL = 'AMAR SECONDARY SCHOOL';
  var DOMAIN = 'amar.school';
  var STR = window.AMAR_STRINGS;
  var cfg = window.AMAR_CONFIG || {};
  var configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !/YOUR_/.test(cfg.SUPABASE_URL) && window.supabase);
  var db = configured ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  var root = document.getElementById('app');
  var state = { lang: 'en', profile: null, stack: [], timeoutMin: 15, timer: null, child: null, children: [] };
  var signed = {};
  var installEvt = null;
  STR.en.symbol_no = 'Symbol Numbers'; STR.en.s_symbol_no = 'Generate & edit'; if (STR.ne) { STR.ne.symbol_no = 'सिम्बोल नम्बर'; STR.ne.s_symbol_no = 'बनाउनुहोस् / सम्पादन'; }
  STR.en.health_report = 'Health Report'; STR.en.s_health_report = 'Height, weight, vision…'; if (STR.ne) { STR.ne.health_report = 'स्वास्थ्य रिपोर्ट'; STR.ne.s_health_report = 'उचाइ, तौल, दृष्टि…'; }
  STR.en.symbol_no = 'Parent mobile number'; if (STR.ne) STR.ne.parent_id = 'अभिभावकको मोबाइल नम्बर'; STR.en.parent_phone = 'Parent mobile number (this is the login ID)'; STR.en.more = 'More'; STR.en.publish_results = 'Publish results'; STR.en.grade_sheet = 'Results & Ledger'; STR.en.class_routine = 'Class routine'; STR.en.timetable = 'Class routine'; STR.en.marksEntry = 'Marks'; STR.en.results = 'Results'; STR.en.home = STR.en.home || 'Home'; STR.en.grade_sheet = 'Results & Ledger'; STR.en.exams_manage = 'Exams (create / publish)'; STR.en.student_codes = "Child's Student ID (several children: separate with commas)"; STR.en.subject_mgmt = 'Subjects'; STR.en.user_accounts = 'Logins (ID & password)'; if (STR.ne) STR.ne.more = STR.ne.more || 'थप';

  try { state.lang = localStorage.getItem('amar_lang') || 'en'; } catch (e) {}

  /* ---------- helpers ---------- */
  function t(k) { return (STR[state.lang] && STR[state.lang][k]) || STR.en[k] || k; }
  function sub(k) { return (STR[state.lang] && STR[state.lang]['s_' + k]) || STR.en['s_' + k] || ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function toast(msg, bad) {
    var el = document.getElementById('toast');
    el.textContent = msg; el.className = 'toast' + (bad ? ' bad' : ''); el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 3500);
  }
  function must(res) { if (res.error) throw res.error; return res.data; }
  function errText(e) { return (e && e.message) ? e.message : t('err_generic'); }
  function roleLabel(r) { return t(r + '_login'); }
  function roleTitle(r) { return t(r === 'admin' ? 'card_school' : r === 'teacher' ? 'card_teacher' : 'card_student'); }

  function logo(size) { return '<img src="logo.png" width="' + size + '" height="' + size + '" alt="Amar Secondary School" style="border-radius:50%;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25);object-fit:cover">'; }

  function langToggle() {
    return '<div class="seg" data-lang-toggle>' +
      '<button data-l="en" class="' + (state.lang === 'en' ? 'on' : '') + '">English</button>' +
      '<button data-l="ne" class="' + (state.lang === 'ne' ? 'on' : '') + '">नेपाली</button></div>';
  }
  function bindLangToggle(el, after) {
    var box = $('[data-lang-toggle]', el);
    if (!box) return;
    box.addEventListener('click', function (e) {
      var l = e.target.getAttribute && e.target.getAttribute('data-l');
      if (l) setLanguage(l, after);
    });
  }
  function setLanguage(l, after) {
    state.lang = l;
    try { localStorage.setItem('amar_lang', l); } catch (e) {}
    if (state.profile) {
      try { localStorage.setItem('amar_lang_' + state.profile.id, l); } catch (e) {}
      db.from('users').update({ language: l }).eq('id', state.profile.id).then(function () {});
    }
    document.documentElement.lang = l === 'ne' ? 'ne' : 'en';
    after();
  }

  /* ---------- photos (private storage, short-lived links) ---------- */
  async function photoSrc(path) {
    var c = signed[path];
    if (c && c.exp > Date.now()) return c.url;
    try {
      var r = await db.storage.from('photos').createSignedUrl(path, 3600);
      if (r.error || !r.data) return '';
      signed[path] = { url: r.data.signedUrl, exp: Date.now() + 3300000 };
      return r.data.signedUrl;
    } catch (e) { return ''; }
  }
  /* friendly illustrated photo used until a real photo is uploaded */
  function avatar(g, kind) {
    var f = /^(f|female|girl)/i.test(g || ''), t = kind === 'teacher', skin = f ? '#f1c6a5' : '#e8b48f', hair = f ? '#2b1b17' : '#1d1613', shirt = t ? (f ? '#7b5ea7' : '#1f4e79') : '#ffffff', id = 'g' + Math.random().toString(36).slice(2, 7);
    return '<span class="av"><svg class="pic" viewBox="0 0 100 100"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfe3fb"/><stop offset="1" stop-color="#7fb8e6"/></linearGradient></defs>' +
      '<rect width="100" height="100" fill="url(#' + id + ')" stroke="none"/>' +
      (f ? '<path d="M27 52c-3-26 10-36 23-36s26 10 23 36c-1 14 3 22 3 30H24c0-8 4-16 3-30z" fill="' + hair + '" stroke="none"/>' : '') +
      '<path d="M14 100c2-18 14-26 36-26s34 8 36 26z" fill="' + shirt + '" stroke="none"/>' +
      (t ? '<path d="M42 76l8 14 8-14z" fill="#fff" stroke="none"/><path d="M48 80h4l1 16h-6z" fill="' + (f ? '#d94f70' : '#c0392b') + '" stroke="none"/>' : '<path d="M40 75l10 12 10-12" fill="none" stroke="#1f4e79" stroke-width="3" stroke-linejoin="round"/>') +
      '<rect x="43" y="60" width="14" height="18" rx="6" fill="' + skin + '" stroke="none"/>' +
      '<ellipse cx="50" cy="45" rx="17" ry="20" fill="' + skin + '" stroke="none"/>' +
      (f ? '<path d="M32 44c0-16 8-22 18-22s18 6 18 22c-6-4-10-10-12-13-5 7-14 11-24 13z" fill="' + hair + '" stroke="none"/>' : '<path d="M32 42c-2-18 8-24 18-24s20 6 18 24c-3-7-6-10-10-11-8 3-18 3-26 11z" fill="' + hair + '" stroke="none"/>') +
      '<circle cx="43" cy="47" r="2" fill="#2b2b2b" stroke="none"/><circle cx="57" cy="47" r="2" fill="#2b2b2b" stroke="none"/>' +
      '<path d="M44 56c3 3 9 3 12 0" fill="none" stroke="#a9534a" stroke-width="2" stroke-linecap="round"/>' +
      (t && !f ? '<g fill="none" stroke="#2b2b2b" stroke-width="1.6"><circle cx="43" cy="47" r="5.5"/><circle cx="57" cy="47" r="5.5"/><path d="M48.5 47h3"/></g>' : '') +
      '</svg></span>';
  }
  function hydratePhotos(el) {
    el.querySelectorAll('[data-photo]').forEach(function (n) {
      var path = n.getAttribute('data-photo');
      if (!path) return;
      photoSrc(path).then(function (u) {
        if (!u) return;
        n.style.backgroundImage = 'url("' + u + '")';
        var s = n.querySelector('span'); if (s) s.remove();
      });
    });
  }
  function resizeImage(file, max) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(url); b ? resolve(b) : reject(new Error('Image error')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { reject(new Error('This file is not an image')); };
      img.src = url;
    });
  }
  async function uploadPhoto(path, file) {
    var blob = await resizeImage(file, 500);
    must(await db.storage.from('photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' }));
    delete signed[path];
  }

  /* ---------- inactivity logout ---------- */
  function touch() {
    clearTimeout(state.timer);
    if (!state.profile) return;
    state.timer = setTimeout(function () { signOut(); }, state.timeoutMin * 60 * 1000);
  }
  ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, touch, { passive: true }); });

  /* ---------- auth ---------- */
  async function loadProfile(uid, expected) {
    var row = must(await db.from('users').select('id, role, login_id, full_name, full_name_ne, language, is_active').eq('id', uid).maybeSingle());
    if (!row) throw { key: 'err_invalid_login' };
    if (row.is_active !== true) throw { key: 'err_inactive' };
    if (expected && row.role !== expected) throw { key: 'err_wrong_role' };
    state.profile = row;
    var saved = null;
    try { saved = localStorage.getItem('amar_lang_' + uid); } catch (e) {}
    state.lang = saved || row.language || state.lang;
    try {
      var s = await db.from('schools').select('inactivity_timeout_minutes').maybeSingle();
      if (s.data && s.data.inactivity_timeout_minutes) state.timeoutMin = s.data.inactivity_timeout_minutes;
    } catch (e) {}
    if (row.role === 'parent') await loadChildren();
    touch();
  }

  async function signIn(role, loginId, password) {
    if (!configured) throw { key: 'err_not_configured' };
    var email = loginId.trim().toLowerCase() + '@' + DOMAIN;
    var res;
    try { res = await db.auth.signInWithPassword({ email: email, password: password }); }
    catch (e) { throw { key: 'err_network' }; }
    if (res.error) {
      var m = (res.error.message || '').toLowerCase();
      if (m.indexOf('banned') >= 0) throw { key: 'err_inactive' };
      if (m.indexOf('fetch') >= 0 || m.indexOf('network') >= 0) throw { key: 'err_network' };
      throw { key: 'err_invalid_login' };
    }
    try { await loadProfile(res.data.user.id, role); }
    catch (e) { await db.auth.signOut(); throw e.key ? e : { key: 'err_invalid_login' }; }
    db.from('login_history').insert({ user_id: res.data.user.id, success: true, device_info: navigator.userAgent.slice(0, 200) }).then(function () {});
  }

  /* ---------- optional e-mail login code (admin & teacher), switched on by the admin in Settings ---------- */
  function devId() { var d = ''; try { d = localStorage.getItem('amar_dev') || ''; if (!d) { d = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2)); localStorage.setItem('amar_dev', d); } } catch (e) { d = d || 'nostore'; } return d; }
  async function gateThen(go) {
    var info = null;
    try { var r = await db.rpc('login_gate', { p_device: devId() }); if (!r.error && r.data) info = r.data; } catch (e) {}
    if (!info || !info.need) { state.gateOk = true; go(); return; }
    var inp = 'style="width:100%;text-align:center;font-size:22px;letter-spacing:6px;margin:8px 0"', msg = '';
    function paint(step, email) {
      root.innerHTML = '<div class="welcome"><div class="wl-hero">' + logo(84) + '<h1 style="font-size:22px">Verify it\'s you</h1><p>This device is new. We send a 6-digit code to your e-mail the first time.</p></div><div class="card" style="margin:14px">' +
        (step === 'email' ? '<label><b>Your e-mail address</b></label><input type="email" id="ge" autocomplete="email" placeholder="name@gmail.com" style="width:100%;margin:8px 0"><button class="btn primary" id="gs" style="width:100%">Send code</button>' :
        '<p class="muted sm">Code sent to <b>' + esc(email) + '</b>. It works for 10 minutes.</p><input type="text" id="gc" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="••••••" ' + inp + '><button class="btn primary" id="gv" style="width:100%">Verify and log in</button><button class="btn" id="gr" style="width:100%;margin-top:8px">Send a new code</button>') +
        '<div id="gm" class="err" style="margin-top:8px;min-height:18px">' + esc(msg) + '</div><button class="btn small" id="go" style="margin-top:6px">Use another account</button></div></div>';
      $('#go', root).onclick = signOut;
      function busy(b, on) { b.disabled = on; }
      async function send(b, em) { busy(b, true); msg = ''; try { var r = await db.rpc('send_login_code', { p_device: devId(), p_email: em || null }); if (r.error) throw r.error; paint('code', (r.data && r.data.email) || em || info.email || ''); } catch (e) { msg = errText(e); $('#gm', root).textContent = msg; busy(b, false); } }
      if (step === 'email') $('#gs', root).onclick = function () { send(this, $('#ge', root).value.trim()); };
      else {
        $('#gr', root).onclick = function () { send(this, null); };
        $('#gv', root).onclick = async function () { var b = this; busy(b, true); try { var r = await db.rpc('verify_login_code', { p_device: devId(), p_code: $('#gc', root).value.trim() }); if (r.error) throw r.error; if (r.data && r.data.ok) { state.gateOk = true; go(); return; } msg = (r.data && r.data.error) || 'Wrong code'; $('#gm', root).textContent = msg; } catch (e) { $('#gm', root).textContent = errText(e); } busy(b, false); };
      }
    }
    paint('email');
    if (info.has_email) { $('.card label', root).textContent = 'The code will be sent to ' + info.email; $('#ge', root).style.display = 'none'; }
  }
  async function signOut() {
    state.gateOk = false;
    clearTimeout(state.timer);
    closeMenu();
    try { if (db) await db.auth.signOut(); } catch (e) {}
    state.profile = null; state.stack = []; state.child = null; state.children = [];
    showSelect();
  }

  /* ---------- download page (browser) ---------- */
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; });
  window.addEventListener('appinstalled', function () {
    installEvt = null;
    var m = document.getElementById('dlmsg'); if (m) m.textContent = STR.en.dl_done + '\n' + STR.ne.dl_done;
  });
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function showDownload() {
    root.innerHTML = '<div class="dl"><div>' + logo(130) + '</div><h1>' + SCHOOL + '</h1>' +
      '<button class="btn primary big" id="dlbtn">Download App · एप डाउनलोड</button><p class="muted" id="dlmsg"></p></div>';
    $('#dlbtn').addEventListener('click', function () {
      var msg = $('#dlmsg');
      if (installEvt) {
        installEvt.prompt();
        installEvt.userChoice.then(function (c) {
          installEvt = null;
          if (c && c.outcome === 'accepted') msg.textContent = STR.en.dl_done + '\n' + STR.ne.dl_done;
        });
        return;
      }
      var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      var k = ios ? 'dl_ios' : 'dl_android';
      msg.textContent = STR.en[k] + '\n\n' + STR.ne[k];
    });
  }

  /* ---------- pre-login screens ---------- */
  function showSplash() {
    root.innerHTML = '<div class="center">' + logo(120) + '<div class="school">' + SCHOOL + '</div></div>';
  }

  function showSelect() {
    var cards = [['teacher', '', 'card_teacher'], ['parent', '', 'card_student'], ['admin', '', 'card_school']];
    var h = '<div class="welcome"><div class="wl-top">' + langToggle() + '</div><div class="wl-hero">' + logo(128) + '<h1>' + SCHOOL + '</h1><p>“Education is the part of life”</p><small>Bharatpur-22, Padampokhari, Chitwan</small></div>' +
      '<div class="wl-sheet"><h3>Continue as</h3><div class="rolegrid">';
    cards.forEach(function (c) { h += '<button class="rolecard" data-role="' + c[0] + '"><span class="e">' + iconSvg(c[0], c[1]) + '</span>' + esc(t(c[2])) + '</button>'; });
    h += '</div>';
    if (!configured) h += '<div class="note">' + esc(t('err_not_configured')) + '</div>';
    h += '<div class="credit"><span>Amar Secondary School App</span>Made by Tilak Panday</div></div></div>';
    root.innerHTML = h;
    bindLangToggle(root, showSelect);
    root.querySelectorAll('[data-role]').forEach(function (b) { b.addEventListener('click', function () { showLogin(b.getAttribute('data-role')); }); });
  }

  function showLogin(role) {
    var idKey = role === 'admin' ? 'school_id' : role === 'teacher' ? 'teacher_id' : 'parent_id';
    root.innerHTML = '<div class="appbar"><button class="icon" id="back">←</button><h2>' + esc(roleTitle(role)) + '</h2></div>' +
      '<div class="page"><div class="row" style="justify-content:flex-end">' + langToggle() + '</div>' +
      '<p class="muted">' + esc(t('login_help')) + '</p>' +
      '<form class="form" id="lf" novalidate>' +
      '<label>' + esc(t(idKey)) + '</label><input id="lid" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false">' +
      '<label>' + esc(t('password')) + '</label><input id="lpw" type="password" autocomplete="current-password">' +
      '<p class="err" id="lerr"></p><button class="btn primary" type="submit" id="lbtn">' + esc(t('login')) + '</button></form></div>';
    $('#back').onclick = showSelect;
    bindLangToggle(root, function () { showLogin(role); });
    $('#lf').addEventListener('submit', async function (e) {
      e.preventDefault();
      var id = $('#lid').value, pw = $('#lpw').value, err = $('#lerr'), btn = $('#lbtn');
      err.textContent = '';
      if (!id.trim() || !pw) { err.textContent = t('err_required'); return; }
      btn.disabled = true; btn.textContent = t('loading');
      try { await signIn(role, id, pw); showShell(); }
      catch (ex) { err.textContent = t(ex.key || 'err_generic'); btn.disabled = false; btn.textContent = t('login'); }
    });
  }

  /* ---------- shell: app bar, content, bottom bar ---------- */
  function showShell() { var rl = state.profile && state.profile.role; if ((rl === 'admin' || rl === 'teacher') && !state.gateOk) { root.innerHTML = '<div class="splash"><p class="muted">…</p></div>'; gateThen(showShell0); return; } showShell0(); }
  function showShell0() {
    state.stack = []; state.ct = null; hpush(); if (state.profile.role === 'teacher') ctClasses(true).then(function () { renderChrome(); }).catch(function () {});
    root.innerHTML = '<div class="shell"><div id="appbar"></div><div id="content"></div><nav class="bottom" id="nav"></nav></div>';
    renderChrome(); renderContent();
  }

  function navFor(r) { return r === 'parent' ? [['home'], ['attendance'], ['homework'], ['results'], ['inbox']] : [['home'], ['attendance'], ['marksEntry'], ['homework'], ['notices']]; }

  function renderChrome() {
    var v = state.stack[state.stack.length - 1];
    var left = v ? '<button class="icon" id="back">←</button>' : '<span class="mini">' + logo(36) + '</span>';
    var title = v ? v.title() : roleTitle(state.profile.role);
    var ctTag = state.ct && state.ct.length ? '<span class="ctb sm">★ Class Teacher</span>' : '';
    $('#appbar').innerHTML = '<div class="appbar">' + left + '<h2>' + esc(title) + '</h2>' + ctTag + '<button class="icon" id="more" aria-label="menu">⋮</button></div>';
    var back = $('#back'); if (back) back.onclick = pop;
    $('#more').onclick = function (e) { e.stopPropagation(); if ($('#menu')) closeMenu(); else openMenu(); };

    var nav = $('#nav');
    var act = state.stack.length ? state.stack[0].navKey : 'home';
    nav.innerHTML = navFor(state.profile.role).map(function (n) {
      return '<button data-n="' + n[0] + '" class="' + (n[0] === act ? 'on' : '') + '"><span class="i">' + iconSvg(n[0], '') + '</span><em>' + esc(t(n[0])) + '</em></button>';
    }).join('');
    nav.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-n');
        closeMenu();
        if (key === 'home') { state.stack = []; }
        else {
          state.stack = [{ navKey: key, title: function () { return t(key); }, render: V(key) }]; hpush();
        }
        renderChrome(); renderContent();
      });
    });
  }

  function openMenu() {
    var m = document.createElement('div'); m.className = 'menu'; m.id = 'menu';
    m.innerHTML = '<div class="mi"><div class="muted sm" style="margin-bottom:6px">' + esc(t('language')) + '</div>' + langToggle() + '</div>' +
      '<div class="mi muted sm">' + esc(state.profile.full_name) + ' · ' + esc(state.profile.login_id) + (state.ct && state.ct.length ? '<br><span class="ctb sm" style="margin-top:6px">★ Class Teacher</span>' : '') + '</div>' +
      '<button class="mi" id="mpw">' + esc(t('change_password')) + '</button>' +
      '<button class="mi out" id="mlo">' + esc(t('logout')) + '</button>';
    document.body.appendChild(m);
    bindLangToggle(m, function () { closeMenu(); renderChrome(); renderContent(); });
    $('#mpw', m).onclick = function () { closeMenu(); push({ title: function () { return t('change_password'); }, render: V('changePassword') }); };
    $('#mlo', m).onclick = function () { closeMenu(); if (confirm(t('confirm_logout'))) signOut(); };
    setTimeout(function () { document.addEventListener('click', outsideMenu); }, 0);
  }
  function outsideMenu(e) { var m = $('#menu'); if (m && !m.contains(e.target)) closeMenu(); }
  function closeMenu() {
    var m = $('#menu'); if (m) m.remove();
    document.removeEventListener('click', outsideMenu);
  }

  function hpush() { try { history.pushState({ a: 1 }, ''); } catch (e) {} }
  function push(view) { state.stack.push(view); hpush(); renderChrome(); renderContent(); }
  function pop() { if (!state.stack.length) return; state.stack.pop(); lk = null; state.skip = (state.skip || 0) + 1; try { history.back(); } catch (e) { state.skip--; } renderChrome(); renderContent(); }
  window.addEventListener('popstate', function () {
    if (!state.profile) return;
    if (state.skip > 0) { state.skip--; return; }
    if (state.stack.length) { state.stack.pop(); lk = null; closeMenu(); renderChrome(); renderContent(); return; }
    if (Date.now() - (state.exitT || 0) < 2000) return;       // second back press within 2 s: leave the app
    state.exitT = Date.now(); toast('Press back again to exit'); hpush();
  });

  function renderContent() {
    var c = $('#content');
    if (state.stack.length) {
      var v = state.stack[state.stack.length - 1];
      c.innerHTML = '<div class="pad" id="sub"></div>';
      Promise.resolve(v.render($('#sub'))).catch(function (e) { $('#sub').innerHTML = '<p class="err">' + esc(errText(e)) + '</p>'; });
      return;
    }
    c.innerHTML = '<div class="page" id="tab"></div>';
    Promise.resolve(tabHome($('#tab'))).catch(function (e) { $('#tab').innerHTML = '<p class="err">' + esc(errText(e)) + '</p>'; });
  }

  /* ---------- generic UI pieces ---------- */
  function emptyMsg(key) { return '<div class="empty">' + esc(t(key || 'nothing_here')) + '</div>'; }
  function irow(labelKey, val) {
    return val ? '<div class="irow"><b>' + esc(t(labelKey)) + '</b><span>' + esc(val) + '</span></div>' : '';
  }

  /* Form builder.  field = {name,label,type,required,options,dependsOn} */
  function mountForm(el, o) {
    var vals = o.values || {};
    function optsOf(f) { return typeof f.options === 'function' ? f.options(readValues()) : (f.options || []); }
    function optHtml(f, sel) {
      return '<option value=""></option>' + optsOf(f).map(function (op) {
        return '<option value="' + esc(op.value) + '"' + (String(op.value) === String(sel) ? ' selected' : '') + '>' + esc(op.label) + '</option>';
      }).join('');
    }
    function fieldHtml(f) {
      var v = vals[f.name] == null ? '' : vals[f.name];
      var lab = '<label>' + esc(t(f.label)) + (f.required ? ' *' : '') + '</label>';
      if (f.type === 'select') return lab + '<select name="' + f.name + '">' + optHtml(f, v) + '</select>';
      var hint = f.hint ? '<div class="muted sm" style="margin-top:4px">' + esc(t(f.hint)) + '</div>' : '';
      if (f.type === 'textarea') return lab + '<textarea name="' + f.name + '" rows="' + (f.rows || 3) + '">' + esc(v) + '</textarea>' + hint;
      if (f.type === 'file') return lab + '<input name="' + f.name + '" type="file" accept="image/*">';
      return lab + '<input name="' + f.name + '" type="' + (f.type || 'text') + '"' + (f.type === 'number' ? ' step="any" inputmode="decimal"' : '') +
        ' value="' + esc(v) + '" autocomplete="off">' + hint;
    }
    function readValues() {
      var out = {};
      o.fields.forEach(function (f) {
        var inp = el.querySelector('[name="' + f.name + '"]');
        if (f.type === 'file') out[f.name] = inp && inp.files ? (inp.files[0] || null) : null;
        else out[f.name] = inp ? inp.value : (vals[f.name] || '');
      });
      return out;
    }
    el.innerHTML = '<form class="form" novalidate>' + (o.intro || '') + o.fields.map(fieldHtml).join('') +
      '<p class="err" data-err></p><button class="btn primary" type="submit">' + esc(t(o.submitKey || 'save')) + '</button></form>';
    var form = $('form', el);
    form.addEventListener('change', function (e) {
      var name = e.target.getAttribute('name');
      o.fields.forEach(function (f) {
        if (f.dependsOn === name) {
          var sel = el.querySelector('[name="' + f.name + '"]');
          sel.innerHTML = optHtml(f, '');
        }
      });
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var err = $('[data-err]', el), btn = $('button[type=submit]', el), raw = readValues(), out = {};
      err.textContent = '';
      for (var i = 0; i < o.fields.length; i++) {
        var f = o.fields[i];
        if (f.type === 'file') { out[f.name] = raw[f.name]; continue; }
        var v = (raw[f.name] || '').trim();
        if (f.required && !v) { err.textContent = t(f.label) + ': ' + t('err_required'); return; }
        out[f.name] = v === '' ? null : (f.type === 'number' ? Number(v) : v);
      }
      btn.disabled = true;
      try { await o.onSubmit(out); }
      catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
    });
  }

  function downloadCsv(name, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) { c = c == null ? '' : String(c); return '"' + c.replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); toast(t('export_done'));
  }

  /* ---------- role home screens ---------- */
  function V(name) { return function (el, a) { var f = AMAR.views[name]; return f ? f(el, a) : placeholder(el); }; }
  // groups: p = people, a = academics, o = operations, d = data & settings
  var ADMIN = [
    { k: 'student_records', i: '', g: 'p', view: viewStudents },
    { k: 'teacher_records', i: '', g: 'p', view: viewTeachers },
    { k: 'parent_info', more: 1, i: '', g: 'p', view: viewParents },
    { k: 'user_accounts', i: '', g: 'p', view: viewAccounts },
    { k: 'class_mgmt', i: '', g: 'a', view: viewClasses },
    { k: 'subject_mgmt', i: '📚', g: 'a', name: 'classSubjects' },
    { k: 'attendance', i: '', g: 'a', name: 'attendance' },
    { k: 'marks_entry', i: '', g: 'a', name: 'marksEntry' },
    { k: 'exams_manage', more: 1, i: '', g: 'a', name: 'exams' },
    { k: 'publish_results', i: '', g: 'a', name: 'gradeSheets' },
    { k: 'grade_sheet', i: '', g: 'a', name: 'resultsLedger' },
    { k: 'symbol_no', i: '', g: 'a', name: 'symbolNos' },
    { k: 'health_report', i: '', g: 'a', name: 'healthReport' },
    { k: 'auto_reports', more: 1, i: '', g: 'a', name: 'reports' },
    { k: 'homework', i: '', g: 'a', name: 'homework' },
    { k: 'exam_routine', more: 1, i: '', g: 'a', name: 'examRoutine' },
    { k: 'class_routine', i: '', g: 'a', name: 'classRoutine' },
    { k: 'fees', i: '', g: 'o', name: 'fees' },
    { k: 'notices', i: '', g: 'o', name: 'notices' },
    { k: 'calendar', i: '', g: 'o', name: 'calendar' },
    { k: 'staff_leave', more: 1, i: '', g: 'o', name: 'leave' },
    { k: 'import_export', i: '', g: 'd', name: 'dataHub' },
    { k: 'settings', i: '⚙', g: 'd', name: 'settings' }
  ];
  var TEACHER = [
    { k: 'my_classes', i: '', view: viewMyClasses },
    { k: 'student_records', i: '', view: function (el) { return viewStudents(el, true); } },
    { k: 'attendance', i: '', name: 'attendance', ctOnly: 1 },
    { k: 'marks_entry', i: '', name: 'marksEntry' },
    { k: 'grade_sheet', i: '', name: 'resultsLedger', ctOnly: 1 },
    { k: 'health_report', i: '', name: 'healthReport', hrOnly: 1 },
    { k: 'homework', i: '', name: 'homework' },
    { k: 'class_routine', i: '', name: 'myRoutine' },
    { k: 'notices', i: '', name: 'notices' },
    { k: 'calendar', more: 1, i: '', name: 'calendar' },
    { k: 'staff_leave', more: 1, i: '', name: 'leave' }
  ];
  var PARENT = [
    { k: 'teachers', i: '', view: viewChildTeachers },
    { k: 'homework', i: '', name: 'homework' },
    { k: 'attendance', i: '', name: 'attendance' },
    { k: 'examination', i: '', name: 'results' },
    { k: 'exam_routine', i: '', name: 'examRoutine' },
    { k: 'account', i: '', name: 'fees' },
    { k: 'calendar', i: '', name: 'calendar' },
    { k: 'timetable', i: '', name: 'myRoutine' },
    { k: 'inbox', i: '', name: 'inbox' }
  ];
  var GROUPS = { p: ['grp_people', 'g-blue'], a: ['grp_academics', 'g-green'], o: ['grp_operations', 'g-orange'], d: ['grp_data', 'g-purple'], x: ['', 'g-blue'] };
  var PALETTE = ['g-blue', 'g-green', 'g-purple', 'g-orange'];
  function ready(f) { return !!(f.view || (f.name && AMAR.views[f.name])); }

  var ICP = {
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .7 3.5 2.5 3.5 5.5"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
    school: '<path d="M3 21h18M5 21V9l7-5 7 5v12"/><path d="M10 21v-6h4v6"/>',
    check: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
    pencil: '<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    dots: '<circle class="f" cx="5" cy="12" r="1.8"/><circle class="f" cx="12" cy="12" r="1.8"/><circle class="f" cx="19" cy="12" r="1.8"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M8.5 13.5L7 21l5-3 5 3-1.5-7.5"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>'
  };
  var ICK = { publish_results: 'upload', home: 'home', marksEntry: 'pencil', results: 'award', student_records: 'users', parent_info: 'users', teacher_records: 'cap', teachers: 'cap', user_accounts: 'key', class_mgmt: 'school', my_classes: 'school', subject_mgmt: 'book', attendance: 'check', marks_entry: 'pencil', exams_manage: 'file', grade_sheet: 'award', symbol_no: 'file', health_report: 'check', auto_reports: 'file', examination: 'file', exam_routine: 'file', homework: 'book', class_routine: 'clock', timetable: 'clock', fees: 'wallet', account: 'wallet', notices: 'bell', inbox: 'mail', calendar: 'calendar', staff_leave: 'calendar', import_export: 'upload', settings: 'gear', more: 'dots', admin: 'school', teacher: 'cap', parent: 'users' };
  function iconSvg(k, fb) { var p = ICP[ICK[k]]; return p ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>' : fb; }
  function tileHtml(f, i) {
    var cls = f.g ? GROUPS[f.g][1] : PALETTE[i % 4];
    return '<button class="tile" data-i="' + i + '" data-s="' + esc((t(f.k) + ' ' + sub(f.k)).toLowerCase()) + '">' +
      (ready(f) ? '' : '<span class="badge">' + esc(t('soon')) + '</span>') +
      '<span class="ico ' + cls + '">' + iconSvg(f.k, f.i) + '</span><b>' + esc(t(f.k)) + '</b><small>' + esc(sub(f.k)) + '</small></button>';
  }
  function tiles(list, grouped) {
    if (!grouped) return '<div class="grid">' + list.map(tileHtml).join('') + '</div>';
    var h = '';
    ['p', 'a', 'o', 'd'].forEach(function (g) {
      var items = list.map(function (f, i) { return [f, i]; }).filter(function (x) { return x[0].g === g; });
      if (!items.length) return;
      h += '<h3 class="grp ' + GROUPS[g][1] + '"><i></i>' + esc(t(GROUPS[g][0])) + '</h3><div class="grid">' +
        items.map(function (x) { return tileHtml(x[0], x[1]); }).join('') + '</div>';
    });
    return h;
  }
  function bindTiles(el, list) {
    el.querySelectorAll('.tile').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = list[+b.getAttribute('data-i')];
        push({ title: function () { return t(f.k); }, render: f.view || V(f.name) });
      });
    });
  }
  function bindMenuSearch(el) {
    var q = $('#msearch', el); if (!q) return;
    q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase();
      el.querySelectorAll('.tile').forEach(function (b) { b.style.display = !v || b.getAttribute('data-s').indexOf(v) >= 0 ? '' : 'none'; });
      el.querySelectorAll('.grp').forEach(function (h) {
        var g = h.nextElementSibling, any = g && Array.prototype.some.call(g.children, function (c) { return c.style.display !== 'none'; });
        h.style.display = g.style.display = any ? '' : 'none';
      });
    });
  }
  function placeholder(el) {
    el.innerHTML = '<div class="empty"><div style="font-size:56px">🛠</div><h3>' + esc(t('not_implemented')) + '</h3><p>' + esc(t('coming_in_phase')) + '</p></div>';
  }
  function viewInbox(el) { return V('inbox')(el); }

  async function count(table, filter) {
    var q = db.from(table).select('*', { count: 'exact', head: true });
    if (filter) q = filter(q);
    var r = await q; if (r.error) throw r.error; return r.count || 0;
  }

  /* Class teacher helpers: a teacher's class-teacher classes, and who the class teachers of a class are */
  async function ctClasses(force) {
    if (state.profile.role !== 'teacher') return [];
    if (state.ct && !force) return state.ct;
    var ids = [];
    try { var tr = must(await db.from('teachers').select('id').eq('user_id', state.profile.id).maybeSingle()); if (tr) ids = must(await db.from('class_teachers').select('class_id').eq('teacher_id', tr.id)).map(function (x) { return x.class_id; }); } catch (e) {}
    state.ct = ids; return ids;
  }
  async function classTeachersOf(cid) {
    try { var r = await db.rpc('class_teacher_list'); if (!r.error && r.data) return r.data.filter(function (x) { return x.class_id === cid; }).map(function (x) { return { id: x.teacher_id, name: x.teacher_name, phone: x.phone }; }); } catch (e) {}
    try { return must(await db.from('class_teachers').select('teacher_id, teachers(full_name, phone)').eq('class_id', cid)).map(function (x) { return { id: x.teacher_id, name: x.teachers && x.teachers.full_name, phone: x.teachers && x.teachers.phone }; }); } catch (e) { return []; }
  }
  function ctBadge(txt) { return '<span class="ctb">★ ' + esc(txt || 'Class Teacher') + '</span>'; }

  async function tabHome(el) {
    var p = state.profile;
    var full = p.role === 'admin' ? ADMIN : p.role === 'teacher' ? TEACHER : PARENT, pre = await Promise.all([ctClasses(), lookups().catch(function () { return null; })]), ctIds = pre[0];
    full = full.filter(function (f) { return (!f.ctOnly || ctIds.length) && (!f.hrOnly || /jamuna/i.test(p.full_name || '') && /kandel/i.test(p.full_name || '')); });
    var isAd = p.role === 'admin', rest = isAd ? full.filter(function (f) { return f.more; }) : [], list = isAd ? full.filter(function (f) { return !f.more; }) : full;
    if (rest.length) list.push({ k: 'more', i: '⋯', view: function (e) { e.innerHTML = tiles(rest, false); bindTiles(e, rest); } });
    var tdy = today(), wd = new Date(tdy + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }), adTxt = new Date(tdy + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    var hol = (window.AMAR.holidaysOn ? window.AMAR.holidaysOn(tdy) : []).map(function (x) { return x.n; });
    var dow = new Date(tdy + 'T00:00:00Z').getUTCDay(); if (dow === 6 || dow === 0) hol.unshift((dow === 6 ? 'Saturday' : 'Sunday') + ' – weekly holiday');
    var cn = {}; try { pre[1].classes.forEach(function (c) { cn[c.id] = c.name; }); } catch (e) {}
    var metaChips = '<span class="rolechip">' + esc(roleLabel(p.role)) + '</span>' + (ctIds.length ? ctBadge('Class Teacher · ' + ctIds.map(function (i) { return cn[i] || ''; }).filter(Boolean).join(', ')) : '');
    var dateLine = '<div class="ph-date"><b>' + esc(bsLong(tdy) || adTxt) + '</b><span>' + esc(wd) + '</span></div>' + (hol.length ? '<div class="h2-hol">🔴 ' + esc(hol.join(' · ')) + '</div>' : '');
    function profHdr(o) { return '<div class="hdr prof-hdr"><div class="ph xl" data-photo="' + esc(o.photo || '') + '">' + avatar(o.g, o.kind) + '</div><div class="hn">' + esc((o.name || '').toUpperCase()) + '</div><div class="hl">' + (o.l1 || '') + '</div>' + (o.l2 ? '<div class="hl">' + o.l2 + '</div>' : '') + (o.badge ? '<div class="hb">' + o.badge + '</div>' : '') + (o.sw || '') + '</div>'; }
    var tilesHtml = '<h4 class="sec">Menu</h4>' + tiles(list, false);
    el.innerHTML = '<div class="hero2"><div class="h2-top"><div class="h2-txt"><h1>Hello <em>· नमस्ते</em></h1><div class="h2-meta">' + metaChips + '</div></div>' + logo(58) + '</div>' +
      '<div class="h2-date"><b>' + esc(bsLong(tdy) || adTxt) + '</b><span>' + esc(wd) + '</span></div>' + (hol.length ? '<div class="h2-hol">🔴 ' + esc(hol.join(' · ')) + '</div>' : '') + '<div id="hdr"></div></div><div id="info"></div>' + tilesHtml + '<div class="credit"><span>Amar Secondary School</span>Made by Tilak Prasad Panday</div>';
    bindTiles(el, list); bindMenuSearch(el);
    var hdr = $('#hdr', el), info = $('#info', el);

    if (p.role === 'admin') {
      hdr.innerHTML = '<div class="hstats" id="st"></div>';
      var d = must(await db.rpc('dashboard_stats'));
      $('#st', el).innerHTML =
        '<div><b>' + d.students + '</b><span>' + esc(t('total_students')) + '</span></div>' +
        '<div><b>' + d.teachers + '</b><span>' + esc(t('total_teachers')) + '</span></div>' +
        '<div class="ok"><b>' + d.present_today + '</b><span>' + esc(t('present_today')) + '</span></div>';
      
    } else if (p.role === 'teacher') {
      var tr = must(await db.from('teachers').select('*').eq('user_id', p.id).maybeSingle());
      var rows = tr ? must(await db.from('teacher_assignments').select('id, classes(name), sections(name), subjects(name)').eq('teacher_id', tr.id)) : [];
      $('.hero2', el).outerHTML = profHdr({ photo: tr && tr.photo_url, g: tr && tr.gender, kind: 'teacher', name: (tr && tr.full_name) || p.full_name || '', l1: (tr && tr.teacher_code ? 'Teacher · ' + esc(tr.teacher_code) : 'Teacher'), badge: ctIds.length ? ctBadge('Class Teacher · ' + ctIds.map(function (i) { return cn[i] || ''; }).filter(Boolean).join(', ')) : '' });
      function ir(l, v, tel) { return v ? '<div class="irow"><span>' + l + '</span><b>' + (tel ? '<a href="tel:' + esc(v) + '">' + esc(v) + '</a>' : esc(v)) + '</b></div>' : ''; }
      var grp = {}, order = []; rows.forEach(function (r) { var cn2 = (r.classes ? r.classes.name : '') + (r.sections ? ' ' + r.sections.name : ''), sj = r.subjects ? r.subjects.name : ''; if (!cn2) return; if (!grp[cn2]) { grp[cn2] = []; order.push(cn2); } if (sj && grp[cn2].indexOf(sj) < 0) grp[cn2].push(sj); });
      order.sort(function (x, y) { return (parseInt((x.match(/\d+/) || [0])[0], 10) || 0) - (parseInt((y.match(/\d+/) || [0])[0], 10) || 0) || (x < y ? -1 : 1); });
      info.innerHTML = '<div class="info prof"><h3>Profile</h3>' + ir('Phone', tr && tr.phone, 1) + ir('Qualification', tr && tr.qualification) + ir('Address', tr && tr.address) + '</div>' +
        (order.length ? '<div class="info prof"><h3>' + esc(t('assignments')) + '</h3>' + order.map(function (k2) { return '<div class="irow"><span>' + esc(k2) + '</span><b>' + grp[k2].map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</b></div>'; }).join('') + '</div>' : '');
      hydratePhotos(el);
    } else {
      var c = currentChild();
      if (!c) { hdr.innerHTML = '<div class="note">' + esc(t('no_child')) + '</div>'; return; }
      var sw = '';
      if (state.children.length > 1) {
        sw = '<select data-child-switch>' + state.children.map(function (x) {
          return '<option value="' + x.id + '"' + (x.id === state.child ? ' selected' : '') + '>' + esc(x.full_name) + '</option>';
        }).join('') + '</select>';
      }
      var cts0 = await classTeachersOf(c.class_id), cls0 = (c.classes ? c.classes.name : '–') + (c.sections ? ' ' + c.sections.name : '');
      $('.hero2', el).outerHTML = profHdr({ photo: c.photo_url, g: c.gender, name: c.full_name, l1: '🎓 ' + esc(t('class')) + ': ' + esc(cls0) + (c.roll_no ? ' | ' + esc(t('roll')) + ' ' + esc(c.roll_no) : ''), l2: c.student_code ? '🪪 Regd. No. ' + esc(c.student_code) : '', sw: sw });
      function ir2(l, v, tel) { return v ? '<div class="irow"><span>' + l + '</span><b>' + (tel ? '<a href="tel:' + esc(v) + '">' + esc(v) + '</a>' : esc(v)) + '</b></div>' : ''; }
      info.innerHTML = '<div class="info prof"><h3>Profile</h3>' +
        (cts0.length ? '<div class="irow"><span>Class teacher</span><b>' + cts0.map(function (x) { return ctBadge(x.name) + (x.phone ? '<br><a href="tel:' + esc(x.phone) + '">' + esc(x.phone) + '</a>' : ''); }).join('<br>') + '</b></div>' : '') +
        ir2('Guardian', c.guardian_name || c.father_name) + ir2('Contact No', c.guardian_phone || c.emergency_phone, 1) + ir2('Address', c.address) + ir2('House', c.house) +
        (c.blood_group ? '<div class="irow"><span>Blood Group</span><b><span class="blood">' + esc(c.blood_group) + '</span></b></div>' : '') + (c.emis_no ? '<div class="irow"><span>EMIS No.</span><b><span class="emis">' + esc(c.emis_no) + '</span></b></div>' : '') + ir2('Date of birth (BS)', c.dob_bs) + '</div>';
      hydratePhotos(el);
      var swEl = $('[data-child-switch]', el);
      if (swEl) swEl.addEventListener('change', function () { state.child = swEl.value; tabHome(el); });
    }
  }

  /* ---------- teacher views ---------- */
  function assignmentsHtml(rows, withDelete) {
    if (!rows.length) return emptyMsg();
    return rows.map(function (r) {
      return '<div class="card row between"><div><h4>' + esc(r.classes ? r.classes.name : '') + (r.sections ? ' – ' + esc(r.sections.name) : '') + '</h4>' +
        '<span class="chip">' + esc(r.subjects ? r.subjects.name : t('none')) + '</span></div>' +
        (withDelete ? '<button class="btn small danger" data-del="' + r.id + '">✕</button>' : '') + '</div>';
    }).join('');
  }
  async function viewMyClasses(el) {
    var tr = must(await db.from('teachers').select('id').eq('user_id', state.profile.id).maybeSingle());
    var rows = tr ? must(await db.from('teacher_assignments').select('id, classes(name), sections(name), subjects(name)').eq('teacher_id', tr.id)) : [];
    var ids = await ctClasses(), cn = {}; (await lookups()).classes.forEach(function (c) { cn[c.id] = c.name; });
    el.innerHTML = (ids.length ? '<div class="card ctcard"><h4>' + ctBadge('You are the Class Teacher') + '</h4><div>' + ids.map(function (i) { return '<span class="chip">' + esc(cn[i] || '') + '</span>'; }).join('') + '</div><div class="muted sm" style="margin-top:6px">You can take attendance, and view &amp; print the ledger and grade sheets of this class.</div></div>' : '') + assignmentsHtml(rows);
  }

  /* ---------- parent views ---------- */
  async function loadChildren() {
    var pr = must(await db.from('parents').select('id').eq('user_id', state.profile.id).maybeSingle());
    state.children = [];
    if (pr) {
      var links = must(await db.from('parent_student_links').select('students(*, classes(name), sections(name))').eq('parent_id', pr.id));
      state.children = links.map(function (l) { return l.students; }).filter(Boolean);
    }
    var keep = state.child && state.children.filter(function (c) { return c.id === state.child; })[0];
    state.child = keep ? keep.id : (state.children[0] ? state.children[0].id : null);
  }
  function currentChild() { return state.children.filter(function (c) { return c.id === state.child; })[0]; }

  async function viewChildTeachers(el) {
    if (!state.child) { el.innerHTML = '<div class="note">' + esc(t('no_child')) + '</div>'; return; }
    var rows = must(await db.rpc('parent_child_teachers', { p_student: state.child }));
    var ne = state.lang === 'ne', ch = currentChild(), cts = ch ? await classTeachersOf(ch.class_id) : [], ctn = {}; cts.forEach(function (x) { ctn[x.name] = x; });
    var top = cts.map(function (x) { return '<div class="card row ctcard"><div style="flex:1;min-width:0"><h4>' + esc(x.name) + '</h4>' + ctBadge('Class Teacher') + (x.phone ? '<div class="muted sm">' + esc(x.phone) + '</div>' : '') + '</div>' + (x.phone ? '<a class="callbtn" href="tel:' + esc(x.phone) + '">📞</a>' : '') + '</div>'; }).join('');
    rows = rows.filter(function (r) { return !ctn[r.teacher_name]; });
    el.innerHTML = top + (rows.length ? rows.map(function (r) {
      var subj = ne ? (r.subject_name_ne || r.subject_name) : r.subject_name;
      return '<div class="card row"><div class="ph sm" data-photo="' + esc(r.photo_path) + '">' + avatar() + '</div><div><h4>' +
        esc(r.teacher_name) + '</h4>' + (subj ? '<span class="chip">' + esc(subj) + '</span>' : '') + '</div></div>';
    }).join('') : (top ? '' : emptyMsg()));
    hydratePhotos(el);
  }

  /* ---------- admin: classes & sections ---------- */
  async function viewClasses(el) {
    var cls = must(await db.from('classes').select('id, name, name_ne, level').order('level'));
    var secs = must(await db.from('sections').select('id, class_id, name').order('name'));
    var ctl = []; try { ctl = must(await db.rpc('class_teacher_list')); } catch (e) { try { ctl = must(await db.from('class_teachers').select('class_id, teachers(full_name)')).map(function (x) { return { class_id: x.class_id, teacher_name: x.teachers && x.teachers.full_name }; }); } catch (e2) {} }
    var h = '<button class="btn primary" id="addc" style="margin-bottom:12px">＋ ' + esc(t('add_class')) + '</button>';
    if (!cls.length) h += emptyMsg();
    cls.forEach(function (c) {
      var mine = secs.filter(function (s) { return s.class_id === c.id; });
      var cts1 = ctl.filter(function (x) { return x.class_id === c.id; });
      h += '<div class="card"><div class="row between"><h4>' + esc(c.name) + (c.name_ne ? ' · ' + esc(c.name_ne) : '') + '</h4>' +
        '<button class="btn small" data-sec="' + c.id + '">＋ ' + esc(t('section')) + '</button></div><div>' +
        (mine.length ? mine.map(function (s) { return '<span class="chip">' + esc(s.name) + '</span>'; }).join('') : '<span class="muted">' + esc(t('no_sections')) + '</span>') + '</div>' + (cts1.length ? '<div style="margin-top:8px">' + cts1.map(function (x) { return ctBadge(x.teacher_name); }).join(' ') + '</div>' : '') + '</div>';
    });
    el.innerHTML = h;
    $('#addc', el).onclick = function () {
      push({ title: function () { return t('add_class'); }, render: function (e) {
        mountForm(e, { fields: [
          { name: 'name', label: 'class_name', required: true }, { name: 'name_ne', label: 'class_name_ne' },
          { name: 'level', label: 'level', type: 'number', required: true }],
          onSubmit: async function (v) {
            var sch = must(await db.from('schools').select('id').limit(1).maybeSingle());
            must(await db.from('classes').insert({ school_id: sch.id, name: v.name, name_ne: v.name_ne, level: v.level }));
            toast(t('saved')); pop();
          } });
      } });
    };
    el.querySelectorAll('[data-sec]').forEach(function (b) {
      b.onclick = function () {
        var cid = b.getAttribute('data-sec');
        push({ title: function () { return t('add_section'); }, render: function (e) {
          mountForm(e, { fields: [{ name: 'name', label: 'section_name', required: true }],
            onSubmit: async function (v) { must(await db.from('sections').insert({ class_id: cid, name: v.name })); toast(t('saved')); pop(); } });
        } });
      };
    });
  }

  /* ---------- admin: subjects ---------- */
  async function viewSubjects(el) {
    var rows = must(await db.from('subjects').select('id, name, name_ne').order('name'));
    el.innerHTML = '<button class="btn primary" id="adds" style="margin-bottom:12px">＋ ' + esc(t('add_subject')) + '</button>' +
      (rows.length ? rows.map(function (r) { return '<div class="card"><h4>' + esc(r.name) + '</h4><div class="muted">' + esc(r.name_ne || '') + '</div></div>'; }).join('') : emptyMsg());
    $('#adds', el).onclick = function () {
      push({ title: function () { return t('add_subject'); }, render: function (e) {
        mountForm(e, { fields: [{ name: 'name', label: 'subject_name', required: true }, { name: 'name_ne', label: 'subject_name_ne' }],
          onSubmit: async function (v) {
            var sch = must(await db.from('schools').select('id').limit(1).maybeSingle());
            must(await db.from('subjects').insert({ school_id: sch.id, name: v.name, name_ne: v.name_ne }));
            toast(t('saved')); pop();
          } });
      } });
    };
  }

  /* ---------- students (admin: manage / teacher: read only) ---------- */
  async function viewStudents(el, ro) {
    var rows = must(await db.from('students').select('*, classes(name), sections(name)').order('full_name'));
    var cls = must(await db.from('classes').select('id, name').order('level'));
    if (ro) cls = cls.filter(function (c) { return rows.some(function (r) { return r.class_id === c.id; }); });
    el.innerHTML = (ro ? '' : '<div class="row" style="margin-bottom:10px"><button class="btn primary" id="adds" style="flex:1">＋ ' + esc(t('add_student')) + '</button>' +
      '<button class="btn small" id="prom">⬆</button></div>') +
      '<input class="search" id="q" placeholder="' + esc(t('search')) + '">' +
      '<select class="search" id="cf"><option value="">' + esc(t('all')) + ' – ' + esc(t('class')) + '</option>' +
      cls.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select>' +
      '<select class="search" id="sf"><option value="active">' + esc(t('active')) + '</option><option value="transferred">' + esc(t('transferred')) +
      '</option><option value="archived">' + esc(t('archived')) + '</option><option value="">' + esc(t('status_all')) + '</option></select>' +
      '<div id="list"></div><button class="btn small" id="exp" style="margin-top:8px">' + esc(t('export_csv')) + '</button>';
    var filtered = rows;
    function draw() {
      var q = $('#q', el).value.trim().toLowerCase(), cf = $('#cf', el).value, sf = $('#sf', el).value;
      filtered = rows.filter(function (r) {
        return (!cf || r.class_id === cf) && (!sf || r.status === sf) &&
          (!q || (r.full_name || '').toLowerCase().indexOf(q) >= 0 || (r.full_name_ne || '').indexOf(q) >= 0 || (r.student_code || '').toLowerCase().indexOf(q) >= 0);
      });
      $('#list', el).innerHTML = filtered.length ? filtered.map(function (r) {
        return '<div class="card tap" data-id="' + r.id + '"><h4>' + esc(r.full_name) + (r.full_name_ne ? ' · ' + esc(r.full_name_ne) : '') + '</h4>' +
          '<div class="muted">' + esc(r.student_code) + ' · ' + esc(r.classes ? r.classes.name : '–') + (r.sections ? ' ' + esc(r.sections.name) : '') +
          (r.roll_no ? ' · ' + esc(t('roll')) + ' ' + esc(r.roll_no) : '') + '</div>' +
          '<span class="chip ' + (r.status === 'active' ? 'ok' : 'bad') + '">' + esc(t(r.status)) + '</span></div>';
      }).join('') : emptyMsg('no_results');
      el.querySelectorAll('#list .card').forEach(function (c) {
        c.classList.add('tap');
        c.onclick = function () {
          var r = rows.filter(function (x) { return x.id === c.getAttribute('data-id'); })[0];
          studentProfile(r, ro);
        };
      });
    }
    draw();
    $('#q', el).addEventListener('input', draw); $('#cf', el).addEventListener('change', draw); $('#sf', el).addEventListener('change', draw);
    if (!ro) {
      $('#adds', el).onclick = function () { studentForm(null); };
      $('#prom', el).onclick = promoteView;
    }
    if (!ro) { var da = document.createElement('button'); da.className = 'btn danger'; da.style.cssText = 'width:100%;margin-top:14px'; da.textContent = 'Delete ALL students';
      da.onclick = async function () { if (prompt('This deletes ALL students and their records (marks, attendance, fees). Type DELETE to confirm.') !== 'DELETE') return;
        try { must(await db.from('students').delete().not('id', 'is', null)); toast('All students deleted'); pop(); } catch (e) { toast(errText(e), true); } };
      $('#exp', el).insertAdjacentElement('afterend', da); }
    $('#exp', el).onclick = function () {
      downloadCsv('students.csv', [['Student ID', 'Admission No', 'Name', 'Name (Nepali)', 'Class', 'Section', 'Roll', 'House', 'EMIS', 'Guardian', 'Guardian phone', 'Status']]
        .concat(filtered.map(function (r) { return [r.student_code, r.admission_no, r.full_name, r.full_name_ne, r.classes && r.classes.name, r.sections && r.sections.name, r.roll_no, r.house, r.emis_no, r.guardian_name, r.guardian_phone, r.status]; })));
    };
  }

  /* Full student profile page (teachers see it for their own classes; admin can also edit / delete) */
  function studentProfile(r, ro) {
    push({ title: function () { return r.full_name; }, render: async function (el) {
      var so = []; try { so = must(await db.from('student_optionals').select('slot, subjects(name)').eq('student_id', r.id).order('slot')); } catch (e) {}
      var cts = []; try { cts = must(await db.from('class_teachers').select('teachers(full_name)').eq('class_id', r.class_id)); } catch (e) {}
      function row(l, v, tel) { return v ? '<div class="irow"><span>' + l + '</span><b>' + (tel ? '<a href="tel:' + esc(v) + '">' + esc(v) + '</a>' : esc(v)) + '</b></div>' : ''; }
      var cl = (r.classes ? r.classes.name : '–') + (r.sections ? ' ' + r.sections.name : '');
      el.innerHTML = '<div class="hdr"><div class="ph" data-photo="' + esc(r.photo_url) + '">' + avatar() + '</div><div class="hn">' + esc(r.full_name) + '</div><div class="hl">' + esc(r.full_name_ne || '') + '</div><div class="hl">' + esc(cl) + (r.roll_no ? ' · Roll ' + esc(r.roll_no) : '') + '</div></div>' +
        '<div class="card info">' + row('Class teacher', cts.map(function (x) { return x.teachers && x.teachers.full_name; }).filter(Boolean).join(', ')) + row('Student ID', r.student_code) + row('Admission no', r.admission_no) + row('EMIS no', r.emis_no) + row('Gender', r.gender) + row('Date of birth (BS)', r.dob_bs) + row('Date of birth (AD)', r.dob) + row('Blood group', r.blood_group) + row('House', r.house) +
        row('Father', r.father_name) + row('Mother', r.mother_name) + row('Guardian', r.guardian_name) + row('Guardian phone', r.guardian_phone, 1) + row('Emergency phone', r.emergency_phone, 1) + row('Address', r.address) + row('Previous school', r.previous_school) + row('Status', r.status) +
        so.map(function (x) { return row('Optional ' + (x.slot === 1 ? 'I' : 'II'), x.subjects && x.subjects.name); }).join('') + '</div><div id="pa"></div>';
      hydratePhotos(el);
      var acts = ro ? [] : [{ icon: '✏', label: t('edit'), fn: function () { studentForm(r); } }];
      if (AMAR.studentActions) acts = acts.concat(AMAR.studentActions(r, ro));
      var pa = $('#pa', el);
      acts.forEach(function (a) { var b = document.createElement('button'); b.className = 'btn'; b.style.cssText = 'width:100%;margin-top:8px'; b.textContent = a.icon + ' ' + a.label; b.onclick = a.fn; pa.appendChild(b); });
      if (!ro) { var d = document.createElement('button'); d.className = 'btn danger'; d.style.cssText = 'width:100%;margin-top:8px'; d.textContent = 'Delete this student';
        d.onclick = async function () { if (!confirm('Delete ' + r.full_name + ' and all their records? This cannot be undone.')) return; try { must(await db.from('students').delete().eq('id', r.id)); toast('Deleted'); pop(); } catch (e) { toast(errText(e), true); } }; pa.appendChild(d); }
    } });
  }

  function promoteView() {
    push({ title: function () { return t('promote'); }, render: async function (e) {
      var cls = must(await db.from('classes').select('id, name').order('level'));
      var opts = cls.map(function (c) { return { value: c.id, label: c.name }; });
      mountForm(e, {
        intro: '<div class="note">' + esc(t('promote_confirm')) + '</div>',
        fields: [{ name: 'from_class', label: 'from_class', type: 'select', required: true, options: opts },
                 { name: 'to_class', label: 'to_class', type: 'select', required: true, options: opts }],
        submitKey: 'promote',
        onSubmit: async function (v) {
          var n = must(await db.rpc('admin_promote_students', { p_from: v.from_class, p_to: v.to_class }));
          toast(t('promoted_n') + ': ' + n); pop();
        }
      });
    } });
  }

  function studentForm(existing) {
    push({ title: function () { return t(existing ? 'edit_student' : 'add_student'); }, render: async function (e) {
      var cls = must(await db.from('classes').select('id, name').order('level'));
      var secs = must(await db.from('sections').select('id, class_id, name').order('name'));
      var fields = [
        { name: 'photo', label: 'photo', type: 'file' },
        { name: 'student_code', label: 'student_code', required: true }, { name: 'admission_no', label: 'admission_no' },
        { name: 'full_name', label: 'full_name', required: true }, { name: 'full_name_ne', label: 'full_name_ne' },
        { name: 'dob', label: 'dob', type: 'date' },
        { name: 'gender', label: 'gender', type: 'select', options: [{ value: 'male', label: t('male') }, { value: 'female', label: t('female') }, { value: 'other', label: t('other') }] },
        { name: 'blood_group', label: 'blood_group' }, { name: 'address', label: 'address' },
        { name: 'class_id', label: 'class', type: 'select', options: cls.map(function (c) { return { value: c.id, label: c.name }; }) },
        { name: 'section_id', label: 'section', type: 'select', dependsOn: 'class_id', options: function (v) {
          return secs.filter(function (s) { return s.class_id === v.class_id; }).map(function (s) { return { value: s.id, label: s.name }; }); } },
        { name: 'roll_no', label: 'roll_no', type: 'number' }, { name: 'admission_date', label: 'admission_date', type: 'date' },
        { name: 'house', label: 'house' }, { name: 'emis_no', label: 'emis_no' },
        { name: 'previous_school', label: 'previous_school' }, { name: 'guardian_name', label: 'guardian_name' },
        { name: 'guardian_phone', label: 'guardian_phone' }, { name: 'emergency_phone', label: 'emergency_phone' },
        { name: 'status', label: 'status', type: 'select', options: [{ value: 'active', label: t('active') }, { value: 'transferred', label: t('transferred') }, { value: 'archived', label: t('archived') }] }
      ];
      mountForm(e, { fields: fields, values: existing || { status: 'active' }, onSubmit: async function (v) {
        var file = v.photo; delete v.photo;
        if (!v.status) v.status = 'active';
        var id;
        if (existing) { must(await db.from('students').update(v).eq('id', existing.id)); id = existing.id; }
        else { id = must(await db.from('students').insert(v).select('id').single()).id; }
        if (file) {
          try {
            var path = 'students/' + id + '.jpg';
            await uploadPhoto(path, file);
            must(await db.from('students').update({ photo_url: path }).eq('id', id));
          } catch (ex) { toast(t('photo_failed') + ': ' + errText(ex), true); pop(); return; }
        }
        toast(t('saved')); pop();
      } });
    } });
  }

  /* ---------- admin: teachers ---------- */
  async function viewTeachers(el) {
    var rows = must(await db.from('teachers').select('id, user_id, teacher_code, full_name, full_name_ne, phone, address, photo_url').order('full_name')), ctm = {}, cnm = {};
    try { (await lookups()).classes.forEach(function (c) { cnm[c.id] = c.name; }); must(await db.from('class_teachers').select('class_id, teacher_id')).forEach(function (x) { (ctm[x.teacher_id] = ctm[x.teacher_id] || []).push(cnm[x.class_id] || ''); }); } catch (e) {}
    el.innerHTML = '<button class="btn primary" id="addt" style="margin-bottom:12px">＋ ' + esc(t('add_teacher')) + '</button>' +
      (rows.length ? rows.map(function (r) {
        return '<div class="card tap row" data-id="' + r.id + '"><div class="ph sm" data-photo="' + esc(r.photo_url) + '">' + avatar() + '</div><div><h4>' +
          esc(r.full_name) + (r.full_name_ne ? ' · ' + esc(r.full_name_ne) : '') + '</h4><div class="muted">' + esc(r.teacher_code) + (r.phone ? ' · ' + esc(r.phone) : '') + '</div>' + (ctm[r.id] ? ctBadge('Class Teacher · ' + ctm[r.id].join(', ')) : '') + '</div></div>';
      }).join('') : emptyMsg());
    hydratePhotos(el);
    $('#addt', el).onclick = function () { createAccountView('teacher'); };
    el.querySelectorAll('.card.tap').forEach(function (c) {
      c.onclick = function () { teacherDetail(rows.filter(function (r) { return r.id === c.getAttribute('data-id'); })[0]); };
    });
  }

  /* One login per parent mobile number (taken from the students' guardian phone). Parent signs in with that number + the password the admin sets. */
  function parentsFromStudents() {
    push({ title: function () { return 'Parent logins'; }, render: async function (e) {
      e.innerHTML = '<div class="empty">Loading…</div>';
      var studs = [], from = 0, r;
      do { r = must(await db.from('students').select('student_code,full_name,guardian_name,guardian_phone').eq('status', 'active').range(from, from + 999)); studs = studs.concat(r); from += 1000; } while (r.length === 1000);
      var have = {}; must(await db.from('users').select('login_id').eq('role', 'parent')).forEach(function (x) { have[x.login_id.toLowerCase()] = 1; });
      var by = {}, bad = 0, none = 0;
      studs.forEach(function (s) {
        var p = String(s.guardian_phone || '').replace(/\D/g, '');
        if (!p) { none++; return; } if (p.length < 9 || p.length > 10) { bad++; return; }
        var g = by[p] = by[p] || { phone: p, name: String(s.guardian_name || '').replace(/\s+/g, ' ').trim(), first: s.full_name, codes: [], names: {} }; g.codes.push(s.student_code); g.names[String(s.guardian_name || '').toLowerCase().replace(/\s+/g, ' ').trim() || 'unknown'] = 1;
      });
      var shared = 0; Object.keys(by).forEach(function (p) { if (Object.keys(by[p].names).length > 1) { shared++; delete by[p]; } });   // a number used by different families is not safe for a login
      var fresh = Object.keys(by).filter(function (p) { return !have[p]; }).map(function (p) { return by[p]; });
      e.innerHTML = '<div class="note">Each parent signs in with their <b>mobile number</b> and a <b>password you set here</b>. One number = one login, even with several children.</div>' +
        '<div class="card"><b>' + fresh.length + '</b> new parent logins can be made<br><span class="muted sm">' + (Object.keys(by).length - fresh.length) + ' already exist · ' + none + ' students have no phone number · ' + bad + ' have a wrong number (not 9–10 digits) · ' + shared + ' numbers are shared by different families (skipped for safety)</span></div>' +
        (fresh.length ? '<div class="form"><label>Password for all these parents (min 8 characters). Leave empty to make a different one for each parent.</label><input id="ppw"><button class="btn primary" id="pgo">Create ' + fresh.length + ' parent logins</button></div><div id="pout"></div>' : '');
      var go = $('#pgo', e); if (!go) return;
      go.onclick = async function () {
        var pw = $('#ppw', e).value.trim(); if (pw && pw.length < 8) return toast('Password must be at least 8 characters', true);
        if (!confirm('Create ' + fresh.length + ' parent logins?')) return;
        go.disabled = true; go.textContent = 'Working…';
        var rows = fresh.map(function (g) { return { login_id: g.phone, password: pw || ('Amar' + Math.floor(1000 + Math.random() * 9000)), full_name: g.name || ('Parent of ' + g.first), full_name_ne: '', phone: g.phone, address: '', student_codes: g.codes.join(', ') }; });
        var ok = 0, fails = [], done = [];
        try {
          for (var i = 0; i < rows.length; i += 40) {
            var grp = rows.slice(i, i + 40), res = must(await db.rpc('admin_bulk_create_accounts', { p_role: 'parent', p_rows: grp }));
            res.forEach(function (x) { if (x.ok) { ok++; done.push(grp[x.row - 1]); } else fails.push(grp[x.row - 1].login_id + ': ' + x.error); });
          }
        } catch (ex) { fails.push(errText(ex)); }
        $('#pout', e).innerHTML = '<div class="note ok">✓ ' + ok + ' parent logins created' + (fails.length ? ' · ' + fails.length + ' failed' : '') + '</div>' + fails.slice(0, 20).map(function (f) { return '<div class="card err">' + esc(f) + '</div>'; }).join('') +
          '<button class="btn primary" id="pdl">Download list (mobile number + password)</button>';
        $('#pdl', e).onclick = function () { downloadCsv('parent-logins.csv', [['Mobile number (login)', 'Parent', 'Password', 'Student IDs']].concat(done.map(function (d) { return [d.login_id, d.full_name, d.password, d.student_codes]; }))); };
        go.remove();
      };
    } });
  }

  function createAccountView(role) {
    var nice = { teacher: 'Teacher', parent: 'Parent', admin: 'Admin' }[role];
    var help = { teacher: 'This teacher signs in with the Login ID and Password below.', parent: 'The parent signs in with the Login ID and Password below. Type the child’s Student ID so the parent can see the child.', admin: 'An Admin can manage everything. Give this only to trusted people.' }[role];
    push({ title: function () { return 'New ' + nice + ' login'; }, render: function (e) {
      var fields = [{ name: 'full_name', label: 'full_name', required: true }, { name: 'login_id', label: role === 'parent' ? 'parent_phone' : 'login_id', required: true }, { name: 'password', label: 'new_password', required: true }, { name: 'phone', label: 'phone' }];
      if (role === 'parent') fields.push({ name: 'student_codes', label: 'student_codes' });
      e.innerHTML = '<div class="note"><b>' + nice + '</b> – ' + help + ' Password: at least 8 characters.</div><div id="cf"></div>';
      mountForm($('#cf', e), { fields: fields, onSubmit: async function (v) {
        if (role === 'parent') {
          var r = must(await db.rpc('admin_bulk_create_accounts', { p_role: 'parent', p_rows: [{ login_id: v.login_id, password: v.password, full_name: v.full_name, full_name_ne: '', phone: v.phone || '', address: '', student_codes: v.student_codes || '' }] }));
          if (r && r[0] && !r[0].ok) throw new Error(r[0].error);
        } else {
          must(await db.rpc('admin_create_account', { p_role: role, p_login_id: v.login_id, p_password: v.password, p_full_name: v.full_name, p_full_name_ne: null, p_phone: v.phone || null, p_address: null }));
        }
        toast(t('account_created')); pop();
      } });
    } });
  }

  function teacherDetail(tr) {
    push({ title: function () { return tr.full_name; }, render: async function (el) {
      async function draw() {
        var rows = must(await db.from('teacher_assignments').select('id, classes(name), sections(name), subjects(name)').eq('teacher_id', tr.id)), myct = [];
        try { var cn0 = {}; (await lookups()).classes.forEach(function (c) { cn0[c.id] = c.name; }); myct = must(await db.from('class_teachers').select('class_id').eq('teacher_id', tr.id)).map(function (x) { return cn0[x.class_id]; }); } catch (e) {}
        el.innerHTML = '<div class="card row"><div class="ph sm" data-photo="' + esc(tr.photo_url) + '">' + avatar() + '</div><div style="flex:1"><h4>' + esc(tr.full_name) +
          '</h4><div class="muted">ID: ' + esc(tr.teacher_code) + '</div>' + (myct.length ? ctBadge('Class Teacher · ' + myct.join(', ')) : '') + (tr.phone ? '<div class="muted"><a href="tel:' + esc(tr.phone) + '">' + esc(tr.phone) + '</a></div>' : '') + (tr.address ? '<div class="muted">' + esc(tr.address) + '</div>' : '') + '</div></div>' +
          '<label class="btn small" style="display:inline-block;margin-bottom:12px">' + esc(t('change_photo')) + '<input id="tph" type="file" accept="image/*" hidden></label>' +
          '<h3>' + esc(t('assignments')) + '</h3>' + assignmentsHtml(rows, true) +
          '<button class="btn primary" id="adda" style="margin-top:8px">＋ ' + esc(t('add_assignment')) + '</button><button class="btn danger" id="delt" style="margin-top:8px;width:100%">Delete this teacher</button>';
        hydratePhotos(el);
        $('#tph', el).addEventListener('change', async function (ev) {
          var f = ev.target.files[0]; if (!f) return;
          try {
            var path = 'teachers/' + tr.id + '.jpg';
            await uploadPhoto(path, f);
            must(await db.from('teachers').update({ photo_url: path }).eq('id', tr.id));
            tr.photo_url = path; toast(t('saved')); draw();
          } catch (ex) { toast(errText(ex), true); }
        });
        el.querySelectorAll('[data-del]').forEach(function (b) {
          b.onclick = async function () { try { must(await db.from('teacher_assignments').delete().eq('id', b.getAttribute('data-del'))); draw(); } catch (e) { toast(errText(e), true); } };
        });
        $('#delt', el).onclick = async function () { if (!confirm('Delete teacher ' + tr.full_name + ' and their login? This cannot be undone.')) return;
          try { if (tr.user_id) must(await db.rpc('admin_delete_account', { p_user: tr.user_id })); else must(await db.from('teachers').delete().eq('id', tr.id)); toast('Deleted'); pop(); } catch (e) { toast(errText(e), true); } };
        $('#adda', el).onclick = function () {
          push({ title: function () { return t('add_assignment'); }, render: async function (e) {
            var cls = must(await db.from('classes').select('id, name').order('level'));
            var secs = must(await db.from('sections').select('id, class_id, name').order('name'));
            var subs = must(await db.from('subjects').select('id, name').order('name'));
            mountForm(e, { fields: [
              { name: 'class_id', label: 'class', type: 'select', required: true, options: cls.map(function (c) { return { value: c.id, label: c.name }; }) },
              { name: 'section_id', label: 'section', type: 'select', dependsOn: 'class_id', options: function (v) {
                return secs.filter(function (s) { return s.class_id === v.class_id; }).map(function (s) { return { value: s.id, label: s.name }; }); } },
              { name: 'subject_id', label: 'subject', type: 'select', options: subs.map(function (s) { return { value: s.id, label: s.name }; }) }],
              onSubmit: async function (v) {
                must(await db.from('teacher_assignments').insert({ teacher_id: tr.id, class_id: v.class_id, section_id: v.section_id, subject_id: v.subject_id }));
                toast(t('saved')); pop(); draw();
              } });
          } });
        };
      }
      await draw();
    } });
  }

  /* ---------- admin: parents ---------- */
  async function viewParents(el) {
    var rows = must(await db.from('parents').select('id, parent_code, full_name, phone').order('full_name'));
    el.innerHTML = '<button class="btn primary" id="addp" style="margin-bottom:12px">＋ ' + esc(t('add_parent')) + '</button>' +
      (rows.length ? rows.map(function (r) {
        return '<div class="card tap" data-id="' + r.id + '"><h4>' + esc(r.full_name) + '</h4><div class="muted">' + esc(r.parent_code) + (r.phone ? ' · ' + esc(r.phone) : '') + '</div></div>';
      }).join('') : emptyMsg());
    $('#addp', el).onclick = function () { createAccountView('parent'); };
    el.querySelectorAll('.card.tap').forEach(function (c) {
      c.onclick = function () { parentDetail(rows.filter(function (r) { return r.id === c.getAttribute('data-id'); })[0]); };
    });
  }

  function parentDetail(pr) {
    push({ title: function () { return pr.full_name; }, render: async function (el) {
      async function draw() {
        var links = must(await db.from('parent_student_links').select('student_id, students(full_name, student_code)').eq('parent_id', pr.id));
        el.innerHTML = '<div class="card"><h4>' + esc(pr.full_name) + '</h4><div class="muted">' + esc(pr.parent_code) + '</div></div>' +
          '<h3>' + esc(t('linked_students')) + '</h3>' +
          (links.length ? links.map(function (l) {
            return '<div class="card row between"><div><h4>' + esc(l.students ? l.students.full_name : '') + '</h4><div class="muted">' + esc(l.students ? l.students.student_code : '') + '</div></div>' +
              '<button class="btn small danger" data-un="' + l.student_id + '">' + esc(t('unlink')) + '</button></div>';
          }).join('') : emptyMsg()) +
          '<button class="btn primary" id="lnk" style="margin-top:8px">＋ ' + esc(t('link_student')) + '</button>';
        el.querySelectorAll('[data-un]').forEach(function (b) {
          b.onclick = async function () { try { must(await db.from('parent_student_links').delete().eq('parent_id', pr.id).eq('student_id', b.getAttribute('data-un'))); draw(); } catch (e) { toast(errText(e), true); } };
        });
        $('#lnk', el).onclick = function () {
          push({ title: function () { return t('link_student'); }, render: async function (e) {
            var sts = must(await db.from('students').select('id, full_name, student_code').eq('status', 'active').order('full_name'));
            mountForm(e, { fields: [{ name: 'student_id', label: 'student', type: 'select', required: true,
              options: sts.map(function (s) { return { value: s.id, label: s.full_name + ' (' + s.student_code + ')' }; }) }],
              onSubmit: async function (v) {
                must(await db.from('parent_student_links').insert({ parent_id: pr.id, student_id: v.student_id }));
                toast(t('saved')); pop(); draw();
              } });
          } });
        };
      }
      await draw();
    } });
  }

  /* ---------- admin: user accounts ---------- */
  async function viewAccounts(el) {
    var tab = state.accTab || 'teacher', NAMES = { teacher: 'Teachers', parent: 'Parents', admin: 'Admins' }, ONE = { teacher: 'Teacher', parent: 'Parent', admin: 'Admin' };
    var all = must(await db.from('users').select('id, role, login_id, full_name, is_active').order('full_name'));
    var rows = all.filter(function (r) { return r.role === tab; });
    el.innerHTML = '<div class="seg" id="atabs" style="display:flex">' + ['teacher', 'parent', 'admin'].map(function (r) {
      return '<button style="flex:1" data-r="' + r + '" class="' + (r === tab ? 'on' : '') + '">' + NAMES[r] + ' (' + all.filter(function (x) { return x.role === r; }).length + ')</button>'; }).join('') + '</div>' +
      '<div class="note">Everyone signs in with a <b>Login ID</b> and a <b>Password</b>. Tap the blue button to make a new ' + ONE[tab].toLowerCase() + ' login.</div>' +
      (tab === 'parent' ? '<button class="btn primary" id="apf" style="margin-bottom:10px">Make parent logins from students’ phone numbers</button>' : '') +
      '<button class="btn' + (tab === 'parent' ? '' : ' primary') + '" id="adma" style="margin-bottom:12px">＋ Add one ' + ONE[tab] + ' login</button>' +
      (tab !== 'admin' && rows.length ? '<button class="btn danger" id="dall" style="margin:0 0 12px;width:100%">Delete ALL ' + NAMES[tab].toLowerCase() + ' (' + rows.length + ')</button>' : '') +
      (rows.length ? rows.map(function (r) {
        var me = r.id === state.profile.id;
        return '<div class="card"><div class="row between"><div><h4>' + esc(r.full_name) + '</h4><div class="muted sm">Login ID: <b>' + esc(r.login_id) + '</b></div></div>' +
          '<span class="chip ' + (r.is_active ? 'ok' : 'bad') + '">' + esc(t(r.is_active ? 'active' : 'inactive')) + '</span></div>' +
          '<div class="row" style="margin-top:10px"><button class="btn small" data-rp="' + r.id + '">New password</button>' +
          (me ? '' : '<button class="btn small ' + (r.is_active ? 'danger' : '') + '" data-act="' + r.id + '" data-to="' + (r.is_active ? 0 : 1) + '">' + esc(t(r.is_active ? 'deactivate' : 'activate')) + '</button>') + (me ? '' : '<button class="btn small danger" data-dacc="' + r.id + '">Delete</button>') + '</div></div>';
      }).join('') : '<div class="empty">No ' + NAMES[tab].toLowerCase() + ' yet.</div>');
    el.querySelectorAll('#atabs button').forEach(function (b) { b.onclick = function () { state.accTab = b.getAttribute('data-r'); viewAccounts(el); }; });
    $('#adma', el).onclick = function () { createAccountView(tab); };
    if ($('#dall', el)) $('#dall', el).onclick = async function () { if (prompt('This deletes ALL ' + NAMES[tab].toLowerCase() + ' and their logins. Type DELETE to confirm.') !== 'DELETE') return; try { var n = must(await db.rpc('admin_delete_all_accounts', { p_role: tab })); toast('Deleted ' + n + ' logins'); viewAccounts(el); } catch (e) { toast(errText(e), true); } };
    if ($('#apf', el)) $('#apf', el).onclick = parentsFromStudents;
    el.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = async function () {
        try { must(await db.rpc('admin_set_active', { p_user: b.getAttribute('data-act'), p_active: b.getAttribute('data-to') === '1' })); toast(t('saved')); viewAccounts(el); }
        catch (e) { toast(errText(e), true); }
      };
    });
    el.querySelectorAll('[data-dacc]').forEach(function (b) { b.onclick = async function () { if (!confirm('Delete this login permanently?')) return; try { must(await db.rpc('admin_delete_account', { p_user: b.getAttribute('data-dacc') })); toast('Deleted'); viewAccounts(el); } catch (e) { toast(errText(e), true); } }; });
    el.querySelectorAll('[data-rp]').forEach(function (b) {
      b.onclick = function () {
        var uid = b.getAttribute('data-rp');
        push({ title: function () { return 'New password'; }, render: function (e) {
          mountForm(e, { fields: [{ name: 'password', label: 'new_password', required: true }], onSubmit: async function (v) {
            must(await db.rpc('admin_reset_password', { p_user: uid, p_password: v.password }));
            toast(t('password_reset_done')); pop();
          } });
        } });
      };
    });
  }

  /* ---------- shared helpers for all modules ---------- */
  var lk = null;
  async function lookups(force) {
    if (lk && !force) return lk;
    var r = await Promise.all([
      db.from('classes').select('id,name,name_ne,level').order('level'),
      db.from('sections').select('id,class_id,name').order('name'),
      db.from('subjects').select('id,name,name_ne').order('name')]);
    lk = { classes: must(r[0]), sections: must(r[1]), subjects: must(r[2]) };
    lk.cls = {}; lk.sec = {}; lk.sub = {};
    lk.classes.forEach(function (c) { lk.cls[c.id] = c; });
    lk.sections.forEach(function (c) { lk.sec[c.id] = c; });
    lk.subjects.forEach(function (c) { lk.sub[c.id] = c; });
    if (state.profile && state.profile.role === 'teacher') {   // teachers only see the classes they are assigned to
      var asg = must(await db.from('teacher_assignments').select('class_id')), okc = {}; asg.forEach(function (a) { okc[a.class_id] = 1; });
      lk.classes = lk.classes.filter(function (c) { return okc[c.id]; }); lk.sections = lk.sections.filter(function (c) { return okc[c.class_id]; });
    }
    return lk;
  }
  function nm(row) { return row ? ((state.lang === 'ne' && row.name_ne) ? row.name_ne : row.name) : ''; }
  function today() { return new Date(Date.now() + 345 * 60000).toISOString().slice(0, 10); }
  function addDays(ad, n) { var d = new Date(ad + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function fmtMoney(n) { n = Number(n || 0); return 'Rs ' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 }); }

  /* Bikram Sambat (BS) calendar, built in (works offline, 2000-2090 BS = 1943-2033 AD). */
  var BSD = {2000:'303231323130303029302931',2001:'313132313131302930293030',2002:'313132323130302930293030',2003:'313231323130303029293031',2004:'303231323130303029302931',2005:'313132313131302930293030',2006:'313132323130302930293030',2007:'313231323130303029293031',2008:'313131323131293030292931',2009:'313132313131302930293030',2010:'313132323130302930293030',2011:'313231323130303029293031',2012:'313131323131293030293030',2013:'313132313131302930293030',2014:'313132323130302930293030',2015:'313231323130303029293031',2016:'313131323131293030293030',2017:'313132313131302930293030',2018:'313231323130302930293030',2019:'313231323130303029302931',2020:'313131323131302930293030',2021:'313132313131302930293030',2022:'313231323130303029293030',2023:'313231323130303029302931',2024:'313131323131302930293030',2025:'313132313131302930293030',2026:'313231323130303029293031',2027:'303231323130303029302931',2028:'313132313131302930293030',2029:'313132313230302930293030',2030:'313231323130303029293031',2031:'303231323130303029302931',2032:'313132313131302930293030',2033:'313132323130302930293030',2034:'313231323130303029293031',2035:'303231323131293030292931',2036:'313132313131302930293030',2037:'313132323130302930293030',2038:'313231323130303029293031',2039:'313131323131293030293030',2040:'313132313131302930293030',2041:'313132323130302930293030',2042:'313231323130303029293031',2043:'313131323131293030293030',2044:'313132313131302930293030',2045:'313231323130302930293030',2046:'313231323130303029293031',2047:'313131323131302930293030',2048:'313132313131302930293030',2049:'313231323130303029293030',2050:'313231323130303029302931',2051:'313131323131302930293030',2052:'313132313131302930293030',2053:'313231323130303029293030',2054:'313231323130303029302931',2055:'313132313131302930293030',2056:'313132313230302930293030',2057:'313231323130303029293031',2058:'303231323130303029302931',2059:'313132313131302930293030',2060:'313132323130302930293030',2061:'313231323130303029293031',2062:'313131323131293029302931',2063:'313132313131302930293030',2064:'313132323130302930293030',2065:'313231323130303029293031',2066:'313131323131293030292931',2067:'313132313131302930293030',2068:'313132323130302930293030',2069:'313231323130303029293031',2070:'313131323131293030293030',2071:'313132313131302930293030',2072:'313231323130302930293030',2073:'313231323130303029293031',2074:'313131323131302930293030',2075:'313132313131302930293030',2076:'313231323130303029293030',2077:'313231323130303029302931',2078:'313131323131302930293030',2079:'313132313131302930293030',2080:'313231323130303029293030',2081:'313231323130303029302931',2082:'313131323131302930293030',2083:'313132313131303029303030',2084:'313132313130303029303030',2085:'313231323031303029303030',2086:'303231323130303029303030',2087:'313132313131302930303030',2088:'303132323031303029303030',2089:'303231323130303029303030',2090:'303231323130303029303030'};
  var BSM = ['Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
  var BSN = ['बैशाख', 'जेठ', 'असार', 'श्रावण', 'भदौ', 'असोज', 'कार्तिक', 'मंसिर', 'पौष', 'माघ', 'फागुन', 'चैत'];
  var BS0 = Date.UTC(1943, 3, 14) / 86400000, bsReady = true;
  function bsMlen(y, m) { var s = BSD[y]; return s ? +s.substr((m - 1) * 2, 2) : 0; }
  function bsYlen(y) { var n = 0; for (var m = 1; m <= 12; m++) n += bsMlen(y, m); return n; }
  function dayNo(ad) { var p = String(ad).slice(0, 10).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function pad2(x) { return String(x).padStart(2, '0'); }
  function loadBs() {}
  function ensureBs() { return Promise.resolve(true); }
  function bsParts(ad) {
    var n = dayNo(ad) - BS0; if (!(n >= 0)) return null;
    for (var y = 2000; y <= 2090; y++) { var yl = bsYlen(y); if (n < yl) { for (var m = 1; m <= 12; m++) { var ml = bsMlen(y, m); if (n < ml) return { y: y, m: m, d: n + 1 }; n -= ml; } } n -= yl; }
    return null;
  }
  function adOf(y, m, d) {
    var n = 0; for (var yy = 2000; yy < y; yy++) n += bsYlen(yy); for (var mm = 1; mm < m; mm++) n += bsMlen(y, mm);
    return new Date((BS0 + n + (d - 1)) * 86400000).toISOString().slice(0, 10);
  }
  function bsMonthInfo(y, m) { var f = adOf(y, m, 1), len = bsMlen(y, m); return { from: f, len: len, wd: new Date(f + 'T00:00:00Z').getUTCDay(), to: addDays(f, len - 1) }; }
  function bs(ad) { if (!ad) return ''; var p = bsParts(ad); return p ? p.y + '-' + pad2(p.m) + '-' + pad2(p.d) : ''; }
  function bsLong(ad) { var p = bsParts(ad); return p ? p.d + ' ' + BSM[p.m - 1] + ' ' + p.y : ''; }
  function bsLongNe(ad) { var p = bsParts(ad); if (!p) return ''; var nd = function (x) { return String(x).replace(/\d/g, function (c) { return '०१२३४५६७८९'[c]; }); }; return nd(p.d) + ' ' + BSN[p.m - 1] + ' ' + nd(p.y); }
  function fmtDate(ad) { if (!ad) return ''; var l = bsLong(ad); return l || String(ad).slice(0, 10); }

  /* Every date box in the app also shows the Nepali (BS) date, and has a "BS" button to pick a date in BS. */
  function openBsPicker(inp) {
    var cur = bsParts(inp.value || today()) || { y: 2083, m: 1, d: 1 }, m0 = document.createElement('div'); m0.className = 'modal bsmodal';
    var yrs = ''; for (var y = 2060; y <= 2090; y++) yrs += '<option' + (y === cur.y ? ' selected' : '') + '>' + y + '</option>';
    m0.innerHTML = '<div class="msheet"><h3>Pick date (BS)</h3><div class="bspick"><select id="by">' + yrs + '</select><select id="bm">' + BSM.map(function (n, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === cur.m ? ' selected' : '') + '>' + n + ' · ' + BSN[i] + '</option>'; }).join('') + '</select><select id="bd"></select></div><div class="muted sm" id="bpv" style="margin:10px 2px"></div><div class="row"><button type="button" class="btn" id="bc">Cancel</button><button type="button" class="btn primary" id="bo" style="flex:1">Set date</button></div></div>';
    document.body.appendChild(m0);
    function days() { var y = +$('#by', m0).value, m = +$('#bm', m0).value, n = bsMlen(y, m), keep = +($('#bd', m0).value || cur.d), h = ''; for (var d = 1; d <= n; d++) h += '<option' + (d === Math.min(keep, n) ? ' selected' : '') + '>' + d + '</option>'; $('#bd', m0).innerHTML = h; prev(); }
    function prev() { var ad = adOf(+$('#by', m0).value, +$('#bm', m0).value, +$('#bd', m0).value); $('#bpv', m0).textContent = bsLongNe(ad); }
    $('#by', m0).onchange = days; $('#bm', m0).onchange = days; $('#bd', m0).onchange = prev; days();
    $('#bc', m0).onclick = function () { m0.remove(); };
    $('#bo', m0).onclick = function () { inp.value = adOf(+$('#by', m0).value, +$('#bm', m0).value, +$('#bd', m0).value); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); m0.remove(); };
  }
  function enhancePw() {
    document.querySelectorAll('input[type=password]:not([data-eye])').forEach(function (inp) {
      inp.setAttribute('data-eye', '1');
      var w = document.createElement('span'); w.className = 'pwrap'; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      var on = '<svg viewBox="0 0 24 24"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
        off = '<svg viewBox="0 0 24 24"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19C5 19 1 12 1 12a18 18 0 0 1 5.1-5.9M9.9 4.2A10.6 10.6 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M1 1l22 22"/></svg>';
      var b = document.createElement('button'); b.type = 'button'; b.className = 'eye'; b.setAttribute('aria-label', 'Show password'); b.innerHTML = on;
      b.onclick = function () { var show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = show ? off : on; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); inp.focus(); };
      w.appendChild(b);
    });
  }
  function enhanceDates() {
    document.querySelectorAll('input[type="date"]:not([data-bs])').forEach(function (inp) {
      inp.setAttribute('data-bs', '1');
      var row = document.createElement('button'); row.type = 'button'; row.className = 'bsrow bsfield'; row.innerHTML = '<span class="bsl"></span><span class="bsb">📅</span>';
      inp.classList.add('bs-hid'); inp.tabIndex = -1; inp.insertAdjacentElement('afterend', row);
      function upd() { var v = bsLong(inp.value); row.firstChild.innerHTML = v ? '<b>' + esc(v) + '</b> <span>' + esc(bsLongNe(inp.value)) + '</span>' : '<span class="muted">Select date (BS)</span>'; }
      inp.addEventListener('input', upd); inp.addEventListener('change', upd); upd();
      inp._upd = upd; inp._lv = inp.value;
      row.onclick = function () { if (!inp.disabled) openBsPicker(inp); };
    });
  }
  setInterval(function () { document.querySelectorAll('input.bs-hid').forEach(function (i) { if (i._upd && i.value !== i._lv) { i._lv = i.value; i._upd(); } }); }, 500);
  var enhT = 0; new MutationObserver(function () { if (!enhT) enhT = setTimeout(function () { enhT = 0; enhanceDates(); enhancePw(); }, 30); }).observe(document.documentElement, { childList: true, subtree: true });

  /* Excel (SheetJS) loaded only when needed. CSV works without it. */
  var xlsxP = null;
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxP) return xlsxP;
    xlsxP = loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js')
      .catch(function () { return loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'); })
      .then(function () { return window.XLSX; })
      .catch(function () { xlsxP = null; throw new Error(t('xlsx_load_failed')); });
    return xlsxP;
  }

  /* Bottom action sheet */
  function closeSheet() { var d = document.getElementById('sheet'); if (d) d.remove(); }
  function sheet(title, acts) {
    closeSheet();
    var d = document.createElement('div'); d.className = 'sheet-bg'; d.id = 'sheet';
    d.innerHTML = '<div class="sheet"><div class="grab"></div><h3>' + esc(title) + '</h3>' +
      acts.map(function (a, i) { return '<button class="sbtn" data-i="' + i + '"><span>' + a.icon + '</span>' + esc(a.label) + '</button>'; }).join('') +
      '<button class="sbtn cancel">' + esc(t('cancel')) + '</button></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.classList.contains('cancel')) return closeSheet();
      var b = e.target.closest('.sbtn');
      if (b && b.getAttribute('data-i') !== null) { var a = acts[+b.getAttribute('data-i')]; closeSheet(); a.fn(); }
    });
  }

  /* Print / Save-as-PDF view (uses the phone's own print dialog -> "Save as PDF") */
  function printable(title, html) {
    push({ title: function () { return title; }, render: function (el) {
      el.innerHTML = '<div class="noprint" style="margin-bottom:12px"><button class="btn primary" id="pbtn">' + esc(t('print_save_pdf')) + '</button>' +
        '<p class="muted sm">' + esc(t('print_hint')) + '</p></div><div class="printable">' + html + '</div>';
      $('#pbtn', el).onclick = function () { window.print(); };
      hydratePhotos(el);
    } });
  }

  /* Schools row (name, address, phone, principal) for report cards and receipts */
  var schoolCache = null;
  async function school() {
    if (schoolCache) return schoolCache;
    schoolCache = must(await db.from('schools').select('*').limit(1).maybeSingle()) || {};
    return schoolCache;
  }

  var AMAR = window.AMAR = {
    db: db, state: state, t: t, sub: sub, esc: esc, $: $, toast: toast, must: must, errText: errText, push: push, pop: pop,
    mountForm: mountForm, emptyMsg: emptyMsg, placeholder: placeholder, logo: logo, photoSrc: photoSrc, hydratePhotos: hydratePhotos,
    uploadPhoto: uploadPhoto, downloadCsv: downloadCsv, count: count, roleLabel: roleLabel, signOut: signOut,
    currentChild: currentChild, ctClasses: ctClasses, classTeachersOf: classTeachersOf, ctBadge: ctBadge, lookups: lookups, nm: nm, today: today, addDays: addDays, fmtMoney: fmtMoney, fmtDate: fmtDate, bs: bs, bsLong: bsLong, bsLongNe: bsLongNe, adOf: adOf, BSN: BSN, bsMlen: bsMlen, ensureBs: ensureBs, bsParts: bsParts, bsMonthInfo: bsMonthInfo, BSM: BSM,
    loadXlsx: loadXlsx, sheet: sheet, printable: printable, school: school, irow: irow, V: V,
    rerender: function () { renderChrome(); renderContent(); },
    dropSchool: function () { schoolCache = null; },
    views: {}, SCHOOL: SCHOOL
  };

  /* ---------- start ---------- */
  /* The layout rules for the home page / calendar live here too, so a stale styles.css can never break them. */
  (function () { var st = document.createElement('style'); st.id = 'amar-v17'; st.textContent = "/* =====================================================================\n   v17 \u2014 simple home (Hello \u00b7 \u0928\u092e\u0938\u094d\u0924\u0947), centre button, class-teacher badge, holiday calendar\n   ===================================================================== */\n.hero2 { position:relative; overflow:hidden; border-radius:28px; padding:20px 18px 16px; margin:2px 0 14px; color:#fff;\n  background:linear-gradient(140deg,#2184d8 0%,#0f4f8f 70%,#0b3d73 100%); box-shadow:0 16px 34px rgba(14,74,133,.32); }\n.hero2::before { content:\"\"; position:absolute; right:-60px; top:-70px; width:210px; height:210px; border-radius:50%; background:rgba(255,255,255,.12); }\n.hero2::after { content:\"\"; position:absolute; left:-50px; bottom:-80px; width:170px; height:170px; border-radius:50%; background:rgba(255,255,255,.08); }\n.hero2 > * { position:relative; z-index:1; }\n.h2-top { display:flex; align-items:center; justify-content:space-between; gap:12px; }\n.h2-txt { min-width:0; }\n.hello { font-size:15px; font-weight:600; opacity:.92; } .hello em { font-style:normal; font-weight:700; opacity:.9; }\n.hero2 h1 { margin:2px 0 8px; font-size:30px; font-weight:800; letter-spacing:-.5px; color:#fff !important; line-height:1.1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }\n.h2-meta { display:flex; flex-wrap:wrap; gap:6px; }\n.rolechip { background:rgba(255,255,255,.2); border:1px solid rgba(255,255,255,.35); padding:4px 11px; border-radius:999px; font-size:12px; font-weight:700; }\n.ctb { display:inline-flex; align-items:center; gap:4px; background:linear-gradient(180deg,#ffd666,#f5a623); color:#5a3600 !important; padding:4px 11px; border-radius:999px; font-size:12px; font-weight:800; letter-spacing:.2px; box-shadow:0 2px 6px rgba(245,166,35,.4); }\n.h2-date { display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 10px; margin-top:16px; padding-top:12px; border-top:1px solid rgba(255,255,255,.22); }\n.h2-date b { font-size:17px; font-weight:800; } .h2-date span { font-size:13px; font-weight:600; opacity:.92; } .h2-date em { font-style:normal; width:100%; font-size:12px; opacity:.8; }\n.h2-hol { margin-top:10px; background:rgba(255,255,255,.18); border-radius:12px; padding:7px 11px; font-size:12.5px; font-weight:700; }\n.hero2 .hstats { margin-top:14px !important; }\n.hero2 .chd { display:flex; align-items:center; gap:12px; margin-top:14px; background:rgba(255,255,255,.15); border-radius:18px; padding:10px 12px; }\n.hero2 .chd .ph { width:48px !important; height:48px !important; flex:none; margin:0 !important; grid-row:auto; border-width:2px !important; }\n.hero2 .chd b { display:block; font-size:16px; } .hero2 .chd span { display:block; font-size:12px; opacity:.9; }\n.hero2 select { width:100%; margin-top:10px; background:rgba(255,255,255,.22) !important; color:#fff !important; border:0 !important; min-height:44px; }\n.hero2 select option { color:#111; }\n\n/* uniform menu: every button the same size */\n.grid { display:grid !important; grid-template-columns:repeat(3,minmax(0,1fr)) !important; gap:12px !important; margin-top:10px !important; }\n.grid .tile { min-height:128px !important; height:128px; padding:16px 6px 10px !important; gap:10px !important; border-radius:22px !important; background:#fff !important; border:1px solid #e3ebf5 !important; box-shadow:0 1px 2px rgba(19,41,75,.05),0 8px 20px rgba(19,41,75,.07) !important; justify-content:flex-start; align-items:center; transform:none; }\n.grid .tile:active { transform:scale(.96) !important; box-shadow:0 1px 3px rgba(19,41,75,.1) !important; }\n.grid .tile .ico { width:58px !important; height:58px !important; border-radius:19px !important; flex:none; box-shadow:0 6px 14px rgba(19,41,75,.18),inset 0 1px 0 rgba(255,255,255,.45) !important; }\n.grid .tile .ico svg { width:29px !important; height:29px !important; }\n.grid .tile b { font-size:13px !important; line-height:1.22; font-weight:700 !important; color:#13294b !important; text-align:center; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }\n.grid .tile small { display:none !important; }\n@media (min-width:480px) { .grid { grid-template-columns:repeat(4,minmax(0,1fr)) !important; } .grid .tile { height:132px; } }\n.sec { display:flex; align-items:center; gap:8px; }\n.sec::before { content:\"\"; width:4px; height:13px; border-radius:2px; background:#1766b0; display:block; }\n.chd .ph, .hero2 .ph { overflow:hidden; border-radius:50%; background:#fff; display:grid; place-items:center; }\n.ctcard { border-left:4px solid #f5a623 !important; }\n.ctcard .ctb { margin:2px 0 4px; } .card .ctb, .irow .ctb { background:linear-gradient(180deg,#ffe8a3,#ffd166); }\n\n.tn { font-style:normal; font-size:11px; font-weight:700; color:#1c6fa8; }\n.rl i { white-space:normal; }\n\n/* profile-style home for students and teachers */\n.ph .av svg.pic { width:100%; height:100%; stroke:none; fill:none; }\n.ph { overflow:hidden; }\n.prof-hdr { padding:20px 16px 18px !important; border-radius:28px !important; background:linear-gradient(160deg,#2f8fd0 0%,#1f5f94 55%,#2c4a6b 100%) !important; }\n.prof-hdr .ph-hello { font-size:13px; font-weight:700; opacity:.85; letter-spacing:.3px; margin-bottom:12px; }\n.prof-hdr .ph.xl { width:124px; height:124px; border:4px solid rgba(255,255,255,.9); margin:0 auto 12px; box-shadow:0 10px 24px rgba(0,0,0,.28); background-size:cover; }\n.prof-hdr .hn { font-size:24px; letter-spacing:.4px; margin:2px 0 10px; }\n.prof-hdr .hl { font-size:14.5px; font-weight:500; margin:6px 0; }\n.prof-hdr .hb { margin:8px 0 2px; }\n.prof-hdr .ph-date { display:flex; justify-content:center; align-items:center; gap:8px; margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,.22); font-size:14px; }\n.prof-hdr .ph-date span { background:rgba(255,255,255,.18); padding:2px 10px; border-radius:999px; font-size:12px; font-weight:700; }\n.prof-hdr .h2-hol { margin-top:8px; font-size:12px; background:rgba(255,255,255,.14); border-radius:10px; padding:5px 10px; }\n.info.prof { background:#fff; border-radius:24px; padding:18px 18px 8px !important; margin:14px 0 !important; box-shadow:0 8px 24px -8px rgba(19,41,75,.15); border:1px solid #e4ecf6; }\n.info.prof h3 { font-size:18px; color:#1b4f7a; margin:0 0 6px; padding-bottom:8px; position:relative; }\n.info.prof h3::after { content:\"\"; position:absolute; left:0; bottom:0; width:44px; height:3px; border-radius:2px; background:#2f8fd0; }\n.info.prof .irow { display:flex; justify-content:space-between; gap:14px; align-items:flex-start; padding:13px 0; border-bottom:1px solid #e9eff6; }\n.info.prof .irow:last-child { border-bottom:0; }\n.info.prof .irow > span { font-weight:700; color:#1b3a5c; flex:0 0 38%; font-size:14px; }\n.info.prof .irow > b { font-weight:500; text-align:left; flex:1; color:#243b53; font-size:14.5px; word-break:break-word; }\n.info.prof .blood { background:#dc3545; color:#fff; padding:3px 10px; border-radius:6px; font-weight:700; }\n.info.prof .emis { background:#ffc107; color:#222; padding:3px 10px; border-radius:6px; font-weight:700; }\n\n.prof-hdr { display:block !important; text-align:center !important; }\n.prof-hdr > * { display:block; } .prof-hdr .ph-date { display:flex !important; }\n.prof-hdr .ph.xl { display:grid !important; margin:0 auto 12px !important; }\n.prof-hdr .hb { display:flex; justify-content:center; } .prof-hdr .hb .ctb { font-size:13px; padding:6px 14px; border-radius:999px; width:auto; height:auto; line-height:1.2; }\n.prof-hdr .hl { text-align:center !important; }\n.info.prof .irow { text-align:left !important; flex-direction:row !important; align-items:flex-start !important; }\n.info.prof .irow > span { text-align:left !important; } .info.prof .irow > b { text-align:left !important; display:block; }\n.info.prof .irow > b .chip { display:inline-block; margin:0 6px 6px 0; }\n\n.prof-hdr { padding:26px 16px 22px !important; }\n.info.prof .irow > b .chip { text-align:left !important; padding:6px 12px; font-size:13px; border-radius:999px; background:#e8f2fc; color:#1b4f7a; font-weight:600; }\n.info.prof .irow > span { flex:0 0 30%; }\n\n/* simple polished buttons, a little bigger */\n.grid { gap:14px !important; }\n.grid .tile { min-height:138px !important; height:138px; background:#fff !important; border:1px solid #e4ecf6 !important; border-radius:24px !important; box-shadow:0 1px 2px rgba(19,41,75,.05),0 8px 18px -6px rgba(19,41,75,.14) !important; padding:18px 6px 10px !important; gap:12px !important; transition:transform .1s; }\n.grid .tile::after, .grid .tile .ico::before { display:none !important; }\n.grid .tile .ico { width:62px !important; height:62px !important; border-radius:20px !important; box-shadow:0 6px 12px -3px rgba(19,41,75,.28) !important; border:0 !important; }\n.grid .tile .ico svg { width:30px !important; height:30px !important; filter:none !important; stroke:#fff !important; }\n.grid .tile b { font-size:13.5px !important; }\n.grid .tile:active { transform:scale(.96) !important; }\n@media (min-width:480px) { .grid .tile { height:144px; } }\n\n/* simpler hero */\n.hero2 h1 { font-size:30px !important; margin:0 0 10px !important; } .hero2 h1 em { font-style:normal; font-weight:700; opacity:.9; }\n.hero2 { padding:20px 18px 18px !important; }\n.hero2 .h2-date { margin-top:14px; padding-top:0; border-top:0; align-items:center; }\n.hero2 .h2-date b { font-size:16px; } .hero2 .h2-date span { background:rgba(255,255,255,.18); padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700; opacity:1; }\n.hero2 .chd { background:rgba(255,255,255,.16); backdrop-filter:blur(4px); }\n.hero2 .chd b { font-size:17px; } .hero2 .chd span { font-size:13px; }\n.info { padding:12px 14px !important; margin:0 0 12px; }\n\n/* BS-only date field */\ninput.bs-hid { position:absolute !important; opacity:0 !important; pointer-events:none !important; width:1px !important; height:1px !important; margin:0 !important; padding:0 !important; border:0 !important; }\n.bsfield { width:100%; text-align:left; cursor:pointer; min-height:48px; margin:2px 0 6px !important; font:inherit; background:#fff !important; border:1.5px solid #cfe0f2 !important; border-radius:14px !important; padding:8px 8px 8px 14px !important; }\n.bsfield .bsl { font-size:12px; color:#5b6f8c; } .bsfield .bsl b { font-size:15px; color:#13294b; margin-right:6px; }\n.bsfield .bsb { background:#e8f2fc !important; color:#1766b0 !important; box-shadow:none !important; font-size:18px; padding:6px 10px; border-radius:10px; }\n\n/* password show / hide */\n.pwrap { position:relative; display:block; }\n.pwrap input { width:100%; padding-right:52px !important; }\n.pwrap .eye { position:absolute; right:6px; top:50%; transform:translateY(-50%); width:40px; height:40px; border:0; border-radius:12px; background:transparent; color:#5b6f8c; display:grid; place-items:center; cursor:pointer; }\n.pwrap .eye:active { background:#e8f2fc; } .pwrap .eye svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:1.9; stroke-linecap:round; stroke-linejoin:round; }\n\n/* holiday calendar */\n.bc-d { border:0; font:inherit; cursor:pointer; padding:0; }\n.bc-d.hol { background:#ffe9ec !important; } .bc-d.hol b { color:#d6204a !important; }\n.bc-d.fes { background:#fff3dc !important; } .bc-d.fes b { color:#c26a00; }\n.bc-d.hol i { background:#d6204a !important; } .bc-d.fes i { background:#e8a000 !important; }\n.bc-d.today b, .bc-d.today small { color:#fff !important; } .bc-d.today { background:linear-gradient(145deg,#2a8ae0,#0e4a85) !important; }\n.bc-d.pick { outline:2.5px solid var(--brand); outline-offset:1px; }\n.bc-key { display:flex; flex-wrap:wrap; gap:6px 14px; margin:12px 2px 4px; font-size:11.5px; font-weight:700; color:var(--ink2); }\n.bc-key i { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; } .k1 { background:#d6204a; } .k2 { background:#e8a000; } .k3 { background:#1766b0; } .k4 { background:#f08aa0; }\n.bc-sel { margin-top:10px; background:#f3f8ff; border:1px solid #d6e5f6; border-radius:16px; padding:12px 14px; }\n.bc-sel b { display:block; font-size:15px; } .bc-sel small { display:block; color:var(--ink2); margin:2px 0 8px; }\n.bc-sel div { font-size:14px; font-weight:600; padding:3px 0; } .bc-sel .h { color:#c2183f; } .bc-sel .f { color:#b86a00; }\n.bc-hl { margin-top:14px; } .bc-hl h4 { margin:0 0 8px; font-size:13px; text-transform:uppercase; letter-spacing:1px; color:var(--ink2); }\n.bc-hl div { display:grid; grid-template-columns:34px 1fr auto; gap:8px; align-items:center; padding:8px 10px; border-radius:12px; margin-top:6px; background:#fff3dc; }\n.bc-hl div.h { background:#ffe9ec; } .bc-hl b { font-size:16px; text-align:center; } .bc-hl .h b { color:#d6204a; } .bc-hl .f b { color:#c26a00; }\n.bc-hl span { font-weight:600; font-size:13.5px; } .bc-hl em { font-style:normal; font-size:11px; font-weight:700; color:var(--ink2); }\n.bc-l div { background:#eaf3ff !important; border-color:#cfe2f7 !important; }\n.bc-g, .bc-w { grid-template-columns:repeat(7,minmax(0,1fr)) !important; }\n.bc-d { width:100%; min-width:0; box-sizing:border-box; aspect-ratio:1/1.1; display:flex !important; flex-direction:column; align-items:center; justify-content:center; position:relative; }\n.bc-d.sat b { color:#d6335e; } .bc-d.sat:not(.hol):not(.today) { background:#fff0f4; }\n.bc-e { min-width:0; }\n.bc-sel, .bc-hl { clear:both; }\n.ctb.sm { font-size:10.5px; padding:3px 9px; margin-right:6px; white-space:nowrap; }\n.appbar .ctb { flex:none; }\n:root { --ver:29; }\n"; document.head.appendChild(st);
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'styles.css?v=29'; document.head.appendChild(l); })();
  async function start() {
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    // In a normal browser tab, show ONLY the download page.
    // Add ?app=1 to the address to open the app inside the browser (for testing).
    loadBs();
    var testMode = /[?&]app=1/.test(location.search);
    if (!isStandalone() && !testMode) { showDownload(); return; }

    showSplash();
    await new Promise(function (r) { setTimeout(r, 900); });
    document.documentElement.lang = state.lang === 'ne' ? 'ne' : 'en';
    if (configured) {
      try {
        var s = await db.auth.getSession();
        if (s.data && s.data.session) { await loadProfile(s.data.session.user.id); showShell(); return; }
      } catch (e) { try { await db.auth.signOut(); } catch (x) {} }
    }
    showSelect();
  }
  start();
})();
