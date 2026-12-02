#!/usr/bin/env python3
"""GameForge health check.

Runs on every upload (see .github/workflows/check.yml) and can be run by hand:
    python3 check.py            all checks (needs Node and Playwright for the code + browser checks)
    python3 check.py --quick    skip the real-browser check
    python3 check.py --only outdated [--weekly]   just the out-of-date check (--weekly = Monday rules)

Every result is printed in plain English with what it means and why it matters.
It never prints a secret: only the file name and what kind of key it looks like.
Exit code 0 = everything OK (warnings allowed), 1 = something needs fixing.
"""
import json, os, re, shutil, struct, subprocess, sys, tempfile, threading, functools, http.server, socketserver

ROOT = os.path.dirname(os.path.abspath(__file__))
QUICK = '--quick' in sys.argv
results = []   # (status, title, detail, why)

def ok(t, d='', why=''):   results.append(('ok', t, d, why))
def warn(t, d='', why=''): results.append(('warn', t, d, why))
def bad(t, d='', why=''):  results.append(('bad', t, d, why))
def skip(t, d='', why=''): results.append(('skip', t, d, why))

def rel(p): return os.path.relpath(p, ROOT)
def read(p, mode='r'):
    with open(os.path.join(ROOT, p), mode, **({} if 'b' in mode else {'encoding': 'utf-8', 'errors': 'replace'})) as f:
        return f.read()

def tracked_files():
    """The files that are actually in the repo (falls back to walking the folder)."""
    try:
        out = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        files = [f for f in out.splitlines() if f]
        if files: return files
    except Exception:
        pass
    files = []
    for d, dirs, fs in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in ('.git', 'node_modules', '__pycache__', 'site', '.wrangler')]
        files += [rel(os.path.join(d, f)) for f in fs]
    return files

FILES = tracked_files()
BINARY = ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.glb', '.mp3', '.ogg', '.wav', '.ico', '.zip', '.woff', '.woff2')

# ---------------------------------------------------------------- 1. leaked secrets
def check_secrets():
    patterns = [
        ('an Anthropic (Claude) API key', r'sk-ant-[A-Za-z0-9_\-]{20,}'),
        ('an OpenAI API key', r'sk-(?:proj-)?[A-Za-z0-9]{32,}'),
        ('a GitHub token', r'(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}'),
        ('an AWS access key', r'AKIA[0-9A-Z]{16}'),
        ('a Google API key', r'AIza[0-9A-Za-z_\-]{35}'),
        ('a Slack token', r'xox[abposr]-[A-Za-z0-9\-]{10,}'),
        ('a Cloudflare API token', r'(?i)(?:cf|cloudflare)[_\-]?(?:api)?[_\-]?token["\'\s:=]+[A-Za-z0-9_\-]{35,}'),
        ('a private key', r'-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----'),
        ('a password or secret written into the code', r'(?i)(?:password|secret|api[_\-]?key)\s*[:=]\s*["\'][^"\'\s]{16,}["\']'),
    ]
    found = []
    for f in FILES:
        if f.lower().endswith(BINARY) or f == 'check.py': continue
        try: text = read(f)
        except Exception: continue
        for kind, pat in patterns:
            if re.search(pat, text):
                found.append(f'{f}: looks like {kind}')
    for f in FILES:   # files that should never be uploaded at all
        if os.path.basename(f) in ('.dev.vars', '.env') or f.endswith('.pem'):
            found.append(f'{f}: this kind of file holds secrets and should not be in the repo')
    why = ('Anything in this repo is public. A leaked AI key lets strangers run up your bill; '
           'a leaked GitHub token lets them change your code.')
    if found: bad('Secrets: something that looks like a key is in the files', '\n'.join(found) +
                  '\n(The key itself is not shown. Remove it, then make a new key, because the old one has been seen.)', why)
    else: ok('Secrets: no keys, tokens or passwords found in the files', f'Scanned {len(FILES)} files.', why)

# ---------------------------------------------------------------- 2. code errors
def scripts_from_html(path):
    html = read(path)
    for m in re.finditer(r'<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>', html, re.S):
        attrs, body = m.group(1), m.group(2)
        if 'application/json' in attrs or 'importmap' in attrs or not body.strip(): continue
        line = html.count('\n', 0, m.start(2)) + 1
        yield line, body

def check_code():
    why = 'A single typo in the code can stop the whole game from opening on every iPad.'
    node = shutil.which('node')
    if not node:
        skip('Code errors: skipped (Node is not installed here)', '', why); return
    targets = [f for f in ('src/forge/engine.js', 'src/player/ai/worker.js', 'sw.js') if f in FILES]
    problems, n = [], 0
    with tempfile.TemporaryDirectory() as tmp:
        jobs = [(f, read(f), 1) for f in targets]
        for html in ('index.html', 'ai-setup.html', 'src/forge/index.html', 'src/player/template.html'):
            if html not in FILES: continue
            for line, body in scripts_from_html(html):
                if '/*ENGINE_JS*/' in body or '/*SLIDERS_JS*/' in body or '/*EDITOR_JS*/' in body:
                    continue   # template placeholders: checked in the built page instead
                jobs.append((f'{html} (script starting at line {line})', body, line))
        for i, (name, body, line) in enumerate(jobs):
            ext = '.mjs' if re.search(r'^\s*export\s+(default|class|function|const)', body, re.M) else '.js'
            p = os.path.join(tmp, f's{i}{ext}')
            with open(p, 'w', encoding='utf-8') as fh: fh.write(body)
            r = subprocess.run([node, '--check', p], capture_output=True, text=True)
            n += 1
            if r.returncode:
                msg = (r.stderr.strip().splitlines() or ['?'])
                err = next((l for l in msg if 'Error' in l), msg[-1])
                where = re.search(r':(\d+)\s*$', msg[0])
                at = f' near line {int(where.group(1)) + line - 1}' if where else ''
                problems.append(f'{name}{at}: {err.strip()}')
    if problems: bad('Code errors: some code would not run', '\n'.join(problems), why)
    else: ok('Code errors: none found', f'Checked {n} pieces of code (the game engine, the AI/room server, the offline helper and every script in the pages).', why)

# ---------------------------------------------------------------- 3. built page matches the source
def check_built():
    why = ('The live site is the built index.html. If someone changed the source but forgot to rebuild, '
           'the kids would still get the old game (or a mix of old and new).')
    try:
        r1 = subprocess.run([sys.executable, 'src/forge/sync_engine.py'], cwd=ROOT, capture_output=True, text=True)
        r2 = subprocess.run([sys.executable, 'src/player/build.py'], cwd=ROOT, capture_output=True, text=True)
        if r1.returncode or r2.returncode:
            bad('Build: the game could not be rebuilt from its source', (r1.stderr + r2.stderr).strip()[-600:], why); return
        diff = []
        for live, built in (('index.html', 'src/player/site/index.html'), ('ai-setup.html', 'src/player/site/ai-setup.html')):
            if read(live) != read(built): diff.append(live)
        if diff: bad('Build: the uploaded page is out of date', 'These differ from a fresh build: ' + ', '.join(diff) +
                     '\nFix: rebuild and copy the new files to the top folder.', why)
        else: ok('Build: the live page matches a fresh build of the source', '', why)
    except Exception as e:
        skip('Build: skipped', str(e), why)

def check_version():
    why = ('Phones keep an offline copy of the game. The version number and cache name must change together, '
           'or iPads can stay stuck on an old version.')
    m1 = re.search(r"GF_BUILD='([^']+)'", read('index.html'))
    m2 = re.search(r"const C='([^']+)'", read('sw.js'))
    if not (m1 and m2): bad('Version: could not find the version number or the offline cache name', '', why); return
    ok('Version: found the build number and the offline cache name', f'Build {m1.group(1)}, cache {m2.group(1)}.', why)

# ---------------------------------------------------------------- 4. file sizes
def check_sizes():
    why = ('Kids open this on iPads, often on so-so Wi-Fi. Big files make the first load slow, '
           'and Apple asks apps to warn before big downloads.')
    sizes = sorted(((os.path.getsize(os.path.join(ROOT, f)), f) for f in FILES if os.path.exists(os.path.join(ROOT, f))), reverse=True)
    mb = lambda b: f'{b / 1048576:.1f} MB' if b >= 1048576 else f'{b // 1024} KB'
    big = [f'{f}: {mb(s)}' for s, f in sizes if s > 5 * 1048576]
    page = os.path.getsize(os.path.join(ROOT, 'index.html'))
    models = sum(s for s, f in sizes if f.endswith('.glb'))
    total = sum(s for s, f in sizes if not f.startswith('src/test/'))
    detail = (f'Main page: {mb(page)}. 3D models together: {mb(models)}. Whole game: {mb(total)}.\n'
              'Biggest files: ' + ', '.join(f'{f} ({mb(s)})' for s, f in sizes[:4]))
    if big: bad('File size: some files are over 5 MB', '\n'.join(big) + '\n' + detail, why)
    elif page > 1.5 * 1048576 or total > 40 * 1048576:
        warn('File size: getting large', detail, why)
    else: ok('File size: all files are a reasonable size', detail, why)

# ---------------------------------------------------------------- 5. data files and 3D models
def check_data():
    why = 'A broken settings file or a damaged 3D model shows up as a blank screen or an invisible character.'
    problems, n = [], 0
    for f in FILES:
        if f.endswith(('.json', '.webmanifest')) and not f.startswith('node_modules'):
            n += 1
            try: json.loads(read(f))
            except Exception as e: problems.append(f'{f}: not valid ({e})')
        elif f.endswith('.jsonc'):
            n += 1   # comments allowed: strip them before checking
            t = re.sub(r'(?m)^\s*//.*$', '', read(f)); t = re.sub(r'/\*.*?\*/', '', t, flags=re.S)
            try: json.loads(re.sub(r',(\s*[}\]])', r'\1', t))
            except Exception as e: problems.append(f'{f}: not valid ({e})')
        elif f.endswith('.glb'):
            n += 1
            b = read(f, 'rb')
            if len(b) < 20 or b[:4] != b'glTF': problems.append(f'{f}: not a 3D model file (wrong header)')
            else:
                ver, length = struct.unpack('<II', b[4:12])
                if ver != 2: problems.append(f'{f}: unexpected model version {ver}')
                if length != len(b): problems.append(f'{f}: damaged or cut off (says {length} bytes, has {len(b)})')
    try:
        man = json.loads(read('manifest.webmanifest'))
        for k in ('name', 'start_url', 'display', 'icons'):
            if k not in man: problems.append(f'manifest.webmanifest: missing "{k}" (needed for "Add to Home Screen")')
    except Exception: pass
    if problems: bad('Data files: some are broken', '\n'.join(problems), why)
    else: ok('Data files: all valid', f'Checked {n} files (settings, app manifest, room settings and every 3D model).', why)

# ---------------------------------------------------------------- 6. missing images / models
def check_assets():
    why = 'If the page asks for a picture, icon or model that is not there, it shows up broken or missing in the game.'
    want = set()
    pages = ['index.html', 'sw.js', 'manifest.webmanifest', 'ai-setup.html']
    # a folder path in quotes/brackets ("models/pip.glb", url(art/x.jpg)), or a bare file name in quotes ("icon-192.png")
    pat = r'(?:["\'(]\.?/?((?:art|models|icons?|img|images|audio|sfx)/[A-Za-z0-9_./\-]+\.[a-z0-9]{2,5})["\')?#]|["\']\.?/?([A-Za-z0-9_\-]+\.(?:png|jpg|jpeg|webp|glb|svg|ico|webmanifest))["\'?#])'
    for p in pages:
        if p in FILES:
            for m in re.finditer(pat, read(p)):
                want.add((m.group(1) or m.group(2)).split('?')[0])
    have = set(FILES)
    missing = sorted(w for w in want if w not in have and not w.startswith('src/'))
    if missing: bad('Images and models: some are missing', '\n'.join(f'{m} is used but not in the repo' for m in missing), why)
    else: ok('Images and models: nothing missing', f'All {len(want)} pictures, icons and models the pages use are in the repo.', why)
    unused = [f for f in FILES if f.startswith(('art/', 'models/')) and f not in want
              and os.path.basename(f) not in read('index.html')]
    if unused: warn('Images and models: some files are never used', ', '.join(unused) + '\nThey make the repo bigger for nothing (safe to delete, if you agree).',
                    'Unused files are not harmful, just clutter.')

# ---------------------------------------------------------------- 7. real browser
class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def check_browser():
    why = ('This opens the game in a real browser sized like an iPhone and an iPad, the way a kid would, '
           'and makes sure it loads, draws the 3D world and starts a level without errors.')
    if QUICK: skip('Real browser: skipped (--quick)', '', why); return
    try:
        from playwright.sync_api import sync_playwright
    except Exception:
        skip('Real browser: skipped (Playwright is not installed here)', 'In the GitHub check it is installed automatically.', why); return
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(_Quiet, directory=ROOT))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    mock = os.environ.get('CHECK_MOCK3') and os.path.join(ROOT, 'src/test/mock3.js')
    problems, notes = [], []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            for label, vp, touch in (('iPhone', {'width': 844, 'height': 390}, True), ('iPad', {'width': 1180, 'height': 820}, True)):
                ctx = b.new_context(viewport=vp, has_touch=touch, is_mobile=label == 'iPhone', device_scale_factor=2)
                ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
                if mock:
                    ctx.route('**/three.min.js', lambda r: r.fulfill(path=mock))
                # no real rooms / AI / scores during the check
                ctx.route('**/*workers.dev/**', lambda r: r.abort())
                pg = ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e, errs=errs: errs.append(str(e).splitlines()[0][:200]))
                pg.on('console', lambda m, errs=errs: errs.append('console: ' + m.text[:200]) if m.type == 'error' and 'net::' not in m.text and 'Failed to load resource' not in m.text else None)
                pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load', timeout=60000)
                pg.wait_for_timeout(1500)
                if not pg.evaluate('()=>!!window.Engine&&!!window.THREE'):
                    problems.append(f'{label}: the game engine or the 3D library did not load'); ctx.close(); continue
                if not pg.evaluate("()=>!!document.querySelector('.advcard')"):
                    problems.append(f'{label}: the home screen did not appear')
                build = pg.evaluate('()=>window.GF_BUILD||""')
                pg.evaluate('()=>gfTest.openAdv(1)')
                started = False
                for _ in range(60):
                    pg.wait_for_timeout(250)
                    if pg.evaluate("()=>{try{const g=gfTest.game();return !!(g&&g.debug('info'))}catch(e){return false}}"):
                        started = True; break
                if not started: problems.append(f'{label}: level 1 did not start')
                else:
                    pg.wait_for_timeout(1200)
                    drew = pg.evaluate("()=>{const c=document.querySelector('#play canvas');return !!c&&c.width>0&&c.height>0}")
                    if not drew: problems.append(f'{label}: the 3D view did not appear')
                for e in errs[:5]: problems.append(f'{label}: error on the page: {e}')
                notes.append(f'{label} ({vp["width"]}x{vp["height"]}): loaded build {build}' + (', level 1 started' if started else ''))
                ctx.close()
            b.close()
    except Exception as e:
        problems.append(f'The browser check itself broke: {str(e).splitlines()[0][:200]}')
    finally:
        httpd.shutdown()
    if problems: bad('Real browser: the game had problems', '\n'.join(problems), why)
    else: ok('Real browser: the game opens and level 1 starts on iPhone and iPad sizes', '\n'.join(notes), why)

# ---------------------------------------------------------------- 8. out-of-date check
# Looks up the newest versions online and compares them with what GameForge uses:
#   - the ready-made GitHub job steps (actions/checkout, setup-python, setup-node)
#   - the Node and Python versions the jobs run on (end-of-life dates)
#   - the Python packages the jobs install (Playwright, the test browser)
#   - the game's own libraries loaded from the web (three.js for 3D, PeerJS for playing together)
#   - the Cloudflare server's "compatibility date"
# On your own uploads anything out of date is only a warning. On the Monday run (or --weekly) something
# seriously out of date (a whole version behind, or past end-of-life) fails the run, so GitHub emails you.
# No internet: it says it couldn't look things up and never fails.
# Testing without internet: CHECK_NET=offline, or CHECK_NET=<file.json> mapping each web address to its answer;
# CHECK_TODAY=YYYY-MM-DD pretends it's that day.
import datetime, urllib.request, urllib.error

WEEKLY = '--weekly' in sys.argv or os.environ.get('GITHUB_EVENT_NAME') == 'schedule'

# Kept on purpose at an old version. Listed every run as a note, never a failure.
KNOWN_PINS = {
    'three': 'The whole game (3D world, models, effects) is built and tested on three.js r128. '
             'Moving to a newer three.js is a big job of its own, not a quick update.',
}

class Offline(Exception): pass
_mock = None
def net_json(url):
    """Fetch a web address and read it as data. Honors CHECK_NET for testing."""
    global _mock
    mode = os.environ.get('CHECK_NET', '')
    if mode == 'offline': raise Offline('no internet (test)')
    if mode:
        if _mock is None:
            with open(mode, encoding='utf-8') as fh: _mock = json.load(fh)
        if url not in _mock: raise Offline('not reachable (test): ' + url)
        v = _mock[url]
        if isinstance(v, dict) and '__error' in v: raise Offline(f'error {v["__error"]} (test)')
        return v
    req = urllib.request.Request(url, headers={'User-Agent': 'gameforge-health-check', 'Accept': 'application/json'})
    tok = os.environ.get('GITHUB_TOKEN')
    if tok and url.startswith('https://api.github.com/'): req.add_header('Authorization', 'Bearer ' + tok)
    try:
        with urllib.request.urlopen(req, timeout=12) as r: return json.loads(r.read().decode('utf-8'))
    except Exception as e:
        raise Offline(str(e)[:120])

def today():
    t = os.environ.get('CHECK_TODAY')
    return datetime.date.fromisoformat(t) if t else datetime.date.today()

def vparts(v):
    """'v4.2.1' / 'r128' / '1.5.4' -> (4, 2, 1). Unknown -> ()."""
    m = re.match(r'^[vr]?(\d+)(?:\.(\d+))?(?:\.(\d+))?', str(v).strip())
    return tuple(int(x) for x in m.groups() if x is not None) if m else ()

def workflow_texts():
    out = {}
    for f in FILES:
        if f.startswith('.github/workflows/') and f.endswith(('.yml', '.yaml')):
            out[f] = read(f)
    return out

def check_outdated():
    why = ('Old building blocks stop getting fixes, and sooner or later GitHub or the browsers drop them, '
           'which can suddenly break the checks or the game. Catching it early makes it a small, calm update.')
    rows = []          # (level, text)  level: ok / behind / stale / soon / pinned / unknown / note
    looked, failed = 0, 0
    wf = workflow_texts()

    def look(url):
        nonlocal looked, failed
        looked += 1
        try: return net_json(url)
        except Offline: failed += 1; return None

    # 1. ready-made job steps
    seen = set()
    for f, t in wf.items():
        for m in re.finditer(r'uses:\s*([\w.-]+)/([\w.-]+)@([\w.\-]+)', t):
            o, r_, v = m.groups()
            if (o, r_, v) in seen: continue
            seen.add((o, r_, v))
            name = f'{o}/{r_}'
            d = look(f'https://api.github.com/repos/{o}/{r_}/releases/latest')
            if not d or 'tag_name' not in d: rows.append(('unknown', f'{name}@{v}: could not look up the newest version')); continue
            cur, new = vparts(v), vparts(d['tag_name'])
            if not cur or not new: rows.append(('unknown', f'{name}@{v}: newest is {d["tag_name"]}')); continue
            if new[0] > cur[0]: rows.append(('stale', f'{name}@{v}: a newer main version exists ({d["tag_name"]}). Fix: change @{v} to @v{new[0]} in {f}'))
            else: rows.append(('ok', f'{name}@{v}: up to date (newest {d["tag_name"]})'))

    # 2. Node and Python versions the jobs run on
    for key, prod, label in (('node-version', 'nodejs', 'Node'), ('python-version', 'python', 'Python')):
        vers = sorted({m.group(1) for t in wf.values() for m in re.finditer(key + r":\s*['\"]?([\d.]+)", t)})
        if not vers: continue
        d = look(f'https://endoflife.date/api/{prod}.json')
        for v in vers:
            cyc = v if prod == 'python' else v.split('.')[0]
            if prod == 'python': cyc = '.'.join(v.split('.')[:2])
            row = next((c for c in (d or []) if str(c.get('cycle')) == cyc), None)
            if not d: rows.append(('unknown', f'{label} {v}: could not look up its end-of-life date')); continue
            if not row: rows.append(('unknown', f'{label} {v}: not in the end-of-life list')); continue
            eol = row.get('eol')
            if eol in (False, None): rows.append(('ok', f'{label} {v}: supported')); continue
            if eol is True: rows.append(('stale', f'{label} {v}: past its end-of-life. Fix: use a newer {label} in the workflow file')); continue
            end = datetime.date.fromisoformat(eol); left = (end - today()).days
            if left < 0: rows.append(('stale', f'{label} {v}: past its end-of-life ({eol}). Fix: use a newer {label} in the workflow file'))
            elif left <= 120: rows.append(('soon', f'{label} {v}: end-of-life on {eol} ({left} days). Plan to move to a newer {label}'))
            else: rows.append(('ok', f'{label} {v}: supported until {eol}'))

    # 3. Python packages the jobs install
    for t in wf.values():
        for m in re.finditer(r'pip install\s+([^\n]+)', t):
            for spec in m.group(1).split():
                mm = re.match(r'^([A-Za-z0-9_.\-]+)(==|~=|>=)([\d.]+)$', spec.strip('\'"'))
                if not mm: continue
                pkg, op, v = mm.groups()
                d = look(f'https://pypi.org/pypi/{pkg}/json')
                new = d and d.get('info', {}).get('version')
                if not new: rows.append(('unknown', f'{pkg} {v}: could not look up the newest version')); continue
                c, n = vparts(v), vparts(new)
                if n[:1] > c[:1] or (n[:1] == c[:1] and len(n) > 1 and len(c) > 1 and n[1] - c[1] >= 6):
                    rows.append(('stale', f'{pkg} {v}: well behind (newest {new}). Fix: change the version in the workflow file'))
                elif n > c and (n[:2] != c[:2]): rows.append(('behind', f'{pkg} {v}: a newer version exists ({new})'))
                else: rows.append(('ok', f'{pkg} {v}: up to date (newest {new})'))

    # 4. the game's libraries loaded from the web
    page = read('index.html') if 'index.html' in FILES else ''
    libs = {}
    for m in re.finditer(r'(?:unpkg\.com|cdn\.jsdelivr\.net/npm)/([a-z0-9.\-]+)@([\d.]+)', page): libs.setdefault(m.group(1), m.group(2))
    m = re.search(r'three\.js/r(\d+)/', page)
    if m: libs.setdefault('three', '0.%s.0' % m.group(1))
    for pkg, v in sorted(libs.items()):
        d = look(f'https://registry.npmjs.org/{pkg}/latest')
        new = d and d.get('version')
        if pkg in KNOWN_PINS:
            rows.append(('pinned', f'{pkg} {v}: kept on purpose' + (f' (newest {new})' if new else '') + '. ' + KNOWN_PINS[pkg])); continue
        if not new: rows.append(('unknown', f'{pkg} {v}: could not look up the newest version')); continue
        c, n = vparts(v), vparts(new)
        if n[:1] > c[:1]: rows.append(('stale', f'{pkg} {v}: a newer main version exists ({new}). Updating it needs testing on the iPads first'))
        elif n[:2] > c[:2]: rows.append(('behind', f'{pkg} {v}: a newer version exists ({new})'))   # small fixes (last number) don't count
        else: rows.append(('ok', f'{pkg} {v}: up to date'))

    # 5. Cloudflare server compatibility date (a note only)
    for f in FILES:
        if f.endswith(('wrangler.jsonc', 'wrangler.json', 'wrangler.toml')):
            m = re.search(r'compatibility_date["\s:=]+["\'](\d{4}-\d{2}-\d{2})', read(f))
            if m:
                age = (today() - datetime.date.fromisoformat(m.group(1))).days
                rows.append(('note' if age > 540 else 'ok', f'Cloudflare server compatibility date {m.group(1)}' +
                             (f' is {age // 30} months old. Worth moving forward next time the server code is updated' if age > 540 else ': fine')))
    # 6. package lists
    lists = [f for f in FILES if os.path.basename(f) in ('requirements.txt', 'package.json', 'pyproject.toml') and not f.startswith('node_modules')]
    if lists: rows.append(('note', 'Package lists found: ' + ', '.join(lists) + '. This check does not read them yet; ask for it to be extended'))

    if looked and failed == looked:
        skip('Out of date: could not look up versions (no internet?)', 'Nothing was checked this time. This never fails the run.', why); return
    icon = {'ok': '✓', 'behind': '•', 'stale': '✗', 'soon': '⏰', 'pinned': '📌', 'unknown': '?', 'note': 'ℹ'}
    order = ['stale', 'soon', 'behind', 'unknown', 'pinned', 'note', 'ok']
    rows.sort(key=lambda r: order.index(r[0]))
    detail = '\n'.join(f'{icon[l]} {t}' for l, t in rows)
    if failed: detail += f'\n({failed} of {looked} lookups did not answer; those are marked ?)'
    stale = [r for r in rows if r[0] == 'stale']; softer = [r for r in rows if r[0] in ('soon', 'behind')]
    when = 'Monday check' if WEEKLY else 'this upload'
    if stale and WEEKLY: bad(f'Out of date: {len(stale)} thing(s) need updating', detail, why)
    elif stale: warn(f'Out of date: {len(stale)} thing(s) need updating (a warning on uploads; fails the Monday check)', detail, why)
    elif softer: warn('Out of date: small updates available', detail, why)
    else: ok('Out of date: everything is current', detail, why)

# ---------------------------------------------------------------- report
def main():
    os.chdir(ROOT)
    steps = (check_secrets, check_code, check_built, check_version, check_sizes, check_data, check_assets, check_browser, check_outdated)
    if '--only' in sys.argv:   # e.g. --only outdated
        want = sys.argv[sys.argv.index('--only') + 1]
        steps = [f for f in steps if want in f.__name__]
    for step in steps:
        try: step()
        except Exception as e: bad(f'{step.__name__}: the check itself failed', str(e))
    icon = {'ok': '✅', 'warn': '⚠️ ', 'bad': '❌', 'skip': '⏭️ '}
    print('\nGameForge health check\n' + '=' * 40)
    for st, title, detail, why in results:
        print(f'\n{icon[st]} {title}')
        if detail:
            for line in detail.splitlines(): print('   ' + line)
        if why and st != 'ok': print('   Why it matters: ' + why)
    nb = sum(1 for r in results if r[0] == 'bad'); nw = sum(1 for r in results if r[0] == 'warn')
    print('\n' + '=' * 40)
    if nb: print(f'❌ {nb} problem(s) to fix' + (f', {nw} warning(s)' if nw else '') + '.')
    elif nw: print(f'✅ All good, with {nw} warning(s) worth a look.')
    else: print('✅ All good.')
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:   # the same report on the GitHub Actions page
        with open(summary, 'a', encoding='utf-8') as fh:
            fh.write('## GameForge health check\n\n')
            for st, title, detail, why in results:
                fh.write(f'{icon[st]} **{title}**\n\n')
                if detail: fh.write('```\n' + detail + '\n```\n\n')
                if why and st != 'ok': fh.write(f'_Why it matters: {why}_\n\n')
    sys.exit(1 if nb else 0)

if __name__ == '__main__':
    main()
