/* Results: Nepal terminal calculation (TH + IN with credit-hour weights, optional subjects), grade sheets and ledger. */
(function () {
  'use strict';
  var A = window.AMAR, db = A.db, $ = A.$, esc = A.esc, must = A.must, toast = A.toast, state = A.state, V = A.views, G = window.AmarGrading;
  window.AMAR_OPT = {};
  function low(rule) { return rule.rules.slice().sort(function (a, b) { return a.min - b.min; })[0]; }
  function cg(rule, p) { var m = +rule.min_percent || 35; return p < m ? low(rule) : G.gradeFor(rule, p); }
  function fg(rule, w) {          // final subject grade from weighted grade point (upper limit inclusive: 3.6 -> A, above 3.6 -> A+)
    var b = rule.rules.slice().sort(function (x, y) { return y.gp - x.gp; });
    if (w <= 0) return low(rule);
    for (var i = 0; i < b.length - 1; i++) if (w > (b[i + 1].gp || 0)) return b[i];
    return b[b.length - 1];
  }
  /* subject with 2+ parts (theory + internal): weighted GP like the NMSS grade sheet */
  var oSub = G.subjectResult;
  G.subjectResult = function (rule, es, m) {
    var out = oSub(rule, es, m), th = +es.theory_marks || 0, pr = +es.practical_marks || 0, inn = +es.internal_marks || 0;
    if (((th > 0) + (pr > 0) + (inn > 0)) < 2 || out.missing || out.absent) return out;
    var parts = [['th', th, out.theory], ['pr', pr, out.practical], ['in', inn, out.internal]].filter(function (c) { return c[1] > 0; }), full = th + pr + inn, w = 0, ng = false;
    out.parts = {};
    parts.forEach(function (c) { var p = (c[2] || 0) / c[1] * 100, g = cg(rule, p); if (+g.gp === 0) ng = true; w += (+g.gp) * c[1] / full; out.parts[c[0]] = { full: c[1], got: c[2] || 0, grade: g.grade, gp: +g.gp, ch: (out.credit || 0) * c[1] / full }; });
    if (ng) { out.grade = low(rule).grade; out.gp = 0; out.pass = false; out.reason = 'component'; }
    else { var f = fg(rule, w); out.grade = f.grade; out.gp = Math.round(w * 100) / 100; out.pass = true; out.reason = ''; }
    return out;
  };
  function hasMarks(m) { return m && (m.is_absent || m.theory != null || m.practical != null || m.internal != null) && !(m.theory === '' && m.internal === ''); }
  G.studentResult = function (rule, ess, mbs) {   // same maths as grading.js, but uses the weighted subject rule; optional subjects the student does not study are skipped
    var opt = window.AMAR_OPT, list = ess.filter(function (es) { return !(opt[es.class_id + '|' + es.subject_id] && !es.chosen && !hasMarks(mbs[es.subject_id])); });
    var subs = list.map(function (es) { return G.subjectResult(rule, es, mbs[es.subject_id]); }), full = 0, obt = 0, cr = 0, gs = 0, ng = 0, miss = 0, cnt = 0, sg = 0, nocr = !!(list.length && window.AMAR_NOCR[list[0].class_id]);
    subs.forEach(function (s) { if (s.missing) { miss++; return; } if (nocr) s.credit = 0; cnt++; sg += s.gp; full += s.full; obt += s.obtained; cr += s.credit; gs += s.gp * s.credit; if (!s.pass) ng++; });
    var pct = full > 0 ? G.round(obt / full * 100, 2) : 0, gpa = nocr ? (cnt ? G.round(sg / cnt, Number(rule.rounding) || 2) : 0) : (cr > 0 ? G.round(gs / cr, Number(rule.rounding) || 2) : 0), complete = miss === 0 && subs.length > 0;
    if (ng > 0 || subs.some(function (s) { return !s.missing && +s.gp === 0; })) gpa = 0;   // NG or 0 grade point in any subject -> GPA 0.00
    return { subjects: subs, total_full: full, total_obtained: obt, percentage: pct, gpa: gpa, gpa_valid: complete && ng === 0, ng_count: ng, missing_count: miss, complete: complete,
      overall_grade: complete ? G.gradeFor(rule, pct).grade : null, result: !complete ? 'INCOMPLETE' : (ng === 0 ? 'PASS' : 'NG') };
  };
  async function refreshOpt() {
    var r = must(await db.from('class_subjects').select('class_id,subject_id,is_compulsory,opt_slot')); window.AMAR_OPT = {};
    r.forEach(function (x) { if (!x.is_compulsory) window.AMAR_OPT[x.class_id + '|' + x.subject_id] = x.opt_slot || 1; });
    window.AMAR_NOCR = {}; try { (await A.lookups()).classes.forEach(function (c) { if (window.AMAR_EARLY_ID && window.AMAR_EARLY_ID[c.id]) window.AMAR_NOCR[c.id] = 1; }); } catch (e) {}
  }
  window.AMAR_NOCR = window.AMAR_NOCR || {};
  /* the optional-subject map is only refreshed for the screens that calculate results (not for every screen) */
  var optAt = 0;
  ['results', 'reports', 'gradeSheets', 'exams', 'resultsLedger'].forEach(function (k) { var f = V[k]; if (typeof f !== 'function') return;
    V[k] = function () { var a = arguments, t = this, fresh = Date.now() - optAt < 20000; return (fresh ? Promise.resolve() : refreshOpt().then(function () { optAt = Date.now(); }).catch(function () {})).then(function () { return f.apply(t, a); }); }; });

  function f2(x) { return (Math.round(x * 100) / 100).toFixed(2); }
  function csv(name, rows) {
    var t = rows.map(function (r) { return r.map(function (c) { c = c == null ? '' : String(c); return '"' + c.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  async function load(exam, cid) {
    await refreshOpt();
    var lk = await A.lookups(true), cls = lk.classes.filter(function (c) { return c.id === cid; })[0], sch = await A.school(), sn = {};
    lk.subjects.forEach(function (s) { sn[s.id] = s; });
    var ess = must(await db.from('exam_subjects').select('*').eq('exam_id', exam.id).eq('class_id', cid));
    var studs = must(await db.from('students').select('id,student_code,full_name,roll_no,admission_no,dob,dob_bs,emis_no,father_name,mother_name').eq('class_id', cid).eq('status', 'active').order('roll_no').order('full_name'));
    var marks = studs.length ? must(await db.from('marks').select('*').eq('exam_id', exam.id).in('student_id', studs.map(function (s) { return s.id; }))) : [];
    var mb = {}; marks.forEach(function (m) { (mb[m.student_id] = mb[m.student_id] || {})[m.subject_id] = m; });
    var rules = []; try { rules = must(await db.from('grading_rules').select('*')); } catch (e) {}
    var rule = G.pickRule(rules, cls.level, exam.academic_year);
    ess.sort(function (a, b) { var oa = window.AMAR_OPT[cid + '|' + a.subject_id] || 0, ob = window.AMAR_OPT[cid + '|' + b.subject_id] || 0; return oa - ob || (sn[a.subject_id].name < sn[b.subject_id].name ? -1 : 1); });
    var chosen = {}, any = {};
    try { if (studs.length) must(await db.from('student_optionals').select('student_id,subject_id').in('student_id', studs.map(function (s) { return s.id; }))).forEach(function (r) { chosen[r.student_id + '|' + r.subject_id] = 1; any[r.student_id] = 1; }); } catch (e) {}
    var hlm = {}; try { must(await db.from('student_health').select('*').in('student_id', studs.map(function (s) { return s.id; }))).forEach(function (r) { hlm[r.student_id] = r; }); } catch (e) {}
    var syms = {}; try { must(await db.from('exam_symbols').select('student_id,symbol_no').eq('exam_id', exam.id)).forEach(function (r) { syms[r.student_id] = r.symbol_no; }); } catch (e) {}
    var items = studs.map(function (s) {
      var list = any[s.id] ? ess.filter(function (es) { return !window.AMAR_OPT[cid + '|' + es.subject_id] || chosen[s.id + '|' + es.subject_id]; }).map(function (es) { return window.AMAR_OPT[cid + '|' + es.subject_id] ? Object.assign({}, es, { chosen: true }) : es; }) : ess;
      return { s: s, hl: hlm[s.id] || null, sym: syms[s.id] || '', res: G.studentResult(rule, list, mb[s.id] || {}) }; });
    G.rankAll(items);
    var byS = {}, subjRank = [];   // rank of every student in every subject (same marks = same rank) + subjects ranked by class average
    items.forEach(function (it) { it.res.subjects.forEach(function (sr) { if (sr.missing || sr.absent || !(sr.full > 0)) return; (byS[sr.subject_id] = byS[sr.subject_id] || []).push({ sr: sr, p: sr.obtained / sr.full }); }); });
    Object.keys(byS).forEach(function (id) { var a = byS[id].sort(function (x, y) { return y.p - x.p; }), rk = 0, prev = null;
      a.forEach(function (x, i) { if (prev === null || x.p < prev - 1e-9) { rk = i + 1; prev = x.p; } x.sr.rank = rk; });
      subjRank.push({ id: id, n: a.length, avg: a.reduce(function (t, x) { return t + x.p; }, 0) / a.length * 100, high: a[0].p * 100, pass: a.filter(function (x) { return x.sr.pass; }).length }); });
    subjRank.sort(function (x, y) { return y.avg - x.avg; }).forEach(function (x, i) { x.rank = i + 1; });
    var att = null; try { var sd = must(await db.from('exam_school_days').select('total_days').eq('exam_id', exam.id).eq('class_id', cid).maybeSingle()), ea = studs.length ? must(await db.from('exam_attendance').select('student_id,present_days').eq('exam_id', exam.id).in('student_id', studs.map(function (s) { return s.id; }))) : [], bs = {}; ea.forEach(function (x) { bs[x.student_id] = +x.present_days; }); if (sd) att = { total: +sd.total_days, by: bs }; } catch (e) {}
    return { lay: layOf(sch), att: att, subjRank: subjRank, cls: cls, sch: sch, sn: sn, ess: ess, items: items, rule: rule, pending: marks.filter(function (m) { return m.status !== 'approved'; }).length, sids: studs.map(function (s) { return s.id; }) };
  }
  /* ---------- editable grade-sheet layout (saved in schools.sheet_layout) ---------- */
  var LAYDEF = { logo: true, motto: true, watermark: true, address: '', iemis: '', line1: '{exam} {year}', line2: 'GRADE SHEET', line3: 'GRADE {class}',
    lblBy: 'THE GRADE(S) SECURED BY', lblDob: 'DATE OF BIRTH', lblSymbol: 'SYMBOL NO', lblOf: 'OF', lblIemis: 'IEMIS CODE', lblIn: 'IN THE {exam} OF YEAR {year} ARE GIVEN BELOW.',
    showEmis: true, showDob: true, showRoll: false, showRank: false, showAttendance: true, showDetails: true, tz: 10,
    notes: '1. One Credit Hour Equals 32 Hours.\n2. TH: Theory (Final/External), IN: Internal.', sig1: 'Prepared By', sig1n: '', sig2: 'Checked By', sig2n: '', sig3: 'Approved By', sig3n: '', showIssue: true, issueDate: '', font: 'serif', accent: '#1a1a1a' };
  var FIELDS = { name: 'Student name', dob: 'Date of birth', symbol: 'Symbol no', school: 'School name', iemis: 'IEMIS code', cls: 'Class', roll: 'Roll no', adm: 'Admission no', emis: 'EMIS no', father: "Father's name", mother: "Mother's name", rank: 'Rank in class', text: 'Sentence (no value)', blank: 'Empty line (write by hand)' };
  var COLS = { sn: 'S.N.', sub: 'Subject', ch: 'Credit hour', gp: 'Grade point', gr: 'Grade', fg: 'Final grade', rm: 'Remarks', ob: 'Marks obtained', fm: 'Full marks', pc: 'Percentage', rk: 'Rank in subject' };
  var SECS = { hd: 'School heading', tt: 'Title lines', st: 'Student details', m: 'Marks table', at: 'Attendance', hr: 'Health report', bt: 'Notes & grade details', sg: 'Signatures' };
  var COLT = [['sub', 'SUBJECTS'], ['ch', 'CREDIT\nHOUR(CH)'], ['gp', 'GRADE\nPOINT(GP)'], ['gr', 'GRADE'], ['fg', 'FINAL\nGRADE'], ['rm', 'REMARKS']], COLM = [['sn', 'S.N.'], ['sub', 'SUBJECTS'], ['ch', 'CREDIT HOUR'], ['gr', 'OBTAINED GRADE'], ['gp', 'GRADE POINT']];
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function layOf(sch) {
    var o = {}, s = (sch && sch.sheet_layout) || {};
    Object.keys(LAYDEF).forEach(function (k) { o[k] = s[k] != null ? s[k] : LAYDEF[k]; });
    o.heads = s.heads ? clone(s.heads) : [[o.line1, 14], [o.line2, 12.5], [o.line3, 12.5]].filter(function (x) { return x[0]; }).map(function (x) { return { t: x[0], s: x[1] }; });
    o.rows = s.rows ? clone(s.rows) : [[{ k: 'name', lb: o.lblBy, emis: !!o.showEmis, roll: !!o.showRoll, rank: !!o.showRank }],
      o.showDob ? [{ k: 'dob', lb: o.lblDob }, { k: 'symbol', lb: o.lblSymbol, w: 0.55 }] : [{ k: 'symbol', lb: o.lblSymbol, w: 0.55 }],
      [{ k: 'school', lb: o.lblOf }, { k: 'iemis', lb: o.lblIemis, w: 0.55 }], [{ k: 'text', lb: o.lblIn }]];
    o.colsT = s.colsT ? clone(s.colsT) : COLT.map(function (c) { return { k: c[0], h: c[1] }; });
    o.colsM = s.colsM ? clone(s.colsM) : COLM.map(function (c) { return { k: c[0], h: c[1] }; });
    o.sigs = s.sigs ? clone(s.sigs) : [1, 2, 3].map(function (i) { return { lab: o['sig' + i], nm: o['sig' + i + 'n'], date: i === 2 && !!o.showIssue }; });
    o.order = s.order ? clone(s.order) : ['hd', 'tt', 'st', 'm', 'at', 'bt', 'sg'];
    if (o.order.indexOf('hr') < 0) o.order.splice(Math.max(o.order.indexOf('m'), -1) + 1, 0, 'hr');
    Object.keys(SECS).forEach(function (k) { if (o.order.indexOf(k) < 0) o.order.push(k); });
    o.off = s.off ? clone(s.off) : { at: o.showAttendance === false };
    return o;
  }
  function roman(n) { var m = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']], s = ''; m.forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } }); return s; }
  function safe(f) { try { var r = f(); return r == null || /invalid|NaN/i.test(String(r)) ? '' : r; } catch (e) { return ''; } }
  function dobBoth(s) { var bsd = s.dob_bs || (s.dob && A.bs ? safe(function () { return A.bs(s.dob); }) : ''), ad = s.dob || (s.dob_bs && A.adOf ? safe(function () { return A.adOf(s.dob_bs); }) : ''); return (bsd ? bsd + ' (B.S.)' : '') + (bsd && ad ? ' &nbsp; ' : '') + (ad ? ad + ' (A.D.)' : ''); }
  var SPAN = { sn: 1, fg: 1, rm: 1, ob: 1, fm: 1, pc: 1, rk: 1 };
  function sheetHtml(D, exam, mid, it) {
    var L = D.lay || layOf(D.sch), r = it.res, rule = D.rule, k = 0, rows = '', nc = !!(window.AMAR_NOCR && window.AMAR_NOCR[D.cls.id]), cf = function (x) { return nc ? '-' : String(+(+x).toFixed(2)); };
    var cn = D.cls.name || '', cm = /\d+/.exec(cn), clsTxt = cm ? roman(+cm[0]) : cn.toUpperCase(), tok = function (s) { return esc(String(s || '').replace(/\{exam\}/g, (exam.name || '').toUpperCase()).replace(/\{year\}/g, exam.academic_year || '').replace(/\{class\}/g, clsTxt).replace(/\{school\}/g, (D.sch.name || '').toUpperCase())).replace(/[ \t]+/g, ' ').trim(); };
    var cols = (mid ? L.colsM : L.colsT) || [], off = L.off || {}, hdr = function (h) { return esc(h || '').replace(/\n/g, '<br>'); };
    r.subjects.forEach(function (sr) {
      if (sr.missing) return; k++;
      var nm = (D.sn[sr.subject_id].name || '').toUpperCase(), opt = window.AMAR_OPT[D.cls.id + '|' + sr.subject_id] ? 'OPT-' + (window.AMAR_OPT[D.cls.id + '|' + sr.subject_id] === 2 ? 'II' : 'I') + ' ' : (D.cls.level >= 9 && D.cls.level <= 10 ? 'COMP. ' : '');
      var dsc = function (g) { var q = rule.rules.filter(function (x) { return x.grade === g; })[0]; return q && q.desc ? esc(String(q.desc).toUpperCase()) : ''; };
      var P = !mid && sr.parts ? [['th', 'TH'], ['pr', 'PR'], ['in', 'IN']].filter(function (c) { return sr.parts[c[0]]; }) : [], multi = P.length > 1, n = multi ? P.length : 1, fgd = sr.absent ? 'Ab*' : sr.grade;
      for (var i = 0; i < n; i++) {
        var part = multi ? P[i] : null, pd = multi ? sr.parts[part[0]] : null;
        rows += '<tr' + (i === 0 ? ' class="top"' : '') + '>' + cols.map(function (c) {
          if (SPAN[c.k] && i > 0) return '';
          var rs = SPAN[c.k] && n > 1 ? ' rowspan="' + n + '"' : '';
          switch (c.k) {
            case 'sn': return '<td' + rs + '>' + k + '</td>';
            case 'sub': return '<td class="l">' + opt + esc(nm) + (multi ? '(' + part[1] + ')' : '') + '</td>';
            case 'ch': return '<td>' + cf(multi ? pd.ch : sr.credit) + '</td>';
            case 'gp': return '<td>' + (multi ? +pd.gp : mid ? f2(sr.gp) : +(+sr.gp).toFixed(2)) + '</td>';
            case 'gr': return '<td>' + (multi ? pd.grade : fgd) + '</td>';
            case 'fg': return '<td' + rs + ' class="fg">' + fgd + '</td>';
            case 'rm': return '<td' + rs + ' class="rm">' + (sr.absent ? 'ABSENT' : dsc(sr.grade)) + '</td>';
            case 'ob': return '<td' + rs + '>' + (sr.absent ? 'Ab' : sr.obtained != null ? +(+sr.obtained).toFixed(2) : '') + '</td>';
            case 'fm': return '<td' + rs + '>' + (sr.full != null ? +(+sr.full).toFixed(2) : '') + '</td>';
            case 'pc': return '<td' + rs + '>' + (!sr.absent && sr.full > 0 && sr.obtained != null ? Math.round(sr.obtained / sr.full * 1000) / 10 + '%' : '') + '</td>';
            case 'rk': return '<td' + rs + '>' + (sr.rank || '') + '</td>';
          }
          return '<td></td>';
        }).join('') + '</tr>';
      }
    });
    var cr = r.subjects.reduce(function (a, x) { return a + (x.missing ? 0 : x.credit); }, 0), ci = -1; cols.forEach(function (c, i) { if (ci < 0 && c.k === 'ch') ci = i; });
    var head = '<tr>' + cols.map(function (c, i) { return '<th data-lk="col:' + i + '">' + hdr(c.h) + '</th>'; }).join('') + '</tr>', gv = r.complete ? f2(r.gpa) : '', gtxt = 'GRADE POINT AVERAGE = ' + (r.complete ? f2(r.gpa) : 'INCOMPLETE'), foot;
    if (ci < 0) foot = '<tr class="gpa"><td colspan="' + Math.max(cols.length, 1) + '" class="l"><b>' + gtxt + '</b></td></tr>';
    else if (cols[cols.length - 1].k === 'gp' && ci < cols.length - 1) foot = '<tr class="gpa">' + (ci ? '<td colspan="' + ci + '"><b>GRADE POINT AVERAGE (GPA)</b></td>' : '') + '<td><b>' + cf(cr) + '</b></td>' + cols.slice(ci + 1).map(function (c) { return c.k === 'gp' ? '<td><b>' + gv + '</b></td>' : '<td>-</td>'; }).join('') + '</tr>';
    else foot = '<tr class="gpa">' + (ci ? '<td colspan="' + ci + '" class="l"></td>' : '') + '<td><b>' + cf(cr) + '</b></td>' + (ci < cols.length - 1 ? '<td colspan="' + (cols.length - ci - 1) + '" class="l"><b>' + gtxt + '</b></td>' : '') + '</tr>';
    var pd0 = D.att && D.att.by[it.s.id], attHtml = D.att ? '<div class="at" data-lk="at"><b>ATTENDANCE</b> &nbsp; School days: <b>' + D.att.total + '</b> &nbsp;|&nbsp; Present: <b>' + (pd0 == null ? '-' : pd0) + '</b>' + (pd0 != null && D.att.total ? ' &nbsp;|&nbsp; <b>' + Math.round(pd0 / D.att.total * 1000) / 10 + '%</b>' : '') + '</div>' : '';
    var gt = rule.rules.slice().sort(function (a, b) { return b.min - a.min; }), gr = gt.map(function (g, i) { var hi = i ? gt[i - 1].min : 100; return '<tr><td>' + (i + 1) + '</td><td>' + (i ? g.min + ' TO BELOW ' + hi : g.min + ' TO ' + hi) + '</td><td>' + g.grade + '</td><td>' + esc(String(g.desc || '').toUpperCase()) + '</td><td>' + (+g.gp).toFixed(1) + '</td></tr>'; }).join('');
    var det = L.showDetails ? '<table class="g" data-lk="det"><tr><th colspan="5">DETAILS OF GRADE SHEET</th></tr><tr class="gh"><th>S.N.</th><th>ACHIEVEMENT IN PERCENT</th><th>GRADE</th><th>DESCRIPTION</th><th>GRADE POINT</th></tr>' + gr + '</table>' : '';
    var sym = esc(it.sym || it.s.admission_no || it.s.roll_no || (it.s.student_code || '').slice(-6)), issue = L.issueDate || (A.bs && A.today ? safe(function () { return A.bs(A.today()); }) : '');
    var logo = new URL('logo.png', location.href).href, notes = String(L.notes || '').split('\n').filter(Boolean).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('');
    var val = function (c) {
      var s = it.s;
      switch (c.k) {
        case 'name': return esc((s.full_name || '').toUpperCase()) + (c.emis && s.emis_no ? ' (' + esc(s.emis_no) + ')' : '') + (c.roll && s.roll_no ? ' &nbsp; ROLL NO: <b>' + esc(s.roll_no) + '</b>' : '') + (c.rank && it.rank && r.complete ? ' &nbsp; RANK: <b>' + it.rank + '/' + D.items.length + '</b>' : '');
        case 'dob': return dobBoth(s);
        case 'symbol': return sym;
        case 'school': return esc((D.sch.name || '').toUpperCase()) + (D.sch.address ? ', ' + esc(D.sch.address.toUpperCase()) : '');
        case 'iemis': return esc(L.iemis || '');
        case 'cls': return esc(clsTxt);
        case 'roll': return esc(s.roll_no || '');
        case 'adm': return esc(s.admission_no || '');
        case 'emis': return esc(s.emis_no || '');
        case 'father': return esc((s.father_name || '').toUpperCase());
        case 'mother': return esc((s.mother_name || '').toUpperCase());
        case 'rank': return it.rank && r.complete ? it.rank + '/' + D.items.length : '';
      }
      return '';
    };
    var stH = '<div class="st">' + (L.rows || []).map(function (row, ri) {
      return '<div class="ln">' + row.map(function (c, ci) {
        var lk = ' data-lk="fl:' + ri + ':' + ci + '"', lb = '<span class="lb' + (ci ? ' r' : '') + '"' + lk + '>' + tok(c.lb) + '</span>';
        return c.k === 'text' ? lb : lb + '<b class="v" style="flex:' + (c.w || 1) + '"' + lk + '>' + val(c) + '</b>';
      }).join('') + '</div>';
    }).join('') + '</div>';
    var hcls = D.forceHr || /play|nursery|kinder|\bkg\b|\bpg\b/i.test(D.cls.name || '') || (D.cls.level != null && +D.cls.level <= 5 && D.cls.level !== '');
    var hl = it.hl || {}, hv = function (v, u) { return v == null || v === '' ? '&nbsp;' : esc(String(v)) + (u || ''); };
    var hrH = hcls ? '<table class="hr" data-lk="hr"><tr><th colspan="7">HEALTH REPORT</th></tr><tr><th>Height</th><th>Weight</th><th>' + (muacCls(D.cls) ? 'MUAC' : 'BMI') + '</th><th>Vision</th><th>Hearing</th><th>Oral Health</th><th>Hygiene</th></tr><tr><td>' + hv(ftText(hl.height)) + '</td><td>' + hv(hl.weight, ' kg') + '</td><td>' + hv(hl.bmi_status) + '</td><td>' + hv(hl.vision) + '</td><td>' + hv(hl.hearing) + '</td><td>' + hv(hl.dental) + '</td><td>' + hv(hl.hygiene) + '</td></tr></table>' : '';
    var S = {
      hr: hrH,
      hd: '<div class="hd">' + (L.logo ? '<img class="lg" data-lk="logo" src="' + logo + '">' : '<span class="lg" data-lk="logo"></span>') + '<div class="hc">' + (L.motto ? '<i data-lk="motto">' + esc(D.sch.motto || '“Education is the part of life”') + '</i>' : '') + '<h1>' + esc(D.sch.name) + '</h1><small data-lk="address">' + esc(L.address || D.sch.address || '') + '</small></div><span class="lg"></span></div>',
      tt: '<div class="tt">' + (L.heads || []).map(function (h, i) { return '<div class="tl" data-lk="hd:' + i + '" style="font-size:' + (h.s || 12.5) + 'px">' + tok(h.t) + '</div>'; }).join('') + '</div>',
      st: stH,
      m: '<table class="m">' + head + rows + foot + '</table>',
      at: attHtml,
      bt: '<div class="bt"><div class="nt" data-lk="notes">' + (notes || '<div>&nbsp;</div>') + '</div>' + det + '</div>',
      sg: '<div class="sg">' + (L.sigs || []).map(function (g, i) { return '<div class="sc"><div class="sn" data-lk="sg:' + i + '">' + (g.nm ? esc(g.nm) : '&nbsp;') + '</div><div class="sl" data-lk="sg:' + i + '">' + esc(g.lab) + '</div>' + (g.date ? '<div class="di" data-lk="sg:' + i + '">Date of Issue: ' + esc(issue) + '</div>' : '') + '</div>'; }).join('') + '</div>'
    };
    return '<section class="pg ' + (L.font === 'sans' ? 'sans' : '') + '" style="--ac:' + esc(L.accent || '#1a1a1a') + ';--tz:' + (+L.tz || 10) + 'px"><div class="in">' + (L.watermark ? '<img class="wm" src="' + logo + '">' : '') +
      (L.order || []).filter(function (x) { return !off[x] && S[x]; }).map(function (x) { return S[x]; }).join('') + '</div></section>';
  }
  var CSS = '@page{size:A4 portrait;margin:6mm}*{box-sizing:border-box}body{font-family:"Times New Roman",Georgia,serif;margin:0 auto;color:#111;width:198mm}.pg.sans{font-family:Arial,Helvetica,sans-serif}.pg{--ac:#1a1a1a;position:relative;width:198mm;height:138mm;margin-bottom:3mm;padding:2.5mm;break-inside:avoid;border:2.2px double var(--ac);overflow:hidden}.pg:nth-of-type(2n){break-after:page;margin-bottom:0}.in{height:100%;display:flex;flex-direction:column;position:relative;padding:0 3mm}.wm{position:absolute;left:50%;top:48%;width:46%;transform:translate(-50%,-50%);opacity:.06;pointer-events:none}.in>*{position:relative}.in>.wm{position:absolute}' +
    '.hd{display:flex;align-items:center;justify-content:space-between;gap:6px}.hd .lg{width:46px;height:46px;flex:none}.hc{text-align:center;flex:1}.hc i{font-size:9px;display:block}.hc h1{margin:0;font-size:19px;letter-spacing:.6px;line-height:1.1}.hc small{font-size:9.5px;font-weight:bold}' +
    '.tt{text-align:center;margin:2px 0 3px;border-top:1.4px solid var(--ac);padding-top:2px}.hr{width:100%;border-collapse:collapse;margin:3px 0;font-size:9px}.hr th,.hr td{border:1px solid var(--ac);text-align:center;padding:1px 3px;line-height:1.15}.hr th{background:#eef1f5}.tl{margin:1px 0;font-weight:bold;letter-spacing:.3px;line-height:1.2}.tl:empty{display:none}' +
    '.st{font-size:10.5px;margin-bottom:3px}.ln{display:flex;align-items:flex-end;gap:5px;margin:2.5px 0}.lb{white-space:nowrap;font-size:10px}.lb.r{margin-left:8px}.v{flex:1;border-bottom:1px dotted #333;font-size:10.5px;padding:0 4px;min-height:12px}.v.w2{flex:.55}' +
    'table{border-collapse:collapse;width:100%}.m{border:1.4px solid var(--ac)}.m th,.m td{border:1px solid var(--ac);text-align:center;padding:1.5px 3px;font-size:var(--tz,10px);line-height:1.15}.m th{background:#eef1f5;font-weight:bold;font-size:calc(var(--tz,10px) - .5px)}.m td.l{text-align:left;font-weight:600;padding-left:5px}.m td.fg{font-weight:bold;font-size:11px}.m td.rm{text-align:left;padding-left:8px;font-size:9px;font-weight:600}.m tr.top td{border-top:1.3px solid var(--ac)}.m tr.gpa td{background:#f4f6f9;font-size:11px;padding:2.5px 4px}' +
    '.at{font-size:9px;border:1px solid var(--ac);padding:1.5px 6px;margin-top:3px;background:#fafafa}.bt{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:5px;flex:none}.nt{font-size:8px;line-height:1.35;flex:1}.g{width:56%;border:1.2px solid var(--ac)}.g th,.g td{border:1px solid var(--ac);font-size:7.2px;text-align:left;padding:0 4px;line-height:1.2}.g th{text-align:center;background:#eef1f5}.g tr.gh th{font-size:6.8px}.g td:first-child,.g td:nth-child(3),.g td:last-child{text-align:center}' +
    '.sg{display:flex;justify-content:space-between;gap:14px;margin-top:auto;padding-top:6px;flex:none}.sc{flex:1;text-align:center;font-size:10px}.sn{font-weight:bold;min-height:13px;font-size:10px}.sl{border-top:1px dashed #222;margin:0 6px;padding-top:2px;font-weight:bold}.di{font-size:9px;margin-top:2px;font-weight:bold}';

  /* on-screen preview with Print button (no pop-up needed, works on phones) */
  function printSheets(html, title) {
    var css = '<style>' + CSS.replace(/body\{[^}]*\}/, '.shw{font-family:"Times New Roman",Georgia,serif;color:#111}') + '.shw{width:198mm;margin:0 auto}.shw .pg{background:#fff;border:1px solid #cfd6df;margin-bottom:8px!important}@media print{.shw{zoom:1!important;width:198mm!important}.shw .pg{border:0!important;margin-bottom:3mm!important}}</style>';
    var shellW = function () { var sh = document.querySelector('.shell'); return Math.min(window.innerWidth, document.documentElement.clientWidth || 9999, sh && sh.clientWidth ? sh.clientWidth : 9999); };
    var z0 = Math.min(1, (shellW() - 40) / 748);
    var body = css + '<div class="shw" style="zoom:' + z0 + '">' + html + '</div>';
    if (A.printable) A.printable(title || 'Grade sheets', body);
    else A.push({ title: function () { return title || 'Grade sheets'; }, render: function (el) { el.innerHTML = '<div class="noprint" style="margin-bottom:12px"><button class="btn primary" id="pbtn">Print / Save as PDF</button></div><div class="printable">' + body + '</div>'; $('#pbtn', el).onclick = function () { window.print(); }; } });
    var tries = 0;
    (function fit() {
      var w = document.querySelector('.shw');
      if (!w) { if (tries++ < 20) setTimeout(fit, 100); return; }
      try { fitSheets(w); } catch (e) {}
      var nat = w.offsetWidth || 748, avail = shellW() - 40;
      w.style.zoom = Math.min(1, avail / nat);
    })();
  }
  /* shrink a sheet's content until it fits its half-page (used for preview and printing) */
  function fitSheets(root) { (root || document).querySelectorAll('.pg').forEach(function (pg) { var inn = pg.querySelector('.in'), z = 1; inn.style.zoom = 1; var n = 0; while (inn.scrollHeight > inn.clientHeight + 1 && z > .5 && n++ < 20) { z -= .03; inn.style.zoom = z; } }); }
  var FITJS = '<script>window.onload=function(){document.querySelectorAll(".pg").forEach(function(pg){var i=pg.querySelector(".in"),z=1,n=0;while(i.scrollHeight>i.clientHeight+1&&z>.5&&n++<20){z-=.03;i.style.zoom=z}});setTimeout(function(){window.print()},300)}<\/script>';
  function loadScript(src, test) { return new Promise(function (res, rej) { if (test()) return res(); var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load the Excel library (internet needed)')); }; document.head.appendChild(s); }); }
  var GCOL = { 'A+': 'FF1B8E4B', 'A': 'FF1B8E4B', 'B+': 'FF1C6FA8', 'B': 'FF1C6FA8', 'C+': 'FFB86E00', 'C': 'FFB86E00', 'D+': 'FFD9480F', 'D': 'FFD9480F', 'NG': 'FFC62828', 'Ab': 'FFC62828' };
  /* Styled Excel (blue headers, borders, zebra rows, coloured grades, frozen header). sheets = [{name, rows, head, merges[{r1,c1,r2,c2} 0-based], widths, left[], grades, groups[[c1,c2]], fills[{col,argb}], title}] */
  async function styledXlsx(sheets, file) {
    await loadScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', function () { return window.ExcelJS; });
    var wb = new ExcelJS.Workbook(); wb.creator = 'Amar Secondary School';
    var thin = { style: 'thin', color: { argb: 'FFC9D6E6' } }, bd = { top: thin, left: thin, bottom: thin, right: thin };
    sheets.forEach(function (sh) {
      var rows = sh.rows.slice(), head = sh.head || 1, mg = (sh.merges || []).map(function (m) { return { r1: m.r1, c1: m.c1, r2: m.r2, c2: m.c2 }; }), ncol = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      if (sh.title) { rows.unshift([sh.title]); mg.forEach(function (m) { m.r1++; m.r2++; }); mg.push({ r1: 0, c1: 0, r2: 0, c2: ncol - 1 }); head++; }
      var ws = wb.addWorksheet(String(sh.name).slice(0, 31).replace(/[\\\/\?\*\[\]:]/g, '-'), { views: [{ state: 'frozen', ySplit: head, xSplit: sh.freezeX || 0 }] });
      rows.forEach(function (r) { var x = []; for (var i = 0; i < ncol; i++) x.push(r[i] == null ? '' : r[i]); ws.addRow(x); });
      mg.forEach(function (m) { try { ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1); } catch (e) {} });
      var w = sh.widths || []; for (var c = 0; c < ncol; c++) { var mx = 6; rows.slice(sh.title ? 1 : 0, 60).forEach(function (r) { var l = String(r[c] == null ? '' : r[c]).split('\n').reduce(function (a, s) { return Math.max(a, s.length); }, 0); if (l > mx) mx = l; }); ws.getColumn(c + 1).width = w[c] || Math.min(34, mx + 3); }
      var left = sh.left || [0], cols = ['FF1F6FB2', 'FF12846F', 'FF7A47D1', 'FFD97706', 'FFC2410C'];
      rows.forEach(function (r, ri) { var row = ws.getRow(ri + 1), isTitle = sh.title && ri === 0, isHead = ri < head && !isTitle;
        row.height = isTitle ? 34 : (isHead ? 24 : (sh.rowHeight || 20));
        for (var c = 0; c < ncol; c++) { var cell = row.getCell(c + 1), v = cell.value;
          cell.border = bd; cell.alignment = { vertical: 'middle', horizontal: left.indexOf(c) >= 0 && !isHead && !isTitle ? 'left' : 'center', wrapText: true };
          if (isTitle) { cell.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123F6B' } }; }
          else if (isHead) { var g = 0; (sh.groups || []).forEach(function (gr, gi) { if (c >= gr[0] && c <= gr[1]) g = gi; }); var argb = sh.groups && ri === head - 2 && sh.groups.some(function (gr) { return c >= gr[0] && c <= gr[1]; }) ? cols[(g + 1) % cols.length] : 'FF1F6FB2'; if (sh.groups && ri === head - 1) argb = (sh.groups.some(function (gr) { return c >= gr[0] && c <= gr[1]; }) ? cols[(g + 1) % cols.length] : 'FF2A86C4');
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } }; }
          else { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: (ri - head) % 2 ? 'FFF2F7FD' : 'FFFFFFFF' } }; cell.font = { size: 11, color: { argb: 'FF17324D' } };
            if (sh.grades && c >= 5 && GCOL[String(v)]) cell.font = { bold: true, size: 11, color: { argb: GCOL[String(v)] } }; }
          (sh.fills || []).forEach(function (f) { if (f.col === c && !isTitle) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: f.argb } }; if (!isHead) cell.font = { italic: true, color: { argb: 'FF6B7F95' }, size: 10 }; } });
        } });
      if (sh.title) ws.getRow(1).getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    });
    var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = file; document.body.appendChild(a); a.click(); a.remove();
  }
  A.styledXlsx = styledXlsx;
  /* Ledger in the same layout as Gradewise_Result_Report: Subjects row, then S N / Name / Dob / Father / Mother / Symbol and IN, TH, Total grade for every subject */
  async function ledgerXlsx(D, ex) {
    var subs = D.ess.filter(function (es) { return D.items.some(function (it) { return it.res.subjects.some(function (s) { return s.subject_id === es.subject_id && !s.missing; }); }); });
    var h1 = ['Subjects', '', '', '', '', ''], h2 = ['S N', 'Student Name', 'Dob', 'Father Name', 'Mother Name', 'Symbol Number'], mg = [{ r1: 0, c1: 0, r2: 0, c2: 5 }], wd = [6, 26, 12, 24, 22, 13], gr = [];
    subs.forEach(function (es, i) { var c = 6 + i * 7, n = D.sn[es.subject_id].name, o = window.AMAR_OPT[D.cls.id + '|' + es.subject_id]; h1.push((o ? (o === 2 ? 'Optional II  ' : 'Optional I  ') : '') + n, '', '', '', '', '', ''); h2.push('IN', 'IN GP', 'TH', 'TH GP', 'Total', 'GP', 'Rank'); mg.push({ r1: 0, c1: c, r2: 0, c2: c + 6 }); gr.push([c, c + 6]); wd.push(5.5, 6, 5.5, 6, 7, 6, 6); });
    h1.push('', '', ''); h2.push('GPA', 'Result', 'Rank'); wd.push(8, 11, 7);
    var rows = D.items.map(function (it, i) { var r = [i + 1, it.s.full_name, it.s.dob_bs || '', it.s.father_name || '', it.s.mother_name || '', it.s.admission_no || it.s.roll_no || it.s.student_code.slice(-6)];
      subs.forEach(function (es) { var s = it.res.subjects.filter(function (x) { return x.subject_id === es.subject_id; })[0]; if (!s || s.missing) { r.push('', '', '', '', '', '', ''); return; }
        var P = s.parts || {}, pi = P['in'], pt = P.th;
        r.push(pi ? pi.grade : '', pi ? f2(pi.gp) : '', pt ? pt.grade : '', pt ? f2(pt.gp) : '', s.absent ? 'Ab' : s.grade, s.absent ? '' : f2(s.gp), s.rank || ''); });
      return r.concat([it.res.complete ? f2(it.res.gpa) : '', it.res.result, it.rank || '']); });
    var sr2 = [['Rank', 'Subject', 'Students', 'Class average %', 'Highest %', 'Passed']].concat((D.subjRank || []).map(function (x) { return [x.rank, D.sn[x.id].name, x.n, Math.round(x.avg * 100) / 100, Math.round(x.high * 100) / 100, x.pass + ' / ' + x.n]; }));
    await styledXlsx([{ name: 'Gradewise_Result_Report', title: D.sch.name + ' – ' + ex.name + ' – ' + D.cls.name + ' – Gradewise Result Report', rows: [h1, h2].concat(rows), head: 2, merges: mg, widths: wd, left: [1, 3, 4], grades: true, groups: gr, freezeX: 2 }, { name: 'Subject Ranking', title: D.sch.name + ' – ' + ex.name + ' – ' + D.cls.name + ' – Subjects ranked by class average', rows: sr2, head: 1, widths: [7, 30, 11, 16, 12, 11], left: [1] }], D.cls.name + ' - ' + ex.name + ' - Ledger.xlsx');
  }

  /* ---------- Grade sheet layout editor (admin) with live preview ---------- */
  V.sheetLayout = async function (el) {
    el.innerHTML = '<div class="skel"></div>';
    A.dropSchool(); var sch = await A.school(), L = layOf(sch), mid = false, sel = '';
    var RULES = [[90, 'A+', 4, 'Outstanding'], [80, 'A', 3.6, 'Excellent'], [70, 'B+', 3.2, 'Very Good'], [60, 'B', 2.8, 'Good'], [50, 'C+', 2.4, 'Satisfactory'], [40, 'C', 2, 'Acceptable'], [35, 'D', 1.6, 'Basic'], [0, 'NG', 0, 'Not Graded']].map(function (x) { return { min: x[0], grade: x[1], gp: x[2], desc: x[3] }; });
    var names = ['Nepali', 'English', 'Mathematics', 'Science & Technology', 'Social Studies', 'Health Physical & Creative Art', 'Hamro Gaurab Hamro Bharatpur'], sn = {}, subs = names.map(function (n, i) { sn['s' + i] = { name: n }; var ch = i === 5 ? 1.5 : i === 6 ? 2 : 2.5; return { subject_id: 's' + i, credit: ch * 2, gp: 3.8, grade: i % 3 === 1 ? 'A' : 'A+', obtained: 82 - i, full: 100, rank: i + 1, parts: { th: { ch: ch, gp: 3.6, grade: 'A' }, in: { ch: ch, gp: 4, grade: 'A+' } } }; });
    function demo() { return A.sheetHtml({ forceHr: true, lay: L, cls: { id: 'x', level: 8, name: 'Class 8' }, sch: Object.assign({}, sch, { name: sch.name || 'AMAR SECONDARY SCHOOL' }), sn: sn, rule: { rules: RULES }, att: { total: 78, by: { s1: 72 } }, items: [1] }, { name: 'Second Terminal Examination', academic_year: '2083' }, mid, { s: { id: 's1', full_name: 'Sample Student', admission_no: '100047', emis_no: '3500500608008742', dob_bs: '2067-12-15', dob: '2011-03-29', roll_no: '12', father_name: 'Sample Father', mother_name: 'Sample Mother' }, hl: { height: 3.9, weight: 21, bmi_status: 'Normal', vision: 'Normal', hearing: 'Normal', dental: 'Needs Check-up', hygiene: 'Good' }, rank: 3, sym: '1012', res: { complete: true, gpa: 3.78, subjects: subs } }); }
    var cols = function () { return mid ? L.colsM : L.colsT; };
    el.innerHTML = '<p class="muted sm" style="margin:2px 2px 8px"><b>Tap anything on the sheet</b> to change it: text, columns, rows, signatures. Add, move or delete parts. Press <b>Save layout</b> when done.</p>' +
      '<div style="position:sticky;top:6px;z-index:5"><div class="card" style="overflow:hidden;margin-bottom:6px;box-shadow:0 8px 24px rgba(19,41,75,.25)"><div class="row" style="gap:6px;padding:0 0 6px"><button class="btn sm" id="mt">Terminal exam</button><button class="btn sm" id="mm">Mid-term exam</button></div><div id="lpv" style="transform-origin:top left;width:198mm"></div></div><div class="card" id="lep" style="margin:0 0 8px;max-height:34vh;overflow:auto;box-shadow:0 8px 24px rgba(19,41,75,.18)"></div></div>' +
      '<div class="card"><h4>Page style</h4><label>School address (empty = use Settings address)</label><input type="text" data-k="address" value="' + esc(L.address) + '" style="width:100%;margin-bottom:6px"><label>IEMIS code</label><input type="text" data-k="iemis" value="' + esc(L.iemis) + '" style="width:100%;margin-bottom:6px"><label>Table text size</label><select data-k="tz" style="width:100%;margin-bottom:6px"><option value="8">Small</option><option value="9">Medium small</option><option value="10">Normal</option><option value="11">Large</option><option value="12">Extra large</option></select><label>Font</label><select data-k="font" style="width:100%;margin-bottom:6px"><option value="serif">Formal (Times)</option><option value="sans">Clean (Arial)</option></select><label>Border and table colour</label><input type="color" data-k="accent" value="' + esc(L.accent) + '" style="width:100%;height:42px"></div>' +
      '<div class="row" style="gap:8px"><button class="btn" id="lrs">Reset to default</button><button class="btn primary" id="lsv" style="flex:1">Save layout</button></div>';
    $('select[data-k="font"]', el).value = L.font; $('select[data-k="tz"]', el).value = String(L.tz || 10);
    var st = document.createElement('style'); st.textContent = CSS.replace(/@page\{[^}]*\}/, '').replace('body{', '.lpb{') + '#lpv [data-lk]{cursor:pointer;outline:1px dashed rgba(47,143,208,.5);outline-offset:1px}#lpv [data-lk]:active{background:#e3f1fb}#lpv .tl:empty{display:block;min-height:10px}#lpv .sl:empty,#lpv .lb:empty{display:inline-block;min-width:14px}#lep .btn,#mt,#mm{width:auto!important;min-width:0!important;min-height:0!important;padding:6px 11px!important;font-size:13px!important;flex:none!important;border-radius:10px!important;box-shadow:none!important}#lep label{font-size:12px;margin:4px 0 2px}#lep input[type=text],#lep textarea,#lep select{padding:7px 10px;font-size:14px;min-height:0}'; el.appendChild(st);
    function paint() { var pv = $('#lpv', el); pv.innerHTML = demo(); pv.classList.add('lpb'); fitSheets(pv); var w = pv.parentNode.clientWidth - 20, nat = pv.scrollWidth || 748, sc = Math.min(1, w / nat); pv.style.transform = 'scale(' + sc + ')'; pv.parentNode.style.height = (pv.scrollHeight * sc + 56) + 'px'; $('#mt', el).className = 'btn sm' + (mid ? '' : ' primary'); $('#mm', el).className = 'btn sm' + (mid ? ' primary' : ''); }
    function mv(a, i, d) { var j = i + d; if (j < 0 || j >= a.length) return i; var t = a[i]; a[i] = a[j]; a[j] = t; return j; }
    function opts(map, cur) { return Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
    function B(id, lab, cls) { return '<button class="btn sm ' + (cls || '') + '" id="' + id + '" style="width:auto;min-width:0;padding:7px 12px;flex:none">' + lab + '</button>'; }
    var NM = { notes: 'Notes (one per line)', address: 'School address' };
    function go(k) { sel = k || ''; panel(); }
    function panel() {
      var ep = $('#lep', el), k = sel, p = k.split(':'), h = '', g = function (id) { return ep.querySelector('#' + id); }, ch = function (id, fn) { var n = g(id); if (n) n.onclick = fn; }, done = B('pd', 'Done', 'primary');
      var head = function (t) { return '<div class="row" style="gap:8px;align-items:center;margin-bottom:6px"><b style="flex:1;font-size:14px">✏️ ' + esc(t) + '</b>' + done + '</div>'; };
      if (!k) {
        var TG = [['logo', 'Logo', function () { return L.logo; }, function (v) { L.logo = v; }], ['motto', 'Motto', function () { return L.motto; }, function (v) { L.motto = v; }], ['watermark', 'Watermark', function () { return L.watermark; }, function (v) { L.watermark = v; }], ['at', 'Attendance', function () { return !L.off.at; }, function (v) { L.off.at = !v; }], ['det', 'Grade details', function () { return L.showDetails; }, function (v) { L.showDetails = v; }]];
        h = '<div class="muted sm" style="margin-bottom:6px">Tap the sheet to edit a part, or:</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + TG.map(function (t, i) { return '<button class="btn sm" data-tg="' + i + '" style="width:auto;min-width:0;padding:7px 12px;flex:none;' + (t[2]() ? 'background:#e3f1fb;border-color:#2f8fd0' : 'opacity:.6') + '">' + (t[2]() ? '✓ ' : '') + t[1] + '</button>'; }).join('') + '</div>' +
          '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + B('ah', '+ Title line') + B('ar', '+ Student row') + B('ac', '+ Table column') + B('as', '+ Signature') + '</div>' +
          '<div class="muted sm" style="margin-bottom:4px">Sections – order and show / hide</div>' + L.order.map(function (s, i) { return '<div class="row" style="gap:6px;align-items:center;margin:3px 0"><span style="flex:1;opacity:' + (L.off[s] ? .45 : 1) + '">' + esc(SECS[s]) + '</span><button class="btn sm" data-so="' + i + ':-1" style="width:auto;min-width:0;padding:4px 10px;flex:none">▲</button><button class="btn sm" data-so="' + i + ':1" style="width:auto;min-width:0;padding:4px 10px;flex:none">▼</button><button class="btn sm" data-sv="' + s + '" style="width:auto;min-width:0;padding:4px 10px;flex:none">' + (L.off[s] ? 'Show' : 'Hide') + '</button></div>'; }).join('');
        ep.innerHTML = h;
        ep.querySelectorAll('[data-tg]').forEach(function (b) { b.onclick = function () { var t = TG[+b.getAttribute('data-tg')]; t[3](!t[2]()); paint(); panel(); }; });
        ep.querySelectorAll('[data-so]').forEach(function (b) { b.onclick = function () { var q = b.getAttribute('data-so').split(':'); mv(L.order, +q[0], +q[1]); paint(); panel(); }; });
        ep.querySelectorAll('[data-sv]').forEach(function (b) { b.onclick = function () { var s = b.getAttribute('data-sv'); L.off[s] = !L.off[s]; paint(); panel(); }; });
        ch('ah', function () { L.heads.push({ t: 'NEW LINE', s: 12.5 }); paint(); go('hd:' + (L.heads.length - 1)); });
        ch('ar', function () { L.rows.push([{ k: 'blank', lb: 'LABEL' }]); paint(); go('fl:' + (L.rows.length - 1) + ':0'); });
        ch('ac', function () { cols().push({ k: 'rm', h: 'NEW' }); paint(); go('col:' + (cols().length - 1)); });
        ch('as', function () { L.sigs.push({ lab: 'Signature', nm: '', date: false }); paint(); go('sg:' + (L.sigs.length - 1)); });
        return;
      }
      var bind = function (id, fn) { var n = g(id); if (n) { n.oninput = function () { fn(n.value); paint(); }; n.onchange = n.oninput; } };
      if (p[0] === 'col') {
        var i = +p[1], c = cols()[i]; if (!c) return go('');
        ep.innerHTML = head('Column ' + (i + 1)) + '<label>Heading (new line = line break)</label><textarea id="x1" rows="2" style="width:100%"></textarea><label>Shows</label><select id="x2" style="width:100%;margin-bottom:6px">' + opts(COLS, c.k) + '</select><div class="row" style="gap:6px;flex-wrap:wrap">' + B('l', '◀ Left') + B('r', 'Right ▶') + B('d', '🗑 Delete', 'danger') + '</div><label style="margin-top:6px">Add a column after this one</label><select id="x3" style="width:100%"><option value="">Choose…</option>' + opts(COLS, '') + '</select>';
        g('x1').value = c.h; bind('x1', function (v) { c.h = v; }); bind('x2', function (v) { c.k = v; });
        ch('l', function () { sel = 'col:' + mv(cols(), i, -1); paint(); panel(); }); ch('r', function () { sel = 'col:' + mv(cols(), i, 1); paint(); panel(); });
        ch('d', function () { if (cols().length < 2) return toast('Keep at least one column', true); cols().splice(i, 1); paint(); go(''); });
        g('x3').onchange = function () { if (!g('x3').value) return; cols().splice(i + 1, 0, { k: g('x3').value, h: COLS[g('x3').value].toUpperCase() }); paint(); go('col:' + (i + 1)); };
      } else if (p[0] === 'fl') {
        var ri = +p[1], ci = +p[2], row = L.rows[ri], c2 = row && row[ci]; if (!c2) return go('');
        ep.innerHTML = head('Student detail') + '<label>Label</label><input type="text" id="x1" style="width:100%;margin-bottom:6px"><div class="row" style="gap:6px"><div style="flex:1"><label>Shows</label><select id="x2" style="width:100%">' + opts(FIELDS, c2.k) + '</select></div><div style="flex:1"><label>Width</label><select id="x3" style="width:100%"><option value="0.55">Narrow</option><option value="1">Normal</option><option value="1.6">Wide</option></select></div></div>' +
          (c2.k === 'name' ? '<label class="row" style="gap:8px;margin:6px 0"><input type="checkbox" id="e1"' + (c2.emis ? ' checked' : '') + '> EMIS no after name</label><label class="row" style="gap:8px"><input type="checkbox" id="e2"' + (c2.roll ? ' checked' : '') + '> Roll no after name</label><label class="row" style="gap:8px;margin-bottom:6px"><input type="checkbox" id="e3"' + (c2.rank ? ' checked' : '') + '> Rank after name</label>' : '') +
          '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">' + B('l', '◀') + B('r', '▶') + B('u', '▲ Row') + B('dn', 'Row ▼') + B('d', '🗑 Delete', 'danger') + '</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">' + B('ac', '+ Field in this row') + B('ar', '+ New row below') + '</div>';
        g('x1').value = c2.lb || ''; g('x3').value = String(c2.w || 1); bind('x1', function (v) { c2.lb = v; });
        g('x2').onchange = function () { c2.k = g('x2').value; paint(); panel(); };
        g('x3').onchange = function () { c2.w = +g('x3').value; paint(); };
        [['e1', 'emis'], ['e2', 'roll'], ['e3', 'rank']].forEach(function (q) { var n = g(q[0]); if (n) n.onchange = function () { c2[q[1]] = n.checked; paint(); }; });
        ch('l', function () { sel = 'fl:' + ri + ':' + mv(row, ci, -1); paint(); panel(); }); ch('r', function () { sel = 'fl:' + ri + ':' + mv(row, ci, 1); paint(); panel(); });
        ch('u', function () { sel = 'fl:' + mv(L.rows, ri, -1) + ':' + ci; paint(); panel(); }); ch('dn', function () { sel = 'fl:' + mv(L.rows, ri, 1) + ':' + ci; paint(); panel(); });
        ch('d', function () { row.splice(ci, 1); if (!row.length) L.rows.splice(ri, 1); paint(); go(''); });
        ch('ac', function () { row.push({ k: 'blank', lb: 'LABEL', w: 0.55 }); paint(); go('fl:' + ri + ':' + (row.length - 1)); });
        ch('ar', function () { L.rows.splice(ri + 1, 0, [{ k: 'blank', lb: 'LABEL' }]); paint(); go('fl:' + (ri + 1) + ':0'); });
      } else if (p[0] === 'hd') {
        var hi = +p[1], hh = L.heads[hi]; if (!hh) return go('');
        ep.innerHTML = head('Title line') + '<textarea id="x1" rows="2" style="width:100%"></textarea><div class="muted sm">{exam} {year} {class} {school} are filled in automatically</div><label>Size</label><select id="x2" style="width:100%;margin-bottom:6px">' + [9, 10, 11, 12, 12.5, 13, 14, 16, 18, 20, 24].map(function (n) { return '<option value="' + n + '">' + n + '</option>'; }).join('') + '</select><div class="row" style="gap:6px;flex-wrap:wrap">' + B('u', '▲ Up') + B('dn', 'Down ▼') + B('d', '🗑 Delete', 'danger') + B('a', '+ Line below') + '</div>';
        g('x1').value = hh.t; g('x2').value = String(hh.s || 12.5); bind('x1', function (v) { hh.t = v; }); g('x2').onchange = function () { hh.s = +g('x2').value; paint(); };
        ch('u', function () { sel = 'hd:' + mv(L.heads, hi, -1); paint(); panel(); }); ch('dn', function () { sel = 'hd:' + mv(L.heads, hi, 1); paint(); panel(); });
        ch('d', function () { L.heads.splice(hi, 1); paint(); go(''); }); ch('a', function () { L.heads.splice(hi + 1, 0, { t: 'NEW LINE', s: 12.5 }); paint(); go('hd:' + (hi + 1)); });
      } else if (p[0] === 'sg') {
        var si = +p[1], sg = L.sigs[si]; if (!sg) return go('');
        ep.innerHTML = head('Signature') + '<label>Label</label><input type="text" id="x1" style="width:100%;margin-bottom:6px"><label>Name / title above the line (optional)</label><input type="text" id="x2" style="width:100%;margin-bottom:6px"><label class="row" style="gap:8px;margin:4px 0"><input type="checkbox" id="x3"' + (sg.date ? ' checked' : '') + '> Show date of issue here</label>' + (sg.date ? '<label>Date of issue (empty = today in BS)</label><input type="text" id="x4" placeholder="e.g. 2083-08-10" style="width:100%;margin-bottom:6px">' : '') + '<div class="row" style="gap:6px;flex-wrap:wrap">' + B('l', '◀ Left') + B('r', 'Right ▶') + B('d', '🗑 Delete', 'danger') + B('a', '+ Add after') + '</div>';
        g('x1').value = sg.lab || ''; g('x2').value = sg.nm || ''; if (g('x4')) g('x4').value = L.issueDate || '';
        bind('x1', function (v) { sg.lab = v; }); bind('x2', function (v) { sg.nm = v; }); bind('x4', function (v) { L.issueDate = v; });
        g('x3').onchange = function () { sg.date = g('x3').checked; paint(); panel(); };
        ch('l', function () { sel = 'sg:' + mv(L.sigs, si, -1); paint(); panel(); }); ch('r', function () { sel = 'sg:' + mv(L.sigs, si, 1); paint(); panel(); });
        ch('d', function () { L.sigs.splice(si, 1); paint(); go(''); }); ch('a', function () { L.sigs.splice(si + 1, 0, { lab: 'Signature', nm: '', date: false }); paint(); go('sg:' + (si + 1)); });
      } else if (k === 'notes' || k === 'address') {
        ep.innerHTML = head(NM[k]) + (k === 'notes' ? '<textarea id="x1" rows="4" style="width:100%"></textarea>' : '<input type="text" id="x1" style="width:100%">');
        g('x1').value = L[k] || ''; bind('x1', function (v) { L[k] = v; var f = el.querySelector('[data-k="' + k + '"]'); if (f) f.value = v; });
      } else if (k === 'logo' || k === 'motto' || k === 'det' || k === 'at' || k === 'hr') {
        var lab = { logo: 'School logo', motto: 'Motto', det: 'Grade details table', at: 'Attendance box', hr: 'Health report table' }[k], on = function () { return k === 'logo' ? L.logo : k === 'motto' ? L.motto : k === 'det' ? L.showDetails : k === 'hr' ? !L.off.hr : !L.off.at; }, setv = function (v) { if (k === 'logo') L.logo = v; else if (k === 'motto') L.motto = v; else if (k === 'det') L.showDetails = v; else if (k === 'hr') L.off.hr = !v; else L.off.at = !v; };
        ep.innerHTML = head(lab) + '<div class="row" style="gap:6px;flex-wrap:wrap">' + B('hide', 'Hide this') + (k === 'logo' ? B('wm', L.watermark ? 'Watermark off' : 'Watermark on') : '') + '</div><div class="muted sm" style="margin-top:6px">' + (k === 'motto' ? 'Change the motto text in Settings → School.' : 'You can turn it back on from the main panel.') + '</div>';
        ch('hide', function () { setv(false); paint(); go(''); }); ch('wm', function () { L.watermark = !L.watermark; paint(); panel(); });
      } else return go('');
      ch('pd', function () { go(''); }); var d0 = g('pd'); if (d0) d0.onclick = function () { go(''); };
      var f0 = ep.querySelector('input[type=text],textarea'); if (f0 && p[0] !== 'col') try { f0.focus(); } catch (e) {}
    }
    $('#lpv', el).addEventListener('click', function (e) { var t = e.target.closest ? e.target.closest('[data-lk]') : null; if (t) { e.preventDefault(); go(t.getAttribute('data-lk')); } else go(''); });
    $('#mt', el).onclick = function () { mid = false; paint(); go(sel.indexOf('col:') === 0 ? '' : sel); }; $('#mm', el).onclick = function () { mid = true; paint(); go(sel.indexOf('col:') === 0 ? '' : sel); };
    el.querySelectorAll('[data-k]').forEach(function (i) { var ev = function () { var key = i.getAttribute('data-k'); L[key] = key === 'tz' ? +i.value : i.value; paint(); }; i.addEventListener('input', ev); i.addEventListener('change', ev); });
    $('#lrs', el).onclick = function () { if (!confirm('Go back to the default layout?')) return; L = layOf({}); sel = ''; A.V('sheetLayout')(el); };
    $('#lsv', el).onclick = async function () { try { var r = await db.from('schools').update({ sheet_layout: L }).eq('id', sch.id); if (r.error) { if (/sheet_layout/i.test(r.error.message || '')) throw { message: 'Run SQL step 19 in Supabase first.' }; throw r.error; } A.dropSchool(); toast('✓ Layout saved'); } catch (e) { toast(A.errText(e), true); } };
    panel(); paint(); setTimeout(paint, 300);
  };
  A.sheetHtml = sheetHtml; A.SHEET_CSS = CSS; A.fitSheets = fitSheets; A.printSheets = printSheets; A.layOf = layOf; A.LAYDEF = LAYDEF; A.loadResults = load;


  /* Health report: height, weight, BMI status, vision, hearing, dental health, hygiene (one tab per item) */
  function toFt(v) { v = parseFloat(v); if (isNaN(v) || v <= 0) return 0; return v > 10 ? v / 30.48 : v; }   // older entries in cm are converted
  function ftIn(v) { var t = toFt(v); if (!t) return null; var ft = Math.floor(t + 1e-9), inch = Math.round((t - ft) * 12 * 2) / 2; if (inch >= 12) { ft++; inch = 0; } return { ft: ft, inch: inch }; }
  function ftText(v) { var q = ftIn(v); return q ? q.ft + ' ft' + (q.inch ? ' ' + q.inch + ' in' : '') : ''; }
  var HF = [['height', 'Height', 'ft', 'ft'], ['weight', 'Weight', 'num', 'kg'], ['bmi_status', 'MUAC', 'sel', ['RED', 'YELLOW', 'GREEN']], ['vision', 'Vision', 'sel', ['Normal', 'Needs Check-up']], ['hearing', 'Hearing', 'sel', ['Normal', 'Needs Check-up']], ['dental', 'Oral Health', 'sel', ['Normal', 'Needs Check-up']], ['hygiene', 'Hygiene', 'sel', ['Good', 'Need Care']]];
  function muacCls(c) { var n = (c && c.name) || ''; return !/kinder|\bkg\b/i.test(n) && /play\s*-?\s*group|playgroup|\bpg\b|nursery/i.test(n); }
  function hfOf(i, c) { var f = HF[i].slice(); if (f[0] === 'bmi_status') { if (muacCls(c)) { f[1] = 'MUAC'; f[3] = ['RED', 'YELLOW', 'GREEN']; } else { f[1] = 'BMI'; f[3] = ['Normal', 'Overweight', 'Underweight']; } } return f; }
  V.healthReport = async function (el) {
    A.skeleton(el);
    var me = A.state.profile || {}, can = String(me.login_id || '').toUpperCase() === 'TCH030', cl0 = [];
    try { cl0 = must(await db.from('classes').select('*')); } catch (e) { try { cl0 = (await A.lookups(true)).classes || []; } catch (e2) {} }
    if (!cl0.length) { el.innerHTML = '<div class="empty">No classes found.</div>'; return; }
    var classes = cl0.slice().sort(function (a, b) { return (a.level || 0) - (b.level || 0) || String(a.name).localeCompare(String(b.name)); }), fi = 0;
    el.innerHTML = '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px" id="hft">' + HF.map(function (f, i) { return '<button class="btn sm" data-f="' + i + '" style="width:auto;min-width:0;padding:7px 12px;flex:none">' + f[1] + '</button>'; }).join('') + '</div>' +
      '<select id="hc" class="search">' + classes.map(function (c) { return '<option value="' + c.id + '">' + esc(A.nm(c)) + '</option>'; }).join('') + '</select><div id="hb"></div>';
    var rows = [], cur = {};
    async function draw() {
      var cid = $('#hc', el).value, hb = $('#hb', el), ccl = classes.filter(function (c) { return c.id === cid; })[0], f = hfOf(fi, ccl);
      if (!cid) { hb.innerHTML = '<div class="empty">Choose a class.</div>'; return; }
      el.querySelectorAll('#hft [data-f]').forEach(function (b) { var q = +b.getAttribute('data-f'); b.className = 'btn sm' + (q === fi ? ' primary' : ''); b.textContent = hfOf(q, ccl)[1]; });
      hb.innerHTML = '<div class="empty">Loading…</div>';
      try {
        rows = must(await db.from('students').select('id,full_name,roll_no').eq('class_id', cid).eq('status', 'active').order('roll_no').order('full_name'));
        cur = {}; if (rows.length) must(await db.from('student_health').select('*').in('student_id', rows.map(function (s) { return s.id; }))).forEach(function (r) { cur[r.student_id] = r; });
      } catch (e) { hb.innerHTML = '<p class="err">' + esc(/student_health/i.test((e && e.message) || '') ? 'Run SQL step 26 in Supabase first.' : A.errText(e)) + '</p>'; return; }
      if (!rows.length) { hb.innerHTML = '<div class="empty">No students in this class.</div>'; return; }
      hb.innerHTML = '<div class="note" style="margin:8px 0">' + esc(f[1]) + (f[2] === 'num' ? ' (' + f[3] + ')' : f[2] === 'ft' ? ' (feet and inches)' : '') + (can ? '' : ' – view only') + '</div>' +
        (can && f[2] === 'sel' ? '<button class="btn sm" id="hall" style="width:auto;min-width:0;margin-bottom:8px">Set all to “' + esc(f[3][0]) + '”</button>' : '') +
        rows.map(function (s) { var v = (cur[s.id] || {})[f[0]]; v = v == null ? '' : v;
          var q0 = f[2] === 'ft' ? ftIn(v) : null, ctl = f[2] === 'ft' ? '<span class="hv" data-id="' + s.id + '" data-ft="1" style="display:flex;gap:4px;align-items:center"><input class="hft" type="number" inputmode="numeric" min="0" max="7" value="' + (q0 ? q0.ft : '') + '" placeholder="ft" style="width:62px;text-align:center;font-weight:700"' + (can ? '' : ' disabled') + '><input class="hin" type="number" inputmode="decimal" step="0.5" min="0" max="11.5" value="' + (q0 && q0.inch ? q0.inch : '') + '" placeholder="in" style="width:62px;text-align:center;font-weight:700"' + (can ? '' : ' disabled') + '></span>' : f[2] === 'num' ? '<input class="hv" data-id="' + s.id + '" type="number" inputmode="decimal" step="0.1" min="0" value="' + esc(v) + '" placeholder="' + f[3] + '" style="width:110px;text-align:center;font-weight:700"' + (can ? '' : ' disabled') + '>' :
            '<select class="hv" data-id="' + s.id + '" style="width:150px"' + (can ? '' : ' disabled') + '><option value="">—</option>' + f[3].map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>';
          return '<div class="card row between" style="gap:8px;padding:8px 12px"><div style="flex:1;min-width:0"><b>' + esc(s.full_name) + '</b><div class="muted sm">Roll ' + esc(s.roll_no || '-') + '</div></div>' + ctl + '</div>'; }).join('') +
        (can ? '<button class="btn primary" id="hsv" style="margin-top:12px;width:100%">Save ' + esc(f[1]) + '</button>' : '');
      if ($('#hall', hb)) $('#hall', hb).onclick = function () { hb.querySelectorAll('select.hv').forEach(function (x) { x.value = f[3][0]; }); toast('Press Save to keep'); };
      if ($('#hsv', hb)) $('#hsv', hb).onclick = async function () {
        var out = []; hb.querySelectorAll('.hv').forEach(function (x) { var id = x.getAttribute('data-id'), v, old = (cur[id] || {})[f[0]]; old = old == null ? '' : String(old);
          if (x.getAttribute('data-ft')) { var a1 = parseFloat(x.querySelector('.hft').value) || 0, b1 = parseFloat(x.querySelector('.hin').value) || 0; v = a1 || b1 ? String(Math.round((a1 + b1 / 12) * 1000) / 1000) : ''; if (Math.abs((+v || 0) - toFt(old)) < 0.0005) return; } else { v = x.value.trim(); if (v === old) return; } var r = { student_id: id, updated_at: new Date().toISOString() }; r[f[0]] = v === '' ? null : (f[2] === 'num' || f[2] === 'ft' ? +v : v); out.push(r); });
        if (!out.length) return toast('Nothing changed');
        try { must(await db.from('student_health').upsert(out, { onConflict: 'student_id' })); toast('✓ Saved ' + out.length + ' students'); draw(); } catch (e) { toast(/student_health/i.test((e && e.message) || '') ? 'Run SQL step 26 in Supabase first.' : A.errText(e), true); }
      };
    }
    el.querySelectorAll('#hft [data-f]').forEach(function (b) { b.onclick = function () { fi = +b.getAttribute('data-f'); draw(); }; });
    $('#hc', el).onchange = draw; draw();
  };

  /* Symbol numbers: generate for every student of an exam, then edit any of them */
  V.symbolNos = async function (el) {
    A.skeleton(el);
    var lk = await A.lookups(true), exams = must(await db.from('exams').select('id,name,academic_year').order('created_at'));
    if (!exams.length) { el.innerHTML = '<div class="empty">Create an exam first (open “Marks entry” once).</div>'; return; }
    var classes = lk.classes.slice().sort(function (a, b) { return (a.level || 0) - (b.level || 0) || String(a.name).localeCompare(String(b.name)); });
    el.innerHTML = '<div class="note">Symbol numbers are made for the whole exam. Pick a class (or all classes), press <b>Generate</b>, change any number if needed, then <b>Save</b>. They print on the grade sheets.</div>' +
      '<select id="sx" class="search">' + exams.map(function (e) { return '<option value="' + e.id + '">' + esc(e.name) + '</option>'; }).join('') + '</select><select id="scl" class="search"><option value="">All classes</option>' + classes.map(function (c) { return '<option value="' + c.id + '">' + esc(A.nm(c)) + '</option>'; }).join('') + '</select>' +
      '<div class="card"><div class="row" style="gap:8px"><div style="flex:1"><label>Start from</label><input id="sst" type="number" value="1001" style="width:100%"></div><div style="flex:1"><label>Prefix (optional)</label><input id="spf" type="text" placeholder="e.g. A-" style="width:100%"></div></div>' +
      '<label class="row" style="gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="spc"> Start every class from a new hundred (1001, 1101, 1201…)</label>' +
      '<div class="row" style="gap:8px"><button class="btn" id="sgen" style="flex:1">⚙️ Generate</button><button class="btn primary" id="ssv" style="flex:1">Save</button></div></div><div id="sl"></div>';
    var studs = [], cur = {};
    async function draw() {
      var xid = $('#sx', el).value, sl = $('#sl', el); sl.innerHTML = '<div class="empty">Loading…</div>';
      try {
        studs = must(await db.from('students').select('id,full_name,roll_no,class_id').eq('status', 'active').order('roll_no').order('full_name'));
        cur = {}; must(await db.from('exam_symbols').select('student_id,symbol_no').eq('exam_id', xid)).forEach(function (r) { cur[r.student_id] = r.symbol_no; });
      } catch (e) { sl.innerHTML = '<p class="err">' + esc(/exam_symbols/i.test((e && e.message) || '') ? 'Run SQL step 20 in Supabase first.' : A.errText(e)) + '</p>'; return; }
      var pick = $('#scl', el).value;
      sl.innerHTML = classes.filter(function (c) { return !pick || c.id === pick; }).map(function (c) {
        var ss = studs.filter(function (s) { return s.class_id === c.id; }); if (!ss.length) return '';
        return '<h4 style="margin:14px 2px 6px">' + esc(A.nm(c)) + ' <span class="muted sm">(' + ss.length + ')</span></h4>' + ss.map(function (s) { return '<div class="card row between" style="gap:8px;padding:8px 12px"><div style="flex:1;min-width:0"><b>' + esc(s.full_name) + '</b><div class="muted sm">Roll ' + esc(s.roll_no || '-') + '</div></div><input class="sy" data-id="' + s.id + '" type="text" value="' + esc(cur[s.id] || '') + '" placeholder="—" style="width:110px;text-align:center;font-weight:700"></div>'; }).join('');
      }).join('') || '<div class="empty">No students.</div>';
    }
    $('#sx', el).onchange = draw; $('#scl', el).onchange = function () { draw(); };
    $('#sgen', el).onclick = function () {
      var n = parseInt($('#sst', el).value, 10) || 1, pf = $('#spf', el).value || '', hund = $('#spc', el).checked, k = 0;
      var pick = $('#scl', el).value;
      classes.filter(function (c) { return !pick || c.id === pick; }).forEach(function (c, ci) {
        var ss = studs.filter(function (s) { return s.class_id === c.id; }); if (!ss.length) return;
        if (hund && k) n = (Math.floor((n - 1) / 100) + 1) * 100 + ((parseInt($('#sst', el).value, 10) || 1) % 100); k++;
        ss.sort(function (a, b) { return (parseInt(a.roll_no, 10) || 9999) - (parseInt(b.roll_no, 10) || 9999) || String(a.full_name).localeCompare(String(b.full_name)); }).forEach(function (s) { var i = el.querySelector('.sy[data-id="' + s.id + '"]'); if (i) i.value = pf + (n++); });
      });
      toast('Generated – check, then press Save');
    };
    $('#ssv', el).onclick = async function () {
      var rows = [], seen = {}, dup = [], xid = $('#sx', el).value;
      el.querySelectorAll('.sy').forEach(function (i) { var v = i.value.trim(); i.style.borderColor = ''; if (!v) return; if (seen[v]) { dup.push(v); i.style.borderColor = '#d33'; } seen[v] = 1; rows.push({ exam_id: xid, student_id: i.getAttribute('data-id'), symbol_no: v, updated_at: new Date().toISOString() }); });
      if (dup.length && !confirm('Same symbol number used twice: ' + dup.slice(0, 5).join(', ') + '. Save anyway?')) return;
      try {
        var gone = []; el.querySelectorAll('.sy').forEach(function (i) { if (!i.value.trim() && cur[i.getAttribute('data-id')]) gone.push(i.getAttribute('data-id')); });
        if (gone.length) must(await db.from('exam_symbols').delete().eq('exam_id', xid).in('student_id', gone));
        if (rows.length) must(await db.from('exam_symbols').upsert(rows, { onConflict: 'exam_id,student_id' }));
        toast('✓ Saved ' + rows.length + ' symbol numbers'); draw();
      } catch (e) { toast(/exam_symbols/i.test((e && e.message) || '') ? 'Run SQL step 20 in Supabase first.' : A.errText(e), true); }
    };
    draw();
  };
  V.resultsLedger = async function (el) {
    A.skeleton(el);
    var lk = await A.lookups(true), exams = must(await db.from('exams').select('id,name,exam_type,academic_year').order('created_at'));
    if (A.state.profile.role === 'teacher') {   // class teachers: view and print only, for their own class
      var mine = await A.ctClasses(); lk = Object.assign({}, lk, { classes: lk.classes.filter(function (c) { return mine.indexOf(c.id) >= 0; }) });
      if (!lk.classes.length) { el.innerHTML = '<div class="empty">Only the class teacher can open the ledger and grade sheets of a class.</div>'; return; }
    }
    if (!exams.length || !lk.classes.length) { el.innerHTML = '<div class="empty">Open “Marks entry” once first (it creates the exams and subjects), and add classes.</div>'; return; }
    el.innerHTML = '<div class="note">Pick an exam and a class. Tap <b>Print grade sheets</b> to see and print them (two per page), or tap one student to see only that sheet. You can also or <b>download the ledger</b> (whole class in one Excel/CSV file).</div>'+'<select id="rx" class="search">' + exams.map(function (e) { return '<option value="' + e.id + '">' + esc(e.name) + '</option>'; }).join('') + '</select><select id="rc" class="search">' + lk.classes.map(function (c) { return '<option value="' + c.id + '">' + esc(A.nm(c)) + '</option>'; }).join('') + '</select><div id="ro"></div>';
    async function draw() {
      var ex = exams.filter(function (e) { return e.id === $('#rx', el).value; })[0], mid = isMid(ex), box = $('#ro', el); box.innerHTML = '<div class="empty">Loading…</div>';
      try {
        var D = await load(ex, $('#rc', el).value);
        if (!D.items.length) { box.innerHTML = '<div class="empty">No students in this class.</div>'; return; }
        box.innerHTML = '<div class="row" style="margin:10px 0"><button class="btn primary" id="rp">Print grade sheets</button><button class="btn" id="rl">Download ledger (Excel)</button></div>' +
          '<div class="muted sm">' + (D.rule.verified === false ? 'Grading table not verified – check Grading rules. ' : '') + (mid ? 'Mid-term: one grade per subject, half credit hours.' : 'Terminal: theory + internal marks, weighted by credit hours.') + '</div>' +
          D.items.map(function (it, ix) { var r = it.res; return '<div class="card row between" data-one="' + ix + '" style="cursor:pointer"><div><b>' + esc(it.s.full_name) + '</b><div class="muted sm">' + (r.complete ? r.percentage + '% · GPA ' + f2(r.gpa) : 'Marks missing in ' + r.missing_count + ' subject(s)') + '</div></div><span class="chip ' + (r.result === 'PASS' ? 'ok' : 'bad') + '">' + (it.rank ? '#' + it.rank + ' ' : '') + r.result + '</span></div>'; }).join('');
        var isT = A.state.profile.role === 'teacher';   // class teachers only view / print / download
        box.insertAdjacentHTML('afterbegin', (isT ? '' : '<div class="note">' + (D.pending ? '<b>' + D.pending + '</b> marks are waiting for approval. Results can be published only when all marks are approved.' : 'All marks are approved. You can publish the results to parents.') + '</div><div class="row" style="margin-bottom:10px">' + (D.pending ? '<button class="btn primary" id="rap" style="flex:1">Approve all marks</button>' : '') + '<button class="btn primary" id="rpub" style="flex:1">Publish to parents</button></div>'));
        if ($('#rap', box)) $('#rap', box).onclick = async function () { try { must(await db.from('marks').update({ status: 'approved' }).eq('exam_id', ex.id).in('student_id', D.sids)); toast('✓ Approved'); draw(); } catch (e) { toast(A.errText(e), true); } };
        if ($('#rpub', box)) $('#rpub', box).onclick = function () { V.gradeSheets(el); };
        var showSheets = function (items) { try { printSheets(items.map(function (it) { return sheetHtml(D, ex, mid, it); }).join(''), 'Grade sheets – ' + (D.cls.name || '')); } catch (e) { toast('Grade sheet error: ' + (e && e.message || e), true); } };
        $('#rp', box).onclick = function () { showSheets(D.items); };
        box.querySelectorAll('[data-one]').forEach(function (c) { c.onclick = function () { showSheets([D.items[+c.getAttribute('data-one')]]); }; });
        $('#rl', box).onclick = async function () { try { await ledgerXlsx(D, ex); } catch (e) { toast(A.errText(e), true); } };
      } catch (e) { box.innerHTML = '<p class="err">' + esc(A.errText(e)) + '</p>'; }
    }
    $('#rx', el).onchange = draw; $('#rc', el).onchange = draw; draw();
  };
  function isMid(e) { return /mid/i.test((e.name || '') + ' ' + (e.exam_type || '')); }
})();
