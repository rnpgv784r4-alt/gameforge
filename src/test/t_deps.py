# The out-of-date part of check.py, with the internet faked: everything current, things stale,
# no internet at all, and one lookup not answering. Checks uploads (warnings only) and the Monday run (fails).
# Run: python3 src/test/t_deps.py
import json, os, subprocess, sys, tempfile
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else '  ' + str(info)[-900:]))
    if not ok: fails.append(name)

GH = 'https://api.github.com/repos/actions/%s/releases/latest'
EOL = 'https://endoflife.date/api/%s.json'
def world(checkout='v6.0.2', spy='v6.2.0', snode='v6.4.0', node_eol='2028-04-30', py_eol='2028-10-31', pw='1.65.2', peer='1.5.5', three='0.181.0'):
    return {GH % 'checkout': {'tag_name': checkout}, GH % 'setup-python': {'tag_name': spy}, GH % 'setup-node': {'tag_name': snode},
            EOL % 'nodejs': [{'cycle': '24', 'eol': node_eol}, {'cycle': '22', 'eol': '2027-04-30'}],
            EOL % 'python': [{'cycle': '3.12', 'eol': py_eol}],
            'https://pypi.org/pypi/playwright/json': {'info': {'version': pw}},
            'https://registry.npmjs.org/peerjs/latest': {'version': peer},
            'https://registry.npmjs.org/three/latest': {'version': three}}

def run(net, weekly=False, today='2026-12-01'):
    env = dict(os.environ, CHECK_TODAY=today); env.pop('GITHUB_EVENT_NAME', None); env.pop('GITHUB_STEP_SUMMARY', None)
    if isinstance(net, dict):
        fh = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False); json.dump(net, fh); fh.close(); env['CHECK_NET'] = fh.name
    else: env['CHECK_NET'] = net
    if weekly: env['GITHUB_EVENT_NAME'] = 'schedule'
    r = subprocess.run([sys.executable, 'check.py', '--only', 'outdated'], cwd=ROOT, env=env, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr

# ---- everything current
code, out = run(world())
check('current: passes, says everything is current', code == 0 and 'everything is current' in out, out)
check('current: lists each piece it looked at', all(s in out for s in ('actions/checkout@v6', 'setup-python@v6', 'setup-node@v6', 'Node 24', 'Python 3.12', 'playwright 1.65', 'peerjs 1.5.4')), out)
check('three.js is listed as kept on purpose, not as a problem', '📌 three' in out and 'kept on purpose' in out, out)
code, out = run(world(), weekly=True)
check('current: the Monday run passes too', code == 0 and 'everything is current' in out, out)

# ---- things out of date
stale = world(checkout='v7.0.0', node_eol='2026-04-30', pw='1.75.0', peer='2.0.0')
code, out = run(stale)
check('stale, on an upload: only a warning, run still passes', code == 0 and 'Out of date: 4 thing(s) need updating' in out and 'fails the Monday check' in out, out)
check('stale: says what to change', 'change @v6 to @v7' in out and 'past its end-of-life (2026-04-30)' in out and 'playwright 1.65' in out and 'peerjs 1.5.4' in out, out)
code, out = run(stale, weekly=True)
check('stale, on the Monday run: fails (so GitHub emails)', code == 1 and '❌' in out, out)
code, out = run(world(peer='1.6.0'), weekly=True)
check('only a small update available: a warning, never fails', code == 0 and 'small updates available' in out, out)
code, out = run(world(node_eol='2027-01-15'), weekly=True)
check('end-of-life coming up soon: a heads-up, not a failure', code == 0 and '⏰ Node 24: end-of-life on 2027-01-15' in out, out)

# ---- no internet
code, out = run('offline', weekly=True)
check('offline: says it could not look things up and does not fail', code == 0 and 'could not look up versions' in out, out)
part = world(); del part[GH % 'setup-node']
code, out = run(part, weekly=True)
check('one lookup not answering: marked ?, the rest still checked, no failure', code == 0 and '? actions/setup-node@v6' in out and '1 of 8 lookups did not answer' in out, out)
pe = world(); pe['https://pypi.org/pypi/playwright/json'] = {'__error': 503}
code, out = run(pe)
check('a site answering with an error is treated like no answer', code == 0 and '? playwright' in out, out)
print('ALL PASS' if not fails else f'{len(fails)} FAILED: ' + ', '.join(fails))
