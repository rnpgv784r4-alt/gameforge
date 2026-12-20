/* VolcanoForge: the creative studio around the level editor.
   Welcome (Start with a story · Start building · Continue creating), Story Studio (13-question interview with the
   companion robot, no AI needed), Blueprint, Adventure Map with real-data statuses and building assignments,
   Parent Controls (device verification + 4-digit PIN), child profiles and permissions, time limits, parent dashboard.
   Everything stays on this device (IndexedDB via GFStore + a small localStorage mirror for instant checks).

   GFForge.init(ctx)   ctx = {note, loadMine, edOpen, edSave, generate, openBuilder, openMenu, pickState}
   GFForge.open()      the Welcome screen          GFForge.allowed(key)  permission check used by the home page
   GFForge.check(text) the permanent content rules (used by the story inputs)
*/
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  const uid = p => (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let ctx = null, root = null;

  // ======================================================== permanent content rules (cannot be turned off)
  // Multiple-choice content is written to fit these rules. Typed or spoken words are checked here: a word list is not
  // perfect, so typed words stay private on this device and are never shared.
  const RULES = [
    ['sexual', /\b(sex\w*|porn\w*|nude\w*|naked|boob\w*|penis|vagina|horny|strip(per|ping)?|kiss(ing)? (her|him) (in|on) bed)\b/i, 'Let\'s keep it adventure-y! How about a secret handshake between the heroes?'],
    ['hate', /\b(n[i1]gg\w*|f[a4]gg?\w*|retard\w*|k[i1]ke|sp[i1]c|ch[i1]nk|tr[a4]nny|dyke|homo)\b/i, 'Every hero in VolcanoForge treats people fairly. What if the villain\'s plan is to trick everyone instead?'],
    ['gore', /\b(gore|guts|disembowel\w*|dismember\w*|decapitat\w*|behead\w*|rip(s|ped)? (him|her|them|the \w+) apart|blood everywhere|torture\w*|tortur\w*|mutilat\w*)\b/i, 'Big action! What if it explodes into sparks, glowing energy and flying robot parts instead?'],
    ['swear', /\b(f+u+c+k+\w*|sh[i1]t\w*|b[i1]tch\w*|a+s+s+h+o+l+e+\w*|c+u+n+t+\w*|d[i1]ck\w*|bastard\w*|wh[o0]re\w*|slut\w*)\b/i, 'Let\'s use hero words! How about "Great volcanoes!" or "Zap my circuits!"?'],
    ['selfharm', /\b(kill (my|your)self|suicide|cut (my|your)self|self[- ]?harm)\b/i, 'Heroes look after themselves and each other. What if a friend comes to help instead?'],
    ['personal', /(\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b)|(\b[\w.+-]+@[\w-]+\.[\w.]+\b)|(\b\d{1,5}\s+\w+\s+(street|st|avenue|ave|road|rd|lane|ln|drive|dr)\b)/i, 'That looks like real-life info (a phone, email or address). Let\'s keep real details out of the game. Use a made-up name or place!'],
  ];
  function check(text) {
    const t = String(text || '');
    for (const [k, re, say] of RULES) if (re.test(t)) return { ok: false, kind: k, say };
    return { ok: true };
  }

  // ======================================================== family: parents, profiles, permissions
  const PRESETS = {
    gentle: { combat: 'none', weapons: 'none', blood: 'none', scary: 'none', death: 'escape', language: 'family', themes: 'light', morality: 'heroes', input: 'choice', mic: 'off', ai: 'off', multiplayer: 'off', voice: 'off', textchat: 'off', sharing: 'private', imports: 'off', exporting: 'on', advanced: 'off', guidance: 'frequent', assist: 'collaborative', playMin: 0, createMin: 0, multiMin: 0 },
    classic: { combat: 'cartoon', weapons: 'fantasy', blood: 'none', scary: 'mild', death: 'respawn', language: 'family', themes: 'adventure', morality: 'mischief', input: 'written', mic: 'off', ai: 'off', multiplayer: 'on', voice: 'off', textchat: 'off', sharing: 'private', imports: 'off', exporting: 'on', advanced: 'on', guidance: 'occasional', assist: 'open', playMin: 0, createMin: 0, multiMin: 0 },
    epic: { combat: 'pg13', weapons: 'scifi', blood: 'stylized', scary: 'monsters', death: 'respawn', language: 'mild', themes: 'dramatic', morality: 'villains', input: 'written', mic: 'off', ai: 'off', multiplayer: 'on', voice: 'on', textchat: 'off', sharing: 'private', imports: 'off', exporting: 'on', advanced: 'on', guidance: 'occasional', assist: 'open', playMin: 0, createMin: 0, multiMin: 0 },
  };
  const PRESET_INFO = { gentle: ['🟢', 'Gentle Adventures', 'Friendly adventures, exploring and puzzles'], classic: ['🔵', 'Classic Adventure', 'Cartoon combat, fantasy weapons, mild suspense'], epic: ['🟠', 'Epic Adventure', 'More intense fictional action, inside the permanent limits'], custom: ['⚙️', 'Custom', 'Pick each setting yourself'] };
  // every setting the brief asks for; "live" ones change something today, the rest are stored for features still coming
  const SETTINGS = [
    ['combat', 'Combat', [['none', 'None'], ['cartoon', 'Cartoon'], ['fantasy', 'Fantasy'], ['pg13', 'PG-13-style action']], true],
    ['weapons', 'Weapons', [['none', 'None'], ['toys', 'Toys'], ['fantasy', 'Fantasy & sci-fi'], ['scifi', 'Fictional realistic-looking']], false],
    ['blood', 'Blood and injury', [['none', 'None'], ['stylized', 'Stylized effects'], ['limited', 'Limited, non-graphic']], false],
    ['scary', 'Scary content', [['none', 'None'], ['mild', 'Mild'], ['monsters', 'Monsters'], ['intense', 'Intense suspense']], true],
    ['death', 'Character death', [['escape', 'Escape only'], ['respawn', 'Respawn'], ['permanent', 'Permanent fictional death']], false],
    ['language', 'Language', [['family', 'Family-friendly'], ['mild', 'Mild expressions'], ['limited', 'Limited mild words']], false],
    ['themes', 'Story themes', [['light', 'Lighthearted'], ['adventure', 'Adventure'], ['dramatic', 'Dramatic']], true],
    ['morality', 'Playable characters', [['heroes', 'Heroes only'], ['mischief', 'Heroes & mischief makers'], ['villains', 'Heroes, antiheroes & villains']], true],
    ['input', 'Typing in stories', [['choice', 'Multiple choice only'], ['written', 'Typing allowed']], true],
    ['mic', 'Microphone', [['off', 'Off'], ['stt', 'Speech-to-text']], true],
    ['ai', 'AI help', [['off', 'Off'], ['guided', 'Guided suggestions'], ['story', 'Enhanced storytelling']], true],
    ['multiplayer', 'Multiplayer rooms & PvP', [['off', 'Off'], ['on', 'On']], true],
    ['voice', 'Voice chat', [['off', 'Off'], ['on', 'On']], true],
    ['textchat', 'Text chat', [['off', 'Off'], ['on', 'On']], false],
    ['sharing', 'Sharing games', [['private', 'Private'], ['family', 'Family'], ['friends', 'Parent-approved friends']], true],
    ['imports', 'Importing model files', [['off', 'Off'], ['on', 'On']], true],
    ['exporting', 'Exporting models', [['off', 'Off'], ['on', 'On']], true],
    ['advanced', 'Full Editor (advanced tools)', [['off', 'Off'], ['on', 'On']], true],
    ['guidance', 'Buddy tips', [['off', 'Off'], ['occasional', 'Occasional'], ['frequent', 'Frequent']], true],
    ['assist', 'Building help', [['independent', 'Independent Creator'], ['guided', 'Guided Creator'], ['collaborative', 'Collaborative Creator'], ['open', 'Open Creativity']], true],
  ];
  let fam = null;
  async function loadFam() { if (fam) return fam; try { fam = (await GFStore.kv('family')) || null; } catch (e) { fam = null; } if (!fam) fam = { v: 1, parents: [], profiles: [], reactions: [], requests: [], fails: 0, until: 0 }; return fam; }
  async function saveFam() {
    await GFStore.kv('family', fam); const back = await GFStore.kv('family'); if (!back || JSON.stringify(back.profiles) !== JSON.stringify(fam.profiles)) throw new Error('the save could not be checked');
    mirror();
  }
  // the instant-check copy: permissions only (no PIN data)
  function mirror() { const p = activeProfile(); LS.set('gf-perm', fam && fam.parents.length && p ? { on: true, profile: p.id, name: p.name, perm: p.perm } : { on: false }); }
  function activeProfile() { if (!fam) return null; const id = LS.get('gf-profile', null); return fam.profiles.find(p => p.id === id) || fam.profiles[0] || null; }
  function perm() { const m = LS.get('gf-perm', { on: false }); return m.on ? m.perm : null; }
  // used by the home page and the editor; with no parent set up, everything works as it always has
  function allowed(key) {
    const p = perm(); if (!p) return true;
    if (key === 'multiplayer') return p.multiplayer === 'on';
    if (key === 'voice') return p.multiplayer === 'on' && p.voice === 'on';
    if (key === 'ai') return p.ai !== 'off';
    if (key === 'imports') return p.imports === 'on';
    if (key === 'exporting') return p.exporting !== 'off';
    if (key === 'advanced') return p.advanced !== 'off';
    if (key === 'typing') return p.input !== 'choice';
    if (key === 'mic') return p.mic === 'stt';
    return true;
  }

  // ---- PIN: PBKDF2-SHA256, salted; waits after wrong tries
  const enc = new TextEncoder();
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64url = b => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  async function pinHash(pin, salt, iter) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, k, 256));
  }
  async function newPin(pin) { const salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = 210000; return { salt, iter, hash: await pinHash(pin, salt, iter) }; }
  async function pinOk(pin) {
    if (Date.now() < (fam.until || 0)) return { wait: Math.ceil((fam.until - Date.now()) / 1000) };
    for (const p of fam.parents) if (await pinHash(pin, p.salt, p.iter) === p.hash) { fam.fails = 0; fam.until = 0; await saveFam(); return { ok: true, parent: p }; }
    fam.fails = (fam.fails || 0) + 1; if (fam.fails >= 3) fam.until = Date.now() + Math.min(3600, 15 * 2 ** (fam.fails - 3)) * 1000;
    await saveFam(); return { ok: false, left: Math.max(0, 3 - fam.fails) };
  }
  // ---- device verification (Face ID / Touch ID / device passcode) with WebAuthn platform authenticators.
  // Nothing biometric ever reaches this app: the device checks the person and signs a random challenge; we keep only
  // the public key and check the signature. No camera, no photos.
  const webauthnOk = async () => { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } };
  async function registerDevice(name) {
    const cred = await navigator.credentials.create({ publicKey: { rp: { name: 'GameForge Parent Controls' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: name || 'Parent', displayName: name || 'Parent' }, challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000, attestation: 'none' } });
    const r = cred.response; const pk = r.getPublicKey ? r.getPublicKey() : null;
    return { id: b64url(cred.rawId), pk: pk ? b64(pk) : null, alg: r.getPublicKeyAlgorithm ? r.getPublicKeyAlgorithm() : -7 };
  }
  function derToRaw(der) { // ECDSA signature DER -> r||s (64 bytes) for WebCrypto
    const d = new Uint8Array(der); let i = 2; const rl = d[i + 1]; let r = d.slice(i + 2, i + 2 + rl); i += 2 + rl; const sl = d[i + 1]; let s = d.slice(i + 2, i + 2 + sl);
    const fix = x => { while (x.length > 32 && x[0] === 0) x = x.slice(1); const o = new Uint8Array(32); o.set(x, 32 - x.length); return o; };
    const out = new Uint8Array(64); out.set(fix(r)); out.set(fix(s), 32); return out;
  }
  async function verifyDevice() {
    const creds = fam.parents.filter(p => p.cred).map(p => p.cred); if (!creds.length) return true;
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const a = await navigator.credentials.get({ publicKey: { challenge, allowCredentials: creds.map(c => ({ type: 'public-key', id: unb64url(c.id) })), userVerification: 'required', timeout: 60000 } });
    const c = creds.find(x => x.id === b64url(a.rawId)); if (!c) throw new Error('unknown device key');
    const cd = JSON.parse(new TextDecoder().decode(a.response.clientDataJSON));
    if (cd.type !== 'webauthn.get' || cd.challenge !== b64url(challenge) || cd.origin !== location.origin) throw new Error('the check didn\'t match');
    const ad = new Uint8Array(a.response.authenticatorData); if (!(ad[32] & 0x04)) throw new Error('the device didn\'t verify the person');
    if (!c.pk) return true; // older browsers give no public key; the device still verified (noted in the help text)
    const data = new Uint8Array(ad.length + 32); data.set(ad); data.set(new Uint8Array(await crypto.subtle.digest('SHA-256', a.response.clientDataJSON)), ad.length);
    const ec = c.alg === -7, key = await crypto.subtle.importKey('spki', unb64(c.pk), ec ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify(ec ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', key, ec ? derToRaw(a.response.signature) : a.response.signature, data);
    if (!ok) throw new Error('the signature didn\'t check out');
    return true;
  }

  // ======================================================== companion robot
  function buddy() { return LS.get('gf-buddy', { name: 'Bolt', color: '#29d8ff', acc: 'antenna', quiet: false }); }
  function robotSvg(b, size) {
    b = b || buddy(); const c = b.color, s = size || 72;
    const acc = { antenna: `<line x1="50" y1="14" x2="50" y2="4" stroke="#0b0420" stroke-width="4"/><circle cx="50" cy="4" r="5" fill="#ffd23f" stroke="#0b0420" stroke-width="3"/>`,
      cap: `<path d="M22 22 Q50 2 78 22 Z" fill="#ff4d6d" stroke="#0b0420" stroke-width="3"/><rect x="70" y="18" width="20" height="6" rx="3" fill="#ff4d6d" stroke="#0b0420" stroke-width="3"/>`,
      bow: `<path d="M50 16 L34 6 L34 26 Z M50 16 L66 6 L66 26 Z" fill="#ff6fae" stroke="#0b0420" stroke-width="3"/><circle cx="50" cy="16" r="5" fill="#ff6fae" stroke="#0b0420" stroke-width="3"/>`,
      crown: `<path d="M28 22 L34 4 L44 16 L50 2 L56 16 L66 4 L72 22 Z" fill="#ffd23f" stroke="#0b0420" stroke-width="3"/>`,
      headphones: `<path d="M18 50 Q18 14 50 14 Q82 14 82 50" fill="none" stroke="#0b0420" stroke-width="6"/><rect x="10" y="42" width="14" height="22" rx="6" fill="#7a3cff" stroke="#0b0420" stroke-width="3"/><rect x="76" y="42" width="14" height="22" rx="6" fill="#7a3cff" stroke="#0b0420" stroke-width="3"/>` }[b.acc] || '';
    return `<svg viewBox="0 0 100 100" width="${s}" height="${s}" aria-hidden="true"><rect x="20" y="20" width="60" height="52" rx="16" fill="${esc(c)}" stroke="#0b0420" stroke-width="4"/>${acc}<rect x="30" y="32" width="40" height="22" rx="10" fill="#0b1035"/><circle cx="41" cy="43" r="5" fill="#7cf04f"><animate attributeName="r" values="5;5;1;5" dur="4s" repeatCount="indefinite"/></circle><circle cx="59" cy="43" r="5" fill="#7cf04f"><animate attributeName="r" values="5;5;1;5" dur="4s" repeatCount="indefinite"/></circle><path d="M40 62 Q50 68 60 62" stroke="#0b0420" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="34" y="74" width="32" height="18" rx="6" fill="${esc(c)}" stroke="#0b0420" stroke-width="4"/></svg>`;
  }
  function say(box, text, quietOk) { const b = buddy(); if (b.quiet && quietOk) return; box.innerHTML = `<div class="bud">${robotSvg(b, 64)}<div class="bubble"><b>${esc(b.name)}</b>${esc(text)}</div></div>`; }

  // ======================================================== styles + shell
  function css() {
    if ($('#gfFgCss')) return; const s = el('style'); s.id = 'gfFgCss';
    s.textContent = `#gfFg{position:fixed;inset:0;z-index:58;background:radial-gradient(circle at 50% -10%,#2a3290,#0b1035 60%);color:#fff;font:600 16px/1.35 system-ui,-apple-system,sans-serif;overflow-y:auto;-webkit-overflow-scrolling:touch}
#gfFg *{box-sizing:border-box}#gfFg button{font:inherit;color:inherit;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
#gfFg .disp{font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:.03em;text-transform:uppercase}
#gfFg .fwrap{max-width:720px;margin:0 auto;padding:calc(env(safe-area-inset-top) + 10px) 14px calc(env(safe-area-inset-bottom) + 30px);display:flex;flex-direction:column;gap:14px}
#gfFg .fbar{display:flex;align-items:center;gap:8px}#gfFg .fbar h1{flex:1;margin:0;font-size:24px}
#gfFg .ib{width:48px;height:48px;border-radius:14px;background:#232a80;font-size:22px;flex:0 0 48px}
#gfFg .fcard{background:#14185a;border:3px solid #0b0420;border-radius:20px;padding:14px;box-shadow:0 5px 0 #0b0420}
#gfFg .fhero{background:linear-gradient(160deg,#ff8a1f,#ff3d9a);color:#fff}
#gfFg .bigbtn{width:100%;min-height:62px;border-radius:16px;background:linear-gradient(180deg,#ffe46a,#ffc21a);color:#0b0420;font-size:22px;box-shadow:0 4px 0 #b8860b}
#gfFg .fghost{min-height:48px;border-radius:14px;padding:0 14px;background:#232a80}
#gfFg .frow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#gfFg .choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
#gfFg .ch{min-height:104px;border-radius:18px;background:#232a80;border:3px solid #0b0420;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px;text-align:center;box-shadow:0 4px 0 #0b0420;font-size:15px}
#gfFg .ch b{font-size:38px;line-height:1}#gfFg .ch.on{background:#ffd23f;color:#0b0420}
#gfFg .bud{display:flex;gap:10px;align-items:flex-end}#gfFg .bubble{position:relative;background:#fff;color:#0b0420;border:3px solid #0b0420;border-radius:18px;padding:10px 12px;font-size:17px;flex:1}
#gfFg .bubble b{display:block;font-size:12px;color:#7a3cff;text-transform:uppercase;letter-spacing:.06em}
#gfFg .dots{display:flex;gap:5px;justify-content:center}#gfFg .dots i{width:9px;height:9px;border-radius:50%;background:#2c3390}#gfFg .dots i.on{background:#ffd23f}
#gfFg input[type=text],#gfFg input[type=password],#gfFg input[type=number],#gfFg textarea,#gfFg select{width:100%;min-height:48px;border-radius:14px;border:2px solid #2c3390;background:#0b1035;color:#fff;padding:8px 12px;font:inherit;-webkit-user-select:text;user-select:text}
#gfFg textarea{min-height:80px}#gfFg .flbl{opacity:.85;font-size:14px;font-weight:500}#gfFg .warn{color:#ffd23f}
#gfFg .lock{background:#0b0420;border:3px solid #ffd23f;border-radius:16px;padding:12px}
#gfFg .pin{display:flex;gap:10px;justify-content:center}#gfFg .pin i{width:22px;height:22px;border-radius:50%;border:3px solid #fff}#gfFg .pin i.on{background:#ffd23f;border-color:#ffd23f}
#gfFg .keys{display:grid;grid-template-columns:repeat(3,76px);gap:10px;justify-content:center}#gfFg .keys button{height:64px;border-radius:16px;background:#232a80;font-size:26px}
#gfFg .map{position:relative}#gfFg .stop{display:flex;gap:12px;align-items:center;background:#14185a;border:3px solid #0b0420;border-radius:18px;padding:10px;box-shadow:0 4px 0 #0b0420;width:100%;text-align:left}
#gfFg .stop .n{width:46px;height:46px;flex:0 0 46px;border-radius:50%;background:#ffd23f;color:#0b0420;display:flex;align-items:center;justify-content:center;font-size:22px}
#gfFg .path{width:6px;height:18px;margin:0 0 0 30px;background:repeating-linear-gradient(#ffd23f 0 6px,transparent 6px 12px)}
#gfFg .task{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid #2c3390}#gfFg .task .ck{font-size:22px}
#gfFg .pill2{display:inline-block;border-radius:10px;padding:3px 8px;font-size:13px;background:#0b1035}
#gfFg .fseg{display:flex;flex-wrap:wrap;gap:6px}#gfFg .fseg button{min-height:40px;border-radius:12px;padding:0 10px;background:#232a80;font-size:14px}#gfFg .fseg button.on{background:#ffd23f;color:#0b0420}
#gfFg .gamecard{display:flex;gap:10px;align-items:center;padding:8px;border-radius:14px;background:#0b1035}`;
    document.head.appendChild(s);
  }
  function shell(title, back) {
    css(); if (!root) { root = el('div'); root.id = 'gfFg'; document.body.appendChild(root); }
    root.hidden = false; root.scrollTop = 0;
    root.innerHTML = `<div class="fwrap"><div class="fbar"><button class="ib" data-b aria-label="Back">←</button><h1 class="disp">${esc(title)}</h1><button class="ib" data-shield aria-label="Parent Controls">🛡️</button></div><div class="body" style="display:flex;flex-direction:column;gap:14px"></div></div>`;
    $('[data-b]', root).addEventListener('click', back || close); $('[data-shield]', root).addEventListener('click', parentGate);
    return $('.body', root);
  }
  function close() { if (root) { root.hidden = true; root.innerHTML = ''; } ctx.openMenu && ctx.openMenu(); }

  // ======================================================== Welcome
  async function open() {
    await loadFam(); mirror();
    const b = shell('VolcanoForge', close), prof = activeProfile();
    const top = el('div'); say(top, prof ? `Hi ${prof.name}! What are we making today?` : 'Hi! I\'m your building buddy. What are we making today?'); b.appendChild(top);
    const st = el('div', 'fcard fhero'); st.innerHTML = `<div class="disp" style="font-size:30px">📖 Start with a story</div><p style="margin:6px 0 12px">Answer a few fun questions and I'll help you plan a whole adventure.</p><button class="bigbtn disp">Let's go!</button>`;
    $('button', st).addEventListener('click', () => story()); b.appendChild(st);
    const sb = el('div', 'fcard'); sb.innerHTML = `<div class="disp" style="font-size:22px">🛠 Start building</div><p class="flbl" style="margin:4px 0 10px">No questions: jump straight into a lava level and make it yours.</p><button class="bigbtn disp" data-q>🌋 Start building</button><button class="fghost" data-w style="width:100%;margin-top:8px">Pick a different world</button>`;
    $('[data-q]', sb).addEventListener('click', quickLava); $('[data-w]', sb).addEventListener('click', () => { root.hidden = true; ctx.openBuilder(); }); b.appendChild(sb);
    const cc = el('div', 'fcard'); cc.innerHTML = `<div class="disp" style="font-size:22px">⭐ Continue creating</div><div class="list" style="display:flex;flex-direction:column;gap:8px;margin-top:8px"></div>`;
    const list = $('.list', cc), advs = myAdvs(), games = ctx.loadMine().filter(g => g.ed && !g.ed.adv && (!prof || !g.ed.profile || g.ed.profile === prof.id)).slice(0, 6);
    advs.forEach(a => { const r = el('button', 'gamecard', `<span style="font-size:28px">🗺️</span><span style="flex:1;text-align:left">${esc(a.title)}<br><span class="flbl">${a.levels.length} levels · ${a.levels.filter(l => levelState(l).k === 'tested').length} tested</span></span>`); r.addEventListener('click', () => map(a.id)); list.appendChild(r); });
    games.forEach(g => { const r = el('button', 'gamecard', `<span style="font-size:28px">🎮</span><span style="flex:1;text-align:left">${esc(g.spec.title)}<br><span class="flbl">Level</span></span>`); r.addEventListener('click', () => { root.hidden = true; ctx.edOpenSaved(g.id); }); list.appendChild(r); });
    const stories = LS.get('gf-story-draft', null); if (stories && stories.step > 0) { const r = el('button', 'gamecard', `<span style="font-size:28px">📝</span><span style="flex:1;text-align:left">Unfinished story<br><span class="flbl">Question ${stories.step + 1} of ${Q.length}</span></span>`); r.addEventListener('click', () => story(true)); list.prepend(r); }
    if (!list.children.length) list.appendChild(el('p', 'flbl', 'Things you make show up here.'));
    b.appendChild(cc);
    // parents' reactions for this child
    const re = (fam.reactions || []).filter(x => !prof || x.profile === prof.id).slice(-3).reverse();
    if (re.length) { const rc = el('div', 'fcard'); rc.innerHTML = '<div class="disp" style="font-size:20px">💌 From your grown-ups</div>' + re.map(x => `<p style="margin:6px 0">${esc(x.text)} <span class="flbl">on ${esc(x.game)} · ${esc(x.from)}</span></p>`).join(''); b.appendChild(rc); }
    const bt = el('div', 'frow'); const cb = el('button', 'fghost', '🤖 Change my buddy'); cb.addEventListener('click', buddySheet); bt.appendChild(cb);
    if (fam.profiles.length > 1) { const sw = el('button', 'fghost', '👤 ' + esc(prof ? prof.name : 'Who\'s creating?')); sw.addEventListener('click', switchProfile); bt.appendChild(sw); }
    b.appendChild(bt);
  }
  function buddySheet() {
    const B = buddy(), b = shell('My buddy', open);
    const pv = el('div', 'fcard', `<div style="display:flex;justify-content:center">${robotSvg(B, 140)}</div>`); b.appendChild(pv);
    const f = el('div', 'fcard'); f.innerHTML = `<p class="flbl">Name</p><input type="text" maxlength="16"><p class="flbl">Color</p><div class="fseg c"></div><p class="flbl">Accessory</p><div class="fseg a"></div><p class="flbl">Tips</p><div class="fseg fq"></div><button class="bigbtn disp" style="margin-top:12px">Save</button>`;
    const inp = $('input', f); inp.value = B.name;
    ['#29d8ff', '#7cf04f', '#ff8a1f', '#ff6fae', '#c58cff', '#ffd23f', '#ff4d4d', '#f4f1e8'].forEach(c => { const x = el('button', B.color === c ? 'on' : '', '●'); x.style.color = c; x.style.fontSize = '24px'; x.addEventListener('click', () => { B.color = c; pv.innerHTML = `<div style="display:flex;justify-content:center">${robotSvg(B, 140)}</div>`; f.querySelectorAll('.c button').forEach(y => y.classList.toggle('on', y === x)); }); $('.c', f).appendChild(x); });
    [['antenna', '📡 Antenna'], ['cap', '🧢 Cap'], ['bow', '🎀 Bow'], ['crown', '👑 Crown'], ['headphones', '🎧 Headphones'], ['none', 'None']].forEach(([k, n]) => { const x = el('button', B.acc === k ? 'on' : '', n); x.addEventListener('click', () => { B.acc = k; pv.innerHTML = `<div style="display:flex;justify-content:center">${robotSvg(B, 140)}</div>`; f.querySelectorAll('.a button').forEach(y => y.classList.toggle('on', y === x)); }); $('.a', f).appendChild(x); });
    [[false, '💬 Talk to me'], [true, '🤫 Quiet mode']].forEach(([k, n]) => { const x = el('button', B.quiet === k ? 'on' : '', n); x.addEventListener('click', () => { B.quiet = k; f.querySelectorAll('.fq button').forEach(y => y.classList.toggle('on', y === x)); }); $('.fq', f).appendChild(x); });
    $('.bigbtn', f).addEventListener('click', () => { const n = inp.value.trim().slice(0, 16); const c = check(n); if (!c.ok) { ctx.note(c.say, 5000); return; } B.name = n || 'Bolt'; LS.set('gf-buddy', B); open(); });
    b.appendChild(f);
  }

  // a short Lava Volcano starter: a safe start, one lava gap too wide to jump, and the finish flag on the other side.
  // The one change that makes it playable: put a rock (or anything) over the lava.
  async function quickLava() {
    const spec = { title: 'Lava Jump', theme: { sky: '#ffb07a', ground: '#5b3a29', floor: 'lava', light: 'sunset', decor: 'rocks' }, style: 'cartoon', camera: 'third', kind: 'adventure',
      player: { speed: 6, jump: 6, gravity: 5, hp: 5, color: '#ff5a36' }, music: 'chiptune', win: 'goal', platforms: [{ x: 0, y: 0, z: -19, w: 6, d: 6, h: 1, color: '#ffd23f', kind: 'normal', move: null }],
      coins: [[0, 1.1, -19]], enemies: [], hazards: [], checkpoints: [], goal: { x: 0, y: 0, z: -20.5 } };
    const p = GFEditor.fromSpec(spec, { world: 'lava', kind: 'race', level: 'easy', style: 'cartoon' }); p.title = 'Lava Jump';
    LS.set('gf-ed-hint', { lib: 'originals', cat: 'platforms', msg: 'PIP can\'t jump over all that lava! Put a rock in the middle: grab one below, or tap ✨ Create to make your own.' });
    root.hidden = true; await ctx.edOpen(p);
  }

  // ======================================================== Story Studio
  // one question at a time; m = morality level (1 hero, 2 mischief, 3 villain); c = needs combat; th = theme level
  const Q = [
    { k: 'adv', q: 'What kind of adventure do you want to make?', c: [['🆘', 'Rescue someone', 'rescue', 1], ['🌍', 'Save the world', 'save', 1], ['💎', 'Find a hidden treasure', 'treasure', 1], ['🏃', 'Escape somewhere dangerous', 'escape', 1], ['⚔️', 'Defeat a powerful enemy', 'defeat', 1, 1], ['🧭', 'Explore an unknown world', 'explore', 1], ['🏆', 'Win a competition', 'win', 1], ['🏰', 'Build an empire', 'empire', 2], ['😈', 'Be a mischievous villain', 'villain', 3]] },
    { k: 'hero', q: 'Who do you want to play as?', c: [['🧭', 'A brave explorer', 'explorer', 1], ['🤖', 'A little robot', 'robot', 1], ['🧑‍🚀', 'A stranded astronaut', 'astronaut', 1], ['🦄', 'A magical creature', 'creature', 1], ['🦸', 'A superhero', 'superhero', 1], ['👾', 'A mischievous monster', 'monster', 2], ['🏴‍☠️', 'A pirate captain', 'pirate', 2], ['🦹', 'A villain', 'villain', 3], ['🔥', 'PIP from GameForge', 'pip', 1]] },
    { k: 'why', q: 'Why is your mission important?', c: [['🙏', 'Someone needs my help', 'help', 1], ['🏠', 'My home is in danger', 'home', 1], ['🕵️', 'Something important was stolen', 'stolen', 1], ['🧭', 'I need to find my way home', 'lost', 1], ['💪', 'I have something to prove', 'prove', 1], ['😬', 'I accidentally caused a disaster', 'oops', 1], ['⚡', 'I want to become more powerful', 'power', 2], ['🤫', 'I have a secret plan', 'secret', 2]] },
    { k: 'worlds', multi: true, q: 'Where does your adventure happen? Pick one or more!', c: [['🌋', 'Lava Volcano', 'lava', 1], ['🚀', 'Outer Space', 'space', 1], ['🍭', 'Candy Land', 'candy', 1], ['🌴', 'Jungle Temple', 'jungle', 1], ['🏔️', 'Snowy Peaks', 'snow', 1], ['🏙️', 'City Streets', 'city', 1], ['👻', 'Haunted Night', 'haunted', 1, 0, 2]] },
    { k: 'foe', q: 'Who or what is stopping you?', c: [['🧪', 'An evil scientist', 'scientist', 1], ['🦖', 'A giant monster', 'monster', 1, 0, 2], ['🤖', 'A robot army', 'robots', 1], ['❓', 'A mysterious creature', 'mystery', 1], ['🥇', 'A powerful rival', 'rival', 1], ['💥', 'A collapsing world', 'collapse', 1], ['🦸', 'A hero trying to stop my plan', 'hero', 3]] },
    { k: 'want', q: 'What does your opponent want?', dyn: a => a.foe === 'collapse' ? [['⏳', 'Nothing: the world is just falling apart!', 'nothing', 1], ['🌋', 'The volcano is waking up', 'waking', 1], ['🔮', 'An old curse is breaking', 'curse', 1, 0, 2]] : a.foe === 'hero' ? [['🛡️', 'To stop my plan', 'stop', 3], ['🏅', 'To be famous', 'fame', 3], ['🤝', 'To make me change my mind', 'change', 3]] : [['💎', 'A magic treasure', 'treasure', 1], ['👑', 'To rule everything', 'rule', 1], ['🔥', 'The power of the volcano', 'power', 1], ['🍬', 'All the candy in the world', 'candy', 1], ['🏆', 'To win at any cost', 'win', 1], ['😢', 'They\'re lonely and want friends', 'lonely', 1]] },
    { k: 'kinds', multi: true, q: 'How will your game be played? Pick one or more!', c: [['🏃', 'Obstacle race', 'race', 1], ['👹', 'Boss battles', 'boss', 1, 1], ['🪙', 'Coin hunt', 'coins', 1], ['🍕', 'Shop rush', 'shop', 1]] },
    { k: 'level', q: 'How hard should it be?', c: [['🟢', 'Easy', 'easy', 1], ['🟡', 'Medium', 'medium', 1], ['🔴', 'Hard', 'hard', 1]] },
    { k: 'style', q: 'What should it look like?', c: [['🎨', 'Cartoon', 'cartoon', 1], ['🧊', 'Blocky', 'blocky', 1], ['🌈', 'Neon arcade', 'neon', 1], ['📺', 'Retro 3D', 'retro', 1]] },
    { k: 'size', q: 'How big is your adventure?', c: [['⚡', 'Quick: 3 levels, 1 boss', 'quick', 1], ['🗺️', 'Big: 5 levels, 2 bosses', 'big', 1], ['🌌', 'Epic: 10 levels, 3 bosses', 'epic', 1]] },
    { k: 'twists', multi: true, q: 'What surprises happen along the way?', c: [['🌀', 'A secret world', 'secretworld', 1], ['✨', 'A new special ability', 'ability', 1], ['🐾', 'A new friend joins you', 'friend', 1], ['🚪', 'A hidden passage', 'passage', 1], ['🔍', 'You learn the villain\'s secret', 'vsecret', 1], ['🏚️', 'Everything starts collapsing', 'collapse', 1], ['🎭', 'A friend was helping the enemy', 'traitor', 2], ['😇', 'The villain becomes a hero', 'redeem', 2]] },
    { k: 'end', q: 'How does your story end?', dyn: a => { const v = a.adv === 'villain' || a.hero === 'villain'; return v ? [['😈', 'My plan works!', 'plan', 3], ['😇', 'I become a hero after all', 'redeem', 2], ['🤝', 'Villain and hero team up', 'teamup', 2]] : [['🎉', 'Everyone celebrates', 'party', 1], ['🏠', 'I get home safe', 'home', 1], ['🤝', 'The enemy becomes a friend', 'friends', 1], ['👑', 'I become a legend', 'legend', 1], ['🚀', 'A new adventure begins…', 'sequel', 1]]; } },
    { k: 'title', q: 'What will you name your game?', title: true },
  ];
  const WN = { lava: 'Lava Volcano', space: 'Outer Space', candy: 'Candy Land', jungle: 'Jungle Temple', snow: 'Snowy Peaks', city: 'City Streets', haunted: 'Haunted Night' };
  const LV = (p => ({ heroes: 1, mischief: 2, villains: 3 })[p && p.morality] || 3);
  function choicesFor(q, a) {
    const p = perm(), m = LV(p), combat = !p || p.combat !== 'none', scary = !p || p.scary !== 'none';
    return (q.dyn ? q.dyn(a) : q.c).filter(c => (c[3] || 1) <= m && (!c[4] || combat) && (!c[5] || scary));
  }
  function surprise(q, a) { const cs = choicesFor(q, a); if (q.multi) return cs.filter(() => Math.random() < 0.4).map(c => c[2]).concat([cs[Math.floor(Math.random() * cs.length)][2]]).filter((v, i, s) => s.indexOf(v) === i); return cs[Math.floor(Math.random() * cs.length)][2]; }
  function titles(a) {
    const H = { explorer: 'Ember', robot: 'Bolt', astronaut: 'Nova', creature: 'Sparkle', superhero: 'Captain Comet', monster: 'Grumble', pirate: 'Captain Flint', villain: 'Doctor Doom-Doom', pip: 'PIP' }[a.hero] || 'PIP';
    const w = WN[(a.worlds || ['lava'])[0]] || 'Lava Volcano', obj = { rescue: 'Rescue', save: 'The Last Hope', treasure: 'Treasure', escape: 'Great Escape', defeat: 'Showdown', explore: 'Explorers', win: 'Champions', empire: 'Empire', villain: 'Master Plan' }[a.adv] || 'Adventure';
    return [`${H} and the Heart of Fire`, `${H}'s ${obj}`, `${w.split(' ')[0]} ${obj}`, `The ${obj} of ${w}`];
  }
  async function story(resume) {
    await loadFam();
    let d = resume ? LS.get('gf-story-draft', null) : null; if (!d) d = { step: 0, a: {}, typed: {} };
    const save = () => LS.set('gf-story-draft', d);
    const show = () => {
      const q = Q[d.step], b = shell('Story Studio', () => { if (d.step > 0) { d.step--; save(); show(); } else open(); });
      const dots = el('div', 'dots'); Q.forEach((_, i) => dots.appendChild(el('i', i <= d.step ? 'on' : ''))); b.appendChild(dots);
      const talk = el('div'); say(talk, q.q); b.appendChild(talk);
      if (q.title) {
        const c = el('div', 'fcard'); c.innerHTML = `<div class="choices"></div><p class="flbl" style="margin-top:10px">Or type your own title</p><input type="text" maxlength="40">`;
        titles(d.a).forEach(t => { const x = el('button', 'ch' + (d.a.title === t ? ' on' : ''), `<b>✨</b>${esc(t)}`); x.addEventListener('click', () => { d.a.title = t; save(); blueprint(d); }); $('.choices', c).appendChild(x); });
        const inp = $('input', c); inp.value = d.typed.title || '';
        const go = el('button', 'bigbtn disp', 'Use my title'); go.style.marginTop = '10px'; go.addEventListener('click', () => { const t = inp.value.trim(); if (!t) return; const k = check(t); if (!k.ok) { say(talk, k.say); return; } d.a.title = t; d.typed.title = t; save(); blueprint(d); });
        c.appendChild(go); b.appendChild(c); return;
      }
      const cs = choicesFor(q, d.a), box = el('div', 'choices'), cur = d.a[q.k];
      cs.forEach(c => {
        const on = q.multi ? (cur || []).includes(c[2]) : cur === c[2];
        const x = el('button', 'ch' + (on ? ' on' : ''), `<b>${c[0]}</b>${esc(c[1])}`);
        x.addEventListener('click', () => {
          if (q.multi) { const s = new Set(d.a[q.k] || []); s.has(c[2]) ? s.delete(c[2]) : s.add(c[2]); d.a[q.k] = [...s]; x.classList.toggle('on'); save(); return; }
          d.a[q.k] = c[2]; save(); next();
        });
        box.appendChild(x);
      });
      b.appendChild(box);
      const r = el('div', 'frow');
      const sp = el('button', 'fghost', '🎲 Surprise me'); sp.addEventListener('click', () => { d.a[q.k] = surprise(q, d.a); save(); if (q.multi) show(); else next(); }); r.appendChild(sp);
      if (q.multi) { const nx = el('button', 'bigbtn disp', 'Next →'); nx.style.width = 'auto'; nx.style.padding = '0 22px'; nx.addEventListener('click', () => { if (!(d.a[q.k] || []).length) { say(talk, 'Pick at least one!'); return; } next(); }); r.appendChild(nx); }
      b.appendChild(r);
      // own idea: typing and speech, only when a parent allows them
      if (allowed('typing')) {
        const own = el('div', 'fcard'); own.innerHTML = `<p class="flbl">Or tell me your own idea (optional)</p><div class="frow"><input type="text" maxlength="80" style="flex:1"><button class="fghost" data-ok>Add</button>${allowed('mic') && (window.SpeechRecognition || window.webkitSpeechRecognition) ? '<button class="fghost" data-mic aria-label="Talk">🎤</button>' : ''}</div><p class="flbl" data-m></p>`;
        const inp = $('input', own); inp.value = d.typed[q.k] || '';
        const add = () => { const t = inp.value.trim(); if (!t) return; const k = check(t); if (!k.ok) { say(talk, k.say); inp.value = ''; return; } d.typed[q.k] = t; save(); $('[data-m]', own).textContent = 'Got it! I added "' + t + '" to your story.'; };
        $('[data-ok]', own).addEventListener('click', add);
        const mic = $('[data-mic]', own); if (mic) mic.addEventListener('click', () => { const R = window.SpeechRecognition || window.webkitSpeechRecognition; try { const rec = new R(); rec.lang = 'en-US'; rec.interimResults = false; rec.onresult = e => { inp.value = e.results[0][0].transcript; add(); }; rec.onerror = () => { $('[data-m]', own).textContent = 'I couldn\'t hear that. Try again or type it.'; }; rec.start(); $('[data-m]', own).textContent = 'Listening… (your words go to the device\'s speech service)'; } catch (e) { $('[data-m]', own).textContent = 'Talking isn\'t available here.'; } });
        b.appendChild(own);
      }
    };
    const next = () => { d.step = Math.min(Q.length - 1, d.step + 1); save(); show(); };
    show();
  }

  // ======================================================== Blueprint
  const HERO_N = { explorer: 'a brave explorer', robot: 'a little robot', astronaut: 'a stranded astronaut', creature: 'a magical creature', superhero: 'a superhero', monster: 'a mischievous monster', pirate: 'a pirate captain', villain: 'a sneaky villain', pip: 'PIP' };
  const FOE_N = { scientist: 'Professor Fizzwick, an evil scientist', monster: 'Magmazor, a giant monster', robots: 'the Clank Army of robots', mystery: 'a mysterious shadow creature', rival: 'Blaze, a powerful rival', collapse: 'the collapsing world itself', hero: 'Captain Goodnik, a hero' };
  const WANT_N = { treasure: 'wants a magic treasure', rule: 'wants to rule everything', power: 'wants the power of the volcano', candy: 'wants all the candy in the world', win: 'wants to win at any cost', lonely: 'is lonely and wants friends', nothing: 'is falling apart', waking: 'is waking up', curse: 'is under an old curse', stop: 'wants to stop the plan', fame: 'wants to be famous', change: 'wants you to change your mind' };
  const GOAL_N = { rescue: 'rescue a friend', save: 'save the world', treasure: 'find the hidden treasure', escape: 'escape before it\'s too late', defeat: 'defeat the enemy', explore: 'explore every corner', win: 'win the big competition', empire: 'build the greatest empire', villain: 'pull off the master plan' };
  const PLACE = { lava: ['Broken Bridge', 'Ember Caves', 'Magma Falls', 'Crystal Caverns', 'Collapsing Mountain', 'Heart of the Volcano'], space: ['Asteroid Belt', 'Moon Base', 'Star Bridge', 'Comet Tail', 'Galaxy Core'], candy: ['Gumdrop Hills', 'Chocolate River', 'Lollipop Woods', 'Candy Castle'], jungle: ['Vine Valley', 'Hidden Ruins', 'Waterfall Steps', 'Temple Top'], snow: ['Icy Path', 'Frozen Falls', 'Snowball Summit', 'Glacier Gate'], city: ['Rooftop Run', 'Neon Alley', 'Skyscraper Climb', 'City Hall'], haunted: ['Creaky Gate', 'Spooky Manor', 'Graveyard Hill', 'Ghost Tower'] };
  function makeBlueprint(a) {
    const worlds = (a.worlds && a.worlds.length ? a.worlds : ['lava']), kinds0 = (a.kinds && a.kinds.length ? a.kinds : ['race']).filter(k => k !== 'shop'), kinds = kinds0.length ? kinds0 : ['race'];
    const size = { quick: [3, 1], big: [5, 2], epic: [10, 3] }[a.size] || [3, 1], combat = !perm() || perm().combat !== 'none';
    const n = size[0], bosses = combat ? size[1] : 0, bossAt = new Set(); if (bosses) { bossAt.add(n - 1); for (let i = 1; i < bosses; i++) bossAt.add(Math.round(i * n / (bosses + 0.5)) - 1); }
    const foe = (FOE_N[a.foe] || 'a mysterious creature').split(',')[0], used = {};
    const levels = [];
    for (let i = 0; i < n; i++) {
      const w = worlds[Math.min(worlds.length - 1, Math.floor(i * worlds.length / n))], P = PLACE[w], name = P[(used[w] = (used[w] || 0) + 1) - 1] || P[i % P.length] + ' ' + (i + 1);
      const boss = bossAt.has(i), kind = boss ? 'boss' : kinds.filter(k => k !== 'boss')[i % Math.max(1, kinds.filter(k => k !== 'boss').length)] || 'race';
      const obj = boss ? (i === n - 1 ? `Final battle: face ${foe}!` : `Mini-boss: beat ${foe}'s guardian.`) : kind === 'coins' ? `Collect the lost ${w === 'candy' ? 'gumdrops' : w === 'space' ? 'star crystals' : 'power crystals'}.` : `Cross ${name} and find the way forward.`;
      levels.push({ name, world: w, kind, boss, objective: (!combat && i === n - 1) ? `The big escape: get out before ${foe} catches you!` : obj, gameId: null });
    }
    const twist = (a.twists || [])[0], tw = { secretworld: 'discovers a secret world', ability: 'unlocks a special ability', friend: 'makes a new friend', passage: 'finds a hidden passage', vsecret: 'learns the villain\'s secret', collapse: 'escapes as everything collapses', traitor: 'finds out a friend was helping the enemy', redeem: 'sees the villain become a hero' }[twist];
    if (tw && levels.length > 2) levels[Math.floor(levels.length / 2)].objective += ` Surprise: our hero ${tw}!`;
    const hero = HERO_N[a.hero] || 'PIP', syn = `${hero[0].toUpperCase() + hero.slice(1)} ${({ help: 'gets a call for help', home: 'sees home in danger', stolen: 'discovers something important was stolen', lost: 'is lost far from home', prove: 'has something to prove', oops: 'accidentally caused a disaster', power: 'wants to become more powerful', secret: 'has a secret plan' })[a.why] || 'sets off'}. ${(FOE_N[a.foe] || 'A mysterious creature')} ${WANT_N[a.want] || 'stands in the way'}. Now our hero must travel through ${worlds.map(w => WN[w]).join(', ')} to ${GOAL_N[a.adv] || 'save the day'}.`;
    const end = { party: 'Everyone celebrates!', home: 'Our hero gets home safe.', friends: 'The enemy becomes a friend.', legend: 'Our hero becomes a legend.', sequel: 'And a new adventure begins…', plan: 'The plan works!', redeem: 'The villain becomes a hero after all.', teamup: 'Villain and hero team up.' }[a.end] || '';
    return { title: a.title || titles(a)[0], synopsis: syn + (end ? ' ' + end : ''), hero, foe: FOE_N[a.foe] || '', levels, level: a.level || 'easy', style: a.style || 'cartoon' };
  }
  function blueprint(d) {
    const bp = makeBlueprint(d.a); d.bp = bp; LS.set('gf-story-draft', d);
    const b = shell('Your game plan', () => { d.step = Q.length - 1; LS.set('gf-story-draft', d); story(true); });
    const talk = el('div'); say(talk, 'Here\'s your game plan! Change anything you like, then pick how much help you want.'); b.appendChild(talk);
    const c = el('div', 'fcard'); c.innerHTML = `<p class="flbl">Title</p><input type="text" data-f="title" maxlength="40"><p class="flbl">Story</p><textarea data-f="syn" maxlength="500"></textarea><p class="flbl">Levels</p><div class="fglv" style="display:flex;flex-direction:column;gap:8px"></div>`;
    $('[data-f=title]', c).value = bp.title; $('[data-f=syn]', c).value = bp.synopsis;
    bp.levels.forEach((l, i) => { const r = el('div', 'gamecard'); r.innerHTML = `<span class="pill2">${i + 1}</span><span style="flex:1"><input type="text" maxlength="30" data-n="${i}"><span class="flbl">${esc(WN[l.world])} · ${l.boss ? '👹 Boss' : l.kind === 'coins' ? '🪙 Coin hunt' : '🏃 Race'}</span><br><span class="flbl">${esc(l.objective)}</span></span>`; $('input', r).value = l.name; $('.fglv', c).appendChild(r); });
    b.appendChild(c);
    const p = perm(), assist = p ? p.assist : 'open';
    const h = el('div', 'fcard'); h.innerHTML = `<div class="disp" style="font-size:20px">How much should I help you build?</div><div class="choices" style="margin-top:10px"></div>`;
    const opts = [['head', '🚀', 'Give me a head start', 'I make a playable start for every level. You change it all.'], ['self', '🧱', 'I\'ll build it myself', 'Empty levels with a start and a goal, plus building jobs.']];
    const okOpt = k => k === 'self' || assist !== 'independent';
    opts.filter(o => okOpt(o[0])).forEach(o => { const x = el('button', 'ch', `<b>${o[1]}</b>${esc(o[2])}<span class="flbl">${esc(o[3])}</span>`); x.addEventListener('click', async () => {
      const t = $('[data-f=title]', c).value.trim() || bp.title, s = $('[data-f=syn]', c).value.trim(); for (const v of [t, s]) { const k = check(v); if (!k.ok) { say(talk, k.say); return; } }
      bp.title = t; bp.synopsis = s; c.querySelectorAll('[data-n]').forEach(inp => { const v = inp.value.trim(); if (v && check(v).ok) bp.levels[+inp.dataset.n].name = v; });
      x.disabled = true; say(talk, 'Building your adventure…');
      const adv = await createAdventure(d.a, bp, o[0]); LS.set('gf-story-draft', null); map(adv.id, true);
    }); $('.choices', h).appendChild(x); });
    b.appendChild(h);
  }

  // ======================================================== adventures + Adventure Map
  const myAdvs = () => { const prof = activeProfile(); return LS.get('gf-advs', []).filter(a => !prof || !a.profile || a.profile === prof.id); };
  function saveAdvs(list) { if (!LS.set('gf-advs', list)) throw new Error('this device is out of room'); const back = LS.get('gf-advs', []); if (back.length !== list.length) throw new Error('the save could not be checked'); }
  async function createAdventure(answers, bp, assist) {
    const prof = activeProfile(), adv = { id: uid('a'), profile: prof ? prof.id : null, title: bp.title, story: answers, bp, assist, levels: [], created: Date.now(), updated: Date.now() };
    for (let i = 0; i < bp.levels.length; i++) {
      const L = bp.levels[i], o = { world: L.world, kind: L.boss ? 'boss' : L.kind, foe: 'mix', level: bp.level, style: bp.style, cam: 'third', title: bp.title + ': ' + L.name, seed: Date.now() + i * 7919 };
      if (perm() && perm().combat === 'none') o.foe = 'none';
      let spec = ctx.generate(o);
      if (assist === 'self') spec = Object.assign({}, spec, { platforms: [], coins: [], enemies: [], hazards: [], checkpoints: [], boss: null, goal: { x: 0, y: 0, z: -14 } });
      const p = GFEditor.fromSpec(spec, { world: L.world, kind: o.kind, level: bp.level, style: bp.style });
      p.title = o.title; p.adv = adv.id; p.lvl = i; p.profile = adv.profile;
      await ctx.edSave(p); L.gameId = p.id; adv.levels.push({ gameId: p.id, name: L.name, objective: L.objective, world: L.world, kind: o.kind, boss: L.boss });
    }
    const list = LS.get('gf-advs', []); list.unshift(adv); saveAdvs(list);
    return adv;
  }
  function levelGame(l) { return ctx.loadMine().find(g => g.id === l.gameId) || null; }
  function levelState(l) {
    const g = levelGame(l); if (!g || !g.ed) return { k: 'wait', t: '⚪ Waiting to build' };
    const P = g.ed, has = t => P.objs.some(o => o.t === t), spec = GFEditor.toSpec(P);
    if (P.playOk && P.playOk === GFEditor.playSig(P)) return { k: 'tested', t: '🟢 Playtested' };
    const ready = has('spawn') && (has('goal') || P.objs.some(o => o.t === 'prop' && o.beh === 'goal') || (spec.win === 'boss' && P.objs.some(o => o.t === 'enemy' && o.boss)) || (spec.win === 'coins' && has('coin')));
    const touched = (P.updated || 0) > (P.created || 0) + 1500 || P.objs.length > 3;
    return ready && touched ? { k: 'ready', t: '🔵 Ready to test' } : touched ? { k: 'build', t: '🟡 Under construction' } : { k: 'wait', t: '⚪ Waiting to build' };
  }
  // building jobs from the story; each one is ticked only by what is really in the level
  function tasks(adv, i) {
    const l = adv.levels[i], g = levelGame(l), P = g && g.ed, objs = P ? P.objs : [], props = objs.filter(o => o.t === 'prop');
    const walk = props.filter(o => ['platform', 'move', 'bounce', 'crumble', 'solid'].includes(o.beh)).length;
    const res = P && window.GFEditor ? GFEditor.check(P) : null, spec = P ? GFEditor.toSpec(P) : null;
    const W = WN[l.world];
    const t = [
      { k: 'rocks', t: `Place 3 ${l.world === 'lava' ? 'volcanic rocks' : 'jumping spots'} from the ${W} parts`, done: walk >= 3, hint: { lib: 'originals', cat: 'platforms' }, ways: true },
      { k: 'remix', t: 'Remix one part to make it your own', done: props.some(o => o.u && o.u.startsWith('mc:')), hint: { lib: 'originals', cat: 'all' }, ways: true },
      { k: 'coin', t: l.kind === 'coins' ? 'Hide at least 5 coins or treasures' : 'Add a collectible for PIP to grab', done: (objs.filter(o => o.t === 'coin').length + props.filter(o => o.beh === 'coin').length) >= (l.kind === 'coins' ? 5 : 1), hint: { lib: 'originals', cat: 'collectibles' } },
    ];
    if (l.boss) t.push({ k: 'boss', t: 'Put the boss where the big fight happens', done: objs.some(o => o.t === 'enemy' && o.boss), hint: { lib: 'originals', cat: 'enemies' } }, { k: 'cp', t: 'Add a checkpoint before the boss (a safe place to practise)', done: objs.some(o => o.t === 'cp') || props.some(o => o.beh === 'checkpoint'), hint: { lib: 'originals', cat: 'interactive' } });
    else t.push({ k: 'goal', t: 'Put the goal flag at the end', done: objs.some(o => o.t === 'goal') || props.some(o => o.beh === 'goal'), hint: { lib: 'originals', cat: 'interactive' } });
    t.push({ k: 'path', t: 'Make every jump green or yellow', done: !!res && res.level.st !== 'red' && res.level.st !== 'gray' }, { k: 'test', t: 'Play your level all the way to the end', done: !!P && !!P.playOk && P.playOk === GFEditor.playSig(P), play: true });
    return t;
  }
  async function map(id, fresh) {
    await GFEditor.refreshVersions();
    const adv = LS.get('gf-advs', []).find(a => a.id === id); if (!adv) { open(); return; }
    const b = shell(adv.title, open);
    // one clear next action: the first unfinished job of the first level that isn't playtested
    const ni = adv.levels.findIndex(l => levelState(l).k !== 'tested'), nt = ni >= 0 ? tasks(adv, ni).find(x => !x.done) : null;
    if (nt) { const nx = el('button', 'bigbtn disp', `👉 Next: ${esc(nt.t)}`); nx.style.fontSize = '18px'; nx.addEventListener('click', () => build(adv, ni, nt)); b.appendChild(nx); }
    const hb = el('button', 'fghost', '🤖 Hint'); hb.style.alignSelf = 'flex-start';
    const talk = el('div'); const done = adv.levels.filter(l => levelState(l).k === 'tested').length;
    let nextI = adv.levels.findIndex(l => levelState(l).k !== 'tested');
    hb.addEventListener('click', () => say(talk, nt ? `Level ${ni + 1}, ${adv.levels[ni].name}: ${nt.t}. ${nt.ways ? 'Grab one from the library, Remix one, or make your own in ✨ Create.' : nt.play ? 'Tap ▶ Play and reach the end.' : ''}` : 'Everything is built and tested. Hand the iPad to a grown-up and play it together!'));
    say(talk, fresh ? `Your adventure has ${adv.levels.length} levels! Tap level ${nextI + 1} to start building.` : done === adv.levels.length ? 'Every level is playtested. You made a whole game!' : `Next up: ${adv.levels[nextI].name}. ${tasks(adv, nextI).find(x => !x.done)?.t || ''}`, !fresh);
    b.appendChild(talk); b.appendChild(hb);
    const syn = el('div', 'fcard'); syn.innerHTML = `<p style="margin:0">${esc(adv.bp.synopsis)}</p>`; b.appendChild(syn);
    const m = el('div', 'map');
    adv.levels.forEach((l, i) => {
      if (i) m.appendChild(el('div', 'path'));
      const s = levelState(l), tk = tasks(adv, i), n = tk.filter(x => x.done).length;
      const x = el('button', 'stop', `<span class="n disp">${l.boss ? '👹' : i + 1}</span><span style="flex:1"><b class="disp" style="font-size:18px">${esc(l.name)}</b><br><span class="flbl">${esc(l.objective)}</span><br><span class="pill2">${s.t}</span> <span class="pill2">${esc(WN[l.world])}</span> <span class="pill2">${n}/${tk.length} jobs</span></span>`);
      x.addEventListener('click', () => levelCard(adv.id, i)); m.appendChild(x);
    });
    b.appendChild(m);
  }
  function levelCard(id, i) {
    const adv = LS.get('gf-advs', []).find(a => a.id === id), l = adv.levels[i], b = shell(l.name, () => map(id));
    const talk = el('div'); const tk = tasks(adv, i), first = tk.find(x => !x.done);
    say(talk, first ? `Let's build ${l.name}! ${l.objective} First job: ${first.t.toLowerCase()}.` : `${l.name} is done and tested. Nice work!`); b.appendChild(talk);
    const c = el('div', 'fcard'); c.innerHTML = `<div class="disp" style="font-size:20px">Building jobs</div>`;
    tk.forEach(t => {
      const r = el('div', 'task', `<span class="ck">${t.done ? '✅' : '⬜'}</span><span style="flex:1">${esc(t.t)}</span>`);
      if (!t.done) { const go = el('button', 'fghost', t.play ? '▶ Play' : 'Let\'s build it'); go.addEventListener('click', () => build(adv, i, t)); r.appendChild(go); }
      c.appendChild(r);
    });
    b.appendChild(c);
    const r = el('div', 'frow'); const ob = el('button', 'bigbtn disp', '🛠 Open the level'); ob.addEventListener('click', () => build(adv, i, null)); r.appendChild(ob); b.appendChild(r);
  }
  function build(adv, i, t) {
    const l = adv.levels[i], g = levelGame(l); if (!g) { ctx.note('That level is missing. Restore a backup or rebuild it.'); return; }
    root.hidden = true;
    if (t && t.ways) { LS.set('gf-ed-hint', Object.assign({}, t.hint, { msg: `${t.t}. Grab one from the library, Remix one, or tap ✨ Create to make your own!` })); }
    else if (t && t.hint) LS.set('gf-ed-hint', Object.assign({}, t.hint, { msg: t.t + '.' }));
    else if (t && t.play) LS.set('gf-ed-hint', { msg: 'Tap ▶ Play and reach the end to finish this job.' });
    ctx.edOpenSaved(g.id);
  }

  // ======================================================== Parent Controls
  let unlocked = 0, lockT = 0;
  function relock() { unlocked = 0; clearTimeout(lockT); }
  function touch() { clearTimeout(lockT); lockT = setTimeout(() => { if (unlocked) { relock(); if (root && !root.hidden && root.dataset.parent) parentGate(); } }, 3 * 60 * 1000); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && unlocked) { relock(); if (root && root.dataset.parent) { root.dataset.parent = ''; root.hidden = true; } } });
  async function parentGate() {
    await loadFam(); if (!window.crypto || !crypto.subtle) { const b = shell('Parent Controls', open); b.appendChild(el('div', 'fcard', '<p>Parent Controls need a secure connection (https). Open GameForge from its normal web address.</p>')); return; }
    if (!fam.parents.length) return setup();
    const b = shell('Parent Controls', () => { root.dataset.parent = ''; open(); }); root.dataset.parent = '1';
    const c = el('div', 'fcard'); b.appendChild(c);
    const devNeeded = fam.parents.some(p => p.cred);
    const pinStep = (msg) => {
      c.innerHTML = `<p style="text-align:center">${esc(msg || 'Enter the parent PIN')}</p><div class="pin"><i></i><i></i><i></i><i></i></div><div class="keys" style="margin-top:14px"></div><p class="flbl warn" style="text-align:center" data-e></p><div class="frow" style="justify-content:center"><button class="fghost" data-forgot>Forgot the PIN?</button></div>`;
      let v = ''; const paint = () => c.querySelectorAll('.pin i').forEach((x, k) => x.classList.toggle('on', k < v.length));
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].forEach(k => { const x = el('button', '', k); if (!k) x.style.visibility = 'hidden'; x.addEventListener('click', async () => {
        if (k === '⌫') { v = v.slice(0, -1); paint(); return; } if (v.length >= 4) return; v += k; paint();
        if (v.length === 4) { const r = await pinOk(v); v = ''; paint(); if (r.ok) { unlocked = Date.now(); touch(); dashboard(); } else $('[data-e]', c).textContent = r.wait ? `Too many tries. Wait ${r.wait} seconds.` : r.left ? `That's not it. ${r.left} tries left before a wait.` : 'That\'s not it. Please wait a moment before trying again.'; }
      }); $('.keys', c).appendChild(x); });
      $('[data-forgot]', c).addEventListener('click', recovery);
    };
    if (unlocked) { touch(); return dashboard(); }
    if (devNeeded) {
      c.innerHTML = `<p>Step 1 of 2: check it's a grown-up with this device's Face ID, Touch ID or passcode.</p><button class="bigbtn disp">Verify</button><p class="flbl" data-e></p>`;
      $('button', c).addEventListener('click', async () => {
        if (!(await webauthnOk())) { $('[data-e]', c).textContent = 'This device or browser can\'t do Face ID / Touch ID right now, so Parent Controls stay locked. (Use the PIN-only switch under "Forgot the PIN?" if you need to.)'; return; }
        try { await verifyDevice(); pinStep('Step 2 of 2: enter the parent PIN'); } catch (e) { $('[data-e]', c).textContent = 'The device check didn\'t finish (' + (e.message || e.name) + '). Try again.'; }
      });
    } else pinStep();
  }
  async function setup() {
    const b = shell('Set up Parent Controls', open), dev = await webauthnOk();
    const c = el('div', 'fcard'); b.appendChild(c);
    const st = { name: '', pin: '', name2: '', pin2: '' };
    const step1 = () => {
      c.innerHTML = `<div class="lock"><b>🔒 Always protected</b><p class="flbl" style="margin:6px 0 0">${ALWAYS}</p></div><p>Parent Controls let you choose what your kids can make and do. Everything stays on this device.</p><p class="flbl">Your name</p><input type="text" maxlength="24" data-n><p class="flbl">Pick a 4-digit PIN</p><input type="password" inputmode="numeric" maxlength="4" data-p autocomplete="new-password"><p class="flbl">Type it again</p><input type="password" inputmode="numeric" maxlength="4" data-p2 autocomplete="new-password"><p class="flbl warn" data-e></p><button class="bigbtn disp">Next</button>`;
      $('.bigbtn', c).addEventListener('click', () => { const n = $('[data-n]', c).value.trim(), p = $('[data-p]', c).value, p2 = $('[data-p2]', c).value;
        if (!n) return $('[data-e]', c).textContent = 'Add your name.'; if (!/^\d{4}$/.test(p)) return $('[data-e]', c).textContent = 'The PIN is 4 numbers.'; if (p !== p2) return $('[data-e]', c).textContent = 'The two PINs don\'t match.'; if (/^(\d)\1{3}$|^1234$|^0000$/.test(p)) return $('[data-e]', c).textContent = 'Pick a PIN that\'s harder to guess.';
        st.name = n; st.pin = p; step2(); });
    };
    const step2 = () => {
      c.innerHTML = `<p><b>Face ID / Touch ID (recommended)</b></p><p class="flbl">After the device checks it's you, Parent Controls still ask for your PIN. Kids may know the iPad passcode, so the device check alone never opens Parent Controls. GameForge never sees your face or fingerprint: the device only says "verified".</p>${dev ? '<button class="bigbtn disp" data-r>Use Face ID / Touch ID</button>' : '<p class="warn">This device or browser can\'t do it, so it will be PIN only. You can add it later.</p>'}<button class="fghost" data-s style="width:100%;margin-top:8px">${dev ? 'Skip: PIN only' : 'Continue'}</button><p class="flbl warn" data-e></p>`;
      const r = $('[data-r]', c); if (r) r.addEventListener('click', async () => { try { st.cred = await registerDevice(st.name); step3(); } catch (e) { $('[data-e]', c).textContent = 'That didn\'t finish (' + (e.message || e.name) + '). Try again or skip.'; } });
      $('[data-s]', c).addEventListener('click', step3);
    };
    const step3 = () => {
      c.innerHTML = `<p><b>Second parent (optional)</b></p><p class="flbl">Another grown-up can have their own PIN. It also lets one of you reset a forgotten PIN.</p><p class="flbl">Name</p><input type="text" maxlength="24" data-n><p class="flbl">Their 4-digit PIN</p><input type="password" inputmode="numeric" maxlength="4" data-p autocomplete="new-password"><p class="flbl warn" data-e></p><button class="bigbtn disp">Next</button>`;
      $('.bigbtn', c).addEventListener('click', () => { const n = $('[data-n]', c).value.trim(), p = $('[data-p]', c).value; if (n || p) { if (!/^\d{4}$/.test(p) || p === st.pin) return $('[data-e]', c).textContent = 'Their PIN needs 4 numbers, different from yours.'; st.name2 = n || 'Parent 2'; st.pin2 = p; } step4(); });
    };
    const step4 = () => {
      c.innerHTML = `<p><b>Who creates on this device?</b></p><p class="flbl">Add each child (first names or nicknames are fine). You can change their settings next.</p><div class="kids" style="display:flex;flex-direction:column;gap:6px"></div><div class="frow"><input type="text" maxlength="16" placeholder="Name" style="flex:1"><button class="fghost" data-a>Add</button></div><p class="flbl warn" data-e></p><button class="bigbtn disp">Save Parent Controls</button>`;
      const kids = []; const paint = () => { $('.kids', c).innerHTML = kids.map(k => `<div class="gamecard">👤 ${esc(k)}</div>`).join(''); };
      $('[data-a]', c).addEventListener('click', () => { const n = $('input', c).value.trim(); if (!n) return; const k = check(n); if (!k.ok) return $('[data-e]', c).textContent = 'Please use a first name or nickname.'; kids.push(n); $('input', c).value = ''; paint(); });
      $('.bigbtn', c).addEventListener('click', async () => {
        if (!kids.length) { const n = $('input', c).value.trim(); if (n) kids.push(n); }
        if (!kids.length) return $('[data-e]', c).textContent = 'Add at least one child.';
        $('.bigbtn', c).disabled = true;
        try {
          fam.parents = [Object.assign({ id: uid('p'), name: st.name, cred: st.cred || null }, await newPin(st.pin))];
          if (st.pin2) fam.parents.push(Object.assign({ id: uid('p'), name: st.name2, cred: null }, await newPin(st.pin2)));
          const old = fam.profiles; fam.profiles = kids.map((n, i) => (old[i] && old[i].name === n) ? old[i] : { id: uid('k'), name: n, color: ['#29d8ff', '#ff6fae', '#7cf04f', '#ffd23f'][i % 4], preset: 'classic', perm: Object.assign({}, PRESETS.classic) });
          LS.set('gf-profile', fam.profiles[0].id); await saveFam(); unlocked = Date.now(); touch(); dashboard('Saved! Parent Controls are on.');
        } catch (e) { $('[data-e]', c).textContent = 'Couldn\'t save: ' + e.message; $('.bigbtn', c).disabled = false; }
      });
    };
    step1();
  }
  const ALWAYS = 'VolcanoForge permanently prohibits sexual content, nudity, racism, homophobia, hate speech and graphic gore. Violence is limited to a maximum PG-13-style intensity. These protections cannot be turned off.';
  function dashboard(msg) {
    if (!unlocked) return parentGate();
    const b = shell('Parent Controls', () => { relock(); root.dataset.parent = ''; open(); }); root.dataset.parent = '1'; root.onpointerdown = touch;
    if (msg) b.appendChild(el('div', 'fcard', `<p style="margin:0">✅ ${esc(msg)}</p>`));
    b.appendChild(el('div', 'lock', `<b>🔒 Always protected</b><p class="flbl" style="margin:6px 0 0">${ALWAYS}</p>`));
    fam.profiles.forEach(p => {
      const c = el('div', 'fcard'); c.innerHTML = `<div class="frow"><span style="font-size:28px">👤</span><b class="disp" style="font-size:22px;flex:1">${esc(p.name)}</b><button class="fghost" data-use>${LS.get('gf-profile') === p.id ? '✓ Creating now' : 'Switch to ' + esc(p.name)}</button></div><p class="flbl">Creative freedom</p><div class="fseg pre"></div><div class="cust"></div><details style="margin-top:10px"><summary class="flbl">Daily time limits</summary><div class="tl"></div></details><details style="margin-top:6px" open><summary class="flbl">${esc(p.name)}'s creations</summary><div class="cre"></div></details>`;
      $('[data-use]', c).addEventListener('click', async () => { LS.set('gf-profile', p.id); mirror(); dashboard(`Now creating as ${p.name}.`); });
      ['gentle', 'classic', 'epic', 'custom'].forEach(k => { const [ic, n, d] = PRESET_INFO[k]; const x = el('button', p.preset === k ? 'on' : '', `${ic} ${esc(n)}`); x.title = d; x.addEventListener('click', async () => { p.preset = k; if (PRESETS[k]) p.perm = Object.assign({}, p.perm, PRESETS[k], { playMin: p.perm.playMin, createMin: p.perm.createMin, multiMin: p.perm.multiMin }); await saveFam(); dashboard(`${p.name}: ${n}.`); }); $('.pre', c).appendChild(x); });
      $('.cust', c).appendChild(el('p', 'flbl', esc(PRESET_INFO[p.preset][2])));
      if (p.preset === 'custom') SETTINGS.forEach(([k, n, opts, live]) => {
        const w = el('div'); w.innerHTML = `<p class="flbl" style="margin:10px 0 4px">${esc(n)}${live ? '' : ' <span class="pill2">applies when that feature arrives</span>'}</p><div class="fseg"></div>`;
        opts.forEach(([v, t]) => { const x = el('button', p.perm[k] === v ? 'on' : '', esc(t)); x.addEventListener('click', async () => { p.perm[k] = v; await saveFam(); w.querySelectorAll('button').forEach(y => y.classList.toggle('on', y === x)); }); $('.fseg', w).appendChild(x); });
        $('.cust', c).appendChild(w);
      });
      [['playMin', 'Playing games'], ['createMin', 'Creating games (0 = unlimited)'], ['multiMin', 'Multiplayer']].forEach(([k, n]) => { const r = el('div', 'frow'); r.innerHTML = `<span class="flbl" style="flex:1">${esc(n)}</span><input type="number" min="0" max="600" step="5" style="width:110px" value="${+p.perm[k] || 0}"><span class="flbl">min/day</span>`; $('input', r).addEventListener('change', async e => { p.perm[k] = Math.max(0, Math.min(600, +e.target.value || 0)); await saveFam(); }); $('.tl', c).appendChild(r); });
      $('.tl', c).appendChild(el('p', 'flbl', 'Testing your own level while building counts as creating, not playing. Kids get a warning 2 minutes before a limit, and their work is saved first.'));
      creations(p, $('.cre', c));
      b.appendChild(c);
    });
    const more = el('div', 'fcard'); more.innerHTML = `<div class="frow"><button class="fghost" data-k="add">➕ Add a child</button><button class="fghost" data-k="pins">🔑 Change PIN</button><button class="fghost" data-k="dev">📱 Face ID / Touch ID</button><button class="fghost" data-k="lock">🔒 Lock now</button></div><p class="flbl">Limits of device-only controls: everything is stored on this device. Someone who erases the website's data in the device settings also erases these controls (and the saved games). Make backups from My games.</p>`;
    more.querySelectorAll('[data-k]').forEach(x => x.addEventListener('click', async () => {
      const k = x.dataset.k;
      if (k === 'lock') { relock(); root.dataset.parent = ''; open(); return; }
      if (k === 'add') { const n = prompt('Child\'s first name or nickname'); if (!n || !check(n).ok) return; fam.profiles.push({ id: uid('k'), name: n.trim().slice(0, 16), color: '#29d8ff', preset: 'classic', perm: Object.assign({}, PRESETS.classic) }); await saveFam(); dashboard('Added ' + n + '.'); }
      if (k === 'pins') { const p = prompt('New 4-digit PIN for ' + fam.parents[0].name); if (!/^\d{4}$/.test(p || '')) return; const q = prompt('Type it again'); if (q !== p) { alert('They didn\'t match.'); return; } Object.assign(fam.parents[0], await newPin(p)); await saveFam(); dashboard('PIN changed.'); }
      if (k === 'dev') { if (!(await webauthnOk())) { alert('This device or browser can\'t do Face ID / Touch ID here.'); return; } try { fam.parents[0].cred = await registerDevice(fam.parents[0].name); await saveFam(); dashboard('Face ID / Touch ID is on. The PIN is still needed after it.'); } catch (e) { alert('That didn\'t finish: ' + (e.message || e.name)); } }
    }));
    b.appendChild(more);
  }
  async function creations(p, box) {
    const games = ctx.loadMine().filter(g => g.ed && (g.ed.profile === p.id || (!g.ed.profile && fam.profiles[0].id === p.id)));
    let mc = []; try { mc = await GFStore.list(); } catch (e) {}
    const tm = LS.get('gf-time', {}), today = new Date().toISOString().slice(0, 10), t = (tm[today] || {})[p.id] || {};
    const tested = games.filter(g => g.ed.playOk && g.ed.playOk === GFEditor.playSig(g.ed)).length;
    box.innerHTML = `<p class="flbl">${games.length} game${games.length === 1 ? '' : 's'} · ${tested} level${tested === 1 ? '' : 's'} beaten by their maker · ${mc.length} creation${mc.length === 1 ? '' : 's'} · today: ${Math.round((t.create || 0) / 60)} min creating, ${Math.round((t.play || 0) / 60)} min playing</p>`;
    games.slice(0, 8).forEach(g => {
      const r = el('div', 'gamecard'); r.innerHTML = `<span style="flex:1">🎮 ${esc(g.spec.title)}</span><button class="fghost" data-pl>▶</button>`;
      $('[data-pl]', r).addEventListener('click', () => { root.hidden = true; ctx.playGame(g.id); });
      const re = el('div', 'fseg'); ['❤️ Love it!', '🔥 Awesome idea!', '🧠 Clever solution!', '🎮 Let\'s play together!', '💬 Message'].forEach(t2 => { const x = el('button', '', t2); x.addEventListener('click', async () => { let text = t2; if (t2.startsWith('💬')) { const m = prompt('Your message for ' + p.name); if (!m) return; text = '💬 ' + m.slice(0, 120); } const par = fam.parents[0]; fam.reactions.push({ profile: p.id, game: g.spec.title, text, from: par.name, at: Date.now() }); fam.reactions = fam.reactions.slice(-40); await saveFam(); x.textContent = '✓ Sent'; }); re.appendChild(x); });
      box.append(r, re);
    });
    mc.slice(0, 8).forEach(m => { if (m.thumb) { const i = el('img'); i.src = m.thumb; i.alt = m.name; i.title = m.name; i.style.cssText = 'width:64px;height:64px;object-fit:contain;background:#0b1035;border-radius:10px;margin:4px'; box.appendChild(i); } });
  }
  function recovery() {
    const b = shell('Forgot the PIN?', parentGate);
    const c = el('div', 'fcard'); c.innerHTML = `<p>${fam.parents.length > 1 ? 'The other parent can open Parent Controls with their PIN and set a new one for you.' : 'Only a parent should do this.'}</p>
<p class="flbl">If no one remembers a PIN, you can reset Parent Controls. This keeps every game and creation but removes all parent settings, so you set them up again. To slow kids down it needs the device check (if it was set up), typing <b>RESET</b>, and a 60-second wait.</p>
<input type="text" placeholder="Type RESET"><button class="fghost" style="width:100%;margin-top:8px">Reset Parent Controls</button><p class="flbl warn" data-e></p>`;
    $('button', c).addEventListener('click', async () => {
      if ($('input', c).value.trim() !== 'RESET') return $('[data-e]', c).textContent = 'Type RESET in capitals.';
      try { if (fam.parents.some(p => p.cred)) { if (!(await webauthnOk())) throw new Error('the device check isn\'t available here'); await verifyDevice(); } } catch (e) { return $('[data-e]', c).textContent = 'Device check needed: ' + e.message; }
      let n = 60; const btn = $('button', c); btn.disabled = true; const iv = setInterval(async () => { n--; $('[data-e]', c).textContent = `Resetting in ${n} seconds… (leave this screen to cancel)`; if (!root || root.hidden || !document.body.contains(btn)) { clearInterval(iv); return; } if (n <= 0) { clearInterval(iv); fam.parents = []; fam.fails = 0; fam.until = 0; await saveFam(); mirror(); setup(); } }, 1000);
    });
    b.appendChild(c);
  }
  async function switchProfile() {
    await loadFam(); if (fam.profiles.length < 2) return;
    const b = shell('Who\'s creating?', open);
    fam.profiles.forEach(p => { const x = el('button', 'stop', `<span class="n">👤</span><b class="disp" style="font-size:20px">${esc(p.name)}</b>`); x.addEventListener('click', () => { if (fam.parents.length && !unlocked) { LS.set('gf-want-profile', p.id); parentGate(); return; } LS.set('gf-profile', p.id); mirror(); open(); }); b.appendChild(x); });
    b.appendChild(el('p', 'flbl', 'Switching needs a parent, so everyone keeps their own settings.'));
  }

  // ======================================================== time limits (play / create / multiplayer per day)
  function tick(kind, sec) {
    const p = perm(), id = LS.get('gf-perm', {}).profile || 'all', day = new Date().toISOString().slice(0, 10), tm = LS.get('gf-time', {});
    for (const d of Object.keys(tm)) if (d < day) delete tm[d];
    const t = ((tm[day] = tm[day] || {})[id] = tm[day][id] || {}); t[kind] = (t[kind] || 0) + sec; LS.set('gf-time', tm);
    if (!p) return 'ok';
    const lim = { play: p.playMin, create: p.createMin, multi: p.multiMin }[kind] || 0; if (!lim) return 'ok';
    const left = lim * 60 - t[kind]; return left <= 0 ? 'over' : left <= 120 ? 'soon' : 'ok';
  }
  function timeLeft(kind) { const p = perm(); if (!p) return Infinity; const lim = { play: p.playMin, create: p.createMin, multi: p.multiMin }[kind] || 0; if (!lim) return Infinity; const id = LS.get('gf-perm', {}).profile || 'all', day = new Date().toISOString().slice(0, 10), tm = LS.get('gf-time', {}); return lim * 60 - (((tm[day] || {})[id] || {})[kind] || 0); }

  async function init(c) { ctx = c; try { await loadFam(); mirror(); } catch (e) {} return api; }
  const api = { init, open, story, map, quickLava, parentGate, allowed, check, tick, timeLeft, robotSvg, buddy, makeBlueprint, createAdventure, tasks, levelState, Q, PRESETS, SETTINGS, _fam: () => fam };
  window.GFForge = api;
})();
