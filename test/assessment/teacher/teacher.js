/* Angolon Teacher Assessment: teacher-controlled, evidence-recording assessment for one student at a time.
   Teacher reads prompts and judges answers; the student does not operate the screen. Nothing is sent to any server.
   Records live in this browser (localStorage) and are filed as files: to a chosen folder (e.g. the Google Drive for Desktop folder) when the browser allows it, otherwise as downloads.
   Untested material stays "not tested", never "incorrect". No CEFR level is assigned; only indicative evidence by item band is shown for the teacher to review. */
(function(){
  const A = window.Angolon, C = window.AsCommon, h = C.h, tr = C.tr, T = window.ANGOLON_TEACHER;
  const KEY = 'angolon.teacher.v1', SCHEMA = 'angolon.teacher-assessment.v1';
  const MK = Object.fromEntries(T.MARKS.map(m => [m.k, m]));
  /* Illustrated scenes (V13): preferred illustrations, checked hotspots and teacher ladders replace the emoji placeholders. Old emoji coordinates are never reused. */
  const SCN = window.ANGOLON_SCENES || {};
  T.SCENES.forEach(sc => { const d = SCN[sc.k]; if (!d) return; sc.img = d.img; sc.ladderX = d.ladder; sc.notesX = d.notes; sc.audit = d.audit; /* the private ladders are decrypted later with the teacher's passphrase */ sc.obj = sc.obj.map(o => { const v = d.hot[o.en]; return Object.assign({}, o, {hx:v ? v[0] : null, hy:v ? v[1] : null, off:!v}); }); });
  const lang = () => (A && A.lang && A.lang()) || 'hu';
  const L = o => lang() === 'en' ? o.en : (o.hu || o.en);
  const now = () => Date.now();
  const iso = t => new Date(t).toISOString();
  const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'student';
  const uid = () => 'TA-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const hash = s => parseInt(C.fnv(String(s)), 16);


  /* Private teacher guidance (picture question ladders, hints, audit notes) ships encrypted. Without the passphrase the tool still works with the built-in generic picture questions. Needs HTTPS or localhost (browser rule for the crypto functions). */
  const ENC = window.ANGOLON_SCENES_ENC, b64d = x => Uint8Array.from(atob(x), c => c.charCodeAt(0));
  async function decryptGuidance(pass){
    if (!ENC || !pass || !(window.crypto && crypto.subtle)) return false;
    try { const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({name:'PBKDF2', salt:b64d(ENC.salt), iterations:ENC.iter, hash:'SHA-256'}, km, {name:'AES-GCM', length:256}, false, ['decrypt']);
      const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:b64d(ENC.iv)}, key, b64d(ENC.ct))));
      T.SCENES.forEach(sc => { const x = d[sc.k]; if (x) { sc.ladderX = x.ladder; sc.notesX = x.notes; sc.audit = x.audit; } }); return true; } catch(e){ return false; }
  }
  async function unlockGuidance(pass, remember){ const okk = await decryptGuidance(pass); ui.unlocked = okk; if (okk) { try { sessionStorage.setItem('angolon.ta.pass', pass); if (remember) localStorage.setItem('angolon.ta.pass', pass); } catch(e){} } return okk; }
  const savedPass = () => { try { return sessionStorage.getItem('angolon.ta.pass') || localStorage.getItem('angolon.ta.pass') || ''; } catch(e){ return ''; } };
  const lockForget = () => { try { sessionStorage.removeItem('angolon.ta.pass'); localStorage.removeItem('angolon.ta.pass'); } catch(e){} location.reload(); };
  /* ---------- storage ---------- */
  const blank = () => ({students:{}, sessions:{}, current:null});
  let DB; try { DB = JSON.parse(localStorage.getItem(KEY) || 'null') || blank(); } catch(e){ DB = blank(); }
  let S = null;
  const ui = {view:'home', cat:'warmup', mi:0, idx:0, scene:'living', sel:null, auto:true, hideT:false, labels:false, gsrc:'level', gcat:'', msg:'', folder:null, folderMsg:'', mode:(function(){ try { return localStorage.getItem('angolon.teacher.mode') === 'teacher' ? 'teacher' : 'shared'; } catch(e){ return 'shared'; } })(), smeth:'recog', sceneMode:'questions', allowAmb:false, peek:false, noteOpen:false, noteVerbatim:false, how:false, legend:false, help:false, reveal:false, sheet:null, qShow:{}, unlocked:false, unlockMsg:''};
  function persist(){ try { if (S) { S.updatedAt = now(); DB.sessions[S.id] = S; DB.current = S.id; } localStorage.setItem(KEY, JSON.stringify(DB)); return true; } catch(e){ ui.msg = 'Could not save in this browser: ' + e.message; return false; } }
  function closeSeg(t){ const g = S.segments[S.segments.length - 1]; if (g && !g.end) g.end = t; }
  function openSeg(){ S.segments.push({start:now(), end:null}); }
  const durMs = s => s.segments.reduce((a, g) => a + ((g.end || (s.status === 'active' ? now() : g.start)) - g.start), 0);
  const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 1 ? '< 1 min' : m + ' min'; };
  function newSession(st){
    const t = now();
    S = {id:uid(), schema:SCHEMA, studentId:st.id, studentLabel:st.label, age:st.age, level:st.level, status:'active', createdAt:t, startedAt:t, endedAt:null, wisprRef:'', rec:{}, obs:[], custom:[], skills:{}, segments:[{start:t, end:null}], summary:'', review:{}, log:[], filed:{}, secLog:[], pos:{}, rung:{}, planMin:st.planMin || null, curSec:'warmup', mode:st.mode || 'shared', schemaRevision:2};
    S.secLog.push({k:'warmup', start:t, end:null}); ui.idle = false; lastAct = t; lastTick = t; ui.cat = 'warmup'; ui.idx = 0; ui.mi = 0; ui.sel = null; ui.labels = false; ui.peek = false; ui.reveal = false;
    persist();
  }
  /* Older saved sessions (3 Dec) lack the newer fields: add them without changing or dropping any existing evidence. */
  function normalise(x){ x.secLog = x.secLog || []; x.pos = x.pos || {}; x.rung = x.rung || {}; x.curSec = x.curSec || 'warmup'; x.planMin = x.planMin || null; x.obs = x.obs || []; x.custom = x.custom || []; x.log = x.log || []; return x; }
  function resume(id){
    S = DB.sessions[id]; if (!S) return; normalise(S);
    const t0 = S.updatedAt || now();
    if (S.status === 'active') { const g = S.segments[S.segments.length - 1]; if (g && !g.end) g.end = t0; const q = S.secLog[S.secLog.length - 1]; if (q && !q.end) q.end = t0; }
    S.status = 'active'; S.endedAt = null; ui.idle = false; lastAct = now(); lastTick = now(); openSeg(); log('resumed');
    ui.cat = S.curSec || 'warmup'; const p = S.pos[ui.cat]; ui.idx = p ? p.idx : 0; ui.mi = p ? p.mi : 0; ui.sel = p ? p.sel : null; if (ui.cat === '_grammar' && p) { ui.gsrc = p.gsrc || 'level'; ui.gcat = p.gcat || ''; } ui.labels = false; ui.peek = false; ui.reveal = false;
    S.secLog.push({k:ui.cat, start:now(), end:null}); persist();
  }
  const log = (e, d) => { S.log.push({t:now(), e, d:d || ''}); };
  function pause(){ ui.idle = false; if (!ui.idleClosed) { closeSeg(now()); closeSec(now()); } S.status = 'paused'; log('paused'); persist(); fileAll('pause'); }
  function finish(){ ui.idle = false; closeSeg(now()); closeSec(now()); S.status = 'finished'; S.endedAt = now(); log('finished'); persist(); ui.view = 'report'; fileAll('finish'); }

  /* ---------- records ---------- */
  const R = k => S.rec[k] || null;
  function setRec(k, patch, meta){
    const r = S.rec[k] = Object.assign({}, S.rec[k] || {}, patch, {t:now()});
    if (meta) r.meta = meta;
    if (r.m === 'nt' && !r.ans && !r.note && !(r.tags && r.tags.length) && !r.reasoning && !r.afterAns && !(r.attempts && r.attempts.length) && !r.unclear && !r.flag && !r.comm) delete S.rec[k];
    persist(); return r;
  }
  const markOf = k => (S.rec[k] && S.rec[k].m) || 'nt';
  /* ---------- attempt history (evidence is appended, never overwritten) ---------- */
  const attemptsOf = r => (r && r.attempts) ? r.attempts : (r && r.m && r.m !== 'nt' ? [{t:r.t, m:r.m, kind:'initial', legacy:true}] : []);
  const liveOf = r => attemptsOf(r).filter(x => !x.voided);
  const initOf = r => { const l = liveOf(r); return l.length ? l[0].m : ((r && !r.attempts && r.m) || 'nt'); };
  function kindFor(r, m, nLive){ if (!nLive) return 'initial'; if ((r.tags || []).some(t => t.k === 'selfcorr') && m === 'ind') return 'self-correction'; return m === 'ind' ? 'later-independent' : m === 'rep' ? 'repetition' : m === 'ass' ? 'assisted' : 'retry'; }
  /* A new mark adds an attempt. "Not tested" never creates evidence. */
  function applyMark(key, m, meta, extra){
    const r = S.rec[key] || {}; if (m === 'nt') { log('skip', key); persist(); return; }
    const at = attemptsOf(r).slice(), nLive = at.filter(x => !x.voided).length;
    const comm = (extra && extra.comm) || null;
    const acc = (extra && extra.acc) || null;
    const att = {t:now(), m, kind:kindFor(r, m, nLive), comm, acc, sec:ui.cat, n:at.length + 1}; if (extra && extra.chosen != null) { att.chosen = extra.chosen; att.auto = true; } at.push(att);
    const patch = {attempts:at, m, comm:comm || r.comm || null, accuracy:acc || r.accuracy || null}; if (extra && extra.chosen != null) { if (!r.ans) patch.ans = extra.chosen; else if (nLive) patch.afterAns = extra.chosen; } setRec(key, patch, meta);
  }
  function undoMark(key){
    const r = S.rec[key]; if (!r) return; const at = attemptsOf(r).map(x => Object.assign({}, x));
    for (let i = at.length - 1; i >= 0; i--) if (!at[i].voided) { at[i].voided = true; at[i].voidedAt = now(); break; }
    const live = at.filter(x => !x.voided); setRec(key, {attempts:at, m:live.length ? live[live.length - 1].m : 'nt'}); log('undo', key);
  }
  const DERIVE = {acc:'ind', err:'ind', part:'part', help:'ass', none:'inc'};
  /* Communicative success is separate from assistance and accuracy. */
  function applyComm(key, c, meta){
    const r = S.rec[key] || {}, at = attemptsOf(r).map(x => Object.assign({}, x));
    if (!at.filter(x => !x.voided).length) { applyMark(key, DERIVE[c], meta, {comm:c}); setRec(key, {comm:c, commDerivedMark:true}, meta); return; }
    for (let i = at.length - 1; i >= 0; i--) if (!at[i].voided) { at[i].comm = c; break; }
    setRec(key, {attempts:at, comm:c}, meta);
  }
  const toggleFlag = (key, meta) => { const r = S.rec[key] || {}; setRec(key, {flag:!r.flag}, meta); };
  const toggleUnclear = (key, meta) => { const r = S.rec[key] || {}; setRec(key, {unclear:!r.unclear}, meta); };

  /* ---------- sections, timing ---------- */
  function secName(a){
    if (a === 'warmup') return tr('Warm-up','Bemelegítés'); if (a.startsWith('conv:')) { const f = T.FLOW.find(x => x.k === a.slice(5)); return f ? L(f) : a; }
    if (a.startsWith('scene:')) { const s2 = T.SCENES.find(x => x.k === a.slice(6)); return s2 ? L(s2) : a; } if (a.startsWith('skill:')) { const s2 = T.SKILLS.find(x => x.k === a.slice(6)); return s2 ? L(s2) : a; }
    if (a === '_grammar') return ui.gsrc === 'library' ? tr('Library','Könyvtár') : tr('Grammar','Nyelvtan'); if (a === '_notes') return tr('Notes','Jegyzetek'); if (a === '_review') return tr('Review','Áttekintés'); if (a === '_flow') return tr('Conversation sections','Beszélgetés szakaszok'); if (a === 'custom') return tr('My questions','Saját kérdések');
    const c = cat(a); return c ? L(c).split(' (')[0].split(':')[0].split(', ')[0] : a;
  }
  function closeSec(t){ const g = S.secLog[S.secLog.length - 1]; if (g && !g.end) g.end = t; }
  function enterSec(a){ const t = now(); closeSec(t); if (S.status === 'active') S.secLog.push({k:a, start:t, end:null}); S.curSec = a; }
  const secMs = (s, k) => (s.secLog || []).filter(g => !k || g.k === k).reduce((a, g) => a + ((g.end || (s.status === 'active' ? now() : g.start)) - g.start), 0);
  const fmtMS = ms => { ms = Math.max(0, Math.floor(ms / 1000)); const h2 = Math.floor(ms / 3600), m = Math.floor(ms % 3600 / 60), sec = ms % 60, p2 = n => String(n).padStart(2, '0'); return (h2 ? h2 + ':' : '') + p2(m) + ':' + p2(sec); };
  function clocks(){ if (!S) return {}; const el = durMs(S), plan = S.planMin ? S.planMin * 60000 : 0; return {el:fmtMS(el), sec:fmtMS(secMs(S, S.curSec)), rem:plan ? (el <= plan ? fmtMS(plan - el) : '+' + fmtMS(el - plan)) : '', plan:plan ? fmtMS(plan) : ''}; }
  /* Timing counts only active teaching time: it stops after 10 minutes without any touch or key (and when the computer sleeps), and restarts on the next touch. This fixes timers that kept running while a tab was left open. */
  const IDLE_MS = window.ANGOLON_IDLE_MS || 600000; let lastTick = now(), lastAct = now();
  function noteActivity(){ lastAct = now(); if (ui.idle && S && S.status === 'active') { ui.idle = false; const t = now(); openSeg(); S.secLog.push({k:S.curSec, start:t, end:null}); log('active again'); persist(); const b = document.getElementById('ta-idle'); if (b) b.remove(); } }
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => document.addEventListener(ev, noteActivity, {passive:true, capture:true}));
  function guardTime(){
    if (!S || S.status !== 'active' || ui.idle) { lastTick = now(); return; } const t = now();
    if (t - lastTick > 120000) { closeSeg(lastTick); closeSec(lastTick); log('time gap (computer asleep or tab frozen)', Math.round((t - lastTick) / 60000) + ' min not counted'); openSeg(); S.secLog.push({k:S.curSec, start:t, end:null}); persist(); }
    else if (ui.view === 'run' && t - lastAct > IDLE_MS) { ui.idle = true; const cut = Math.min(t, lastAct + 180000); closeSeg(cut); closeSec(cut); log('idle', 'no activity for ' + Math.round(IDLE_MS / 60000) + ' min'); persist(); render(); }
    lastTick = t;
  }
  function tick(){ guardTime(); if (!S || ui.view !== 'run') return; const c = clocks(); const set = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== v) e.textContent = v; }; set('t-el', c.el); set('t-sec', c.sec); set('t-rem', c.rem); set('t-secname', secName(ui.cat)); }
  setInterval(tick, 500);

  /* ---------- areas: position memory, per-area difficulty ---------- */
  const isVocab = a => !!cat(a);
  const isConv = a => a === 'warmup' || a.startsWith('conv:');
  const rungKey = a => a.startsWith('scene:') ? 'scene' : isConv(a) ? a : a === '_grammar' ? 'grammar' : '';
  const ageStart = () => ({'4-6':1, '7-10':1, '11-14':2, '15-17':2, '18+':3}[S.age] || 1);
  function rungOf(a){
    if (isVocab(a)) { const c = cat(a); return (c.letters || c.phonics) ? Math.min(3, ui.mi + 1) : tierOf(c, Math.min(ui.idx, c.w.length - 1)); }
    if (isConv(a)) return (S.rung && S.rung[a]) || (S.age === '4-6' ? 1 : 2);
    const k = rungKey(a); return k ? ((S.rung && S.rung[k]) || (k === 'scene' ? (ageStart() > 1 ? 2 : 1) : ageStart())) : 0;
  }
  const maxRung = a => isVocab(a) ? 3 : 4;
  function savePos(){ if (!S) return; S.pos = S.pos || {}; S.pos[ui.cat] = {idx:ui.idx, mi:ui.mi, sel:ui.sel, gsrc:ui.gsrc, gcat:ui.gcat}; }
  /* Entering an area restores the last position there; teaching labels and the prompt peek never carry over. */
  function setArea(a){
    savePos(); ui.cat = a; const p = (S.pos || {})[a]; ui.idx = p ? p.idx : 0; ui.mi = p ? p.mi : 0; ui.sel = p ? p.sel : null;
    if (a === '_grammar' && p) { ui.gsrc = p.gsrc || ui.gsrc; ui.gcat = p.gcat || ''; }
    ui.labels = false; ui.peek = false; ui.reveal = false; ui.msg = ''; ui.noteOpen = false; if (S.status === 'active') enterSec(a); persist(); render();
  }
  const convFill = q => q.replace(/\{sw\}/g, S.age === '18+' ? 'work' : S.age === '15-17' ? 'school or work' : 'school');
  function convList(a){ const r = rungOf(a); if (a === 'warmup') return T.WARM.map((v, i) => ({q:convFill(v[r - 1]), i, rung:r})); const sec = a.slice(5); return (T.CONV[sec] ? T.CONV[sec][r - 1] : []).map((q, i) => ({q:convFill(q), i, rung:r})); }
  const convKey = (a, it) => 'f:' + (a === 'warmup' ? 'warmup' : a.slice(5)) + ':' + it.rung + ':' + it.i;
  function rungLabel(a, r){
    if (isVocab(a)) { const c = cat(a); if (c.letters || c.phonics) { const m = methodsFor(c)[ui.mi]; return m ? L(m) : ''; } const t = (T.TIERS[a] || T.TIERS._)[r - 1]; return t ? L(t) : ''; }
    if (isConv(a)) return L(T.CONV_RUNGS[r - 1]); if (a.startsWith('scene:')) return L(T.SCENE_RUNGS[r - 1]);
    if (a === '_grammar') return ui.gsrc === 'library' ? tr('Authentic recurring mistakes: choose an area','Tipikus hibák: válassz területet') : L(T.GRAM_RUNGS[r - 1]);
    if (a.startsWith('skill:')) return tr('Prompt ','Feladat ') + (ui.idx + 1); return '';
  }
  /* Easier / Harder: present a simpler or more demanding item within the current area. The teacher stays in control; nothing is global. */
  function shift(d){
    const a = ui.cat; ui.labels = false; ui.peek = false; ui.reveal = false;
    if (a.startsWith('skill:')) { const sk = T.SKILLS.find(x => x.k === a.slice(6)); const n = Math.max(0, Math.min(sk.prompts.length - 1, ui.idx + d)); if (n === ui.idx) ui.msg = d < 0 ? tr('This is the first prompt.','Ez az első feladat.') : tr('This is the last prompt.','Ez az utolsó feladat.'); else { ui.idx = n; ui.msg = ''; } savePos(); persist(); render(); return; }
    if (isVocab(a)) {
      const c = cat(a);
      if (c.letters || c.phonics) { const ms = methodsFor(c), n = Math.max(0, Math.min(ms.length - 1, ui.mi + d)); if (n === ui.mi) ui.msg = d < 0 ? tr('Already the simplest way to ask this.','Ez a legegyszerűbb kérdezési mód.') : tr('Already the most demanding way to ask this.','Ez a legnehezebb kérdezési mód.'); else { ui.mi = n; ui.msg = ''; } }
      else {
        const m = vocabModel(c).m, t0 = tierOf(c, ui.idx), t1 = Math.max(1, Math.min(3, t0 + d));
        if (t1 === t0) ui.msg = d < 0 ? tr('Already the simplest words here.','Ezek már a legegyszerűbb szavak.') : tr('Already the most demanding words here.','Ezek már a legnehezebb szavak.');
        else { const idxs = c.w.map((w, i) => i).filter(i => tierOf(c, i) === t1); ui.idx = idxs.find(i => !S.rec[vkey(c, c.w[i], m)]) ?? idxs[0]; ui.msg = ''; }
      }
      savePos(); log('shift', a + ':' + d); persist(); render(); return;
    }
    const k = rungKey(a); if (!k) { ui.msg = tr('No difficulty steps in this area.','Itt nincsenek nehézségi lépcsők.'); render(); return; }
    if (a === '_grammar' && ui.gsrc === 'library') { ui.msg = tr('The Library has no levels: choose an area instead.','A könyvtárnak nincsenek szintjei: válassz területet.'); render(); return; }
    const r0 = rungOf(a), r1 = Math.max(1, Math.min(maxRung(a), r0 + d));
    if (r1 === r0) ui.msg = d < 0 ? tr('Already the simplest step here.','Ez már a legegyszerűbb lépcső.') : tr('Already the most demanding step here.','Ez már a legnehezebb lépcső.');
    else { S.rung[k] = r1; ui.idx = isConv(a) ? Math.min(ui.idx, Math.max(0, convList(a).length - 1)) : (a.startsWith('scene:') ? Math.min(ui.idx, sceneItems(T.SCENES.find(x => x.k === a.slice(6)), r1).length - 1) : 0); ui.msg = ''; }
    savePos(); log('shift', a + ':' + d); persist(); render();
  }
  function setRung(a, r){ const k = rungKey(a); if (!k) return; S.rung[k] = r; ui.idx = 0; savePos(); persist(); render(); }

  /* ---------- content helpers ---------- */
  const cat = k => T.CATS.find(c => c.k === k);
  const tierOf = (c, i) => i < c.w.length / 3 ? 1 : i < 2 * c.w.length / 3 ? 2 : 3;
  function methodsFor(c){
    if (c.letters) return T.LETTER_METHODS; if (c.phonics) return T.PHONICS_METHODS;
    if (c.k === 'instructions') return [{k:'act', ab:'rec', en:'Physical response to the spoken instruction', hu:'Mozgásos válasz a szóbeli utasításra', say:w => 'Say aloud: “' + w.en + '” — the student performs it (do not demonstrate).'}];
    if (c.k === 'personal') return [{k:'ans', ab:'prod', en:'Spoken answer to the question', hu:'Szóbeli válasz a kérdésre', say:w => 'Ask: “' + w.en + '”'}];
    return T.METHODS;
  }
const SW = {red:'#e0302b', blue:'#2a62d6', yellow:'#f6cf1d', green:'#2b9a48', orange:'#f58a1f', purple:'#8a3fb8', pink:'#f78fb3', brown:'#7a4a24', black:'#161616', white:'#ffffff', grey:'#8c9096', gold:'#d4a017', silver:'#c0c4c9', 'light blue':'#8fd0f2', 'dark green':'#14532d', turquoise:'#1fb6b0', beige:'#e6d5b0', 'navy blue':'#0f2a5c', maroon:'#7b1e2b', 'lime green':'#8fd12b'};
  const picOf = (c, w) => c.k === 'colors' && SW[w.en] ? h('span', {style:'display:inline-block;width:1.1em;height:1.1em;border-radius:.2em;border:1px solid #bbb;vertical-align:-.15em;background:' + SW[w.en]}) : w.pic;
  const vkey = (c, w, m) => 'v:' + c.k + ':' + w.en + ':' + m.k;
  const AB = {rec:['Receptive','Befogadó'], prod:['Productive','Kifejező']};
  function distract(c, i, n){ const out = []; for (const strict of [true, false]) { let j = 1; while (out.length < n && j < 80) { const k = (i + j * 7 + hash(c.k)) % c.w.length; if (k !== i && !out.includes(k) && c.w[k].pic !== c.w[i].pic && (!strict || c.letters || c.phonics || !isAmb(c, c.w[k]))) out.push(k); j++; } } return out; }
  const order = (arr, seed) => arr.map((x, i) => [hash(seed + ':' + i), x]).sort((a, b) => a[0] - b[0]).map(p => p[1]);

  /* ---------- UI atoms ---------- */
  const btn = (txt, fn, cls, attrs) => h('button', Object.assign({type:'button', class:'ta-btn ' + (cls || ''), onclick:fn}, attrs || {}), txt);
  const render = () => { const root = document.getElementById('as-root'); if (!root) return; setTimeout(pushStudent, 0); const vk = ui.view + '|' + ui.cat + '|' + ui.sheet; const y = (vk.split('|').slice(0, 2).join('|') === (render.last || '').split('|').slice(0, 2).join('|')) ? window.scrollY : 0; render.last = vk; root.innerHTML = ''; root.classList.toggle('ta-hide', !!ui.hideT && ui.view === 'run'); root.append(...[ui.view === 'home' ? home() : S ? (ui.view === 'report' ? report() : run()) : home(), ui.help ? helpPanel() : null, ui.view === 'run' && ui.sheet === 'menu' ? menuSheet() : null, ui.view === 'run' && ui.sheet === 'topics' ? topicsSheet() : null].flat().filter(Boolean)); document.body.classList.toggle('ta-noscroll', !!(ui.sheet && ui.view === 'run')); window.scrollTo(0, y); };
  const go = v => { ui.view = v; render(); };


  const langSw = () => h('span', {class:'ta-lang', role:'group', 'aria-label':'Language'}, ...[['en', 'EN'], ['hu', 'HU']].map(x => h('button', {type:'button', class:'ta-sm' + (lang() === x[0] ? ' on' : ''), 'data-setlang':x[0], title:x[0] === 'en' ? 'English' : 'Magyar'}, x[1])));
  /* ---------- built-in help: enough to run a lesson without a manual ---------- */
  function guideSteps(){ return [
    [tr('1. Start','1. Indítás'), tr('Type the student’s name or code, choose the age group and a planned time (it is only a guide), then press “Begin assessing”. The first screen is a friendly warm-up conversation.','Írd be a tanuló nevét vagy kódját, válassz korcsoportot és tervezett időt (csak útmutató), majd nyomd meg a „Felmérés indítása” gombot. Az első képernyő egy barátságos bemelegítő beszélgetés.')],
    [tr('2. Ask','2. Kérdezz'), tr('Read the question on the screen, or say the word. The line under it tells the student what to do. The student answers aloud, points, reads or acts; they never need to touch the screen.','Olvasd fel a képernyőn lévő kérdést, vagy mondd ki a szót. Az alatta lévő sor megmondja a tanulónak, mit tegyen. A tanuló szóban válaszol, mutat, olvas vagy cselekszik; a képernyőhöz nem kell nyúlnia.')],
    [tr('3. Mark','3. Jelölj'), tr('Press one of the four marks: ✓ answered correctly · ~ got the idea across, with mistakes · ＋ needed help · ○ could not answer yet. “Skip” leaves the item untested (never counted as wrong). Keys: a s d f.','Nyomd meg a négy jelölés egyikét: ✓ helyesen válaszolt · ~ az üzenet átment, hibákkal · ＋ segítség kellett · ○ még nem tudott válaszolni. A „Kihagy” az elemet nem tesztelt állapotban hagyja (soha nem hiba). Billentyűk: a s d f.')],
    [tr('4. Move','4. Haladj'), tr('Back and Next move through items. Easier and Harder swap the question for a simpler or harder one in the same section. “Jump to section” and “More” open every section: conversation, numbers, colours, animals, objects, letters, sounds, picture scenes, grammar, reading, listening, writing.','A Vissza és Következő lépked az elemek között. A Könnyebb és Nehezebb egyszerűbb vagy nehezebb kérdésre cserél ugyanabban a szakaszban. Az „Ugrás szakaszra” és a „Továbbiak” minden szakaszt megnyit: beszélgetés, számok, színek, állatok, tárgyak, betűk, hangok, képjelenetek, nyelvtan, olvasás, hallás utáni értés, írás.')],
    [tr('5. Prompt and notes','5. Kérdés és jegyzet'), tr('“Prompt” shows the word or question for 6 seconds (the student may see it). ✎ Note saves the exact words the student said; saved notes stay hidden. 💡 Suggest next jumps to something not yet tested.','A „Kérdés” 6 másodpercre megmutatja a szót vagy kérdést (a tanuló láthatja). A ✎ Jegyzet elmenti a tanuló pontos szavait; a mentett jegyzetek rejtettek maradnak. A 💡 Javaslat a következő nem tesztelt elemre ugrik.')],
    [tr('6. Pictures','6. Képek'), tr('Open a picture scene. Tap something in the picture, ask about it, then mark. Under “More” choose Questions to talk about the whole picture; Easier and Harder change the question.','Nyiss meg egy képjelenetet. Koppints a kép egy részletére, kérdezz rá, majd jelölj. A „Továbbiak” alatt a Kérdések az egész képről való beszélgetést adják; a Könnyebb és Nehezebb másik kérdést ad.')],
    [tr('7. Pause, finish, save','7. Szünet, befejezés, mentés'), tr('Everything is saved automatically in this browser. Pause lets you come back another day. Finish makes the report; there you can download the report, the data file and a spreadsheet. “Backup all records” on the start page saves every assessment in one file.','Minden automatikusan mentődik ebben a böngészőben. A Szünet lehetővé teszi, hogy másik napon folytasd. A Befejezés elkészíti a jelentést; ott letöltheted a jelentést, az adatfájlt és egy táblázatot. A kezdőlapon a „Minden rekord mentése” egyetlen fájlba menti az összes felmérést.')],
    [tr('8. Two screens','8. Két képernyő'), tr('Shared-screen mode is for when the student sees your screen. Teacher mode shows extra guidance and answers; use it on a private screen. “Student window” opens a second window that shows only the student view, for online lessons.','A közös képernyős mód arra való, amikor a tanuló látja a képernyődet. A tanári mód további útmutatást és megoldásokat mutat; privát képernyőn használd. A „Tanulói ablak” második ablakot nyit, amely csak a tanulói nézetet mutatja, online órákhoz.')]]; }
  function helpPanel(){
    return h('div', {class:'ta-help', role:'dialog', 'aria-label':'Help', id:'ta-help'}, h('div', {class:'ta-helpbox'}, h('h2', {}, tr('How to run an assessment','Hogyan vezess értékelést')), ...guideSteps().map(x => h('p', {}, h('b', {}, x[0] + ' '), x[1])), h('p', {class:'ta-note'}, tr('Keys: ← → back / next · [ ] easier / harder · n note · x skip · u undo · p prompt · ! flag. Nothing here is a score: untested stays untested and a CEFR level is never assigned automatically.','Billentyűk: ← → vissza / tovább · [ ] könnyebb / nehezebb · n jegyzet · x kihagy · u visszavon · p kérdés · ! megjelöl. Itt semmi sem pontszám: ami nincs tesztelve, az nem tesztelt marad, és CEFR-szintet sosem adunk automatikusan.')), btn(tr('Close','Bezár'), () => { ui.help = false; render(); }, 'pri', {id:'ta-help-close'})));
  }
  /* ---------- home ---------- */
  function home(){
    const sts = Object.values(DB.students).sort((a, b) => a.label.localeCompare(b.label));
    const sel = h('select', {id:'ta-student', 'aria-label':'Student'}, h('option', {value:''}, tr('— new student —','— új tanuló —')), ...sts.map(s => h('option', {value:s.id}, s.label + ' (' + s.age + ')')));
    const lab = h('input', {type:'text', id:'ta-label', placeholder:tr('Name or private code (first name + last initial is enough)','Név vagy privát kód (keresztnév + vezetéknév kezdőbetű elég)'), autocomplete:'off'});
    const age = h('select', {id:'ta-age'}, ...[['4-6','4–6'],['7-10','7–10'],['11-14','11–14'],['15-17','15–17'],['18+','18+']].map(a => h('option', {value:a[0]}, tr('Age ','Életkor ') + a[1])));
    age.value = '7-10';
    const plan = h('select', {id:'ta-plan', 'aria-label':'Planned duration'}, ...[['none', tr('No planned limit','Nincs tervezett limit')], ['10', '10 ' + tr('minutes','perc')], ['15', '15 ' + tr('minutes','perc')], ['30', '30 ' + tr('minutes','perc')], ['45', '45 ' + tr('minutes','perc')], ['60', '60 ' + tr('minutes','perc')], ['custom', tr('Custom…','Egyéni…')]].map(o => h('option', {value:o[0]}, o[1])));
    const planC = h('input', {type:'text', id:'ta-plan-custom', inputmode:'numeric', placeholder:tr('minutes','perc'), style:'display:none'}); plan.onchange = () => { planC.style.display = plan.value === 'custom' ? '' : 'none'; };
    const modeSel = h('select', {id:'ta-mode-sel', 'aria-label':'Mode'}, h('option', {value:'shared'}, tr('Shared-screen mode (student sees the screen)','Közös képernyős mód (a tanuló látja a képernyőt)')), h('option', {value:'teacher'}, tr('Detailed teacher mode (private screen)','Részletes tanári mód (privát képernyő)'))); modeSel.value = ui.mode;
    sel.onchange = () => { const s = DB.students[sel.value]; if (s) { lab.value = s.label; age.value = s.age; } };
    const start = () => {
      const label = (lab.value || '').trim(); if (!label) { lab.focus(); ui.msg = tr('Enter a name or code first.','Előbb adj meg nevet vagy kódot.'); render(); return; }
      const norm = x => String(x).trim().replace(/\s+/g, ' ').toLowerCase();
      let st = DB.students[sel.value] || Object.values(DB.students).find(s => norm(s.label) === norm(label) || slug(s.label) === slug(label));
      if (!st) { st = {id:'S-' + C.fnv(norm(label)) + '-' + slug(label).slice(0, 12), label:label.replace(/\s+/g, ' '), age:age.value, level:1, created:now()}; }
      st.age = age.value; DB.students[st.id] = st;
      const pm = plan.value === 'none' ? null : plan.value === 'custom' ? (parseInt(planC.value, 10) || null) : parseInt(plan.value, 10);
      ui.mode = modeSel.value; try { localStorage.setItem('angolon.teacher.mode', ui.mode); } catch(e){}
      newSession(Object.assign({}, st, {planMin:pm, mode:ui.mode})); ui.view = 'run'; ui.msg = ''; render();
    };
    const open = Object.values(DB.sessions).filter(s => s.status !== 'finished').sort((a, b) => b.updatedAt - a.updatedAt);
    const done = Object.values(DB.sessions).filter(s => s.status === 'finished').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12);
    const row = s => h('p', {}, h('b', {}, s.studentLabel), ' · ' + new Date(s.createdAt).toLocaleString() + ' · ' + s.status + ' · ' + Object.keys(s.rec).length + ' records ', btn(s.status === 'finished' ? tr('Open report','Jelentés') : tr('Resume','Folytatás'), () => { if (s.status === 'finished') { S = s; ui.view = 'report'; render(); } else { resume(s.id); ui.view = 'run'; render(); } }, 'alt'), ' ', s.status === 'finished' ? btn(tr('Continue another day','Folytatás másik napon'), () => { resume(s.id); ui.view = 'run'; render(); }) : null);
    return [
      h('div', {class:'as-hero'}, h('div', {style:'float:right'}, langSw()), h('span', {class:'as-eyebrow'}, tr('Teacher Assessment','Tanári felmérés')), h('h1', {}, tr('Assess one student, your way','Egy tanuló felmérése, a te módszeroddal')),
        h('p', {}, tr('You ask, the student answers aloud, points or acts, and you mark what you hear. There is no fixed length: stop, pause or continue whenever you like. Anything you do not test stays “not tested”.','Te kérdezel, a tanuló szóban válaszol, mutat vagy cselekszik, te pedig jelölöd. Nincs rögzített hossz: bármikor megállhatsz, szüneteltethetsz vagy folytathatsz. Ami nincs tesztelve, az „nem tesztelt” marad.'))),
      h('div', {class:'ta-card'}, h('h2', {}, tr('Start','Kezdés')), h('div', {class:'ta-opt'}, h('label', {}, tr('Existing student','Meglévő tanuló'), sel), h('label', {}, tr('Name or code','Név vagy kód'), lab), h('label', {}, tr('Age group','Korcsoport'), age), h('label', {}, tr('Planned duration (a guide only, nothing stops at the end)','Tervezett időtartam (csak útmutató, a végén nem áll le semmi)'), plan, planC), h('label', {}, tr('Screen mode (switch any time, nothing is lost)','Képernyő mód (bármikor váltható, semmi sem vész el)'), modeSel)),
        h('p', {class:'ta-note'}, tr('The assessment opens with a friendly warm-up conversation. If the student cannot follow it, jump straight to numbers, colours, animals or objects.','A felmérés barátságos bemelegítő beszélgetéssel indul. Ha a tanuló nem érti, ugorj számokra, színekre, állatokra vagy tárgyakra.')),
        btn(tr('Begin assessing','Felmérés indítása'), start, 'pri', {id:'ta-start'}), ui.msg ? h('p', {class:'ta-note', role:'status'}, ui.msg) : null),
      open.length ? h('div', {class:'ta-card', id:'ta-open'}, h('h2', {}, tr('Paused or in progress','Szüneteltetett vagy folyamatban')), ...open.map(row)) : null,
      done.length ? h('div', {class:'ta-card'}, h('h2', {}, tr('Finished assessments','Befejezett felmérések')), ...done.map(row)) : null,
      h('div', {class:'ta-card'}, h('h3', {}, tr('Filing','Archiválás')), filingBox()),
      h('div', {class:'ta-card', id:'ta-backup'}, h('h3', {}, tr('Backup and restore all records','Minden rekord mentése és visszaállítása')), h('p', {class:'ta-note'}, tr('Records live in this browser. Save them to one file to keep them safe or to move them to another computer or web address. Keep the file private: it contains student names or codes.','A rekordok ebben a böngészőben vannak. Mentsd egy fájlba a biztonságukért vagy másik gépre / webcímre vitelhez. Tartsd privátan a fájlt: tanulók nevét vagy kódját tartalmazza.')), h('div', {class:'ta-chips'}, btn('⬇ ' + tr('Backup all records','Minden rekord mentése'), exportAll, '', {id:'ta-backup-btn'}), h('label', {class:'ta-btn'}, '⬆ ' + tr('Restore from a backup file','Visszaállítás mentésből'), h('input', {type:'file', accept:'.json,application/json', id:'ta-restore', style:'display:none', onchange:e => { if (e.target.files[0]) importBackup(e.target.files[0]); }})))),
      guidanceCard(),
      h('div', {class:'ta-card', id:'ta-quickguide'}, h('h3', {}, tr('How a lesson works','Hogyan működik egy óra')), h('p', {class:'ta-note'}, tr('Ask, the student answers aloud or points, you press one of four marks. Everything saves by itself. Press ❓ Help any time for the full guide.','Te kérdezel, a tanuló szóban válaszol vagy mutat, te megnyomod a négy jelölés egyikét. Minden magától mentődik. A ❓ Súgó bármikor megnyitja a teljes útmutatót.')), btn('❓ ' + tr('Open the guide','Útmutató megnyitása'), () => { ui.help = true; render(); }, '', {id:'ta-help-home'})),
      legendCard(),
      A.bare ? null : h('p', {}, h('a', {href:A.href('test/assessment/')}, '← ', tr('Assessment entrance','Felmérés kezdőlap')), ' · ', h('a', {href:A.href('')}, tr('Angolon home','Angolon főoldal')))
    ];
  }


  /* Student screen: a second window (share this one when teaching online). It shows only what the current item's stimulus shows: never marks, notes, answers, teacher text or controls. */
  let BC = null; try { BC = new BroadcastChannel('angolon-ta'); } catch(e){}
  function studentHtml(){
    if (!S || ui.view !== 'run') return '';
    const it = cur(); if (!it || !it.stim || it.guide) return ''; const c = it.stim.cloneNode(true);
    c.querySelectorAll('i,.ta-teach,script').forEach(x => x.remove());
    [c, ...c.querySelectorAll('*')].forEach(x => { [...x.attributes].forEach(a => { if (/^(data-|on|title|id$)/.test(a.name)) x.removeAttribute(a.name); }); if (x.tagName === 'BUTTON') { const sel = x.classList.contains('sel'); x.removeAttribute('class'); if (sel) x.setAttribute('class', 'sel'); x.setAttribute('aria-label', 'object'); } });
    return (it.task ? '<p class="ta-task">' + C.esc(it.task) + '</p>' : '') + c.outerHTML;
  }
  function pushStudent(){ if (!BC) return; BC.postMessage({html:studentHtml()}); }
  const openStudent = () => { window.open(A.href('test/assessment/teacher/student.html'), 'angolon-student', 'width=900,height=650'); setTimeout(pushStudent, 600); };
  const setMode = m => { ui.mode = m; try { localStorage.setItem('angolon.teacher.mode', m); } catch(e){} if (S) { S.mode = m; persist(); } ui.noteOpen = false; ui.peek = false; ui.labels = false; render(); };
  const clockLine = (shared) => { const c = clocks(); return h('span', {class:shared ? 'ta-sclocks' : 'ta-note ta-clocks'}, h('span', {}, '⏱ ', h('b', {id:'t-el'}, c.el)), c.plan ? h('span', {}, ' · ' + tr('plan ','terv ') + c.plan + ' · ' + tr('left ','hátra ') , h('b', {id:'t-rem'}, c.rem)) : null, h('span', {}, ' · ', h('b', {id:'t-secname'}, secName(ui.cat)), ' ', h('b', {id:'t-sec'}, c.sec))); };
  const rungTarget = d => { const a = ui.cat, r = rungOf(a) + d; return (isVocab(a) && (cat(a).letters || cat(a).phonics)) ? '' : (r >= 1 && r <= maxRung(a) ? rungLabel(a, r) : ''); };
  const shiftBtns = (shared) => [btn('◂ ' + tr('Easier','Könnyebb'), () => shift(-1), shared ? 'ta-sm2' : '', {id:'ta-easier', title:rungTarget(-1)}), h('span', {class:'ta-rungname', id:'ta-rungname'}, rungLabel(ui.cat, rungOf(ui.cat))), btn(tr('Harder','Nehezebb') + ' ▸', () => shift(1), shared ? 'ta-sm2' : '', {id:'ta-harder', title:rungTarget(1)})];
  const FOUND = ['numbers', 'abc', 'phonics', 'colors', 'animals', 'classroom', 'household', 'shapes'];
  const NAVGROUPS = () => [
    [tr('Conversation','Beszélgetés'), [['warmup', tr('Warm-up','Bemelegítés')]].concat(T.FLOW.map(f => ['conv:' + f.k, L(f)]))],
    [tr('Foundations','Alapok'), FOUND.map(k => [k, secName(k)])],
    [tr('Vocabulary','Szókincs'), T.CATS.filter(c => FOUND.indexOf(c.k) < 0).map(c => [c.k, secName(c.k)])],
    [tr('Pictures','Képek'), T.SCENES.map(x => ['scene:' + x.k, L(x)])],
    [tr('Language','Nyelvtan'), [['_grammar:level', tr('Grammar','Nyelvtan')], ['_grammar:library', tr('Library','Könyvtár')]]],
    [tr('Skills','Készségek'), T.SKILLS.map(x => ['skill:' + x.k, L(x)])],
    [tr('Mine','Sajátom'), [['custom', tr('My questions','Saját kérdések')], ['_review', tr('Review','Áttekintés')], ['_notes', tr('Notes','Jegyzetek')]]]];
  function goTo(code){ if (code.indexOf('_grammar:') === 0) { ui.gsrc = code.split(':')[1]; setArea('_grammar'); return; } setArea(code); }
  const curCode = () => ui.cat === '_grammar' ? '_grammar:' + ui.gsrc : ui.cat;
  function addCustom(q){ q = String(q || '').trim(); if (!q) return; S.custom.push({id:'c' + (S.custom.length + 1), q, ans:'', t:now()}); persist(); setArea('custom'); ui.idx = S.custom.length - 1; savePos(); render(); }

  /* Four quick marks (V13 mockups): answered correctly, communicated with mistakes, needed help, could not answer. Neutral symbols. Each writes the separate evidence dimensions (assistance mark, communication, accuracy); richer marks stay under "More". */
  /* ===== Mobile-first interface (shared screen and teacher mode share these pieces) ===== */
  const PREFS = () => (DB.prefs = DB.prefs || {voice:true});
  const hasVoice = lng => { try { const v = speechSynthesis.getVoices(); return v.length === 0 ? lng.slice(0, 2) === 'en' : v.some(x => x.lang && x.lang.toLowerCase().indexOf(lng.slice(0, 2)) === 0); } catch(e){ return false; } };
  const sayable = t => String(t || '').replace(/_{2,}/g, ' blank ').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
  const T_ = (en, hu) => tr(en, hu);
  /* What the question is, how to say it, and whether the written text is shown. Recognition shows its word (reading + listening); production never shows or speaks the answer. */
  function qInfo(it){
    const o = {label:'', text:'', speak:'', lang:'en-GB', listen:false, hide:false, skipStim:false};
    if (it.kind === 'vocab') { const k = it.m.k, w = it.w;
      if (k === 'recog') Object.assign(o, {label:T_('Which one is…?','Melyik ez…?'), text:w.en, speak:w.en, listen:true});
      else if (k === 'lname') Object.assign(o, {label:T_('Which letter do you hear?','Melyik betűt hallod?'), text:w.en, speak:w.en, listen:true, hide:true});
      else if (k === 'psound') Object.assign(o, {label:T_('Which picture matches the sound?','Melyik kép illik a hanghoz?'), text:w.hu, speak:((w.hu.match(/as in (\w+)/) || [])[1]) || w.en, listen:true, hide:true});
      else if (k === 'name') Object.assign(o, {label:T_('Say what you see.','Mondd meg, mit látsz.'), text:T_('What is this?','Mi ez?'), speak:'What is this?'});
      else if (k === 'lread') Object.assign(o, {label:T_('Say the name of the letter.','Mondd meg a betű nevét.'), text:T_('What letter is this?','Melyik betű ez?'), speak:'What letter is this?'});
      else if (k === 'lcase') Object.assign(o, {label:T_('Find or write the other kind.','Keresd vagy írd le a párját.'), text:T_('Show the other kind: big or small.','Mutasd a másik alakot: nagy vagy kicsi.')});
      else if (k === 'lsound') Object.assign(o, {label:T_('Say the sound.','Mondd a hangot.'), text:T_('What sound does it make?','Milyen hangot ad?'), speak:'What sound does it make?'});
      else if (k === 'pread') Object.assign(o, {label:T_('Read it aloud.','Olvasd fel hangosan.')});
      else if (k === 'pspell') Object.assign(o, {label:T_('Spell the word you hear.','Betűzd a hallott szót.'), text:T_('Spell the word.','Betűzd a szót.'), speak:w.en.replace('spelling: ', ''), listen:true, hide:true});
      else if (k === 'e2h') Object.assign(o, {label:T_('Say it in Hungarian.','Mondd magyarul.'), text:w.en, speak:w.en, skipStim:true});
      else if (k === 'h2e') Object.assign(o, {label:T_('Say it in English.','Mondd angolul.'), text:w.hu, speak:w.hu, lang:'hu-HU', skipStim:true});
      else if (k === 'act') Object.assign(o, {label:T_('Do what you hear.','Tedd, amit hallasz.'), text:w.en, speak:w.en, listen:true, skipStim:true});
      else if (k === 'ans') Object.assign(o, {label:T_('Answer in English.','Válaszolj angolul.'), text:w.en, speak:w.en, skipStim:true});
    } else if (it.kind === 'conv') { if (it.guide) Object.assign(o, {label:T_('Choose where to go next.','Válaszd ki, merre tovább.')}); else Object.assign(o, {label:T_('Answer in English.','Válaszolj angolul.'), text:noParen(it.say), speak:noParen(it.say), skipStim:true}); }
    else if (it.kind === 'scene') { if (it.sel) Object.assign(o, it.sel && ui.smeth === 'recog' ? {label:T_('Show me: point to it.','Mutasd meg: mutass rá.'), text:T_('Say the word, then tap what the student points to.','Mondd ki a szót, majd koppints arra, amire a tanuló mutat.')} : {label:T_('Name it: say what it is.','Nevezd meg: mondd, mi az.'), text:T_('Ask “What is this?” without saying the word.','Kérdezd: „What is this?” a szó kimondása nélkül.')}); else Object.assign(o, {label:T_('Talk about the picture.','Beszélgessetek a képről.'), text:it.say, speak:it.say}); }
    else if (it.kind === 'grammar') Object.assign(o, {label:T_('Read it and answer.','Olvasd el és válaszolj.'), text:it.it ? it.it.prompt : '…', speak:it.it ? sayable(it.it.prompt) : '', skipStim:true});
    else if (it.kind === 'skill') { const k = it.area.slice(6); if (k === 'read') Object.assign(o, {label:T_('Read this aloud.','Olvasd fel hangosan.'), text:it.stim.textContent.replace(/\s+/g, ' ').trim() === '📖' ? it.say : it.stim.querySelector('.ta-bigq').textContent, skipStim:true}); else if (k === 'listen') Object.assign(o, {label:T_('Listen, then answer.','Hallgasd meg, majd válaszolj.'), text:it.say, speak:sayable(it.say), listen:true, hide:true, skipStim:true}); else if (k === 'speak') Object.assign(o, {label:T_('Speak in English.','Beszélj angolul.'), text:noParen(it.say), speak:noParen(it.say), skipStim:true}); else Object.assign(o, {label:T_('Write your answer.','Írd le a válaszodat.'), text:noParen(it.say), speak:noParen(it.say), skipStim:true}); }
    else if (it.kind === 'custom') Object.assign(o, {label:T_('Answer in English.','Válaszolj angolul.'), text:it.say, speak:it.say, skipStim:true});
    o.clip = it.clip || null; o.hidden = it.key && ui.qShow[it.key] !== undefined ? !ui.qShow[it.key] : o.hide; o.canHide = !!o.text && o.listen;
    o.canSpeak = !!(o.clip || (o.speak && PREFS().voice !== false && window.speechSynthesis && hasVoice(o.lang)));
    return o;
  }
  /* Speaker: a recorded clip when one exists, otherwise the browser voice (setting in the menu). Needs a tap, as iPhone Safari requires. */
  function speakIt(it){
    const o = qInfo(it); if (o.clip) { C.play(o.clip, h('span')); return; }
    if (!o.speak || !window.speechSynthesis) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(o.speak); u.lang = o.lang; u.rate = 0.9; const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.toLowerCase().indexOf(o.lang.slice(0, 2).toLowerCase()) === 0 && (o.lang.length < 4 || x.lang.toLowerCase() === o.lang.toLowerCase())) || speechSynthesis.getVoices().find(x => x.lang && x.lang.toLowerCase().indexOf(o.lang.slice(0, 2).toLowerCase()) === 0); if (v) u.voice = v; speechSynthesis.speak(u); } catch(e){}
  }
  const toggleQ = it => { if (!it.key) return; const o = qInfo(it); ui.qShow[it.key] = o.hidden; render(); };
  const ORDER = () => { const out = []; NAVGROUPS().forEach(g => g[1].forEach(x => { if (x[0] === 'custom' && !S.custom.length) return; if (x[0] === '_review' || x[0] === '_notes') return; if (out.indexOf(x[0]) < 0) out.push(x[0]); })); return out; };
  function nextSection(){ const o = ORDER(), i = o.indexOf(curCode()); if (i < 0 || i >= o.length - 1) { ui.msg = tr('That was the last topic. Choose another from Topics.','Ez volt az utolsó téma. Válassz másikat a Témák közül.'); render(); return; } goTo(o[i + 1]); }
  const closeSheet = () => { ui.sheet = null; render(); };
  const act = fn => () => { ui.sheet = null; fn(); };
  const openMenu = () => { ui.sheet = 'menu'; render(); }, openTopics = () => { ui.sheet = 'topics'; render(); };
  const dockBtn = (label, fn, attrs, cls) => h('button', Object.assign({type:'button', class:'ta-dk ' + (cls || ''), onclick:fn}, attrs || {}), label);

  /* ---- compact toolbar: menu, current topic, note, clock ---- */
  function toolbar(it){
    const c = clocks();
    return h('header', {class:'ta-tb'}, h('button', {type:'button', class:'ta-ib', id:'ta-menu-btn', 'aria-label':tr('Menu','Menü'), title:tr('Menu: timers, notes, save, finish, language, help','Menü: időzítők, jegyzetek, mentés, befejezés, nyelv, súgó'), onclick:openMenu}, '☰'),
      h('button', {type:'button', class:'ta-tbchip', id:'ta-topics-btn', title:tr('Choose any topic','Válassz bármelyik témát'), onclick:openTopics}, h('span', {class:'t'}, secName(ui.cat)), h('span', {class:'c'}, (it && it.n > 1 ? (it.i + 1) + '/' + it.n + ' ' : '') + '▾')),
      h('button', {type:'button', class:'ta-ib', id:'ta-note-btn', title:tr('Quick note about this item [n]','Gyors jegyzet erről az elemről [n]'), 'aria-label':tr('Note','Jegyzet'), onclick:() => { ui.noteOpen = true; render(); setTimeout(() => { const i = document.getElementById('ta-qn'); if (i) i.focus(); }, 30); }}, '✎'),
      h('button', {type:'button', class:'ta-clk', id:'ta-clk', title:tr('Timers','Időzítők'), onclick:openMenu}, h('b', {id:'t-el'}, c.el), c.plan ? h('small', {}, tr('left ','hátra '), h('span', {id:'t-rem'}, c.rem)) : null));
  }
  /* ---- menu sheet: everything secondary lives here ---- */
  function menuSheet(){
    const it = ui.view === 'run' ? cur() : null, c = clocks(), pl = [[10, '10'], [15, '15'], [30, '30'], [45, '45'], [60, '60'], [null, '∞']];
    const mb = (txt, fn, attrs, cls) => h('button', Object.assign({type:'button', class:'ta-mb ' + (cls || ''), onclick:fn}, attrs || {}), txt);
    const grp = (title, ...kids) => h('section', {class:'ta-mg'}, h('h4', {}, title), ...kids.flat().filter(Boolean));
    const manual = it && it.key && !it.objective;
    return h('div', {class:'ta-sheet', id:'ta-sheet', role:'dialog', 'aria-label':'Menu'}, h('div', {class:'ta-sbd', onclick:closeSheet}), h('div', {class:'ta-spanel'}, h('div', {class:'ta-shead'}, h('b', {}, tr('Menu','Menü')), h('button', {type:'button', class:'ta-ib', id:'ta-sheet-close', 'aria-label':tr('Close','Bezár'), onclick:closeSheet}, '✕')),
      grp(tr('Timers','Időzítők'), h('div', {class:'ta-seg'}, ...pl.map(x => h('button', {type:'button', class:'ta-sm' + ((S.planMin || null) === x[0] ? ' on' : ''), 'data-plan':String(x[0]), title:x[0] ? tr('Planned duration: ' + x[0] + ' minutes (a guide only)','Tervezett időtartam: ' + x[0] + ' perc (csak útmutató)') : tr('No planned limit','Nincs tervezett limit'), 'aria-label':x[0] ? tr('Plan ' + x[0] + ' minutes','Terv: ' + x[0] + ' perc') : tr('No planned limit','Nincs tervezett limit'), onclick:() => setPlan(x[0])}, x[1] + (x[0] ? 'm' : '')))), h('p', {class:'ta-note'}, tr('Elapsed ','Eltelt ') + c.el + (c.plan ? ' · ' + tr('plan ','terv ') + c.plan : '') + ' · ' + tr('this topic ','ez a téma ') + '', h('b', {id:'t-sec'}, c.sec), ' (', h('span', {id:'t-secname'}, secName(ui.cat)), ')')),
      it ? grp(tr('This exercise','Ez a feladat'), h('div', {class:'ta-mgrid'}, mb('↶ ' + tr('Undo last mark','Utolsó visszavonása'), act(doUndo), {id:'ta-undo'}), mb('⚑ ' + tr('Flag for review','Megjelölés'), act(doFlag), {id:'ta-flag'}), mb('? ' + tr('Picture unclear','Kép nem egyértelmű'), act(doUnclear), {id:'ta-unclear'}), mb('👁 ' + tr('Show word to student','Szó mutatása'), act(() => { ui.labels = !ui.labels; render(); }), {id:'ta-reveal'}), mb('💡 ' + tr('Suggest next','Javaslat'), act(suggest), {id:'ta-suggest'}), mb('ⓘ ' + tr('How to run this','Hogyan vezesd'), act(() => { ui.how = !ui.how; render(); }), {id:'ta-how-btn'}), manual ? mb('⋯ ' + tr('More marks','További jelölések'), () => { ui.moreMarks = !ui.moreMarks; render(); }, {id:'ta-moremarks-btn'}) : null), ui.moreMarks && manual ? h('div', {class:'ta-more'}, h('div', {class:'ta-smarks', role:'group', 'aria-label':'marks'}, ...['ind', 'rep', 'ass', 'part', 'inc'].map(k => h('button', {type:'button', class:'ta-sm', 'data-mark':k, 'aria-label':'mark ' + MK[k].key, title:L(MK[k]) + ' [' + MK[k].key + ']', onclick:act(() => doMark(k))}, T.SYMS[k] + ' ' + L(MK[k])))), it.speaking ? h('div', {class:'ta-smarks', role:'group', 'aria-label':'communication'}, ...T.COMMS.map(cm => h('button', {type:'button', class:'ta-sm', 'data-comm':cm.k, 'aria-label':'communication ' + cm.key, title:L(cm) + ' [' + cm.key + ']', onclick:act(() => doComm(cm.k))}, cm.sym + ' ' + L(cm)))) : null) : null) : null,
      grp(tr('Notes and review','Jegyzetek és áttekintés'), h('div', {class:'ta-mgrid'}, mb('✎ ' + tr('Add a note','Jegyzet'), act(() => { ui.noteOpen = true; render(); setTimeout(() => { const i = document.getElementById('ta-qn'); if (i) i.focus(); }, 30); }), {id:'ta-note-btn2'}), mb('☰ ' + tr('Review answers','Válaszok áttekintése'), act(() => setArea('_review')), {id:'ta-review-btn'}), mb('📝 ' + tr('Notes page','Jegyzetek oldala'), act(() => setArea('_notes')), {id:'ta-notebtn'}))),
      grp(tr('Save and finish','Mentés és befejezés'), h('div', {class:'ta-mgrid'}, mb('💾 ' + tr('Save to file','Mentés fájlba'), act(() => fileAll('save')), {id:'ta-save'}), mb('⏸ ' + tr('Pause','Szünet'), act(() => { pause(); ui.view = 'home'; render(); }), {id:'ta-pause'}), mb('■ ' + tr('Finish assessment','Befejezés'), act(() => { finish(); render(); }), {id:'ta-finish'}, 'pri'))),
      grp(tr('Screens and language','Képernyők és nyelv'), h('div', {class:'ta-mgrid'}, mb('🖥 ' + tr('Student window','Tanulói ablak'), act(openStudent), {id:'ta-student-screen'}), mb('⇄ ' + (ui.mode === 'shared' ? tr('Teacher mode','Tanári mód') : tr('Shared-screen mode','Közös képernyős mód')), act(() => setMode(ui.mode === 'shared' ? 'teacher' : 'shared')), {id:'ta-mode'}), mb((PREFS().voice !== false ? '🔊 ' : '🔇 ') + tr('Computer voice: ','Gépi hang: ') + (PREFS().voice !== false ? tr('on','be') : tr('off','ki')), () => { PREFS().voice = PREFS().voice === false; persist(); render(); }, {id:'ta-voice-toggle', title:tr('When a question has no recording, the speaker button uses the device voice','Ha egy kérdéshez nincs felvétel, a hangszóró gomb az eszköz hangját használja')}), h('span', {class:'ta-lang'}, ...[['en', 'EN'], ['hu', 'HU']].map(x => h('button', {type:'button', class:'ta-sm' + (lang() === x[0] ? ' on' : ''), 'data-setlang':x[0], title:x[0] === 'en' ? 'English' : 'Magyar', onclick:() => { ui.sheet = null; }}, x[1]))))),
      grp(tr('Help and teacher guidance','Súgó és tanári útmutató'), h('div', {class:'ta-mgrid'}, mb('❓ ' + tr('Help','Súgó'), act(() => { ui.help = true; render(); }), {id:'ta-help-btn'}), mb('🔑 ' + tr('Advanced teacher guidance','Haladó tanári útmutató'), () => { ui.guid = !ui.guid; render(); }, {id:'ta-guid-btn'})), ui.guid ? guidanceCard() : null)));
  }
  /* ---- topics sheet: every topic, pictures with thumbnails ---- */
  function topicsSheet(){
    const jump = h('select', {id:'ta-jump', 'aria-label':tr('Jump to topic','Ugrás témára'), onchange:e => { if (e.target.value) { ui.sheet = null; goTo(e.target.value); } }}, h('option', {value:''}, tr('Jump to topic…','Ugrás témára…')), ...NAVGROUPS().map(g => h('optgroup', {label:g[0]}, ...g[1].map(x => h('option', {value:x[0], selected:curCode() === x[0] ? true : null}, x[1])))));
    const go = code => () => { ui.sheet = null; goTo(code); };
    return h('div', {class:'ta-sheet', id:'ta-sheet', role:'dialog', 'aria-label':'Topics'}, h('div', {class:'ta-sbd', onclick:closeSheet}), h('div', {class:'ta-spanel'}, h('div', {class:'ta-shead'}, h('b', {}, tr('Topics','Témák')), h('button', {type:'button', class:'ta-ib', id:'ta-sheet-close', 'aria-label':tr('Close','Bezár'), onclick:closeSheet}, '✕')), jump,
      ...NAVGROUPS().map(g => h('section', {class:'ta-mg'}, h('h4', {}, g[0]), g[0] === tr('Pictures','Képek') ? h('div', {class:'ta-thumbs ta-thumbs-w', id:'ta-thumbs'}, ...T.SCENES.map((x, i) => h('button', {type:'button', class:'ta-thumb' + (curCode() === 'scene:' + x.k ? ' on' : ''), 'data-scene':x.k, 'data-cat':'scene:' + x.k, title:(i + 1) + '. ' + L(x), 'aria-label':L(x), onclick:go('scene:' + x.k)}, h('img', {src:x.img, alt:'', loading:'lazy'}), h('span', {}, i + 1)))) : h('div', {class:'ta-chips'}, ...g[1].map(x => h('button', {type:'button', class:'ta-jbtn' + (x[0] === curCode() ? ' on' : ''), 'data-cat':x[0], onclick:go(x[0])}, x[1])))))));
  }
  /* ---- compact picture bar ---- */
  function sceneBar2(sc){
    const n = T.SCENES.length, ix = T.SCENES.indexOf(sc), prev = T.SCENES[(ix + n - 1) % n], next = T.SCENES[(ix + 1) % n], go = x => () => setArea('scene:' + x.k);
    return h('div', {class:'ta-scenebar2', id:'ta-scenebar'}, h('small', {id:'ta-scenetitle', class:'ta-vh'}, L(sc) + ' — ' + tr('Picture ','Kép ') + (ix + 1) + tr(' of ',' / ') + n),
      h('div', {class:'ta-prow'}, h('button', {type:'button', class:'ta-ib', id:'ta-prevpic', 'aria-label':tr('Previous picture','Előző kép'), title:tr('Previous picture: ','Előző kép: ') + L(prev), onclick:go(prev)}, '‹'), h('select', {id:'ta-picsel', 'aria-label':tr('Choose a picture','Válassz képet'), onchange:e => setArea('scene:' + e.target.value)}, ...T.SCENES.map((x, i) => h('option', {value:x.k, selected:x === sc ? true : null}, L(x) + ' — ' + (i + 1) + tr(' of ',' / ') + n))), h('button', {type:'button', class:'ta-ib', id:'ta-nextpic', 'aria-label':tr('Next picture','Következő kép'), title:tr('Next picture: ','Következő kép: ') + L(next), onclick:go(next)}, '›')));
  }
  /* ---------- Shared-screen mode: the exercise first, controls under the thumb ---------- */
  const QUICK = {correct:{m:'ind', comm:'acc', acc:'accurate', sym:'✓', key:'a'}, mistakes:{m:'ind', comm:'err', acc:'errors', sym:'~', key:'s'}, help:{m:'ass', comm:'help', acc:null, sym:'＋', key:'d'}, cant:{m:'inc', comm:'none', acc:null, sym:'○', key:'f'}};
  function quickMark(kind){
    const it = cur(); if (it && it.objective) { ui.msg = tr('Tap an answer: it is recorded automatically.','Koppints egy válaszra: automatikusan rögzítődik.'); render(); return; }
    if (!it || !it.key) { if (it) { ui.msg = tr('Choose an object first.','Előbb válassz egy tárgyat.'); render(); } return; }
    const q = QUICK[kind], m = (!it.speaking && kind === 'mistakes') ? 'part' : q.m;
    applyMark(it.key, m, it.meta, {comm:it.speaking ? q.comm : null, acc:q.acc});
    if (ui.auto && kind !== 'help') advance(it); else render();
  }
  const QSHORT = {correct:['Correct','Helyes'], mistakes:['With mistakes','Hibákkal'], help:['Needed help','Segítséggel'], cant:['Not yet','Még nem']};
  const QMEAN = {correct:['Answered correctly','Helyesen válaszolt'], mistakes:['Got the idea across, with mistakes','Az üzenet átment, hibákkal'], help:['Needed help','Segítség kellett'], cant:['Could not answer yet','Még nem tudott válaszolni']};
  const setPlan = min => { S.planMin = min; persist(); render(); };
  function sharedRun(){
    const a = ui.cat, it = cur(), isScene = a.startsWith('scene:'), r = it && it.key ? S.rec[it.key] : null, curMark = r ? r.m : 'nt';
    const IDLEMSG = ui.idle ? h('p', {class:'ta-idle', id:'ta-idle', role:'status'}, tr('⏸ Timing paused: nothing was touched for ' + Math.round(IDLE_MS / 60000) + ' minutes (time after the first 3 is not counted). Touch anything to continue.','⏸ Az időmérés szünetel: ' + Math.round(IDLE_MS / 60000) + ' perce nem nyúltak semmihez (az első 3 perc utáni idő nem számít). Érints meg bármit a folytatáshoz.')) : null;
    const back = h('button', {type:'button', class:'ta-dk', id:'ta-back', onclick:() => setArea('warmup')}, '‹ ' + tr('Back to the assessment','Vissza a felméréshez'));
    let main = [], dockMarks = null;
    if (a === '_review' || a === '_notes' || a === '_flow') main = [h('p', {class:'ta-note'}, tr('This screen is visible on a shared screen.','Ez a képernyő látszik a közös képernyőn.')), a === '_review' ? reviewView() : a === '_notes' ? notesView() : flowView(), back];
    else if (it) {
      const q = qInfo(it), o = q, hidden = o.hidden && o.canHide;
      const qtext = hidden ? tr('🎧 Listen to your teacher','🎧 Hallgasd a tanárt') : (o.text || o.label);
      const mini = (id, label, title, fn, glyph) => h('button', {type:'button', class:'ta-ib ta-mini', id, 'aria-label':label, title, onclick:fn}, glyph);
      const icons = [o.canHide ? mini('ta-qtoggle', hidden ? tr('Show the written question','Írott kérdés mutatása') : tr('Hide the written question','Írott kérdés elrejtése'), hidden ? tr('Show the written question','Írott kérdés mutatása') : tr('Hide the written question (listening only)','Írott kérdés elrejtése (csak hallás)'), () => toggleQ(it), hidden ? '👁' : '🙈') : null,
        isScene ? mini('ta-sown-btn', tr('My own question','Saját kérdés'), tr('Type a question you asked, so it is recorded with this picture','Írd be a feltett kérdést, hogy a képhez rögzítődjön'), () => { ui.addQ = !ui.addQ; render(); setTimeout(() => { const i = document.getElementById('ta-sown-in'); if (i) i.focus(); }, 30); }, '＋') : null,
        isScene ? null : mini('ta-addq-btn', tr('My own question','Saját kérdés'), tr('Ask your own question: type it and it becomes a question you can mark','Saját kérdés: írd be, és jelölhető kérdéssé válik'), () => { ui.addQ = !ui.addQ; render(); setTimeout(() => { const i = document.getElementById('ta-addq-in'); if (i) i.focus(); }, 30); }, '＋'),
        mini('ta-info-btn', tr('What to do','Teendő'), tr('What to do in this exercise','Mi a teendő ebben a feladatban'), () => { ui.how = !ui.how; render(); }, 'ⓘ')];
      const qrow = h('div', {class:'ta-qrow'}, h('div', {class:'ta-qtext'}, h('div', {class:'ta-qhead'}, h('small', {id:'ta-task'}, o.label), h('span', {class:'ta-qicons'}, ...icons)), h('div', {class:'ta-bigq ta-q' + (qtext.length > 34 ? ' ta-q-sm' : ''), id:isScene ? 'ta-sq' : (it.kind === 'grammar' ? 'ta-gprompt' : 'ta-bigq')}, qtext)),
        o.canSpeak ? h('button', {type:'button', class:'ta-spk', id:'ta-spk', 'aria-label':tr('Play the question aloud','A kérdés felolvasása'), title:o.clip ? tr('Play the recording','Felvétel lejátszása') : tr('Read aloud with the device voice','Felolvasás az eszköz hangjával'), onclick:() => speakIt(it)}, '🔊') : null);
      const ownIn = ui.addQ && !isScene ? h('div', {class:'ta-snav'}, h('input', {type:'text', id:'ta-addq-in', placeholder:tr('My own question… (Enter to add)','Saját kérdés… (Enter a hozzáadáshoz)'), onkeydown:e => { if (e.key === 'Enter') { ui.addQ = false; addCustom(e.target.value); } else if (e.key === 'Escape') { ui.addQ = false; render(); } }})) : null;
      const stageKids = (o.skipStim ? [] : [it.stim]).filter(Boolean);
      const stage = stageKids.length ? h('div', {class:'ta-sstage'}, ...stageKids) : null;
      let ctl;
      if (it.objective) { const picked = r && liveOf(r).length; ctl = h('div', {class:'ta-obj', id:'ta-obj'}, h('span', {class:'ta-note'}, picked ? tr('✓ Recorded. Continue when you are ready.','✓ Rögzítve. Folytasd, ha készen állsz.') : tr('Tap an answer: it is recorded automatically.','Koppints egy válaszra: automatikusan rögzítődik.')), picked ? h('button', {type:'button', class:'ta-sm', id:'ta-showans', onclick:() => { ui.reveal = !ui.reveal; render(); }}, ui.reveal ? tr('Hide answer','Válasz elrejtése') : tr('Show answer','Válasz mutatása')) : null); }
      else if (it.key !== undefined && it.key !== null) ctl = h('div', {class:'ta-marks4', role:'group', 'aria-label':'marks'}, ...Object.keys(QUICK).map(k => h('button', {type:'button', class:'ta-qm ta-qm-' + k + ((curMark === QUICK[k].m && r && (r.comm === QUICK[k].comm || !it.speaking)) ? ' sel' : ''), 'data-quick':k, 'aria-label':QMEAN[k][0], title:QMEAN[k][lang() === 'en' ? 0 : 1] + ' [' + QUICK[k].key + ']', onclick:() => quickMark(k)}, h('span', {class:'qs'}, QUICK[k].sym), h('span', {class:'ql'}, QSHORT[k][lang() === 'en' ? 0 : 1]))), h('button', {type:'button', class:'ta-ib ta-q-legend', id:'ta-legend-btn', 'aria-label':tr('What do the marks mean?','Mit jelentenek a jelölések?'), title:tr('What do the marks mean?','Mit jelentenek a jelölések?'), onclick:() => { ui.legend = !ui.legend; render(); }}, '?'));
      const howBox = ui.how && it.how ? h('div', {class:'ta-howbox', id:'ta-how'}, h('p', {}, it.how)) : null;
      const legendBox = ui.legend ? h('div', {class:'ta-howbox', id:'ta-legendbox'}, h('ul', {}, h('li', {}, '✓ ' + tr('Correct: answered correctly (a)','Helyes: helyesen válaszolt (a)')), h('li', {}, '~ ' + tr('With mistakes: the idea got across (s)','Hibákkal: az üzenet átment (s)')), h('li', {}, '＋ ' + tr('Needed help: repeat, hint or translation (d)','Segítséggel: ismétlés, tipp vagy fordítás (d)')), h('li', {}, '○ ' + tr('Not yet: could not answer yet (f)','Még nem: még nem tudott válaszolni (f)'))), h('small', {}, tr('Skip leaves the item untested, never wrong.','A Kihagy az elemet nem tesztelt állapotban hagyja, sosem hiba.'))) : null;
      const sceneExtra = isScene ? sceneQ2(it) : null;
      dockMarks = it.objective ? null : ctl;
      main = [isScene ? sceneBar2(it.sc) : null, h('div', {class:'ta-meta'}, isScene ? h('span', {id:'ta-scenetitle2'}, '') : null, h('span', {id:'ta-rungname', class:'ta-rungname'}, rungLabel(ui.cat, rungOf(ui.cat))), isScene ? h('span', {id:'ta-sceneqn'}, it.sel ? tr('Tapped object','Megérintett tárgy') : tr('Question ','Kérdés ') + (it.i + 1) + tr(' of ',' / ') + it.n + (it.sceneItem && it.sceneItem.kind === 'own' ? ' · ' + tr('your own','saját') : it.sceneItem && it.sceneItem.kind === 'general' ? ' · ' + tr('whole picture','az egész kép') : '')) : null), isScene ? stage : null, qrow, ownIn, isScene ? sceneExtra : stage, it.objective ? ctl : null, legendBox, howBox, ui.msg ? h('p', {class:'ta-note ta-msg', role:'status'}, ui.msg) : null];
    } else main = [h('p', {class:'ta-note'}, tr('Choose a topic.','Válassz témát.'))];
    const hasItem = !!it && a !== '_review' && a !== '_notes' && a !== '_flow';
    const dock = hasItem ? h('nav', {class:'ta-dock', id:'ta-dock'}, dockMarks, h('div', {class:'ta-drow'}, dockBtn('‹ ' + (isScene ? tr('Question','Kérdés') : tr('Back','Vissza')), () => move(-1), {id:'ta-prev', title:isScene ? tr('Previous question about this picture','Előző kérdés ehhez a képhez') : tr('Previous item','Előző elem')}), dockBtn(tr('Skip','Kihagy'), () => doMark('nt'), {id:'ta-skip', title:tr('Skip: the item stays untested [x]','Kihagyás: az elem nem tesztelt marad [x]')}), dockBtn((isScene ? tr('Question','Kérdés') : tr('Next','Tovább')) + ' ›', () => move(1), {id:'ta-next', title:isScene ? tr('Next question about this picture','Következő kérdés ehhez a képhez') : tr('Next item','Következő elem')}, 'pri')),
      h('div', {class:'ta-drow ta-drow2'}, dockBtn('◂ ' + tr('Easier','Könnyebb'), () => shift(-1), {id:'ta-easier', title:rungTarget(-1)}), dockBtn(tr('Harder','Nehezebb') + ' ▸', () => shift(1), {id:'ta-harder', title:rungTarget(1)}), dockBtn(tr('Next topic','Köv. téma') + ' ⏭', nextSection, {id:'ta-nextsec', title:tr('Skip the rest of this topic','A téma hátralévő részének átugrása')}), dockBtn('☰ ' + tr('Topics','Témák'), openTopics, {id:'ta-topics-btn2'}))) : null;
    const noteBar = ui.noteOpen ? h('div', {class:'ta-qnote', role:'dialog', 'aria-label':'quick note'}, h('input', {type:'text', id:'ta-qn', placeholder:tr('note (exact words if needed)','megjegyzés (szó szerint, ha kell)'), autocomplete:'off', onkeydown:e => { if (e.key === 'Enter') { addNote(e.target.value, ui.noteVerbatim ? 'verbatim' : 'note'); ui.noteOpen = false; ui.noteVerbatim = false; render(); } else if (e.key === 'Escape') { ui.noteOpen = false; render(); } }}), h('label', {class:'ta-qv'}, h('input', {type:'checkbox', id:'ta-qn-v', onchange:e => { ui.noteVerbatim = e.target.checked; }}), ' ', tr('exact words','szó szerint')), h('small', {}, tr('Visible while open. Saved notes are hidden.','Nyitva látszik. A mentett jegyzetek rejtettek.'))) : null;
    return [h('div', {class:'ta-app'}, toolbar(it), IDLEMSG, h('main', {class:'ta-main'}, ...main.flat().filter(Boolean)), dock), noteBar];
  }
  /* Under the picture: own-question box (the question text itself is in the question row). */
  function sceneQ2(it){
    const sc = it.sc, onObj = !!it.sel;
    if (!onObj && !ui.addQ) return null;
    return h('div', {class:'ta-sceneq2', id:'ta-sceneq'}, onObj ? h('div', {class:'ta-snav'}, h('button', {type:'button', class:'ta-sm', id:'ta-sc-q', onclick:() => { ui.sceneMode = 'questions'; ui.sel = null; savePos(); render(); }}, tr('‹ Back to the picture questions','‹ Vissza a képkérdésekhez')), h('button', {type:'button', class:'ta-sm' + (ui.smeth === 'recog' ? ' on' : ''), id:'ta-sm-recog', onclick:() => { ui.smeth = 'recog'; render(); }}, tr('Show me','Mutasd')), h('button', {type:'button', class:'ta-sm' + (ui.smeth === 'name' ? ' on' : ''), id:'ta-sm-name', onclick:() => { ui.smeth = 'name'; render(); }}, tr('Name it','Nevezd meg'))) : null,
      ui.addQ ? h('div', {class:'ta-snav'}, h('input', {type:'text', id:'ta-sown-in', placeholder:tr('Type your question and press Enter','Írd be a kérdést és nyomj Entert'), onkeydown:e => { if (e.key === 'Enter') { ui.addQ = false; addSceneOwn(sc.k, e.target.value); } else if (e.key === 'Escape') { ui.addQ = false; render(); } }})) : null);
  }


  /* ---------- Detailed teacher mode (the 3 Dec interface, same engine) ---------- */
  function convView(){
    const a = ui.cat, md = convModel(a), r = rungOf(a), sec = a === 'warmup' ? null : T.FLOW.find(f => f.k === a.slice(5));
    const rungs = h('div', {class:'ta-chips'}, ...T.CONV_RUNGS.map((x, i) => h('button', {type:'button', class:'ta-chip' + (r === i + 1 ? ' on' : ''), style:r === i + 1 ? 'background:#0B3F4C;color:#fff' : '', 'data-rung':i + 1, onclick:() => setRung(a, i + 1)}, (i + 1) + ' ' + L(x))));
    const qs = h('div', {}, ...md.list.map((q, i) => h('p', {}, h('button', {type:'button', class:'ta-btn' + (i === ui.idx ? ' on' : ''), 'data-q':i, onclick:() => { ui.idx = i; savePos(); render(); }}, h('span', {style:'color:' + MK[markOf(convKey(a, q))].c}, '● '), (i + 1) + '. ' + q.q))));
    return [h('div', {class:'ta-card'}, h('h2', {}, (a === 'warmup' ? '☀️ ' + tr('Informal warm-up','Informális bemelegítés') : '🌊 ' + L(sec))), h('p', {class:'ta-note'}, a === 'warmup' ? tr('Suggested opening, never compulsory: skip, simplify, replace or ask your own question at any time. If the student cannot follow, jump straight to numbers, colours, animals or objects.','Javasolt nyitás, soha nem kötelező: kihagyhatod, egyszerűsítheted, lecserélheted vagy saját kérdést tehetsz fel. Ha a tanuló nem érti, ugorj számokra, színekre, állatokra vagy tárgyakra.') : tr('Questions by step; Easier and Harder swap the question.','Kérdések lépcsőnként; a Könnyebb/Nehezebb azonnal másik kérdést ad.')), rungs, qs),
      h('div', {class:'ta-card'}, md.stim, h('div', {class:'ta-teach'}, h('div', {class:'lab'}, tr('Teacher only','Csak tanárnak')), md.how ? h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), md.how) : null, md.task ? h('p', {class:'ta-note'}, tr('The student sees: ','A tanuló ezt látja: ') + '“' + md.task + '”') : null, h('p', {}, h('b', {}, md.say)), md.guide ? h('p', {class:'ta-note'}, tr('This is guidance for you, so the student screen shows a neutral picture.','Ez útmutató neked, ezért a tanulói képernyőn semleges kép látszik.')) : null), md.key ? markPanel(md.key, {meta:md.meta}) : null,
        h('div', {class:'ta-chips'}, btn('◀ ' + tr('Previous','Előző'), () => move(-1), '', {id:'ta-prev'}), btn(tr('Next','Következő') + ' ▶', () => move(1), '', {id:'ta-next'}), btn(tr('Auto-advance: ','Automatikus továbblépés: ') + (ui.auto ? tr('on','be') : tr('off','ki')), () => { ui.auto = !ui.auto; render(); }, ui.auto ? 'on' : '', {id:'ta-auto'}))),
      sec ? h('details', {class:'ta-card'}, h('summary', {}, tr('All suggested prompts for this section','A szakasz összes javasolt kérdése')), h('ul', {}, ...sec.p.map(q => h('li', {}, q)))) : null];
  }
  function customView(){
    return [h('div', {class:'ta-card'}, h('h2', {}, tr('My own questions','Saját kérdések')), h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), tr(T.TASKS.custom.t[0], T.TASKS.custom.t[1]), ' ', tr('The student sees: ','A tanuló ezt látja: ') + '“' + tr(T.TASKS.custom.s[0], T.TASKS.custom.s[1]) + '”'), h('p', {class:'ta-note'}, tr('Spontaneous questions that are not in the bank. Add one in Notes, or with ＋ in shared-screen mode.','Spontán kérdések, amelyek nincsenek a bankban. Add hozzá a Jegyzetekben vagy a ＋ gombbal a közös képernyős módban.'))), ...S.custom.map(c => h('div', {class:'ta-card'}, h('p', {}, h('b', {}, c.q)), markPanel('c:' + c.id, {onMark:() => render(), meta:{custom:true, q:c.q}})))];
  }
  function teacherRun(){
    const navBtn = (k, label, extra) => h('button', {type:'button', class:'ta-btn' + (ui.cat === k ? ' on' : ''), 'data-cat':k, onclick:() => setArea(k)}, label, extra || '');
    const catProg = c => { const ms = methodsFor(c); let n = 0; c.w.forEach(w => ms.forEach(m => { if (markOf(vkey(c, w, m)) !== 'nt') n++; })); return n ? ' · ' + n : ''; };
    const bar = h('div', {class:'ta-tbwrap'}, toolbar(cur()), h('div', {class:'ta-shiftrow'}, ...shiftBtns(false), btn(ui.hideT ? tr('Show teacher panel','Tanári panel mutatása') : tr('Hide teacher panel','Tanári panel elrejtése'), () => { ui.hideT = !ui.hideT; render(); }, ui.hideT ? 'on' : '', {id:'ta-hide'}), btn('⇄ ' + tr('Shared-screen mode','Közös képernyős mód'), () => setMode('shared'), '', {id:'ta-mode-bar'})));
    const nav = h('div', {class:'ta-nav', role:'navigation'}, h('h4', {}, tr('Conversation (flow)','Beszélgetés (flow)')), navBtn('warmup', '☀️ ' + tr('Warm-up','Bemelegítés')), ...T.FLOW.map(f => navBtn('conv:' + f.k, '💬 ' + L(f).split(',')[0].slice(0, 30))), navBtn('_flow', '🌊 ' + tr('Section timings and lists','Szakaszok és listák')),
      h('h4', {}, tr('Vocabulary','Szókincs')), ...T.CATS.map(c => navBtn(c.k, c.icon + ' ' + L(c).split(' (')[0].split(':')[0].split(', ')[0], catProg(c))),
      h('h4', {}, tr('Pictures','Képek')), ...T.SCENES.map(s => navBtn('scene:' + s.k, '🖼️ ' + L(s))),
      h('h4', {}, tr('Language','Nyelvtan')), navBtn('_grammar', '🧩 ' + tr('Grammar and mistakes','Nyelvtan és hibák')),
      h('h4', {}, tr('Skills','Készségek')), ...T.SKILLS.map(s => navBtn('skill:' + s.k, '🗣️ ' + L(s))),
      h('h4', {}, tr('Teacher','Tanár')), navBtn('custom', '❓ ' + tr('My questions','Saját kérdések')), navBtn('_notes', '📝 ' + tr('Notes and custom questions','Jegyzetek és saját kérdések')), navBtn('_review', '🔎 ' + tr('Review marked items','Jelölt elemek áttekintése')), A.bare ? null : h('a', {class:'ta-btn', href:A.href('test/assessment/')}, '← ' + tr('Back','Vissza')));
    const a = ui.cat; let main;
    if (a.startsWith('scene:')) main = sceneView(a.slice(6)); else if (a.startsWith('skill:')) main = skillView(a.slice(6)); else if (isConv(a)) main = convView(); else if (a === 'custom') main = customView();
    else if (a === '_flow') main = flowView(); else if (a === '_grammar') main = grammarView(); else if (a === '_notes') main = notesView(); else if (a === '_review') main = reviewView(); else main = vocabView(cat(a));
    return [bar, ui.idle ? h('p', {class:'ta-idle', id:'ta-idle', role:'status'}, tr('⏸ Timing paused: nothing was touched for ' + Math.round(IDLE_MS / 60000) + ' minutes (time after the first 3 is not counted). Touch anything to continue.','⏸ Az időmérés szünetel: ' + Math.round(IDLE_MS / 60000) + ' perce nem nyúltak semmihez (az első 3 perc utáni idő nem számít). Érints meg bármit a folytatáshoz.')) : null, ui.msg ? h('p', {class:'ta-note', role:'status'}, ui.msg) : null, h('div', {class:'ta-grid'}, nav, h('div', {}, main)), legendCard()];
  }
  const legendCard = () => h('details', {class:'ta-card', id:'ta-legend'}, h('summary', {}, tr('Private legend of the discreet symbols (do not open on a shared screen)','A diszkrét jelek magyarázata (közös képernyőn ne nyisd meg)')),
    h('p', {}, ...T.MARKS.map(m => h('span', {}, h('b', {}, T.SYMS[m.k] + ' [' + m.key + '] '), L(m) + ' · '))), h('p', {}, ...T.COMMS.map(c => h('span', {}, h('b', {}, c.sym + ' [' + c.key + '] '), L(c) + ' · '))),
    h('p', {class:'ta-note'}, tr('Quick marks: a answered correctly · s communicated with mistakes · d needed help · f could not answer. Keys: ← → previous / next · [ ] easier / harder · n quick note · x skip · u undo last mark · p show the prompt briefly · ! flag for review. Your own shorthand can be added later.','Gyors jelölések: a helyes · s hibákkal közölte · d segítséggel · f nem tudta. Billentyűk: ← → előző / következő · [ ] könnyebb / nehezebb · n gyors jegyzet · x kihagyás · u utolsó jelölés visszavonása · p kérdés rövid mutatása · ! megjelölés átnézésre. Saját rövidítések később adhatók hozzá.')));
  function run(){ return ui.mode === 'shared' ? sharedRun() : teacherRun(); }

  /* ---------- marking panel (shared) ---------- */
  const REASONS = [['', '—'], ['unknown', tr('Does not know the word','Nem ismeri a szót')], ['instruction', tr('Misunderstood the instruction','Nem értette az utasítást')], ['nervous', tr('Nervous','Ideges')], ['hesitation', tr('Hesitation, then correct','Habozás, majd helyes')], ['express', tr('Understands but cannot express it','Érti, de nem tudja kifejezni')]];
  const VIA = [['spoke', tr('Said aloud','Szóban')], ['pointed', tr('Pointed','Mutatta')], ['acted', tr('Acted out','Eljátszotta')], ['read', tr('Read aloud','Felolvasta')], ['wrote', tr('Wrote it (student)','Leírta (a tanuló)')]];
  function markPanel(key, opts){
    opts = opts || {};
    const r = R(key) || {}, cur = r.m || 'nt';
    const box = h('div', {class:'ta-teach', 'data-key':key});
    const after = m => { if (opts.onMark) opts.onMark(m); else if (ui.auto && (m === 'ind' || m === 'inc' || m === 'nt')) { next(); render(); } else render(); };
    const marks = h('div', {class:'ta-marks', role:'group', 'aria-label':'Mark'}, ...T.MARKS.map(m => h('button', {type:'button', 'data-mark':m.k, class:cur === m.k ? 'sel' : '', style:'background:' + m.c, title:'Key ' + m.key, onclick:() => { applyMark(key, m.k, opts.meta); after(m.k); }}, '[' + m.key + '] ' + (m.k === 'nt' ? tr('Skip (not tested)','Kihagyás (nem tesztelt)') : L(m)))));
    const comm = h('div', {class:'ta-chips', role:'group', 'aria-label':'Communicative success'}, h('span', {class:'ta-note'}, tr('Communicative success (separate from help and accuracy): ','Közlési siker (a segítségtől és pontosságtól külön): ')), ...T.COMMS.map(c => h('button', {type:'button', 'data-comm':c.k, class:'ta-chip' + (r.comm === c.k ? ' on' : ''), style:r.comm === c.k ? 'background:#0B3F4C;color:#fff' : '', title:'Key ' + c.key, onclick:() => { applyComm(key, c.k, opts.meta); after(c.k); }}, c.sym + ' [' + c.key + '] ' + L(c))));
    const hist = attemptsOf(r), util = h('div', {class:'ta-chips'}, btn('↶ ' + tr('Undo last mark','Utolsó jelölés visszavonása'), () => { undoMark(key); opts.onMark ? opts.onMark() : render(); }, '', {'data-act':'undo'}), btn(r.unclear ? tr('Picture/prompt unclear: on','Kép/feladat nem egyértelmű: be') : tr('Picture/prompt unclear','Kép/feladat nem egyértelmű'), () => { toggleUnclear(key, opts.meta); opts.onMark ? opts.onMark() : render(); }, r.unclear ? 'on' : '', {'data-act':'unclear'}), btn(r.flag ? tr('Flagged for review','Megjelölve átnézésre') : tr('Flag for review','Megjelölés átnézésre'), () => { toggleFlag(key, opts.meta); opts.onMark ? opts.onMark() : render(); }, r.flag ? 'on' : '', {'data-act':'flag'}));
    const histEl = h('p', {class:'ta-note', id:'ta-hist'}, hist.length ? tr('Attempts: ','Próbálkozások: ') + hist.map((x, i) => (i + 1) + '. ' + x.kind + ' ' + T.SYMS[x.m] + (x.voided ? ' (voided)' : '')).join('  →  ') : tr('No attempt recorded yet (untested).','Még nincs rögzített próbálkozás (nem tesztelt).'));
    const f = (name, label, ph, area) => h('label', {}, label, h(area ? 'textarea' : 'input', {type:area ? null : 'text', rows:area ? '2' : null, 'data-f':name, placeholder:ph || '', value:area ? null : (r[name] || ''), oninput:e => { setRec(key, {[name]:e.target.value}, opts.meta); }}, area ? (r[name] || '') : null));
    const via = h('select', {'data-f':'via', onchange:e => setRec(key, {via:e.target.value}, opts.meta)}, ...VIA.map(v => h('option', {value:v[0], selected:(r.via || 'spoke') === v[0] ? true : null}, v[1])));
    const reason = h('select', {'data-f':'reason', onchange:e => setRec(key, {reason:e.target.value}, opts.meta)}, ...REASONS.map(v => h('option', {value:v[0], selected:(r.reason || '') === v[0] ? true : null}, v[1])));
    box.append(h('div', {class:'lab'}, tr('Teacher only: mark','Csak tanárnak: jelölés')), marks, comm, util, histEl,
      h('details', {open:(r.ans || r.note || r.mistake) ? true : null}, h('summary', {}, tr('Optional: what the student said, observations','Opcionális: amit a tanuló mondott, megfigyelések')),
        h('div', {class:'ta-opt'}, f('ans', tr('Initial independent answer (verbatim, before any help)','Első önálló válasz (szó szerint, segítség előtt)')), f('hu', tr('Hungarian translation given','Adott magyar fordítás')), f('pron', tr('Pronunciation observation','Kiejtési megfigyelés')), f('mistake', tr('Specific mistake','Konkrét hiba')), f('assist', tr('Assistance I gave','Általam adott segítség')), f('note', tr('Teacher note','Tanári megjegyzés'), '', true),
          h('label', {}, tr('How the student answered','A tanuló válasza módja'), via), h('label', {}, tr('If not independent: what was the difficulty?','Ha nem önálló: mi volt a nehézség?'), reason))));
    box.append(layers(key, opts));
    return box;
  }
  /* Three layers of evidence: Performance (the mark + initial independent answer above), Process (what the student reveals), Intervention (what helped and what happened after). The initial answer is never overwritten by the after-help answer. */
  function layers(key, opts){
    const r = R(key) || {}, has = k => (r.tags || []).some(t => t.k === k);
    const say = h('p', {class:'ta-note', id:'ta-say'}, '');
    const chip = (tg, kind) => { const b = h('button', {type:'button', class:'ta-chip' + (has(tg.k) ? ' on' : ''), style:has(tg.k) ? 'background:#0B3F4C;color:#fff' : '', 'data-tag':tg.k, onclick:() => {
      const cur = (R(key) || {}).tags || []; const on = cur.some(t => t.k === tg.k);
      const nt = on ? cur.filter(t => t.k !== tg.k) : cur.concat([{k:tg.k, kind, t:now()}]);
      setRec(key, {tags:nt}, opts.meta); if (!R(key).m) setRec(key, {m:'nt'}, opts.meta);
      b.classList.toggle('on', !on); b.style.cssText = on ? '' : 'background:#0B3F4C;color:#fff';
      say.textContent = on ? '' : tr('Say aloud (so the recording carries it): ','Mondd ki hangosan (hogy a felvétel rögzítse): ') + '“' + tg.say + '”'; } }, tg.en); return b; };
    const fld = (name, label, ph) => h('label', {}, label, h('input', {type:'text', 'data-f':name, placeholder:ph || '', value:r[name] || '', oninput:e => setRec(key, {[name]:e.target.value}, opts.meta)}));
    const afterSel = h('select', {'data-f':'afterMark', onchange:e => setRec(key, {afterMark:e.target.value}, opts.meta)}, ...[['', '—'], ['ok', tr('Correct after help','Helyes segítség után')], ['part', tr('Partly correct after help','Részben helyes segítség után')], ['no', tr('Still not correct','Még mindig nem helyes')]].map(v => h('option', {value:v[0], selected:(r.afterMark || '') === v[0] ? true : null}, v[1])));
    const retrySel = h('select', {'data-f':'retry', onchange:e => setRec(key, {retry:e.target.value}, opts.meta)}, ...[['', tr('Not tried','Nem próbáltuk')], ['ok', tr('Correct without help, again','Segítség nélkül újra helyes')], ['no', tr('Not yet without help','Segítség nélkül még nem megy')]].map(v => h('option', {value:v[0], selected:(r.retry || '') === v[0] ? true : null}, v[1])));
    return h('details', {class:'ta-layers', open:(r.tags && r.tags.length) || r.reasoning || r.afterAns ? true : null}, h('summary', {}, tr('Process and intervention (thinking aloud, help, retry)','Folyamat és beavatkozás (gondolkodás hangosan, segítség, újrapróba)')),
      h('p', {class:'ta-note'}, tr('Ask to show the thinking: ','Kérd, hogy mondja el a gondolkodását: ') + T.THINK.join(' · ')),
      h('div', {class:'lab'}, tr('Process: what the student revealed','Folyamat: amit a tanuló elárult')), h('div', {class:'ta-chips'}, ...T.PROCESS.map(t => chip(t, 'process'))),
      h('div', {class:'lab'}, tr('Intervention: what I did','Beavatkozás: amit tettem')), h('div', {class:'ta-chips'}, ...T.INTERV.map(t => chip(t, 'intervention'))), say,
      h('div', {class:'ta-opt'}, fld('reasoning', tr('What the student said about their reasoning (verbatim)','Amit a tanuló a gondolkodásáról mondott (szó szerint)')), fld('afterAns', tr('Answer AFTER help (the initial answer above is kept)','Válasz a segítség UTÁN (a fenti első válasz megmarad)')),
        h('label', {}, tr('Result after help','Eredmény segítség után'), afterSel), h('label', {}, tr('Try again later without help','Később újra, segítség nélkül'), retrySel)),
      h('p', {class:'ta-note'}, tr('A correct answer after help is learning during the assessment. It does not turn the mark above into independent mastery.','A segítség utáni helyes válasz tanulás a felmérés közben. Nem teszi önálló tudássá a fenti jelölést.')));
  }
  function next(){ const it = cur(); if (it && ui.idx < (it.n || 1) - 1) { ui.idx++; ui.labels = false; ui.peek = false; ui.reveal = false; savePos(); } ui.sel = null; }
  function suggest(){
    // Next untested item at the current level in the current vocabulary category, else the next category with untested items
    const order2 = T.CATS.map(c => c.k), start = Math.max(0, order2.indexOf(ui.cat));
    for (let o = 0; o < order2.length; o++) { const c = cat(order2[(start + o) % order2.length]), ms = methodsFor(c);
      for (let i = 0; i < c.w.length; i++) { if (!c.letters && !c.phonics && o > 0 && tierOf(c, i) > 1) continue; for (let mi = 0; mi < ms.length; mi++) if (markOf(vkey(c, c.w[i], ms[mi])) === 'nt' && !(isAmb(c, c.w[i]) && PICM.indexOf(ms[mi].k) >= 0)) { setArea(c.k); ui.idx = i; ui.mi = mi; ui.view = 'run'; savePos(); render(); return; } } }
    ui.msg = tr('Everything at the starting step has been marked. Try Harder, or another area.','Minden kezdő lépcsőn lévő elem jelölve van. Próbáld a Nehezebbet vagy másik területet.'); render();
  }

  /* ---------- vocabulary ---------- */
  const PICM = ['recog', 'name'];
  const dupMap = {}; T.CATS.forEach(c => { if (c.letters || c.phonics) return; const m = {}; c.w.forEach(w => { m[w.pic] = (m[w.pic] || 0) + 1; }); dupMap[c.k] = m; });
  /* A picture that could equally show another word is ambiguous: picture methods are held back for it (the teacher may override), and a student is never marked down for an unclear picture. */
  const isAmb = (c, w) => !c.letters && !c.phonics && (T.ABSTRACT.indexOf(c.k) >= 0 || T.AMBIG.indexOf(w.en) >= 0 || (dupMap[c.k] && dupMap[c.k][w.pic] > 1));
  function vocabModel0(c){
    const ms = methodsFor(c); ui.idx = Math.max(0, Math.min(ui.idx, c.w.length - 1)); const w = c.w[ui.idx], amb = isAmb(c, w);
    const allowed = ms.filter(x => !(amb && !ui.allowAmb && PICM.indexOf(x.k) >= 0));
    let m = ms[Math.min(ui.mi, ms.length - 1)]; if (allowed.indexOf(m) < 0) m = allowed[0] || m;
    const stim = h('div', {class:'ta-stim', id:'ta-stim'});
    const isRecog = m.k === 'recog' || m.k === 'lname' || m.k === 'psound';
    const vkeyNow = vkey(c, w, m); let choices = null;
    if (isRecog) { const ids = order([ui.idx].concat(distract(c, ui.idx, 3)), c.k + w.en); const rr = S.rec[vkeyNow], last = rr ? liveOf(rr).slice(-1)[0] : null; choices = ids.map(i => ({ci:i, en:c.w[i].en}));
      stim.append(h('div', {class:'ta-choices' + (ids.length === 4 ? ' ta-c4' : '')}, ...ids.map(i => h('div', Object.assign({class:'ta-choice' + (last && last.chosen === c.w[i].en ? ' picked' : '') + (ui.reveal && last && i === ui.idx ? ' is-target' : ''), 'data-ci':String(i), role:'button', tabindex:'0', 'aria-label':'answer choice', onclick:() => { if (ui.mode === 'shared') chooseAnswer(i); }}, c.phonics ? {style:'font-size:clamp(34px,8vw,64px)'} : {}), c.phonics ? c.w[i].pic : picOf(c, c.w[i]))))); }
    else if (['name', 'lread', 'lsound', 'pread', 'lcase'].indexOf(m.k) >= 0) stim.append(h('div', {class:'ta-pic'}, c.letters ? w.en : (c.phonics ? w.en.replace('spelling: ', '') : picOf(c, w))));
    else if (m.k === 'ans') stim.append(h('p', {class:'ta-bigq'}, w.en));
    else stim.append(h('p', {class:'ta-bigq ta-neutral'}, m.k === 'act' ? '🙋' : '🗣️'));
    if (ui.labels && !c.letters && m.k !== 'ans') stim.append(h('p', {class:'ta-bigq'}, h('b', {}, w.en)));
    const clip = (m.ab === 'rec' || m.k === 'e2h' || m.k === 'psound') ? C.clip(w.en, 'en') : null; // never offer audio that would speak the answer
    return {kind:'vocab', area:c.k, c, w, ms, allowed, m, amb, key:vkeyNow, stim, say:m.say(w), clip, choices, target:ui.idx, objective:!!choices, n:c.w.length, i:ui.idx, speaking:false, meta:{cat:c.k, word:w.en, method:m.k, ab:m.ab, ambiguousPicture:amb && PICM.indexOf(m.k) >= 0}};
  }
  function vocabView(c){
    const md = vocabModel(c), m = md.m, w = md.w, n = md.n, key = md.key;
    const mSel = h('div', {class:'ta-chips', role:'group', 'aria-label':'Method'}, ...md.ms.map((x, i) => { const off = md.allowed.indexOf(x) < 0; return h('button', {type:'button', class:'ta-chip' + (x === m ? ' on' : ''), style:(x === m ? 'background:#0B3F4C;color:#fff' : '') + (off ? ';opacity:.45' : ''), disabled:off ? true : null, title:off ? tr('The picture for this word could be read as another word. Use the Hungarian methods, or allow the picture anyway.','Ennek a szónak a képe más szónak is olvasható. Használd a magyar módszereket, vagy engedélyezd mégis a képet.') : null, 'data-method':x.k, onclick:() => { ui.mi = i; render(); }}, (AB[x.ab] ? AB[x.ab][lang() === 'en' ? 0 : 1] + ': ' : '') + L(x)); }));
    const st = h('span', {class:'ta-note', role:'status'});
    const teach = h('div', {class:'ta-teach'}, h('div', {class:'lab'}, tr('Teacher only','Csak tanárnak')), md.how ? h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), md.how) : null, md.task ? h('p', {class:'ta-note'}, tr('The student sees: ','A tanuló ezt látja: ') + '“' + md.task + '”') : null, h('p', {}, h('b', {}, md.say)), h('p', {class:'ta-note'}, 'EN: ', h('b', {}, w.en), ' · HU: ', h('b', {}, w.hu), ' · ', tr('words step','szószint'), ' ', c.letters || c.phonics ? '–' : tierOf(c, ui.idx), ' · ', rungLabel(c.k, rungOf(c.k))),
      md.amb ? h('p', {class:'ta-note', id:'ta-amb'}, tr('Picture may be ambiguous for this word: ','A kép ennél a szónál többértelmű lehet: ') + (ui.allowAmb ? tr('picture methods allowed; a wrong answer will not count against the student.','a képes módszerek engedélyezve; a hibás válasz nem számít a tanuló ellen.') : tr('picture methods are held back.','a képes módszerek vissza vannak tartva.')) + ' ', btn(ui.allowAmb ? tr('Hold pictures back','Képek visszatartása') : tr('Use the picture anyway','Kép használata mégis'), () => { ui.allowAmb = !ui.allowAmb; render(); }, '', {id:'ta-allowamb'})) : null,
      h('p', {}, md.clip ? btn('🔊 ' + tr('Play recorded audio','Felvétel lejátszása'), () => C.play(md.clip, st), '', {id:'ta-audio'}) : h('span', {class:'ta-note'}, tr('No recorded audio (or it would speak the answer). Read it aloud yourself.','Nincs felvétel (vagy kimondaná a választ). Olvasd fel te.')), ' ', st));
    const tiles = h('div', {class:'ta-tiles', id:'ta-tiles'}, ...c.w.map((x, i) => { const mk = markOf(vkey(c, x, m)); return h('button', {type:'button', class:'ta-tile' + (i === ui.idx ? ' sel' : ''), 'data-i':i, title:x.en, onclick:() => { ui.idx = i; ui.labels = false; savePos(); render(); }}, h('span', {style:'font-size:' + (x.pic.length > 3 ? '1.1rem' : '1.6rem')}, picOf(c, x)), h('i', {style:'background:' + MK[mk].c})); }));
    return [h('div', {class:'ta-card'}, h('h2', {}, c.icon + ' ' + L(c)), mSel,
      h('p', {class:'ta-note'}, (ui.idx + 1) + ' / ' + n + ' · ', tr('Receptive (understands) and productive (says) are recorded separately, so choose each method on purpose.','A befogadó (érti) és kifejező (mondja) tudást külön rögzítjük, ezért tudatosan válassz módszert.'))),
      h('div', {class:'ta-card'}, md.stim, teach, markPanel(key, {meta:md.meta}), h('div', {class:'ta-chips'}, btn('◀ ' + tr('Previous','Előző'), () => move(-1), '', {id:'ta-prev'}), btn(tr('Next','Következő') + ' ▶', () => move(1), '', {id:'ta-next'}), btn(tr('Auto-advance after marking: ','Automatikus továbblépés jelölés után: ') + (ui.auto ? tr('on','be') : tr('off','ki')), () => { ui.auto = !ui.auto; render(); }, ui.auto ? 'on' : '', {id:'ta-auto'}), btn(ui.labels ? tr('Hide word for student','Szó elrejtése') : tr('Show word to student (this item only)','Szó mutatása (csak ennél az elemnél)'), () => { ui.labels = !ui.labels; render(); }))),
      h('div', {class:'ta-card'}, h('h3', {}, tr('Board: all words, this method','Tábla: minden szó, ez a módszer')), tiles)];
  }

  /* ---------- unified current item: the one engine both interface modes use ---------- */
  const noParen = q => q.replace(/\s*\([^)]*\)/g, '').trim();
  const GUIDE = {picture:'🖼️', targeted:'🧩', skills:'📖'};
  /* Guidance-only sections (picture description, targeted investigation, skills) are menus: they offer the next places to go instead of an empty prompt. */
  function guideStim(sec){
    const g = T.GUIDES[sec], nm = c => c.startsWith('scene:') ? L(T.SCENES.find(x => x.k === c.slice(6))) : c.startsWith('skill:') ? L(T.SKILLS.find(x => x.k === c.slice(6))).replace(/\s*\(.*\)/, '') : c.indexOf('_grammar:') === 0 ? (c.endsWith('level') ? tr('Grammar','Nyelvtan') : tr('Library','Könyvtár')) : secName(c);
    return h('div', {class:'ta-stim ta-guide', id:'ta-stim'}, h('p', {class:'ta-bigq ta-gh'}, tr(g.h[0], g.h[1])), h('div', {class:'ta-chips ta-gchips'}, ...g.to.map(c => h('button', {type:'button', class:'ta-jbtn', 'data-go':c, onclick:() => goTo(c)}, nm(c)))));
  }
  function convModel0(a){
    const list = convList(a); ui.idx = Math.max(0, Math.min(ui.idx, list.length - 1)); const it = list[ui.idx], sec = a === 'warmup' ? 'warmup' : a.slice(5);
    if (!it) return {kind:'conv', area:a, key:null, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq ta-neutral'}, '💬')), say:'', n:0, i:0, speaking:true, meta:null, list};
    const guide = !!GUIDE[sec], stim = guide ? guideStim(sec) : h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq', id:'ta-bigq'}, noParen(it.q)));
    return {kind:'conv', area:a, key:convKey(a, it), stim, say:it.q, n:list.length, i:ui.idx, speaking:true, list, guide, meta:{flow:sec, q:it.q, rung:it.rung, i:it.i, section:sec}};
  }
  /* Picture board: unlabelled illustration with invisible tap targets. Mark dots are drawn only for the teacher's own screen. */
  function sceneBoard(sc, dots){
    const mk = o => { const a = markOf('s:' + sc.k + ':' + o.en + ':recog'), b = markOf('s:' + sc.k + ':' + o.en + ':name'); return b !== 'nt' ? b : a; };
    return h('div', {class:'ta-scene ta-scene-img', id:'ta-scene'}, h('img', {src:sc.img, alt:'', draggable:'false'}), ...sc.obj.filter(o => !o.off).map(o => h('button', {type:'button', 'data-obj':o.en, class:'ta-hs' + (ui.sceneMode === 'objects' && ui.sel === o.en ? ' sel' : ''), style:'left:' + Math.min(96.4, Math.max(3.6, o.hx)) + '%;top:' + Math.min(93.6, Math.max(6.4, o.hy)) + '%', 'aria-label':'object' + (ui.labels ? ' ' + o.en : ''), onclick:() => { ui.sel = o.en; ui.sceneMode = 'objects'; ui.labels = false; savePos(); render(); }}, dots ? h('i', {style:'background:' + MK[mk(o)].c}) : null)));
  }
  const sceneQs = (sc, r) => (sc.ladderX && sc.ladderX[r] && sc.ladderX[r].length) ? sc.ladderX[r] : T.LADDER[r].map(q => ({q, hint:''}));

  /* Picture header: name and position, previous / next picture, a picker with all twelve, and a thumbnail strip. */
  function sceneBar(sc){
    const n = T.SCENES.length, ix = T.SCENES.indexOf(sc), prev = T.SCENES[(ix + n - 1) % n], next = T.SCENES[(ix + 1) % n], go = x => () => setArea('scene:' + x.k);
    return h('div', {class:'ta-scenebar', id:'ta-scenebar'}, h('div', {class:'ta-scenehead'}, h('b', {id:'ta-scenetitle'}, L(sc) + ' — ' + tr('Picture ','Kép ') + (ix + 1) + tr(' of ',' / ') + n)),
      h('div', {class:'ta-snav'}, h('button', {type:'button', class:'ta-sm', id:'ta-prevpic', title:L(prev), onclick:go(prev)}, '‹ ' + tr('Previous picture','Előző kép')), h('select', {id:'ta-picsel', 'aria-label':tr('Choose a picture','Válassz képet'), onchange:e => setArea('scene:' + e.target.value)}, ...T.SCENES.map((x, i) => h('option', {value:x.k, selected:x === sc ? true : null}, (i + 1) + '. ' + L(x)))), h('button', {type:'button', class:'ta-sm', id:'ta-nextpic', title:L(next), onclick:go(next)}, tr('Next picture','Következő kép') + ' ›')),
      h('div', {class:'ta-thumbs', id:'ta-thumbs', role:'group', 'aria-label':tr('All pictures','Az összes kép')}, ...T.SCENES.map((x, i) => h('button', {type:'button', class:'ta-thumb' + (x === sc ? ' on' : ''), 'data-scene':x.k, title:(i + 1) + '. ' + L(x), 'aria-label':L(x), onclick:go(x)}, h('img', {src:x.img, alt:'', loading:'lazy'}), h('span', {}, i + 1)))));
  }
  function addSceneOwn(k, q){ q = String(q || '').trim(); if (!q) return; const own = sceneOwn(k); const id = 'x' + (own.length + 1); own.push({id, q, t:now()}); persist(); const sc = T.SCENES.find(x => x.k === k); ui.sceneMode = 'questions'; ui.sel = null; ui.idx = sceneItems(sc, rungOf('scene:' + k)).length - 1; savePos(); render(); }
  /* Under the picture: the current question (a conversation prompt, never an answer), question position, own-question box, and how to use the picture. */
  function sceneQBlock(it, sm){
    const sc = it.sc, onObj = !!it.sel, items = onObj ? null : sceneItems(sc, it.r);
    const head = onObj ? tr('Tapped object — ask about it, then mark.','Megérintett tárgy — kérdezz rá, majd jelölj.') : tr('Question ','Kérdés ') + (it.i + 1) + tr(' of ',' / ') + it.n + (it.sceneItem && it.sceneItem.kind === 'own' ? ' · ' + tr('your own question','saját kérdésed') : it.sceneItem && it.sceneItem.kind === 'general' ? ' · ' + tr('whole picture','az egész kép') : '');
    return h('div', {class:'ta-sceneq', id:'ta-sceneq'}, h('small', {id:'ta-sceneqn'}, head), h('p', {class:'ta-bigq ta-sq', id:'ta-sq'}, onObj ? (ui.smeth === 'recog' ? tr('Show me — say the word aloud, then tap what the student points to.','Mutasd meg — mondd ki a szót, majd koppints arra, amire a tanuló mutat.') : tr('Name it — ask “What is this?” without saying the word.','Nevezd meg — kérdezd: „What is this?” a szó kimondása nélkül.')) : it.say),
      h('div', {class:'ta-snav'}, onObj ? sm(tr('‹ Back to talking about the picture','‹ Vissza a kép megbeszéléséhez'), () => { ui.sceneMode = 'questions'; ui.sel = null; savePos(); render(); }, {id:'ta-sc-q'}) : null, onObj ? [sm(tr('Show me','Mutasd'), () => { ui.smeth = 'recog'; render(); }, {id:'ta-sm-recog'}, ui.smeth === 'recog' ? 'on' : ''), sm(tr('Name it','Nevezd meg'), () => { ui.smeth = 'name'; render(); }, {id:'ta-sm-name'}, ui.smeth === 'name' ? 'on' : '')] : null,
        sm('＋ ' + tr('My own question','Saját kérdés'), () => { ui.addQ = !ui.addQ; render(); setTimeout(() => { const i = document.getElementById('ta-sown-in'); if (i) i.focus(); }, 30); }, {id:'ta-sown-btn', title:tr('Type a question you asked, so it is recorded with this picture','Írd be a feltett kérdést, hogy a képhez rögzítődjön')})),
      ui.addQ ? h('div', {class:'ta-snav'}, h('input', {type:'text', id:'ta-sown-in', placeholder:tr('Type your question and press Enter','Írd be a kérdést és nyomj Entert'), onkeydown:e => { if (e.key === 'Enter') { ui.addQ = false; addSceneOwn(sc.k, e.target.value); } else if (e.key === 'Escape') { ui.addQ = false; render(); } }})) : null,
      h('p', {class:'ta-note', id:'ta-scenehelp'}, onObj ? '' : tr('You can ask anything about the picture and mark the answer with the marks below. Tapping a thing in the picture is optional.','A képről bármit kérdezhetsz, a választ az alábbi jelölésekkel értékeled. A kép egy részletére koppintani nem kötelező.')));
  }
  /* A picture is a conversation first: item 0 is the whole picture (any question the teacher asks), then the ladder questions for the chosen step, then the teacher's own questions. Tapping an object is optional. */
  const sceneOwn = k => { S.sceneOwn = S.sceneOwn || {}; return S.sceneOwn[k] = S.sceneOwn[k] || []; };
  function sceneItems(sc, r){
    const own = sceneOwn(sc.k);
    return [{kind:'general', key:'sd:' + sc.k + ':general', q:tr('Describe the whole picture, or ask anything you like.','Írd le az egész képet, vagy kérdezz bármit.'), meta:{scene:sc.k, general:true}}]
      .concat(sceneQs(sc, r).map((qo, i) => ({kind:'q', key:'sq:' + sc.k + ':' + r + ':' + i, q:qo.q, hint:qo.hint, meta:{scene:sc.k, level:r, q:qo.q}})))
      .concat(own.map(o => ({kind:'own', key:'sx:' + sc.k + ':' + o.id, q:o.q, meta:{scene:sc.k, own:true, q:o.q}})));
  }
  function sceneModel0(k){
    const sc = T.SCENES.find(x => x.k === k), r = rungOf('scene:' + k), pix = T.SCENES.indexOf(sc) + 1;
    const board = sc.img ? sceneBoard(sc, false) : h('div', {class:'ta-scene', id:'ta-scene', style:'background:' + sc.bg}, ...sc.obj.map(o => h('button', {type:'button', 'data-obj':o.en, class:ui.sceneMode === 'objects' && ui.sel === o.en ? 'sel' : '', style:'left:' + o.x + '%;top:' + o.y + '%;font-size:' + (o.s * 1.15) + 'rem', 'aria-label':'object' + (ui.labels ? ' ' + o.en : ''), onclick:() => { ui.sel = o.en; ui.sceneMode = 'objects'; ui.labels = false; savePos(); render(); }}, o.pic)));
    const sel = ui.sceneMode === 'objects' && ui.sel && sc.obj.find(o => o.en === ui.sel);
    if (sel) { const rec = ui.smeth === 'recog';
      return {kind:'scene', area:'scene:' + k, key:'s:' + k + ':' + sel.en + ':' + ui.smeth, stim:board, say:rec ? 'Show me the ' + sel.en + '.' : 'Point to it: “What is this?” (do not say the word)', n:1, i:0, speaking:false, sc, r, sel, pix, meta:{scene:k, obj:sel.en, ab:rec ? 'rec' : 'prod'}}; }
    const items = sceneItems(sc, r); ui.idx = Math.max(0, Math.min(ui.idx, items.length - 1)); const it = items[ui.idx], selx = ui.sel && sc.obj.find(o => o.en === ui.sel);
    return {kind:'scene', area:'scene:' + k, key:it.key, stim:board, say:it.q.replace('{obj}', selx ? selx.en : 'the object').replace(/\{[^}]+\}/g, '…'), hint:it.hint || '', n:items.length, i:ui.idx, speaking:true, sc, r, pix, sceneItem:it, meta:it.meta};
  }
  function skillModel0(k){
    const sk = T.SKILLS.find(x => x.k === k); ui.idx = Math.max(0, Math.min(ui.idx, sk.prompts.length - 1)); const p = sk.prompts[ui.idx];
    let show; if (k === 'listen') show = '🎧'; else if (k === 'read') show = T.SKILL_STIM[p] === undefined ? p : (T.SKILL_STIM[p] === null ? '📖' : T.SKILL_STIM[p]); else show = noParen(p);
    return {kind:'skill', area:'skill:' + k, key:'k:' + k + ':' + ui.idx, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq' + (k === 'listen' || show === '📖' ? ' ta-neutral' : ''), id:'ta-bigq'}, show), k === 'listen' ? h('p', {class:'ta-cap', id:'ta-cap'}, tr('Your teacher reads aloud','A tanár felolvassa')) : null), say:p, n:sk.prompts.length, i:ui.idx, speaking:k === 'speak', meta:{skill:k, prompt:p}};
  }
  function customModel0(){
    const n = S.custom.length; ui.idx = Math.max(0, Math.min(ui.idx, Math.max(0, n - 1))); const c = S.custom[ui.idx];
    if (!c) return {kind:'custom', area:'custom', key:null, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq ta-neutral'}, '💬')), say:tr('No custom question yet: add one in Notes.','Még nincs saját kérdés: adj hozzá a Jegyzetekben.'), n:0, i:0, speaking:true, meta:null};
    return {kind:'custom', area:'custom', key:'c:' + c.id, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq', id:'ta-bigq'}, c.q)), say:c.q, n, i:ui.idx, speaking:true, meta:{custom:true, q:c.q}};
  }
  function gramModel0(){
    ensureGrammar(); const items = gramItems(); ui.idx = Math.max(0, Math.min(ui.idx, Math.max(0, items.length - 1))); const it = items[ui.idx];
    if (!it) return {kind:'grammar', area:'_grammar', key:null, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq ta-neutral'}, '…')), say:'', n:items.length, i:0, speaking:false, items, meta:null};
    return {kind:'grammar', area:'_grammar', key:(it.lib ? 'm:' : 'g:') + it.id, stim:h('div', {class:'ta-stim', id:'ta-stim'}, h('p', {class:'ta-bigq', id:'ta-gprompt'}, it.prompt)), say:tr('Let the student read or hear it, then answer in their own words. Accept any valid alternative.','A tanuló olvassa vagy hallja, majd saját szavaival válaszol. Fogadj el minden helyes változatot.'), n:items.length, i:ui.idx, it, items, speaking:false, meta:{gram:true, id:it.id, tid:it.tid || null, band:it.band || null, prompt:it.prompt, cat:it.cat || null}};
  }

  /* Each exercise carries a neutral line for the student ("task") and a private how-to for the teacher ("how"). A task never names the target. */
  const safeTask = (txt, w) => { const ws = [w && w.en, w && w.hu].filter(Boolean).map(x => String(x).toLowerCase().replace(/ \(.*/, '')).filter(x => x.length > 2); const low = ' ' + txt.toLowerCase().replace(/[^a-záéíóöőúüű0-9]+/g, ' ') + ' '; return ws.some(x => low.includes(' ' + x + ' ')) ? tr('Follow your teacher.','Kövesd a tanárt.') : txt; };
  function withTask(m, key, w){ const t = T.TASKS[key]; if (!t || !m) return m; m.task = safeTask(tr(t.s[0], t.s[1]), w); m.how = tr(t.t[0], t.t[1]); m.taskKey = key; return m; }
  const vocabModel = c => { const m = vocabModel0(c); return withTask(m, m.m.k, m.w); };
  const convModel = a => { const m = convModel0(a); return withTask(m, m.guide ? 'guide' : (m.kind === 'conv' && a !== 'warmup' && /^conv:(opinions|past|future|home|routine|intro|reflection|situations)$/.test(a) ? 'conv' : 'conv'), null); };
  const sceneModel = k => { const m = sceneModel0(k); return withTask(m, m.sel ? (ui.smeth === 'recog' ? 'sceneRecog' : 'sceneName') : 'sceneQ', null); };
  const skillModel = k => withTask(skillModel0(k), 'skill' + k, null);
  const customModel = () => withTask(customModel0(), 'custom', null);
  const gramModel = () => withTask(gramModel0(), 'gram', null);
  function cur(){
    const a = ui.cat;
    if (isVocab(a)) return vocabModel(cat(a)); if (isConv(a)) return convModel(a); if (a.startsWith('scene:')) return sceneModel(a.slice(6)); if (a.startsWith('skill:')) return skillModel(a.slice(6)); if (a === '_grammar') return gramModel(); if (a === 'custom') return customModel();
    return null;
  }
  function move(d){
    const it = cur(); if (!it) return; const a = ui.cat;
    if (it.kind === 'scene' && ui.sceneMode === 'objects' && it.sel) { ui.sceneMode = 'questions'; ui.sel = null; ui.labels = false; savePos(); render(); return; }
    const ni = ui.idx + d;
    if (ni < 0 || ni >= (it.n || 1)) { ui.msg = ni < 0 ? tr('This is the first item here.','Ez az első elem itt.') : tr('That was the last item here. Choose another section, or step Harder.','Ez volt az utolsó elem itt. Válassz másik szakaszt, vagy lépj Nehezebbre.'); render(); return; }
    ui.idx = ni; ui.msg = ''; ui.labels = false; ui.peek = false; ui.reveal = false; savePos(); persist(); render();
  }
  /* Objective exercises: tapping an answer records it automatically (first tap = the initial attempt). Nothing tells the student whether it was right; the teacher decides when to continue and may reveal the answer. */
  function chooseAnswer(i){
    const it = cur(); if (!it || !it.choices || !it.key) return; const ch = it.choices.find(x => x.ci === i); if (!ch) return;
    applyMark(it.key, i === it.target ? 'ind' : 'inc', Object.assign({}, it.meta, {autoScored:true}), {chosen:ch.en}); ui.reveal = false; render();
  }
  /* Marking acts on the item shown, in either interface mode. */
  function doMark(m){
    const it = cur(); if (it && it.objective && m !== 'nt') { ui.msg = tr('Tap an answer: it is recorded automatically.','Koppints egy válaszra: automatikusan rögzítődik.'); render(); return; } if (!it || !it.key) { if (it) { ui.msg = tr('Choose an object first.','Előbb válassz egy tárgyat.'); render(); } return; }
    if (m === 'nt') { applyMark(it.key, 'nt'); advance(it); return; }
    applyMark(it.key, m, it.meta); if (ui.auto && (m === 'ind' || m === 'inc')) advance(it); else render();
  }
  function doComm(c){ const it = cur(); if (!it || !it.key) return; applyComm(it.key, c, it.meta); if (ui.auto && (c === 'acc' || c === 'err' || c === 'none')) advance(it); else render(); }
  function advance(it){ if (it.kind === 'scene' && ui.sceneMode === 'objects' && it.sel) { ui.sceneMode = 'questions'; ui.sel = null; savePos(); render(); return; } if (ui.idx < (it.n || 1) - 1) move(1); else { ui.msg = tr('That was the last item here. Choose another section, or step Harder.','Ez volt az utolsó elem itt. Válassz másik szakaszt, vagy lépj Nehezebbre.'); render(); } }
  const doUndo = () => { const it = cur(); if (it && it.key) { undoMark(it.key); render(); } };
  const doFlag = () => { const it = cur(); if (it && it.key) { toggleFlag(it.key, it.meta); render(); } };
  const doUnclear = () => { const it = cur(); if (it && it.key) { toggleUnclear(it.key, it.meta); render(); } };
  let peekT = null;
  function doPeek(){ ui.peek = true; render(); clearTimeout(peekT); peekT = setTimeout(() => { ui.peek = false; render(); }, 6000); }
  /* Quick evidence capture: attached to the item shown, with assessment, student, item, section, time and attempt. Never auto-corrected. */
  function addNote(text, kind){
    text = String(text || '').trim(); if (!text) return; const it = cur(), r = it && it.key ? S.rec[it.key] : null;
    S.obs.push({t:now(), assessmentId:S.id, studentId:S.studentId, itemRef:it && it.key || null, section:ui.cat, attempt:r ? liveOf(r).length : 0, kind:kind || 'note', text, cat:ui.cat}); persist();
  }
  document.addEventListener('keydown', e => {
    if (!S || ui.view !== 'run' || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    const k = e.key, area = ui.cat, itemArea = isVocab(area) || isConv(area) || area === '_grammar' || area === 'custom' || (ui.mode === 'shared' && (area.startsWith('scene:') || area.startsWith('skill:')));
    const mk = T.MARKS.find(x => x.key === k); if (mk && itemArea) { e.preventDefault(); doMark(mk.k); return; }
    const cm = T.COMMS.find(x => x.key === k); if (cm && itemArea) { e.preventDefault(); doComm(cm.k); return; }
    const qk = Object.keys(QUICK).find(x => QUICK[x].key === k); if (qk && itemArea) { e.preventDefault(); quickMark(qk); return; }
    if (!itemArea) return;
    if (k === 'ArrowRight') { e.preventDefault(); move(1); } else if (k === 'ArrowLeft') { e.preventDefault(); move(-1); } else if (k === ']') shift(1); else if (k === '[') shift(-1);
    else if (k === 'n' || k === 'N') { e.preventDefault(); ui.noteOpen = true; render(); setTimeout(() => { const i = document.getElementById('ta-qn'); if (i) i.focus(); }, 30); }
    else if (k === 'x' || k === 'X') doMark('nt'); else if (k === 'u' || k === 'U') doUndo(); else if (k === 'p' || k === 'P') doPeek(); else if (k === '!') doFlag();
  });

  /* ---------- scenes ---------- */
  const AMBN = {clock:tr('The clock hands are stylised: do not score an exact time.','Az óra mutatói stilizáltak: pontos időt ne pontozz.'), mother:tr('Family roles are intended scene roles, not facts: accept woman / mum / lady.','A családi szerepek a jelenet szándékolt szerepei, nem tények: fogadd el: nő / anya / hölgy.'), father:tr('Family roles are intended scene roles, not facts: accept man / dad.','A családi szerepek szándékolt szerepek, nem tények: fogadd el: férfi / apa.'), girl:tr('Child roles are contextual: accept child / girl / boy where the picture is ambiguous.','A gyerekszerepek kontextusfüggők: fogadd el: gyerek / lány / fiú, ha a kép nem egyértelmű.'), menu:tr('The menu is recognised from context (blank red cover).','Az étlap a helyzetből ismerhető fel (üres piros borító).'), bottle:tr('Small bottle on the rear shelf; accept bottle / drink bottle.','Kis üveg a hátsó polcon; fogadd el: üveg.'), fish:tr('Stylised fish: do not use colour as the cue.','Stilizált hal: a szín ne legyen támpont.'), 'price tag':tr('Blank tag: accept label / tag.','Üres címke: fogadd el: címke / árcédula.'), house:tr('Buildings are contextual: accept building / house.','Az épületek kontextusfüggők: fogadd el: épület / ház.'), school:tr('Buildings are contextual: accept building / school.','Az épületek kontextusfüggők: fogadd el: épület / iskola.'), coffee:tr('A hot drink in a mug: accept coffee / tea / drink.','Meleg ital bögrében: fogadd el: kávé / tea / ital.')};
  function sceneView(k){
    const sc = T.SCENES.find(s => s.k === k), lvl = rungOf('scene:' + k);
    const objKey = (o, mk) => 's:' + sc.k + ':' + o.en + ':' + mk;
    const sel = ui.sel && sc.obj.find(o => o.en === ui.sel);
    const dot = o => { const a = markOf(objKey(o, 'recog')), b = markOf(objKey(o, 'name')), best = [a, b].find(x => x !== 'nt') ? (b !== 'nt' ? b : a) : 'nt'; return best; };
    const board = sc.img ? sceneBoard(sc, true) : h('div', {class:'ta-scene', id:'ta-scene', style:'background:' + sc.bg}, ...sc.obj.map(o => h('button', {type:'button', 'data-obj':o.en, class:ui.sel === o.en ? 'sel' : '', style:'left:' + o.x + '%;top:' + o.y + '%;font-size:' + (o.s * 1.15) + 'rem', 'aria-label':'object ' + (ui.labels ? o.en : ''), onclick:() => { ui.sel = o.en; render(); }}, o.pic, h('i', {style:'background:' + MK[dot(o)].c}))));
    const panel = sel ? h('div', {class:'ta-card', id:'ta-objcard'}, h('h3', {}, tr('Optional: the object you tapped','Opcionális: a megérintett tárgy') + ': ' + (ui.labels ? sel.en : '🔒')),
      h('div', {class:'ta-teach'}, h('div', {class:'lab'}, tr('Teacher only','Csak tanárnak')), h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), tr(T.TASKS.sceneRecog.t[0], T.TASKS.sceneRecog.t[1]), ' ', tr(T.TASKS.sceneName.t[0], T.TASKS.sceneName.t[1])), h('p', {}, h('b', {}, sel.en), ' · ', sel.hu), AMBN[sel.en] ? h('p', {class:'ta-note', id:'ta-objnote'}, AMBN[sel.en]) : null),
      h('h4', {}, tr('Receptive: “Show me the …”','Befogadó: „Mutasd meg …”')), markPanel(objKey(sel, 'recog'), {onMark:() => render(), meta:{scene:sc.k, obj:sel.en, ab:'rec'}}),
      h('h4', {}, tr('Productive: “What is this?” (point, do not say the word)','Kifejező: „Mi ez?” (mutass rá, ne mondd a szót)')), markPanel(objKey(sel, 'name'), {onMark:() => render(), meta:{scene:sc.k, obj:sel.en, ab:'prod'}})) : h('p', {class:'ta-note'}, tr('Tap an object in the picture to mark whether the student knows it.','Koppints egy tárgyra a képen, és jelöld, hogy a tanuló ismeri-e.'));
    const levels = h('div', {class:'ta-chips'}, ...T.LEVELS.map(l => h('button', {type:'button', class:'ta-chip' + (l.n === lvl ? ' on' : ''), style:l.n === lvl ? 'background:#0B3F4C;color:#fff' : '', onclick:() => setRung('scene:' + k, l.n)}, l.n + ' ' + L(T.SCENE_RUNGS[l.n - 1]))));
    const qs = sceneQs(sc, lvl);
    const qlist = h('div', {}, ...qs.map((qo, i) => { const q = qo.q, key = 'sq:' + sc.k + ':' + lvl + ':' + i; return h('details', {open:R(key) ? true : null}, h('summary', {}, (markOf(key) !== 'nt' ? '● ' : '○ ') + q.replace('{obj}', sel ? sel.en : '…').replace(/\{[^}]+\}/g, '…') + (qo.hint ? '  [' + qo.hint + ']' : '')), markPanel(key, {onMark:() => render(), meta:{scene:sc.k, level:lvl, q}})); }));
    const gKey = 'sd:' + sc.k + ':general', own = sceneOwn(sc.k);
    const whole = h('div', {class:'ta-card', id:'ta-whole'}, h('h3', {}, tr('Whole picture: description and spontaneous conversation','Az egész kép: leírás és spontán beszélgetés')), h('p', {class:'ta-note'}, tr('Ask the student to describe the picture, say what people are doing, talk about colours, objects, animals, seasons and places, or ask anything you like. Mark the conversation here; no object needs to be chosen.','Kérd meg a tanulót, hogy írja le a képet, mondja el, mit csinálnak az emberek, beszéljen színekről, tárgyakról, állatokról, évszakokról és helyekről, vagy kérdezz bármit. A beszélgetést itt jelöld; tárgyat nem kell választani.')), markPanel(gKey, {onMark:() => render(), meta:{scene:sc.k, general:true}}));
    const ownBox = h('div', {class:'ta-card', id:'ta-ownq'}, h('h3', {}, tr('Your own questions about this picture','Saját kérdéseid ehhez a képhez')), h('div', {class:'ta-snav'}, h('input', {type:'text', id:'ta-sown-in-t', placeholder:tr('Type a question you asked, then press Enter','Írd be a feltett kérdést, majd nyomj Entert'), onkeydown:e => { if (e.key === 'Enter') { addSceneOwn(sc.k, e.target.value); } }}), btn(tr('Add','Hozzáad'), () => addSceneOwn(sc.k, document.getElementById('ta-sown-in-t').value), '', {id:'ta-sown-add'})), ...own.map(o => h('details', {open:R('sx:' + sc.k + ':' + o.id) ? true : null}, h('summary', {}, o.q), markPanel('sx:' + sc.k + ':' + o.id, {onMark:() => render(), meta:{scene:sc.k, own:true, q:o.q}}))));
    return [sceneBar(sc), h('div', {class:'ta-card'}, h('h2', {}, '🖼️ ' + L(sc)), h('p', {class:'ta-note'}, tr('Objects are not labelled for the student. Tapping an object is optional. Illustration and hotspots checked against the picture (V13); the school picture-book scenes can be added later.','A tárgyak nincsenek felcímkézve a tanulónak. Koppints egy tárgyra a rögzítéshez. Az illusztráció és a pontok ellenőrizve (V13); az iskolai képeskönyv jelenetei később hozzáadhatók.')), board,
      sc.obj.some(o => o.off) ? h('p', {class:'ta-note', id:'ta-offtargets'}, tr('Not visible in this picture (point to something real, or skip): ','Nem látható ezen a képen (mutass valami valódira, vagy hagyd ki): ') + sc.obj.filter(o => o.off).map(o => o.en).join(', ')) : null,
      h('p', {}, btn(ui.labels ? tr('Hide object names','Nevek elrejtése') : tr('Show object names (teaching)','Nevek mutatása (tanításhoz)'), () => { ui.labels = !ui.labels; render(); }))), whole, panel,
      h('div', {class:'ta-card'}, h('h3', {}, tr('Suggested questions about this picture (easier to harder)','Javasolt kérdések a képhez (könnyebbtől a nehezebbig)')), levels, qlist, (sc.notesX && sc.notesX[lvl]) ? h('p', {class:'ta-note'}, sc.notesX[lvl]) : null, sc.audit ? h('details', {}, h('summary', {}, tr('Picture audit (teacher only)','Képellenőrzés (csak tanárnak)')), h('p', {class:'ta-note'}, sc.audit)) : (ui.unlocked ? null : h('p', {class:'ta-note', id:'ta-lockednote'}, tr('Showing the general picture questions. Unlock the full ladders and picture notes on the start page.','Az általános képkérdések látszanak. A teljes lépcsők és képjegyzetek a kezdőlapon oldhatók fel.')))), ownBox];
  }

  /* ---------- skills ---------- */
  function skillView(k){
    const sk = T.SKILLS.find(s => s.k === k);
    return h('div', {class:'ta-card'}, h('h2', {}, '🗣️ ' + L(sk)), h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), tr(T.TASKS['skill' + k].t[0], T.TASKS['skill' + k].t[1]), ' ', tr('The student sees: ','A tanuló ezt látja: ') + '“' + tr(T.TASKS['skill' + k].s[0], T.TASKS['skill' + k].s[1]) + '”'), ...sk.prompts.map((p, i) => { const key = 'k:' + k + ':' + i; return h('details', {open:R(key) ? true : null}, h('summary', {}, (markOf(key) !== 'nt' ? '● ' : '○ ') + p), markPanel(key, {onMark:() => render(), meta:{skill:k, prompt:p}})); }),
      k === 'write' ? h('p', {class:'ta-note'}, tr('Record writing only if the student actually wrote. Words you typed for a spoken answer are speaking evidence, not writing.','Az írást csak akkor jelöld, ha a tanuló valóban írt. Amit te gépeltél be szóbeli válaszhoz, az beszédbizonyíték, nem írás.')) : null);
  }


  /* ---------- flow-based conversation sections (optional, any order) ---------- */
  function flowView(){
    const open = S.flow && S.flow.open;
    return [h('div', {class:'ta-card'}, h('h2', {}, '🌊 ' + tr('Angolon Flow-Based Diagnostic','Angolon Flow alapú diagnosztika')), h('p', {class:'ta-note'}, tr('Optional sections of about five minutes. Use them in any order, skip or change direction whenever the student leads you elsewhere. Starting a section only timestamps it so the recording and the record can be matched; nothing is forced.','Opcionális, kb. ötperces szakaszok. Bármilyen sorrendben használhatod, kihagyhatod, vagy irányt válthatsz, ha a tanuló máshová visz. A szakasz indítása csak időbélyeget rögzít, hogy a felvétel és a rekord párosítható legyen; semmi sem kötelező.')),
      h('p', {class:'ta-note'}, tr('Thinking aloud: ','Gondolkodás hangosan: ') + T.THINK.join(' · ')), h('p', {class:'ta-note'}, tr('Time spent in each section is recorded automatically: ','Az egyes szakaszokban töltött időt automatikusan rögzítjük: ') + Object.entries(sectionTimings(S)).map(([k, v]) => secName(k) + ' ' + fmtMS(v.ms)).join(' · '))),
      ...T.FLOW.map(f => { const used = (S.flowLog || []).filter(x => x.k === f.k).length, isOpen = open === f.k;
        return h('div', {class:'ta-card', 'data-flow':f.k}, h('h3', {}, (isOpen ? '▶ ' : used ? '✓ ' : '○ ') + L(f) + ' · ~' + f.min + ' min'),
          h('div', {class:'ta-chips'}, btn(tr('Open the questions','Kérdések megnyitása'), () => setArea('conv:' + f.k), '', {'data-open-conv':f.k}), btn(isOpen ? tr('End section','Szakasz vége') : tr('Start section (timestamp)','Szakasz indítása (időbélyeg)'), () => { S.flowLog = S.flowLog || []; S.flow = S.flow || {}; if (isOpen) { S.flowLog.push({k:f.k, start:S.flow.t, end:now()}); S.flow.open = null; } else { if (S.flow.open) S.flowLog.push({k:S.flow.open, start:S.flow.t, end:now()}); S.flow.open = f.k; S.flow.t = now(); } persist(); render(); }, isOpen ? 'on' : '', {'data-flow-btn':f.k})),
          h('ul', {}, ...f.p.map(q => h('li', {}, q))),
          ...f.p.slice(0, 0), h('details', {}, h('summary', {}, tr('Mark this section','Szakasz jelölése')), markPanel('f:' + f.k, {onMark:() => render(), meta:{flow:f.k}}))); })];
  }

  /* ---------- grammar ---------- */
  let GRAM_LOADED = null;
  function loadScript(src){ return new Promise(r => { const s = document.createElement('script'); s.src = A.href(src); s.onload = () => r(true); s.onerror = () => r(false); document.head.append(s); }); }
  function ensureGrammar(){ if (GRAM_LOADED) return GRAM_LOADED; GRAM_LOADED = Promise.all([window.ANGOLON_ITEMS ? true : loadScript('test/assessment/diagnostic/items.js'), window.AP_V80 ? true : loadScript('learn/textbook/expansion/v80-data.js')]).then(() => { render(); }); return GRAM_LOADED; }
  const LV2BAND = {1:['A1'], 2:['A2'], 3:['B1','B2'], 4:['C1','C2']};
  function gramItems(){
    if (ui.gsrc === 'library') { const V = window.AP_V80; if (!V) return []; const t2 = {}; Object.entries(V.targets).forEach(([t, o]) => o.ids.forEach(i => { t2[i] = [t, o]; })); const out = []; V.groups.forEach(g => g.items.forEach(it => { const tt = t2[it.id]; if (!tt) return; if (ui.gcat && tt[1].cat !== ui.gcat) return; out.push({id:it.id, prompt:it.prompt, answer:it.answer, alts:it.alts, note:it.note, tid:tt[0], cat:tt[1].cat, point:tt[1].point, lib:true}); }));
      /* Library exercises are practice items: some prompts state the answer ("Use “walk” in the sentence"). They stay in the Library but are not used for assessment. */
      const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), leaks = x => { if (!x.answer || x.answer === x.prompt) return false; const a = String(x.answer).trim(); if (a.length < 2) return false; const t = x.prompt.replace(/\([^()]*\/[^()]*\)/g, ''); return new RegExp('(^|[^A-Za-z])' + esc(a) + '([^A-Za-z]|$)', 'i').test(t); };
      ui.gramHidden = out.filter(leaks).length; return out.filter(x => !leaks(x)); }
    const I = window.ANGOLON_ITEMS; if (!I) return []; const bands = LV2BAND[rungOf('_grammar')]; const out = []; const seen = new Set();
    const add = a => { if (seen.has(a[0]) || bands.indexOf(a[1]) < 0) return; seen.add(a[0]); out.push({id:a[0], band:a[1], prompt:a[2]}); };
    (I.groups || []).forEach(g => (g.items || []).forEach(add)); (I.screenItems || []).forEach(add); return out;
  }
  function grammarView(){
    ensureGrammar();
    const items = gramItems(); ui.idx = Math.max(0, Math.min(ui.idx, items.length - 1)); const it = items[ui.idx];
    const V = window.AP_V80, cats = V ? Object.values(V.targets).map(t => t.cat).filter((v, i, a) => a.indexOf(v) === i).sort() : [];
    const src = h('div', {class:'ta-chips'}, btn(tr('Graded prompts by level (A1–C2 items)','Szintezett feladatok (A1–C2)'), () => { ui.gsrc = 'level'; ui.idx = 0; savePos(); render(); }, ui.gsrc === 'level' ? 'on' : '', {id:'ta-g-level'}), btn(tr('Mistake Library: authentic recurring mistakes','Hibatár: tipikus, valódi hibák'), () => { ui.gsrc = 'library'; ui.idx = 0; savePos(); render(); }, ui.gsrc === 'library' ? 'on' : '', {id:'ta-g-lib'}));
    const filt = ui.gsrc === 'library' ? h('select', {id:'ta-gcat', onchange:e => { ui.gcat = e.target.value; ui.idx = 0; render(); }}, h('option', {value:''}, tr('All areas','Minden terület')), ...cats.map(c => h('option', {value:c, selected:ui.gcat === c ? true : null}, c))) : h('p', {class:'ta-note'}, tr('Items follow the current level (Easier/Harder): ','A feladatok az aktuális szintet követik (Könnyebb/Nehezebb): ') + LV2BAND[rungOf('_grammar')].join(' / ') + ' · ' + rungLabel('_grammar', rungOf('_grammar')));
    const head = h('div', {class:'ta-card'}, h('h2', {}, '🧩 ' + tr('Grammar and mistakes','Nyelvtan és hibák')), src, filt, ui.gsrc === 'library' && ui.gramHidden ? h('p', {class:'ta-note', id:'ta-gram-hidden'}, ui.gramHidden + tr(' Library exercises are hidden here because their prompt already states the answer. They remain in the Mistake Library for practice.',' könyvtári feladat rejtett itt, mert a feladat szövege már megadja a választ. A Hibatárban gyakorlásra megmaradnak.')) : null, h('p', {class:'ta-note'}, tr('Prefer independent production: ask the student to say or write the answer. Accept any valid alternative, and check the model answer only afterwards. The prompts are read aloud by you.','Inkább önálló választ kérj: a tanuló mondja vagy írja le. Fogadd el bármelyik helyes változatot, a mintát csak utána nézd meg. A feladatokat te olvasod fel.')));
    if (!it) return [head, h('p', {class:'ta-note'}, window.ANGOLON_ITEMS && window.AP_V80 ? tr('No items here.','Nincs elem.') : tr('Loading…','Betöltés…'))];
    const key = (it.lib ? 'm:' : 'g:') + it.id, ans = h('div', {class:'ta-teach'}, h('div', {class:'lab'}, tr('Teacher only','Csak tanárnak')), h('p', {class:'ta-how', id:'ta-how-t'}, h('b', {}, tr('What to do: ','Teendő: ')), tr(T.TASKS.gram.t[0], T.TASKS.gram.t[1])), it.lib ? [h('p', {}, h('b', {}, tr('Model: ','Minta: ')), it.answer, it.alts && it.alts.length ? ' (' + tr('also: ','még: ') + it.alts.join(' / ') + ')' : ''), h('p', {class:'ta-note'}, it.note || it.point), h('p', {class:'ta-note'}, it.cat + ' · ' + it.tid)] : h('p', {class:'ta-note'}, tr('Item band: ','Feladat szintje: ') + it.band + '. ' + tr('There is no printed answer key here: you judge the answer and accept valid alternatives.','Itt nincs nyomtatott megoldókulcs: te ítéled meg a választ, és elfogadod a helyes változatokat.')));
    const tiles = h('div', {class:'ta-tiles'}, ...items.slice(0, 120).map((x, i) => h('button', {type:'button', class:'ta-tile' + (i === ui.idx ? ' sel' : ''), onclick:() => { ui.idx = i; savePos(); render(); }}, String(i + 1), h('i', {style:'background:' + MK[markOf((x.lib ? 'm:' : 'g:') + x.id)].c}))));
    return [head, h('div', {class:'ta-card'}, h('p', {class:'ta-note'}, (ui.idx + 1) + ' / ' + items.length + (it.band ? ' · ' + it.band : '')), h('div', {class:'ta-stim'}, h('p', {style:'font-size:1.4rem;font-weight:800', id:'ta-gprompt'}, it.prompt)), ans, markPanel(key, {meta:{gram:true, id:it.id, tid:it.tid || null, band:it.band || null, prompt:it.prompt, cat:it.cat || null}}),
      h('div', {class:'ta-chips'}, btn('◀ ' + tr('Previous','Előző'), () => move(-1)), btn(tr('Next','Következő') + ' ▶', () => move(1)))), h('div', {class:'ta-card'}, tiles)];
  }

  /* ---------- notes, custom questions, review ---------- */
  function notesView(){
    const ta = h('textarea', {rows:'3', id:'ta-obs', placeholder:tr('Spontaneous observation (e.g. “corrected herself”, “needed translation”)','Spontán megfigyelés (pl. „kijavította magát”, „fordítás kellett”)')});
    const q = h('input', {type:'text', id:'ta-cq', placeholder:tr('My own question','Saját kérdés')}), qa = h('input', {type:'text', id:'ta-ca', placeholder:tr('What the student said','Amit a tanuló mondott')});
    const wr = h('input', {type:'text', id:'ta-wispr', value:S.wisprRef || '', placeholder:tr('e.g. recording title or time, so the transcript can be matched','pl. a felvétel címe vagy ideje, hogy az átirat párosítható legyen'), oninput:e => { S.wisprRef = e.target.value; persist(); }});
    return [h('div', {class:'ta-card'}, h('h2', {}, tr('Observation','Megfigyelés')), ta, btn(tr('Add observation','Megfigyelés hozzáadása'), () => { if (!ta.value.trim()) return; addNote(ta.value, 'note'); render(); }, 'pri', {id:'ta-addobs'}), ...S.obs.slice().reverse().map(o => h('p', {class:'ta-note'}, new Date(o.t).toLocaleTimeString() + ' · ' + o.text))),
      h('div', {class:'ta-card'}, h('h2', {}, tr('My own question','Saját kérdés')), h('div', {class:'ta-opt'}, h('label', {}, tr('Question','Kérdés'), q), h('label', {}, tr('Answer (verbatim)','Válasz (szó szerint)'), qa)), btn(tr('Add and mark','Hozzáadás és jelölés'), () => { if (!q.value.trim()) return; S.custom.push({id:'c' + (S.custom.length + 1), q:q.value.trim(), ans:qa.value.trim(), t:now()}); persist(); render(); }, 'pri', {id:'ta-addq'}),
        ...S.custom.map(c => h('details', {open:true}, h('summary', {}, c.q), markPanel('c:' + c.id, {onMark:() => render(), meta:{custom:true, q:c.q}})))),
      h('div', {class:'ta-card'}, h('h2', {}, tr('Recording reference (optional)','Felvétel hivatkozás (opcionális)')), h('p', {class:'ta-note'}, tr('If you record the lesson with Wispr Flow, write the recording title or start time here. The assessment identifier ','Ha Wispr Flow-val rögzíted az órát, írd ide a felvétel címét vagy kezdési idejét. A felmérés azonosítója ') + S.id + tr(' and the start time are saved in the record so the transcript can be matched.',' és a kezdési idő a rekordban van, így az átirat párosítható.')), wr)];
  }
  function reviewView(){
    const rows = Object.entries(S.rec).filter(([k, r]) => r.m && r.m !== 'nt').sort((a, b) => a[1].t - b[1].t);
    return h('div', {class:'ta-card'}, h('h2', {}, tr('Marked so far','Eddig jelölve') + ' (' + rows.length + ')'), h('table', {class:'ta-table', id:'ta-review'}, h('tr', {}, ...['Item', 'Mark', 'Said', 'Time'].map(x => h('th', {}, x))), ...rows.map(([k, r]) => h('tr', {}, h('td', {}, h('a', {href:'#', onclick:e => { e.preventDefault(); jump(k); }}, label(k))), h('td', {style:'color:' + MK[r.m].c + ';font-weight:800'}, L(MK[r.m])), h('td', {}, r.ans || ''), h('td', {}, new Date(r.t).toLocaleTimeString())))));
  }
  function jump(k){
    const p = k.split(':');
    if (p[0] === 'v') { const c = cat(p[1]); ui.cat = c.k; ui.idx = Math.max(0, c.w.findIndex(w => w.en === p[2])); ui.mi = Math.max(0, methodsFor(c).findIndex(m => m.k === p[3])); }
    else if (p[0] === 's') { ui.cat = 'scene:' + p[1]; ui.sel = p[2]; } else if (p[0] === 'sq' || p[0] === 'sd' || p[0] === 'sx') { ui.cat = 'scene:' + p[1]; ui.sceneMode = 'questions'; ui.sel = null; } else if (p[0] === 'k') { ui.cat = 'skill:' + p[1]; } else if (p[0] === 'c') { ui.cat = '_notes'; } else if (p[0] === 'f') { ui.cat = (p[1] === 'warmup' || p.length > 2) ? (p[1] === 'warmup' ? 'warmup' : 'conv:' + p[1]) : '_flow'; if (p.length > 2) { S.rung[p[1] === 'warmup' ? 'warmup' : 'conv:' + p[1]] = +p[2]; ui.idx = +p[3]; } } else { ui.cat = '_grammar'; ui.gsrc = p[0] === 'm' ? 'library' : 'level'; ui.idx = 0; }
    ui.labels = false; ui.peek = false; ui.reveal = false; savePos(); if (S.status === 'active') enterSec(ui.cat); persist(); render();
  }
  function label(k){ const p = k.split(':'), r = S.rec[k]; if (p[0] === 'v') return p[1] + ' · ' + p[2] + ' (' + p[3] + ')'; if (p[0] === 's') return 'scene ' + p[1] + ' · ' + p[2] + ' (' + p[3] + ')'; if (p[0] === 'sd') return 'scene ' + p[1] + ' · whole picture'; if (p[0] === 'sx') return 'scene ' + p[1] + ' · own question: ' + ((r.meta && r.meta.q) || ''); if (p[0] === 'sq') return 'scene ' + p[1] + ' · L' + p[2] + ' · ' + ((r.meta && r.meta.q) || ''); if (p[0] === 'k') return p[1] + ' · ' + ((r.meta && r.meta.prompt) || ''); if (p[0] === 'f') return 'conversation · ' + p[1] + (r && r.meta && r.meta.q ? ' · ' + r.meta.q : ''); if (p[0] === 'c') return 'custom · ' + ((r.meta && r.meta.q) || ''); return (r.meta && r.meta.prompt) || k; }

  /* ---------- report ---------- */
  const SCORE = {ind:1, rep:.8, ass:.5, part:.5, inc:0};
  function analyse(s){
    /* Knowledge is judged on the first live attempt (initial independent performance). Later attempts are history. Items marked unclear are inconclusive, not incorrect. */
    const E = Object.entries(s.rec).map(([k, r]) => [k, Object.assign({}, r, {m:initOf(r), latest:r.m})]).filter(([k, r]) => r.m && r.m !== 'nt' && !r.unclear);
    const out = {counts:{}, cats:{}, grammar:[], mistakes:[], bands:{}, scenes:{}, skills:{}, assisted:0, total:E.length, comm:{}, picture:{}, unclear:Object.entries(s.rec).filter(([k, r]) => r.unclear).map(([k]) => itemLabel(s, k)), flagged:Object.entries(s.rec).filter(([k, r]) => r.flag).map(([k]) => itemLabel(s, k)), multiAttempt:Object.entries(s.rec).filter(([k, r]) => liveOf(r).length > 1).length};
    Object.values(s.rec).forEach(r => { if (r.comm) out.comm[r.comm] = (out.comm[r.comm] || 0) + 1; });
    E.forEach(([k, r]) => { out.counts[r.m] = (out.counts[r.m] || 0) + 1; if (r.m === 'ass' || r.m === 'rep') out.assisted++; if (r.mistake || (r.m === 'inc' && r.ans)) out.mistakes.push({item:itemLabel(s, k), said:r.ans || '', mistake:r.mistake || '', hu:r.hu || ''}); });
    E.forEach(([k, r]) => { const p = k.split(':');
      if (p[0] === 'v') { const c = cat(p[1]); if (!c) return; const o = out.cats[c.k] = out.cats[c.k] || {name:c.en, total:c.w.length, words:{}}; const w = o.words[p[2]] = o.words[p[2]] || {}; const m = methodsFor(c).find(x => x.k === p[3]); w[p[3]] = {m:r.m, ab:m ? m.ab : '?', ans:r.ans || ''}; }
      else if (p[0] === 'sd' || p[0] === 'sq' || p[0] === 'sx') { const o = out.picture[p[1]] = out.picture[p[1]] || {general:null, questions:0, own:[]}; if (p[0] === 'sd') o.general = {first:r.m, comm:r.comm || null, accuracy:r.accuracy || null, said:r.ans || ''}; else if (p[0] === 'sq') o.questions++; else o.own.push({q:r.meta && r.meta.q, first:r.m, comm:r.comm || null, said:r.ans || ''}); }
      else if (p[0] === 's') { const o = out.scenes[p[1]] = out.scenes[p[1]] || {}; const w = o[p[2]] = o[p[2]] || {}; w[p[3]] = r.m; }
      else if (p[0] === 'g' || p[0] === 'm') { out.grammar.push({id:p[1], mark:r.m, said:r.ans || '', band:r.meta && r.meta.band, tid:r.meta && r.meta.tid, prompt:r.meta && r.meta.prompt, cat:r.meta && r.meta.cat}); if (r.meta && r.meta.band) { const b = out.bands[r.meta.band] = out.bands[r.meta.band] || {n:0, sum:0}; b.n++; b.sum += SCORE[r.m] || 0; } }
      else if (p[0] === 'f') { const o = out.skills['flow-' + p[1]] = out.skills['flow-' + p[1]] || []; o.push({prompt:'conversation section: ' + p[1], mark:r.m, said:r.ans || '', pron:r.pron || '', note:r.note || ''}); }
      else if (p[0] === 'k') { const o = out.skills[p[1]] = out.skills[p[1]] || []; o.push({prompt:r.meta && r.meta.prompt, mark:r.m, said:r.ans || '', pron:r.pron || '', note:r.note || ''}); } });
    return out;
  }
  function itemLabel(s, k){ const old = S; S = s; const l = label(k); S = old; return l; }
  function vocabSummary(a){
    const rows = []; Object.entries(a.cats).forEach(([ck, o]) => { let rec = 0, recT = 0, prod = 0, prodT = 0, known = [], reinforce = [], notKnown = [];
      Object.entries(o.words).forEach(([w, ms]) => { const mm = Object.values(ms); mm.forEach(x => { if (x.ab === 'rec') { recT++; if (x.m === 'ind' || x.m === 'rep') rec++; } else if (x.ab === 'prod') { prodT++; if (x.m === 'ind') prod++; } });
        const best = mm.some(x => x.m === 'ind'), any = mm.some(x => x.m === 'ind' || x.m === 'rep' || x.m === 'ass' || x.m === 'part'); if (best) known.push(w); else if (any) reinforce.push(w); else notKnown.push(w); });
      rows.push({k:ck, name:o.name, tested:Object.keys(o.words).length, of:o.total, receptive:rec + '/' + recT, productive:prod + '/' + prodT, independent:known, reinforce, notYet:notKnown}); });
    return rows;
  }
  function estimate(a){
    const out = []; Object.entries(a.bands).sort().forEach(([b, v]) => { const mean = v.sum / v.n; out.push({band:b, n:v.n, mean:Math.round(mean * 100) / 100, status:v.n < 4 ? 'not enough evidence (fewer than 4 items)' : mean >= .75 ? 'items at this band mostly secure' : mean >= .4 ? 'developing at this band' : 'items at this band mostly not yet secure'}); });
    return out;
  }
  function recommend(a, s){
    const rec = [], tids = [...new Set(a.grammar.filter(g => g.tid && g.mark !== 'ind').map(g => g.tid))].slice(0, 12);
    if (tids.length) rec.push({kind:'mistake-library', targets:tids, link:'test/assessment/next/?t=' + tids.join(',')});
    const vs = vocabSummary(a); const weak = vs.filter(r => r.reinforce.length || r.notYet.length).map(r => r.k);
    if (weak.length) rec.push({kind:'vocabulary', categories:weak, link:'words/'});
    rec.push({kind:'games', link:'games/'}, {kind:'angolon-plus', link:'plus/practice.html'});
    const untested = T.CATS.filter(c => !a.cats[c.k]).map(c => c.k);
    return {recommended:rec, nextTargets:{untestedCategories:untested, level:s.level}};
  }

  /* Diagnostic layer: derived from the three evidence layers. Only what was recorded; no explanations are invented for a student's thinking. */
  function diagnostic(s){
    const all = Object.entries(s.rec), tags = r => (r.tags || []).map(t => t.k), has = (r, k) => tags(r).indexOf(k) >= 0;
    const helped = {}; T.INTERV.forEach(i => { helped[i.k] = {label:i.en, used:0, correctAfter:0, partlyAfter:0, notAfter:0, retryCorrect:0, retryNot:0}; });
    const uncertainty = [], selfCorrected = [], reasoning = [];
    all.forEach(([k, r]) => { const item = itemLabel(s, k);
      tags(r).forEach(t => { const x = helped[t]; if (!x) return; x.used++; if (r.afterMark === 'ok') x.correctAfter++; else if (r.afterMark === 'part') x.partlyAfter++; else if (r.afterMark === 'no') x.notAfter++; if (r.retry === 'ok') x.retryCorrect++; else if (r.retry === 'no') x.retryNot++; });
      if (['two', 'unsure', 'cantexpress', 'knowhu'].some(t => has(r, t))) uncertainty.push({item, tags:tags(r).filter(t => ['two', 'unsure', 'cantexpress', 'knowhu'].indexOf(t) >= 0), initialAnswer:r.ans || '', reasoning:r.reasoning || ''});
      if (has(r, 'selfcorr')) selfCorrected.push(item); if (r.reasoning) reasoning.push({item, said:r.reasoning}); });
    const a = analyse(s), notProduced = [];
    Object.entries(a.cats).forEach(([ck, o]) => Object.entries(o.words).forEach(([w, ms]) => { const mm = Object.values(ms), rec = mm.some(x => x.ab === 'rec' && (x.m === 'ind' || x.m === 'rep')), prodTested = mm.some(x => x.ab === 'prod'), prodInd = mm.some(x => x.ab === 'prod' && x.m === 'ind'); if (rec && prodTested && !prodInd) notProduced.push(w + ' (' + ck + ')'); }));
    all.forEach(([k, r]) => { if (has(r, 'recogonly')) { const l = itemLabel(s, k); if (notProduced.indexOf(l) < 0) notProduced.push(l); } });
    const rep = {}; a.grammar.filter(g => g.mark === 'inc' || g.mark === 'part').forEach(g => { const key = g.tid || g.cat || g.id; (rep[key] = rep[key] || {key, cat:g.cat || null, tid:g.tid || null, count:0, examples:[]}); rep[key].count++; if (g.said) rep[key].examples.push(g.said); });
    const interv = Object.values(helped).reduce((n, x) => n + x.used, 0), after = Object.values(helped).reduce((n, x) => n + x.correctAfter, 0);
    const retryTried = all.filter(([k, r]) => r.retry).length, retryOk = all.filter(([k, r]) => r.retry === 'ok').length;
    return {layers:{performance:'mark and initial independent answer, per item', process:'tags, reasoning quotes', intervention:'what was done, answer after help, later retry without help'},
      understandsButCannotProduce:notProduced, uncertainty, selfCorrected, reasoningQuotes:reasoning, whichHelpsInfo:helped, interventionsUsed:interv, correctAfterHelp:after, retryWithoutHelp:{tried:retryTried, correct:retryOk},
      recurringMistakes:Object.values(rep).filter(x => x.count >= 2), singleMistakes:Object.values(rep).filter(x => x.count === 1).length,
      caution:'Correct after help is learning during the assessment, not independent mastery. Process tags are recorded only when the teacher recorded them; nothing is inferred.'};
  }
  function sectionTimings(s){ const o = {}; (s.secLog || []).forEach(g => { const t = o[g.k] = o[g.k] || {ms:0, visits:0}; t.ms += ((g.end || (s.status === 'active' ? now() : g.start)) - g.start); t.visits++; }); return o; }
  function build(s){
    const a = analyse(s), end = s.endedAt || (s.segments.length && (s.segments[s.segments.length - 1].end || s.updatedAt)) || now();
    return {schema:SCHEMA, assessmentId:s.id, studentId:s.studentId, studentLabel:s.studentLabel, ageGroup:s.age, status:s.status,
      startedAt:iso(s.startedAt), endedAt:s.endedAt ? iso(s.endedAt) : null, savedAt:iso(now()), activeMinutes:Math.round(durMs(s) / 6000) / 10, segments:s.segments.map(g => ({start:iso(g.start), end:g.end ? iso(g.end) : null})),
      wisprFlow:{recordingRef:s.wisprRef || null, note:'Match transcript by assessmentId, studentId and the start/end times. Do not infer pronunciation or confidence from the transcript alone.'},
      method:{respondedBy:'teacher-administered', typedAnswersAre:'verbatim oral answers entered by the teacher (independent production unless marked assisted); a student-written answer is marked via=wrote', untested:'items not marked are not tested, never incorrect'},
      finalLevel:s.level, summaryByCategory:vocabSummary(a), counts:a.counts, grammar:a.grammar, skills:a.skills, scenes:a.scenes, mistakes:a.mistakes, indicativeEvidenceByBand:estimate(a), cefrAssigned:false,
      observations:s.obs.map(o => ({at:iso(o.t), text:o.text, kind:o.kind || 'note', assessmentId:o.assessmentId || s.id, studentId:o.studentId || s.studentId, itemRef:o.itemRef || null, section:o.section || o.cat || null, attempt:o.attempt == null ? null : o.attempt})), customQuestions:s.custom.map(c => Object.assign({}, c, {mark:markOf('c:' + c.id), record:s.rec['c:' + c.id] || null})),
      pictureConversation:a.picture, communication:Object.assign({note:'communicative success is recorded separately from assistance (mark) and accuracy', counts:a.comm}), unclearItems:a.unclear, flaggedItems:a.flagged, itemsWithMultipleAttempts:a.multiAttempt, plannedMinutes:s.planMin || null, interfaceMode:s.mode || 'shared', schemaRevision:2, sectionTimings:Object.entries(sectionTimings(s)).map(([k, v]) => ({section:k, name:secName(k), seconds:Math.round(v.ms / 1000), visits:v.visits})), diagnostic:diagnostic(s), flowSections:(s.flowLog || []).map(f => ({section:f.k, start:iso(f.start), end:iso(f.end)})), teacherSummary:s.summary || '', recommendations:recommend(a, s), untestedCategories:T.CATS.filter(c => !a.cats[c.k]).map(c => c.k),
      records:s.rec, log:s.log, aiAnalysis:{status:'none', note:'Reserved for later enrichment (ChatGPT/Dot). Analysis is added as a separate record and never overwrites this file.'}, discrepancyFlags:[]};
  }
  function reportMd(d){
    const L1 = []; const p = x => L1.push(x);
    p('# Angolon Teacher Assessment: ' + d.studentLabel); p('');
    p('- Assessment ID: `' + d.assessmentId + '`  \n- Student ID: `' + d.studentId + '`  \n- Age group: ' + d.ageGroup + '  \n- Started: ' + d.startedAt + '  \n- Ended: ' + (d.endedAt || '(not finished)') + '  \n- Active time: ' + d.activeMinutes + ' min  \n- Recording reference: ' + (d.wisprFlow.recordingRef || '(none)'));
    p(''); p('Teacher-administered. Items not marked are **not tested**, not incorrect. No CEFR level is assigned.'); p('');
    p('## Marks (first independent attempt of each item)'); p(Object.entries(d.counts).map(([k, v]) => (MK[k] ? MK[k].en : k) + ': ' + v).join(' · ') || 'Nothing marked.'); p('');
    if (d.communication && Object.keys(d.communication.counts).length) { p('## Communicative success (recorded separately from help and accuracy)'); p(T.COMMS.filter(c => d.communication.counts[c.k]).map(c => c.en + ': ' + d.communication.counts[c.k]).join(' · ')); p(''); }
    if (d.itemsWithMultipleAttempts) { p('- Items with more than one attempt (history kept in the data file): ' + d.itemsWithMultipleAttempts); p(''); }
    if (d.unclearItems.length) { p('- Marked unclear (stimulus or prompt unclear, not counted as incorrect): ' + d.unclearItems.join('; ')); p(''); }
    if (d.flaggedItems.length) { p('- Flagged for review: ' + d.flaggedItems.join('; ')); p(''); }
    const pc = Object.entries(d.pictureConversation || {}); if (pc.length) { p('## Picture conversation'); pc.forEach(([k, v]) => { const sc = T.SCENES.find(x => x.k === k); p('- ' + (sc ? sc.en : k) + ': whole picture ' + (v.general ? (MK[v.general.first] ? MK[v.general.first].en : v.general.first) + (v.general.comm ? ' (communication: ' + v.general.comm + ')' : '') : 'not assessed') + '; ' + v.questions + ' suggested questions marked; ' + v.own.length + ' own questions' + (v.own.length ? ': ' + v.own.map(o => '“' + o.q + '”').join('; ') : '')); }); p(''); }
    p('## Vocabulary by category'); p('| Category | Words tested | Receptive | Productive | Independent | Needs reinforcement | Not yet known |'); p('|---|---|---|---|---|---|---|');
    d.summaryByCategory.forEach(r => p('| ' + r.name + ' | ' + r.tested + '/' + r.of + ' | ' + r.receptive + ' | ' + r.productive + ' | ' + r.independent.join(', ') + ' | ' + r.reinforce.join(', ') + ' | ' + r.notYet.join(', ') + ' |')); p('');
    p('Receptive = understands/recognises (counts independent or after repetition). Productive = says/names independently.'); p('');
    if (d.grammar.length) { p('## Grammar and mistakes'); d.grammar.forEach(g => p('- ' + (g.band ? '[' + g.band + '] ' : '') + (g.prompt || g.id) + ' → **' + (MK[g.mark] ? MK[g.mark].en : g.mark) + '**' + (g.said ? ' — said: “' + g.said + '”' : '') + (g.tid ? ' (' + g.tid + ')' : ''))); p(''); }
    if (d.indicativeEvidenceByBand.length) { p('## Indicative evidence by item band (not a level)'); d.indicativeEvidenceByBand.forEach(b => p('- ' + b.band + ': ' + b.n + ' items, mean ' + b.mean + ' — ' + b.status)); p('A teacher decides any level. Fewer than 4 items at a band is not enough evidence.'); p(''); }
    const sk = Object.entries(d.skills); if (sk.length) { p('## Skills (listening, speaking, reading, writing)'); sk.forEach(([k, v]) => { p('### ' + k); v.forEach(x => p('- ' + x.prompt + ' → ' + (MK[x.mark] ? MK[x.mark].en : x.mark) + (x.said ? ' — “' + x.said + '”' : '') + (x.pron ? ' — pronunciation: ' + x.pron : '') + (x.note ? ' — ' + x.note : ''))); }); p(''); }
    if (d.diagnostic) { const g = d.diagnostic; p('## Diagnostic (from the recorded evidence)'); p('- Understands but cannot yet produce independently: ' + (g.understandsButCannotProduce.join(', ') || 'none recorded'));
      p('- Uncertainty recorded: ' + (g.uncertainty.map(u => u.item + ' [' + u.tags.join('/') + ']' + (u.reasoning ? ' — “' + u.reasoning + '”' : '')).join('; ') || 'none recorded'));
      p('- Corrected independently: ' + (g.selfCorrected.join(', ') || 'none recorded'));
      p('- Recurring mistakes: ' + (g.recurringMistakes.map(m => m.key + ' ×' + m.count + (m.examples.length ? ' (“' + m.examples.join('”, “') + '”)' : '')).join('; ') || 'none repeated yet'));
      p('- What helped: ' + (Object.values(g.whichHelpsInfo).filter(x => x.used).map(x => x.label + ': used ' + x.used + ', correct after ' + x.correctAfter + ', later retry without help correct ' + x.retryCorrect).join('; ') || 'no interventions recorded'));
      p('- Applying new information: correct after help ' + g.correctAfterHelp + ' of ' + g.interventionsUsed + ' interventions; later retry without help ' + g.retryWithoutHelp.correct + ' of ' + g.retryWithoutHelp.tried + ' tried.');
      p('- ' + g.caution); p(''); }
    if (d.sectionTimings && d.sectionTimings.length) { p('## Time by section (active time only)'); d.sectionTimings.forEach(t => p('- ' + t.name + ': ' + Math.floor(t.seconds / 60) + ' min ' + (t.seconds % 60) + ' s' + (t.visits > 1 ? ' (' + t.visits + ' visits)' : ''))); p(d.plannedMinutes ? 'Planned duration: ' + d.plannedMinutes + ' min (a guide only).' : 'No planned limit.'); p(''); }
    if (d.flowSections && d.flowSections.length) { p('## Conversation sections used'); d.flowSections.forEach(f => p('- ' + f.section + ' ' + f.start.slice(11, 16) + '–' + f.end.slice(11, 16))); p(''); }
    if (d.mistakes.length) { p('## Actual mistakes (verbatim)'); d.mistakes.forEach(m => p('- ' + m.item + ': “' + m.said + '” ' + (m.mistake ? '— ' + m.mistake : '') + (m.hu ? ' (HU: ' + m.hu + ')' : ''))); p(''); }
    if (d.observations.length) { p('## Teacher observations'); d.observations.forEach(o => p('- ' + o.at.slice(11, 16) + ' ' + o.text)); p(''); }
    if (d.teacherSummary) { p('## Teacher summary'); p(d.teacherSummary); p(''); }
    p('## Not tested'); p(d.untestedCategories.join(', ') || 'All categories touched.'); p('');
    p('## Suggested practice'); d.recommendations.recommended.forEach(r => p('- ' + r.kind + (r.targets ? ' (' + r.targets.length + ' areas)' : '') + (r.categories ? ': ' + r.categories.join(', ') : '') + ' → ' + r.link)); p('');
    return L1.join('\n');
  }
  const esc = C.esc;
  function reportHtml(d){ const md = reportMd(d); return '<!doctype html><meta charset="utf-8"><title>' + esc(d.studentLabel) + ' – ' + esc(d.assessmentId) + '</title><body style="font-family:system-ui;max-width:900px;margin:2em auto;line-height:1.5"><pre style="white-space:pre-wrap;font-family:inherit">' + esc(md) + '</pre></body>'; }
  const fileBase = s => 'ANGOLON-TA_' + slug(s.studentLabel) + '_' + new Date(s.startedAt).toISOString().slice(0, 10) + '_' + s.id;

  /* ---------- filing ---------- */
  const idb = () => new Promise((res, rej) => { const q = indexedDB.open('angolon-teacher', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const kv = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('kv', mode), st = tx.objectStore('kv'), r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }); };
  async function getFolder(){ try { return ui.folder || (ui.folder = await kv('readonly', st => st.get('dir'))); } catch(e){ return null; } }
  async function writeFile(dir, path, text){
    const parts = path.split('/'); let d = dir; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, {create:true});
    const fh = await d.getFileHandle(parts[parts.length - 1], {create:true}), w = await fh.createWritable(); await w.write(text); await w.close();
    const back = await (await d.getFileHandle(parts[parts.length - 1])).getFile(); const t = await back.text(); return t === text;
  }
  /* Writes the JSON record and the readable report into <folder>/<student>/ and verifies by reading each file back. Returns {ok, files, error}. */
  async function fileToFolder(dir, s){
    const d = build(s), base = fileBase(s), folder = slug(s.studentLabel), json = JSON.stringify(d, null, 2), md = reportMd(d);
    const res = {files:[], ok:true};
    for (const [name, text] of [[base + '.json', json], [base + '.md', md]]) { const path = folder + '/' + name; try { const v = await writeFile(dir, path, text); res.files.push({path, verified:v}); if (!v) res.ok = false; } catch(e){ res.ok = false; res.error = e.message; res.files.push({path, verified:false}); } }
    return res;
  }
  function download(name, text, type){ const u = URL.createObjectURL(new Blob([text], {type})); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000); }
  async function fileAll(why){
    if (!S) return; const s = S; let note;
    const dir = await getFolder();
    if (dir) { try { let perm = dir.queryPermission ? await dir.queryPermission({mode:'readwrite'}) : 'granted'; if (perm !== 'granted' && dir.requestPermission) perm = await dir.requestPermission({mode:'readwrite'}); if (perm === 'granted') { const r = await fileToFolder(dir, s); s.filed = {at:now(), where:'folder:' + (dir.name || ''), ok:r.ok, files:r.files}; note = r.ok ? tr('Filed and verified in folder “','Archiválva és ellenőrizve a(z) „') + dir.name + tr('”: ','” mappában: ') + r.files.map(f => f.path).join(', ') : tr('Folder write FAILED: ','Mappába írás SIKERTELEN: ') + (r.error || 'verification mismatch'); persist(); ui.folderMsg = note; ui.msg = note; render(); return; } } catch(e){ note = 'Folder error: ' + e.message; } }
    // fallback: browser downloads (not automatic filing)
    const d = build(s); download(fileBase(s) + '.json', JSON.stringify(d, null, 2), 'application/json'); download(fileBase(s) + '.md', reportMd(d), 'text/markdown');
    s.filed = {at:now(), where:'downloads', ok:null, files:[fileBase(s) + '.json', fileBase(s) + '.md']}; persist();
    ui.msg = (note ? note + ' ' : '') + tr('Saved as downloads (temporary fallback). Choose a filing folder on the start page for automatic filing.','Letöltésként mentve (átmeneti megoldás). A kezdőlapon válassz archiváló mappát az automatikus mentéshez.'); render();
  }

  /* ---------- export, backup and restore ---------- */
  const csvCell = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  function toCsv(s){
    const d = build(s), rows = [['assessmentId','studentId','section','item','first_attempt','latest_mark','attempts','communication','accuracy','verbatim_answer','answer_after_help','teacher_note','flag','picture_unclear','last_time']];
    Object.entries(s.rec).forEach(([k, r]) => { rows.push([s.id, s.studentId, k.split(':')[0] === 'v' ? 'vocabulary:' + k.split(':')[1] : k.split(':')[0], itemLabel(s, k), initOf(r), r.m || '', liveOf(r).length, r.comm || '', r.accuracy || '', r.ans || '', r.afterAns || '', [r.note, r.mistake, r.pron, r.reasoning].filter(Boolean).join(' | '), r.flag ? 'yes' : '', r.unclear ? 'yes' : '', r.t ? iso(r.t) : '']); });
    d.observations.forEach(o => rows.push([s.id, s.studentId, o.section || '', 'note (' + o.kind + ')', '', '', '', '', '', o.text, '', '', '', '', o.at]));
    return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  }
  function exportAll(){
    const sessions = Object.values(DB.sessions); if (!sessions.length) { ui.msg = tr('There is nothing to back up yet.','Még nincs mit menteni.'); render(); return; }
    const data = {schema:'angolon.teacher-backup.v1', exportedAt:iso(now()), students:DB.students, sessions:DB.sessions};
    download('ANGOLON-TA-backup_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 2), 'application/json'); ui.msg = tr('Backup downloaded: ','Mentés letöltve: ') + sessions.length + tr(' assessments. Keep the file private.',' felmérés. Tartsd privátan a fájlt.'); render();
  }
  function importBackup(file){
    const fr = new FileReader(); fr.onload = () => {
      try { const d = JSON.parse(fr.result); if (d.schema !== 'angolon.teacher-backup.v1' || !d.sessions) throw new Error('not an Angolon backup file');
        let added = 0, skipped = 0; Object.entries(d.sessions).forEach(([id, x]) => { if (DB.sessions[id]) { skipped++; return; } DB.sessions[id] = normalise(x); added++; }); Object.entries(d.students || {}).forEach(([id, x]) => { if (!DB.students[id]) DB.students[id] = x; });
        persist(); ui.msg = tr('Restored ' + added + ' assessments (' + skipped + ' already here, left untouched).','Visszaállítva ' + added + ' felmérés (' + skipped + ' már megvolt, érintetlen).'); } catch(e){ ui.msg = tr('Could not restore: ','Nem sikerült visszaállítani: ') + e.message; }
      render(); }; fr.readAsText(file);
  }

  function guidanceCard(){
    const pass = h('input', {type:'password', id:'ta-unlock-pass', placeholder:tr('Passphrase for the private picture question ladders','Jelszó a privát képkérdés-lépcsőkhöz'), autocomplete:'off'}), rem = h('input', {type:'checkbox', id:'ta-unlock-remember'}), st = h('span', {class:'ta-note', id:'ta-unlock-status', role:'status'}, ui.unlocked ? tr('Unlocked: the full picture question ladders are available on this device.','Feloldva: a teljes képkérdés-lépcsők elérhetők ezen az eszközön.') : (ui.unlockMsg || tr('Locked: the built-in general picture questions are used. Everything else works.','Zárolt: az általános képkérdések szolgálnak. Minden más működik.')));
    const go = async () => { ui.unlockMsg = ''; const okk = await unlockGuidance(pass.value, rem.checked); if (!okk) ui.unlockMsg = window.crypto && crypto.subtle ? tr('That passphrase did not open the guidance.','Ez a jelszó nem nyitotta meg az útmutatót.') : tr('This browser connection is not secure (needs https or localhost), so the guidance cannot be unlocked here.','Ez a kapcsolat nem biztonságos (https vagy localhost kell), ezért az útmutató itt nem oldható fel.'); render(); };
    return h('div', {class:'ta-card', id:'ta-unlock'}, h('h3', {}, tr('Private teacher guidance','Privát tanári útmutató')), h('p', {class:'ta-note'}, tr('The picture question ladders, hints and picture notes are encrypted in the published files. Enter the passphrase once to unlock them on this device. Student records are never published: they stay in this browser.','A képkérdés-lépcsők, tippek és képjegyzetek titkosítva vannak a közzétett fájlokban. Add meg egyszer a jelszót a feloldáshoz ezen az eszközön. A tanulói rekordok sosem kerülnek közzétételre: ebben a böngészőben maradnak.')), ui.unlocked ? h('div', {class:'ta-chips'}, st, btn(tr('Lock again','Zárolás újra'), lockForget, '', {id:'ta-lock-btn'})) : h('div', {class:'ta-opt'}, h('label', {}, tr('Passphrase','Jelszó'), pass), h('label', {}, h('span', {}, rem, ' ' + tr('Remember on this device (not on a shared computer)','Megjegyzés ezen az eszközön (közös gépen ne)'))), h('div', {}, btn(tr('Unlock','Feloldás'), go, 'pri', {id:'ta-unlock-btn'}), ' ', st)));
  }
  function filingBox(){
    const can = typeof window.showDirectoryPicker === 'function';
    getFolder().then(d => { const e = document.getElementById('ta-folder'); if (e && d) e.textContent = tr('Filing folder: ','Archiváló mappa: ') + d.name; });
    return h('div', {}, h('p', {class:'ta-note', id:'ta-folder'}, tr('Filing folder: none chosen. Files will download instead.','Archiváló mappa: nincs kiválasztva. A fájlok letöltődnek.')),
      can ? btn(tr('Choose filing folder (e.g. Google Drive › Angolon — Student Records › Teacher Assessments)','Archiváló mappa kiválasztása (pl. Google Drive › Angolon — Student Records › Teacher Assessments)'), async () => { try { const d = await window.showDirectoryPicker({mode:'readwrite', id:'angolon-ta'}); await kv('readwrite', st => st.put(d, 'dir')); ui.folder = d; ui.msg = tr('Folder set: ','Mappa beállítva: ') + d.name; } catch(e){ ui.msg = tr('No folder chosen.','Nincs mappa kiválasztva.'); } render(); }, '', {id:'ta-pickfolder'}) : h('p', {class:'ta-note'}, tr('This browser cannot choose a folder (use Chrome or Edge on a computer). Files will download.','Ez a böngésző nem tud mappát választani (használj Chrome-ot vagy Edge-et számítógépen). A fájlok letöltődnek.')),
      h('p', {class:'ta-note'}, tr('Records are private files. They are never published on the website. A folder inside Google Drive for Desktop syncs to Drive; this page cannot confirm the sync itself, only that the files were written and read back.','A rekordok privát fájlok, a weboldalon sosem jelennek meg. A Google Drive for Desktop mappája szinkronizál a Drive-ra; ez az oldal a szinkront nem tudja megerősíteni, csak azt, hogy a fájlok megíródtak és visszaolvashatók.')));
  }

  function report(){
    const d = build(S), vs = d.summaryByCategory;
    const sum = h('textarea', {rows:'5', id:'ta-summary', placeholder:tr('Your summary and corrections (this is saved with the record; it does not replace the evidence)','Összegzésed és javításaid (a rekorddal együtt mentődik, nem helyettesíti a bizonyítékot)'), oninput:e => { S.summary = e.target.value; persist(); }}, S.summary || '');
    return [h('div', {class:'as-hero'}, h('span', {class:'as-eyebrow'}, tr('Report','Jelentés')), h('h1', {}, S.studentLabel), h('p', {class:'ta-note'}, d.assessmentId + ' · ' + new Date(S.startedAt).toLocaleString() + ' · ' + d.activeMinutes + ' min · ' + (S.status === 'finished' ? tr('finished','befejezve') : S.status))),
      h('div', {class:'ta-card'}, h('pre', {id:'ta-report', style:'white-space:pre-wrap;font-family:inherit;margin:0'}, reportMd(d))),
      h('div', {class:'ta-card'}, h('h3', {}, tr('Review and adjust','Áttekintés és javítás')), sum, h('p', {class:'ta-note'}, tr('You can also go back and change any mark: Continue assessment, then Review marked items.','Bármelyik jelölést módosíthatod: Folytatás, majd a Jelölt elemek áttekintése.'))),
      h('div', {class:'ta-card'}, h('div', {class:'ta-chips'}, btn(tr('Continue assessment','Felmérés folytatása'), () => { resume(S.id); ui.view = 'run'; render(); }, 'pri', {id:'ta-continue'}), btn(tr('File again (JSON + report)','Újra archiválás (JSON + jelentés)'), () => fileAll('manual'), '', {id:'ta-file'}), btn(tr('Download report (Markdown)','Jelentés letöltése (Markdown)'), () => download(fileBase(S) + '.md', reportMd(build(S)), 'text/markdown'), '', {id:'ta-dlmd'}), btn(tr('Download item table (CSV)','Elemtáblázat letöltése (CSV)'), () => download(fileBase(S) + '.csv', toCsv(S), 'text/csv'), '', {id:'ta-dlcsv'}), btn(tr('Download report (HTML)','Jelentés letöltése (HTML)'), () => download(fileBase(S) + '.html', reportHtml(build(S)), 'text/html'), '', {id:'ta-dlhtml'}), btn(tr('Download data (JSON)','Adatok letöltése (JSON)'), () => download(fileBase(S) + '.json', JSON.stringify(build(S), null, 2), 'application/json'), '', {id:'ta-dljson'}), btn(tr('Home','Kezdőlap'), () => { S = null; ui.view = 'home'; render(); })),
        S.filed && S.filed.where ? h('p', {class:'ta-status', id:'ta-filed'}, (S.filed.where === 'downloads' ? tr('Last filing: downloads (temporary fallback, not automatic).','Utolsó archiválás: letöltés (átmeneti megoldás, nem automatikus).') : S.filed.ok ? tr('Last filing: written and read back in ','Utolsó archiválás: megírva és visszaolvasva itt: ') + S.filed.where.replace('folder:', '') : tr('Last filing failed.','Az utolsó archiválás sikertelen.'))) : null, ui.msg ? h('p', {class:'ta-note'}, ui.msg) : null,
        h('h3', {}, tr('Practice for the student','Gyakorlás a tanulónak')), ...d.recommendations.recommended.map(r => h('p', {}, h('a', {class:'ta-btn', href:A.href(r.link)}, r.kind + ' →')))),
      h('div', {class:'ta-card'}, h('h3', {}, tr('Filing','Archiválás')), filingBox())];
  }

  /* test and diagnostics hooks (no private data) */
  window.AngolonTeacher = {unlockGuidance, decryptGuidance, build, reportMd, analyse, fileToFolder, getState:() => S, DB:() => DB, cats:() => T.CATS, cur, ui, setArea, move, shift, quickMark, studentHtml, doMark, doComm, isAmb, vocabModel, clocks, sectionTimings, initOf, liveOf, attemptsOf, render};

  const start = () => {
    if (DB.current && DB.sessions[DB.current] && DB.sessions[DB.current].status === 'active') { /* reload recovery: resume the open session without losing anything */ resume(DB.current); ui.view = 'run'; ui.cat = ui.cat || 'colors'; }
    render();
  };
  let started = false; const begin = async () => { if (started) return; started = true; const sp = savedPass(); if (sp) ui.unlocked = await decryptGuidance(sp); start(); }; window.addEventListener('angolon:ready', begin); window.addEventListener('load', () => setTimeout(begin, 50)); window.addEventListener('angolon:lang', render);
  window.addEventListener('beforeunload', () => { if (S && S.status === 'active') { closeSeg(now()); closeSec(now()); savePos(); S.status = 'active'; try { S.updatedAt = now(); DB.sessions[S.id] = S; localStorage.setItem(KEY, JSON.stringify(DB)); } catch(e){} } });
  if (window.Angolon && window.Angolon.root !== undefined && document.readyState !== 'loading') setTimeout(begin, 0);
})();
