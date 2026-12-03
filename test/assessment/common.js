/* Shared helpers for the Angolon English Assessment pages. No network, no personal data persistence beyond what each page documents. */
(function(){
  const A = window.Angolon;
  const C = window.AsCommon = {
    tr: (en, hu) => (A && A.lang && A.lang() === 'en') ? en : hu,
    esc: s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    h(tag, attrs, ...kids){ const e = document.createElement(tag); Object.entries(attrs||{}).forEach(([k,v]) => { if (v === false || v == null) return; if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v === true ? '' : v); });
      kids.flat().forEach(k => { if (k == null || k === false) return; e.append(k.nodeType ? k : document.createTextNode(k)); }); return e; },
    download(name, obj){ const u = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], {type:'application/json'})); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); },
    /* Recorded audio only (no text-to-speech). Looks the exact text up in the approved registry. */
    fnv(s){ let h = 0x811c9dc5; const b = new TextEncoder().encode(s); for (const x of b) { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); },
    clip(text, lang){ const m = window.ANGOLON_AUDIO || {}; const f = m[C.fnv((lang||'en') + '|' + text)]; return f ? (A.root + f) : null; },
    play(src, statusEl, onPlayed){ try { const au = new Audio(src); au.onerror = () => { statusEl.textContent = C.tr('Audio file could not be loaded. An adult can read the prompt.', 'A hangfájl nem tölthető be. Egy felnőtt felolvashatja.'); };
        au.onplaying = () => { statusEl.textContent = C.tr('Playing recorded audio.', 'A felvétel szól.'); onPlayed && onPlayed(); }; au.onended = () => { statusEl.textContent = ''; };
        const p = au.play(); if (p && p.catch) p.catch(() => { statusEl.textContent = C.tr('Audio could not start. Tap Listen again or ask an adult to read.', 'A hang nem indult el. Koppints újra, vagy kérj meg egy felnőttet az olvasásra.'); }); } catch(e) { statusEl.textContent = C.tr('Audio unavailable.', 'A hang nem érhető el.'); } },
    cyrb53(str, seed = 0){ let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed; for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16); },
    today(){ const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); }
  };
})();
