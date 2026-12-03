/* ANGOLON core: shared header, footer, EN/HU switching, return-to-portal, external links, audio.
   Every page sets <html data-root="../" data-page="words"> (data-root = relative path to the site root).
   Strings come from i18n/i18n.bundle.js (generated from i18n/en.json + i18n/hu.json). No network calls. */
(function(){
  const html = document.documentElement;
  const ROOT = html.dataset.root || './';
  const PAGE = html.dataset.page || 'home';
  const CFG = window.ANGOLON_CONFIG || {external:{}};
  const I18N = window.ANGOLON_I18N || {en:{},hu:{}};
  const LKEY = 'angolon.lang';
  const A = window.Angolon = window.Angolon || {};
  A.root = ROOT; A.page = PAGE; A.config = CFG;

  function getLang(){
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'hu') return q;
    try { const s = localStorage.getItem(LKEY); if (s === 'en' || s === 'hu') return s; } catch(e){}
    return CFG.defaultLanguage || 'hu';
  }
  let lang = getLang();
  A.lang = () => lang;
  A.t = (key, vars) => {
    let s = (I18N[lang] && I18N[lang][key]) ?? (I18N.en && I18N.en[key]) ?? key;
    if (vars) for (const k in vars) s = s.split('{'+k+'}').join(vars[k]);
    return s;
  };
  A.setLang = (l) => {
    lang = l; try { localStorage.setItem(LKEY, l); localStorage.setItem('ap.lang', l); } catch(e){}
    apply(); window.dispatchEvent(new CustomEvent('angolon:lang', {detail:{lang:l}}));
  };
  function apply(root){
    root = root || document;
    html.lang = lang;
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = A.t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = A.t(el.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-attr]').forEach(el => {
      el.dataset.i18nAttr.split(';').forEach(pair => { const [attr,key] = pair.split(':'); if (attr && key) el.setAttribute(attr.trim(), A.t(key.trim())); });
    });
    root.querySelectorAll('[data-lang-only]').forEach(el => { el.hidden = el.dataset.langOnly !== lang; });
    document.querySelectorAll('[data-setlang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setlang === lang)));
    const tk = html.dataset.titleKey; if (tk) document.title = A.t(tk) + ' · Angolon';
  }
  A.apply = apply;

  /* Navigation (pass 3): Home | Lessons | For Parents | Services | Media | More, plus Facebook and EN/HU. */
  const NAV = [
    ['home','','nav.home2'], ['learn','learn/','nav.lessons'], ['words','words/','nav.words.tab'], ['parents','parents/','nav.parents'],
    ['services','services/','nav.services'], ['media','media/','nav.media']
  ];
  const MORE = [
    ['about','about/','nav.about'], ['methodology','methodology/','nav.methodology'], ['flowpoint','flowpoint/','nav.flowpoint'],
    ['prime-kids','prime-kids/','nav.primekids'], ['adventure','ext:adventurePortal','nav.adventure'], ['create','create/','nav.create'],
    ['worlds','worlds/','nav.worlds'], ['contact','about/#contact','nav.contact']
  ];
  A.href = (p) => {
    const hash = p.includes('#') ? p.slice(p.indexOf('#')) : ''; const path = hash ? p.slice(0, p.indexOf('#')) : p;
    return ROOT + path + (location.protocol === 'file:' && (path.endsWith('/') || path === '') ? 'index.html' : '') + hash;
  };
  const FB_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4V10.5H7.8v3h2.6V21h3.1z"/></svg>';
  A.fbIcon = FB_SVG;
  function link(id, p, k, cls){
    if (p.startsWith('ext:')) { const u = (CFG.external||{})[p.slice(4)]; return `<a class="${cls||''}" href="${u||'#'}" target="_blank" rel="noopener" data-i18n="${k}"></a>`; }
    return `<a class="${cls||''}" href="${A.href(p)}" ${id===PAGE?'aria-current="page"':''} data-i18n="${k}"></a>`;
  }
  function header(){
    const h = document.createElement('header'); h.className = 'ag-header';
    const fb = (CFG.external||{}).facebook;
    const inMore = MORE.some(m => m[0] === PAGE);
    h.innerHTML = `<a class="skip" href="#main" data-i18n="ui.skip">Skip to content</a><div class="wrap">
      <a class="ag-brand" href="${A.href('')}" aria-label="AngolOn"><img src="${ROOT}shared/media/angolon-logo-v3-sm.webp" alt="AngolOn" width="204" height="68"></a>
      <nav class="ag-nav" id="ag-nav" aria-label="Main">
        ${NAV.map(([id,p,k]) => link(id,p,k,'ag-nl')).join('')}
        <div class="ag-more">
          <button class="ag-nl ag-more-btn" aria-expanded="false" aria-haspopup="true" ${inMore?'data-current="1"':''}><span data-i18n="nav.more"></span> <span aria-hidden="true">▾</span></button>
          <div class="ag-more-menu" role="menu">${MORE.map(([id,p,k]) => link(id,p,k,'')).join('')}</div>
        </div>
        <a class="ag-nl ag-fb-m" href="${fb||'#'}" target="_blank" rel="noopener">${FB_SVG}<span>Facebook</span></a>
      </nav>
      <div class="ag-top-actions">
        <a class="ag-fb" href="${fb||'#'}" target="_blank" rel="noopener" aria-label="AngolOn Facebook" title="AngolOn Facebook">${FB_SVG}</a>
        <div class="ag-lang" role="group" aria-label="Language / Nyelv">
          <button data-setlang="en" aria-pressed="false" title="English">EN</button>
          <button data-setlang="hu" aria-pressed="false" title="Magyar">HU</button>
        </div>
        <button class="ag-menu" aria-expanded="false" aria-controls="ag-nav" data-i18n-attr="aria-label:ui.menu"><span></span><span></span><span></span></button>
      </div></div>`;
    document.body.prepend(h);
    const m = h.querySelector('.ag-menu'), n = h.querySelector('.ag-nav');
    m.addEventListener('click', () => { n.classList.toggle('open'); m.setAttribute('aria-expanded', n.classList.contains('open')); document.body.classList.toggle('nav-open', n.classList.contains('open')); });
    const mb = h.querySelector('.ag-more-btn'), mm = h.querySelector('.ag-more');
    mb.addEventListener('click', e => { e.stopPropagation(); mm.classList.toggle('open'); mb.setAttribute('aria-expanded', mm.classList.contains('open')); });
    document.addEventListener('click', e => { if (!mm.contains(e.target)) { mm.classList.remove('open'); mb.setAttribute('aria-expanded','false'); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { mm.classList.remove('open'); mb.setAttribute('aria-expanded','false'); n.classList.remove('open'); m.setAttribute('aria-expanded','false'); document.body.classList.remove('nav-open'); } });
  }
  function back(){
    if (PAGE === 'home' || document.querySelector('[data-no-back]')) return;
    const main = document.getElementById('main'); if (!main) return;
    const slot = main.querySelector('[data-back-slot]');
    const a = document.createElement('a'); a.className = 'ag-back'; a.href = A.href(''); a.dataset.i18n = 'ui.backHome'; a.textContent = 'Home';
    if (slot) { slot.prepend(a); return; }
    const w = document.createElement('div'); w.className = 'wrap'; w.append(a); main.prepend(w);
  }
  function footer(){
    const f = document.createElement('footer'); f.className = 'ag-footer';
    const ext = CFG.external || {}; const c = CFG.contact || {};
    const L = (p,k) => `<a href="${A.href(p)}" data-i18n="${k}"></a>`;
    const X = (u,k,t) => u ? `<a href="${u}" target="_blank" rel="noopener" ${k?`data-i18n="${k}"`:''}>${t||''}</a>` : '';
    f.innerHTML = `<div class="wrap cols">
      <div class="f-brand"><img src="${ROOT}shared/media/angolon-logo-v3-sm.webp" alt="AngolOn" width="204" height="68"><p data-i18n="brand.tagline3"></p>
        <p>${c.email ? `<a href="mailto:${c.email}">${c.email}</a><br>` : ''}${c.phone ? `<a href="tel:${c.phone.replace(/\s/g,'')}">${c.phone}</a>` : ''}</p>
        <a class="f-fb" href="${ext.facebook||'#'}" target="_blank" rel="noopener">${FB_SVG}<span data-i18n="ui.fbAngolon"></span></a></div>
      <div><b class="h" data-i18n="foot.learn"></b>${L('test/','nav.test')}${L('levels/','nav.levels')}${L('learn/','nav.lessons')}${L('progress/','nav.skills')}${L('words/','nav.words')}${L('methodology/','nav.methodology')}${L('titan/','nav.titan')}</div>
      <div><b class="h" data-i18n="nav.services"></b>${L('services/','foot.allServices')}${L('plus/','nav.plus')}${L('camps/','nav.camps')}${L('prime-kids/','nav.primekids')}${L('flowpoint/','nav.flowpoint')}${L('parents/','nav.parents')}</div>
      <div><b class="h" data-i18n="nav.more"></b>${L('about/','nav.about')}${L('media/','nav.media')}${L('create/','nav.create')}${L('worlds/','nav.worlds')}${L('about/#contact','nav.contact')}${X(ext.learnHub,'foot.hub')}${X(ext.mainSite,'ui.mainSite')}</div>
      </div>
      <div class="wrap f-ext">${X(ext.facebook,'ui.fbAngolon')}${X(ext.flowpointFacebook,'ui.fbFlowpoint')}${X(ext.flowpointSite,null,'flowpointclub.hu')}${X(ext.primeKidsSite,null,'primeschool.hu')}${X(ext.learnHub,null,'learn.angoloniskola.hu')}</div>
      <div class="wrap"><p class="f-priv"><small data-i18n="ui.privacy"></small></p></div>`;
    document.body.append(f);
  }
  /* Large recovered games live in a separate ZIP part. If that part was not unpacked, say so instead of a 404. */
  function partProbe(){
    document.querySelectorAll('[data-needs-part]').forEach(el => {
      const img = new Image(); img.onerror = () => { el.classList.add('part-missing'); const n = document.createElement('p'); n.className = 'note'; n.dataset.i18n = 'ui.partMissing'; n.textContent = A.t('ui.partMissing'); (el.querySelector('.body') || el).append(n); };
      img.src = ROOT + el.dataset.needsPart;
    });
  }
  function externalLinks(){
    document.querySelectorAll('[data-ext]').forEach(a => {
      const k = a.dataset.ext; const url = k.includes('.') ? k.split('.').reduce((o,x) => (o||{})[x], CFG) : (CFG.external||{})[k];
      if (url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; }
      else { a.removeAttribute('href'); a.classList.add('is-disabled'); a.setAttribute('aria-disabled','true');
             a.title = A.t('ui.notConfigured'); }
    });
    // internal links written as data-href="learn/" get root-relative paths that also work from file://
    document.querySelectorAll('[data-href]').forEach(a => { a.href = A.href(a.dataset.href); });
  }

  /* ---------- audio (V5.4 standard): approved recorded/generated files only. NO browser text-to-speech. ----------
     Lookup order: explicit file -> AUDIO ASSET REGISTRY (shared/js/audio-registry.js, exact text) -> "Audio coming soon". */
  let current = null;
  (function loadRegistry(){ if (window.ANGOLON_AUDIO || document.querySelector('script[data-angolon-audio]')) return; const sc = document.createElement('script'); sc.src = ROOT + 'shared/js/audio-registry.js'; sc.dataset.angolonAudio = 1; document.head.appendChild(sc); })();
  A.fnv = (s) => { let h = 0x811c9dc5; for (const x of new TextEncoder().encode(s)) { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); };
  A.findAudio = (text, l) => { if (!text) return null; const m = window.ANGOLON_AUDIO || {}; const k = String(text).trim(); const f = m[A.fnv((l || 'en') + '|' + k)] || m[A.fnv('en|' + k)]; return f ? ROOT + f : null; };
  A.stop = () => { if (current) { current.pause(); current = null; } };
  A.soon = (btn) => { const msg = lang === 'hu' ? 'Hang hamarosan' : 'Audio coming soon'; if (btn) { const o = btn.textContent; btn.textContent = '🔇'; btn.title = msg; setTimeout(() => { btn.textContent = o; }, 1600); } let t = document.getElementById('ao-soon'); if (!t) { t = document.createElement('div'); t.id = 'ao-soon'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#1d2b4f;color:#fff;padding:8px 14px;border-radius:10px;font:600 14px system-ui;z-index:9999'; document.body.appendChild(t); } t.textContent = '🔇 ' + msg; t.hidden = false; clearTimeout(A._soonT); A._soonT = setTimeout(() => { t.hidden = true; }, 1800); return false; };
  /* kept for compatibility: "speak" now means "play the registered clip for this exact text" */
  A.speak = (text, l, btn) => { return false; /* Emma playback removed site-wide; recordings stay archived */
     const f = A.findAudio(text, l || 'en'); if (!f) return A.soon(btn); A.play(f, null, btn); return true; };
  A.play = (src, fallbackText, btn) => {
    if (!/angolon-jingle/.test(String(src||''))) return null; /* only the brand jingle plays outside the Sound Studio */
    A.stop();
    if (!src) { const f = A.findAudio(fallbackText, 'en'); if (!f) { A.soon(btn); return null; } src = f; }
    const a = new Audio(src); current = a;
    a.play().catch(() => { const f = A.findAudio(fallbackText, 'en'); if (f && f !== src) { const b = new Audio(f); current = b; b.play().catch(() => A.soon(btn)); } else A.soon(btn); });
    if (btn) { btn.textContent = '■'; a.onended = a.onpause = () => { btn.textContent = '▶'; }; }
    return a;
  };
  function audioButtons(){
    document.querySelectorAll('[data-audio],[data-say]').forEach(el => {
      if (el.dataset.bound) return; el.dataset.bound = 1;
      el.addEventListener('click', () => {
        const b = el.querySelector('button') || el;
        if (current && !current.paused) { A.stop(); b.textContent='▶'; return; }
        const src = el.dataset.audio ? ROOT + el.dataset.audio : null;
        const say = el.dataset.sayKey ? A.t(el.dataset.sayKey) : el.dataset.say;
        A.play(src, say, b);
      });
    });
  }
  A.bindAudio = audioButtons;

  A.copy = (text, btn) => {
    const done = () => { if (btn) { const o = btn.textContent; btn.textContent = A.t('ui.copied'); setTimeout(()=>btn.textContent=o, 1400); } };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback());
    else fallback();
    function fallback(){ const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); try{document.execCommand('copy');}catch(e){} t.remove(); done(); }
  };
  A.download = (name, text, type) => {
    const b = new Blob([text], {type: type || 'text/plain;charset=utf-8'}); const u = URL.createObjectURL(b);
    const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u), 2000);
  };
  /* Symmetry helper: complete the last row of a dynamic grid with useful filler cards (never a lone orphan card). */
  A.fillGrid = (grid, fillers) => {
    grid.querySelectorAll('.filler').forEach(f => f.remove());
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
    const n = grid.children.length; let need = (cols - n % cols) % cols; let i = 0;
    while (need-- > 0 && i < fillers.length) { const f = fillers[i++](); f.classList.add('filler'); grid.append(f); }
  };
  A.esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function init(){
    /* data-bare on <html>: an isolated page (the private teacher assessment) shows no site header, footer or back link. Other pages are unchanged. */
    A.bare = document.documentElement.hasAttribute('data-bare'); if (!A.bare) { header(); back(); footer(); } externalLinks(); partProbe();
    document.addEventListener('click', e => { const b = e.target.closest('[data-setlang]'); if (b) A.setLang(b.dataset.setlang); });
    apply(); audioButtons();
    window.dispatchEvent(new CustomEvent('angolon:ready', {detail:{lang}}));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
