import math, re
old = open('/home/claude/forge/gen_home.py').read()
ns = {}
exec(re.search(r"THUMB = '''.*?'''", old, re.S).group(0), ns)
exec(re.search(r"FRIENDS = '''.*?'''", old, re.S).group(0), ns)
THUMB, FRIENDS = ns['THUMB'], ns['FRIENDS']

# ---------- isometric hero with dropping blocks ----------
S = 34; CX, CY = 300, 120
def iso(x, y, z=0): return (CX + (x - y) * S * 0.866, CY + (x + y) * S * 0.5 - z * S)
def pts(*ps): return " ".join(f"{a:.1f},{b:.1f}" for a, b in ps)
def shade(h, k):
    r, g, b = int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16); f = lambda v: max(0, min(255, int(v * k)))
    return f"#{f(r):02x}{f(g):02x}{f(b):02x}"
N = 7; parts = []
parts.append(f'<polygon points="{pts(iso(0,0),iso(N,0),iso(N,N),iso(0,N))}" fill="#3d8bff"/>')
for i in range(N + 1):
    parts.append(f'<line x1="{iso(i,0)[0]:.1f}" y1="{iso(i,0)[1]:.1f}" x2="{iso(i,N)[0]:.1f}" y2="{iso(i,N)[1]:.1f}" stroke="#7fb8ff" stroke-width="1.5"/>')
    parts.append(f'<line x1="{iso(0,i)[0]:.1f}" y1="{iso(0,i)[1]:.1f}" x2="{iso(N,i)[0]:.1f}" y2="{iso(N,i)[1]:.1f}" stroke="#7fb8ff" stroke-width="1.5"/>')
parts.append(f'<polygon points="{pts(iso(0,N),iso(N,N),iso(N,N,-0.25),iso(0,N,-0.25))}" fill="#2a63d6"/>')
parts.append(f'<polygon points="{pts(iso(N,0),iso(N,N),iso(N,N,-0.25),iso(N,0,-0.25))}" fill="#1f4fb8"/>')
parts.append(f'<polygon points="{pts(iso(2.6,1.2,0.02),iso(4.2,1.2,0.02),iso(4.2,2.6,0.02),iso(2.6,2.6,0.02))}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="9 7" stroke-linecap="round"/>')
def box(x, y, w, d, h, c, z=0):
    top = pts(iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h))
    left = pts(iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h))
    right = pts(iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h))
    return (f'<polygon points="{left}" fill="{shade(c,0.78)}"/><polygon points="{right}" fill="{shade(c,0.62)}"/><polygon points="{top}" fill="{c}"/>')
blocks = [(0.6, 3.2, 2.0, 1.6, 0.9, "#ff5fa2", 0), (2.4, 4.4, 2.6, 1.8, 0.9, "#3b6dff", 0), (5.0, 0.8, 1.6, 2.2, 0.9, "#6fdc4a", 0), (2.5, 1.0, 1.8, 1.7, 0.9, "#ffd23f", 2.3)]
blocks.sort(key=lambda b: b[0] + b[1] + b[6])
k = 0
for b in blocks:
    if b[5] == "#ffd23f":
        sx, sy = iso(4.5, 0.9, 3.4); sp = []
        for ang, l in ((-60, 20), (-30, 22), (0, 18)):
            a = math.radians(ang)
            sp.append(f'<line x1="{sx+math.cos(a)*14:.1f}" y1="{sy+math.sin(a)*14:.1f}" x2="{sx+math.cos(a)*(14+l):.1f}" y2="{sy+math.sin(a)*(14+l):.1f}" stroke="#ffc400" stroke-width="7" stroke-linecap="round"/>')
        parts.append(f'<g class="float">{box(*b[:6], b[6])}{"".join(sp)}</g>')
    else:
        parts.append(f'<g class="drop" style="animation-delay:{k*0.45:.2f}s">{box(*b[:6], b[6])}</g>'); k += 1
xs = re.findall(r'(-?\d+\.\d),(-?\d+\.\d)', "".join(parts))
minx = min(float(a) for a, b in xs) - 6; maxx = max(float(a) for a, b in xs) + 6
miny = min(float(b) for a, b in xs) - 6; maxy = max(float(b) for a, b in xs) + 6
HERO = f'<svg class="iso" viewBox="{minx:.0f} {miny:.0f} {maxx-minx:.0f} {maxy-miny:.0f}" aria-hidden="true">{"".join(parts)}</svg>'

def gear(cx, cy, r1, r2, teeth=9):
    p = []
    for i in range(teeth * 4):
        a = (i / (teeth * 4)) * math.tau - math.pi / 2
        r = r2 if (i % 4) in (1, 2) else r1
        p.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts(*p)
LOGO = f'''<div class="logo" role="img" aria-label="Game Forge">
<svg class="gear" viewBox="0 0 160 160" aria-hidden="true"><polygon class="gp" points="{gear(80,80,60,74)}" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"/></svg>
<svg class="ray l" viewBox="0 0 40 60" aria-hidden="true"><g stroke="#FFD426" stroke-width="7" stroke-linecap="round"><line x1="30" y1="14" x2="14" y2="6"/><line x1="30" y1="30" x2="8" y2="30"/><line x1="30" y1="46" x2="14" y2="54"/></g></svg>
<span class="w1">Game</span><span class="w2">Forge</span>
<svg class="ray r" viewBox="0 0 40 60" aria-hidden="true"><g stroke="#FFD426" stroke-width="7" stroke-linecap="round"><line x1="10" y1="14" x2="26" y2="6"/><line x1="10" y1="30" x2="32" y2="30"/><line x1="10" y1="46" x2="26" y2="54"/></g></svg>
</div>'''
MUTE = '''<button class="icon-btn mute" type="button" aria-label="Sound on" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><g class="on" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/><path d="M18.5 7a7 7 0 0 1 0 10"/></g><g class="off" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/></g></svg></button>'''

CSS = r'''<style>
/* VOICE: a toy workshop for 8-11 year olds; loud, friendly, chunky, but calm type for reading.
   IDEA: building blocks dropping onto a blueprint grid; ideas snap into place.
   PICTURE: the isometric block board in the big "Make your own game" card, blocks dropping in a loop.
   COLOUR and TYPE: royal blue field with dot grid, sky-blue hero, white cards with soft blue shadows, #FFD426 only for primary actions; Lilita One for logo and big headers, Nunito for everything else.
   LAYOUT: iPad = big hero left, sample + friends right; phone = hero, friends, sample in the thumb zone; shelf below. */
:root{color-scheme:light;--bg:#1d3fe0;--card:#fff;--ink:#14185a;--sun:#FFD426;--cob:#1957f5;--tom:#ff5a36;--mut:#5a4fc8;--line:#e2e5f7;--sky:#a5dcfb;--r:24px;
--sh:0 10px 28px rgba(8,20,120,.30),0 2px 6px rgba(8,20,120,.16);--sh-hi:0 20px 44px rgba(8,20,120,.42),0 4px 12px rgba(8,20,120,.22);--bsh:0 6px 16px rgba(8,20,120,.28);--spring:cubic-bezier(.34,1.56,.64,1)}
*{box-sizing:border-box;min-width:0}
html,body{height:100%}
body{margin:0;background:radial-gradient(rgba(255,255,255,.13) 1.4px,transparent 1.6px) 0 0/26px 26px,linear-gradient(180deg,#2349ee,#1a35c6);background-attachment:fixed;color:var(--ink);font:400 17px/1.5 Nunito,system-ui,sans-serif;overflow-x:clip;-webkit-tap-highlight-color:transparent}
h1,h2{font-family:"Lilita One",Nunito,system-ui,sans-serif;font-weight:400;letter-spacing:.01em}
h3,h4,.lbl{font-family:Nunito,system-ui,sans-serif;font-weight:800}
button,input,textarea,select{font:inherit;color:inherit}
.btn,.pill,.ghost,.chip,.icon-btn,.who{transition:transform .45s var(--spring),box-shadow .25s ease}
.btn{border:0;border-radius:var(--r);min-height:48px;padding:10px 20px;font:800 18px/1.1 Nunito,system-ui,sans-serif;background:var(--sun);color:var(--ink);box-shadow:var(--bsh);cursor:pointer;touch-action:manipulation}
.btn.alt{background:#fff}
.btn.red{background:var(--tom);color:#fff}
.btn:active,.pill:active,.ghost:active,.chip:active,.icon-btn:active,.who:active{transform:scale(.95);transition-duration:.08s}
.btn:disabled,.pill:disabled,.ghost:disabled{opacity:.5}
:focus-visible{outline:3px solid var(--tom);outline-offset:3px}
.pill{border:0;border-radius:var(--r);cursor:pointer;touch-action:manipulation;color:var(--ink);background:var(--sun);box-shadow:var(--bsh);min-height:60px;padding:12px 34px;font:800 clamp(20px,2.4vw,28px)/1.1 Nunito,system-ui,sans-serif;display:inline-flex;align-items:center;justify-content:center;gap:10px}
.pill.blue{background:var(--cob);color:#fff;font-size:18px;min-height:48px;padding:10px 22px}
.pill .plus{font-size:1.25em;line-height:0;margin-top:-2px}
.ghost{border:0;background:#fff;border-radius:var(--r);box-shadow:0 4px 14px rgba(8,20,120,.2),inset 0 0 0 2px #dde3ff;min-height:52px;padding:8px 16px;font:800 clamp(16px,1.8vw,20px)/1.1 Nunito,system-ui,sans-serif;cursor:pointer;color:var(--ink);flex:1 1 0}
.icon-btn{width:48px;height:48px;border-radius:50%;border:0;background:rgba(255,255,255,.18);color:#fff;display:grid;place-items:center;cursor:pointer;flex:none}
.icon-btn svg{width:24px;height:24px}
.mute .off{display:none}.mute[aria-pressed=true] .off{display:inline}.mute[aria-pressed=true] .on{display:none}
.wrap{max-width:1180px;margin:0 auto;padding:max(14px,env(safe-area-inset-top)) max(3vw,14px) 40px}
header{position:relative;display:flex;justify-content:center;padding:14px 0 18px}
.logo{position:relative;display:flex;align-items:center;gap:.24em;font:clamp(40px,6vw,72px)/1 "Lilita One",sans-serif;padding:.3em .2em;letter-spacing:.045em}
.logo .w1,.logo .w2{position:relative;z-index:1;-webkit-text-stroke:.055em #0d1366;paint-order:stroke fill;text-shadow:0 .07em 0 #0d1366}
.logo .w1{color:#fff}.logo .w2{color:var(--sun)}
.logo .gear{position:absolute;left:50%;top:50%;width:1.55em;height:1.55em;margin:-.8em 0 0 -.9em;z-index:0;overflow:visible}
.gp{transform-box:fill-box;transform-origin:50% 50%}
.logo:hover .gp{animation:spin 1.1s cubic-bezier(.45,0,.2,1)}
body.forging .gp{animation:rock 1.2s ease-in-out infinite alternate}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes rock{from{transform:rotate(-20deg)}to{transform:rotate(20deg)}}
.logo .ray{width:.45em;height:.66em;flex:none;z-index:1}
.tools{position:absolute;right:0;top:50%;transform:translateY(-50%);display:flex;gap:8px;align-items:center}
.who{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.18);border:0;border-radius:999px;padding:6px 16px 6px 6px;color:#fff;min-height:48px;cursor:pointer;font-weight:800}
.dot{width:36px;height:36px;border-radius:50%;border:3px solid #fff;flex:none}
.grid{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:22px}
.side{display:grid;gap:22px;grid-template-rows:1fr 1fr}
.side .card{display:flex;flex-direction:column;justify-content:center}
.card{background:var(--card);border-radius:var(--r);padding:clamp(18px,2.4vw,30px);box-shadow:var(--sh);transition:transform .35s var(--spring),box-shadow .3s ease}
@media(hover:hover){.card:hover,.cart:hover{transform:translateY(-4px);box-shadow:var(--sh-hi)}}
.card h2{margin:0;font-size:clamp(24px,3vw,36px);line-height:1.05}
.hero{background:var(--sky);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:16px}
.hero .iso{width:100%;max-width:560px;height:auto;max-height:44vh;overflow:visible}
.drop{animation:drop 7s ease-in-out infinite both}
.float{animation:bob 2.4s ease-in-out infinite alternate}
@keyframes drop{0%{transform:translateY(-170px);opacity:0}5%{opacity:1}13%{transform:translateY(0)}17%{transform:translateY(-14px)}21%{transform:translateY(0)}84%{transform:translateY(0);opacity:1}93%,100%{transform:translateY(0);opacity:0}}
@keyframes bob{from{transform:translateY(0)}to{transform:translateY(-10px)}}
.hero h2{font-size:clamp(28px,3.8vw,46px)}
.hero .start{display:contents}
.hero[data-step=idea] .start,.hero[data-step=start] .idea{display:none}
.hero .idea{width:100%;display:grid;gap:12px;text-align:left}
textarea#idea{width:100%;min-height:120px;border:0;border-radius:18px;padding:14px 16px;font-size:20px;background:#fff;resize:vertical;box-shadow:inset 0 0 0 2px #cfe9fb}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{border:0;background:rgba(255,255,255,.7);box-shadow:0 2px 8px rgba(8,20,120,.12);border-radius:999px;padding:10px 16px;min-height:48px;font-size:15px;font-weight:700;cursor:pointer}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.status{font-weight:700;color:var(--mut)}
.forging{display:none;align-items:center;gap:14px}
.forging.on{display:flex}
.hammer{width:46px;height:46px;flex:none;animation:bang .6s ease-in-out infinite alternate;transform-origin:80% 80%}
@keyframes bang{from{transform:rotate(-25deg)}to{transform:rotate(10deg)}}
.link{background:none;border:0;color:var(--ink);font-weight:800;text-decoration:underline;cursor:pointer;min-height:48px;padding:0 6px}
.sample h2{margin-bottom:14px}
.sample .in{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px;align-items:center}
.thumb{width:100%;aspect-ratio:240/170;border-radius:18px;display:block}
.sample h3{margin:0 0 12px;font-size:clamp(20px,2.2vw,26px);line-height:1.1}
.friends-card .in{display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px;align-items:center}
.friends{width:clamp(84px,11vw,120px);height:auto}
.friends-card p{margin:4px 0 0;color:var(--mut);font-weight:700;font-size:clamp(16px,1.8vw,20px)}
.friends-card .row{margin-top:18px;gap:10px}
.shelfcard{margin-top:22px}
.shelfcard h2{margin-bottom:12px}
.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
.cart{border:0;border-radius:18px;padding:0;overflow:hidden;text-align:left;cursor:pointer;background:#eef0fb;display:flex;flex-direction:column;min-height:150px;position:relative;transition:transform .35s var(--spring),box-shadow .3s ease}
.cart .sky{height:84px;position:relative}
.cart .sky i{position:absolute;bottom:0;height:22px;border-radius:4px 4px 0 0}
.cart b{display:block;padding:8px 10px 0;font-weight:800;font-size:17px;line-height:1.15}
.cart small{display:block;padding:2px 10px 10px;color:var(--mut);font-weight:700}
.cart .x{position:absolute;top:2px;right:2px;width:48px;height:48px;border:0;background:radial-gradient(circle,rgba(0,0,0,.38) 0 17px,transparent 18px);color:#fff;font-size:18px;cursor:pointer}
.empty{color:var(--mut);font-weight:700;margin:0}
.code{width:100%;font:800 32px Nunito,sans-serif;letter-spacing:.25em;text-transform:uppercase;text-align:center;border:0;border-radius:16px;padding:8px;background:#f1f3fd;box-shadow:inset 0 0 0 2px var(--line)}
.hint{color:var(--mut);font-size:15px;margin:8px 0 0}
.picklist{display:grid;gap:8px;max-height:50vh;overflow:auto;margin:10px 0}
.picklist button{display:flex;align-items:center;gap:10px;border:0;background:#f4f5fd;border-radius:16px;padding:10px 12px;min-height:52px;font-weight:700;text-align:left;cursor:pointer}
.picklist i{width:26px;height:26px;border-radius:8px;flex:none}
@media(max-width:760px){
  .grid{grid-template-columns:minmax(0,1fr);gap:14px}.side{display:contents}
  .friends-card{order:1}.sample{order:2}
  header{padding:4px 0 10px;flex-direction:column;align-items:center;gap:4px}
  .logo{font-size:clamp(36px,11vw,52px);padding:.25em .1em}
  .tools{position:static;transform:none}
  .hero{padding:14px 16px 20px;gap:8px}
  .hero .iso{max-height:23vh}
  .hero h2{font-size:clamp(24px,7vw,32px)}
  .pill{min-height:56px;font-size:20px;padding:10px 26px}
  .sample h2{display:none}
  .sample .in{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:14px}
  .sample .in>div:last-child::before{content:"Try a sample";display:block;font:22px/1.05 "Lilita One",sans-serif;margin-bottom:4px}
  .sample h3{font-size:16px;margin-bottom:10px}
  .pill.blue{font-size:16px;padding:8px 14px;min-height:48px}
  .friends-card{padding:16px}
  .friends-card .in{gap:12px}.friends{width:72px}
  .friends-card .row{margin-top:12px;gap:8px}
  .ghost{font-size:16px;min-height:48px;padding:6px 8px}
}
@media(prefers-reduced-motion:reduce){.drop,.float,.hammer,.gp{animation:none!important}.card,.btn,.pill,.ghost,.cart{transition:none}}
'''

HOME = f'''<div id="home" class="wrap">
  <header>
    {LOGO}
    <div class="tools">
      <button class="who" id="whoBtn" type="button"><span class="dot" id="whoDot"></span><span id="whoName">Who's playing?</span></button>
      {MUTE.replace('class="icon-btn mute"', 'class="icon-btn mute" id="muteBtn"')}
    </div>
  </header>

  <div class="grid">
    <section class="card hero" id="hero" data-step="start" aria-labelledby="forgeH">
      <div class="start">
        {HERO}
        <h2 id="forgeH">Make your own game</h2>
        <button class="pill" id="createBtn" type="button"><span class="plus">+</span>Create a game</button>
      </div>
      <div class="idea">
        <div class="row" style="justify-content:space-between"><h2 style="font-size:clamp(24px,3.2vw,38px)">What game should we make?</h2><button class="link" id="heroBack" type="button">Back</button></div>
        <textarea id="idea" maxlength="600" placeholder="Example: A lava obstacle course in a volcano with jumping robots and a giant robot boss that shoots paintballs. I want to collect gold coins."></textarea>
        <div class="chips" id="chips"></div>
        <div class="row" id="buildRow">
          <button class="pill" id="buildBtn" type="button">Make my game!</button>
          <span class="status" id="buildStatus"></span>
        </div>
        <div class="forging" id="forging">
          <svg class="hammer" viewBox="0 0 48 48" aria-hidden="true"><rect x="20" y="16" width="6" height="30" rx="3" fill="#b06a2b"/><rect x="6" y="6" width="30" height="14" rx="4" fill="#5b6390"/><rect x="6" y="6" width="30" height="5" rx="3" fill="#8f98c8"/></svg>
          <div><b id="forgeMsg">Forging your world…</b><div class="status">This takes about half a minute.</div></div>
          <button class="btn red" id="stopBtn" type="button">Stop</button>
        </div>
      </div>
    </section>

    <div class="side">
      <section class="card sample" aria-labelledby="sampleH">
        <h2 id="sampleH">Try a sample</h2>
        <div class="in">
          {THUMB}
          <div><h3>Lava Leap</h3><button class="pill blue" id="demoBtn" type="button">Play sample</button></div>
        </div>
      </section>
      <section class="card friends-card" aria-labelledby="friendsH">
        <div class="in">
          {FRIENDS}
          <div><h2 id="friendsH">Play with friends</h2><p>Up to 4 players</p></div>
        </div>
        <div class="row">
          <button class="ghost" id="startRoomBtn" type="button">Start a room</button>
          <button class="ghost" id="joinRoomBtn" type="button">Join a room</button>
        </div>
      </section>
    </div>
  </div>

  <section class="card shelfcard" aria-labelledby="shelfH">
    <h2 id="shelfH">Our games</h2>
    <div class="shelf" id="shelf"></div>
    <p class="empty" id="shelfEmpty">No games yet. Make one above!</p>
  </section>
</div>

<dialog id="joinDlg">
  <h2 style="margin:0 0 10px;font-size:28px">Join a room</h2>
  <input class="code" id="joinCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" aria-label="Room code">
  <p class="hint" id="joinStatus">Ask whoever is hosting for their 4-letter code.</p>
  <div class="row" style="margin-top:12px"><button class="btn" id="joinBtn" type="button">Join game</button><button class="btn alt" id="joinClose" type="button">Cancel</button></div>
</dialog>

<dialog id="pickDlg">
  <h2 style="margin:0;font-size:28px">Start a room</h2>
  <p class="hint">Which game should everyone play?</p>
  <div class="picklist" id="picklist"></div>
  <button class="btn alt" id="pickClose" type="button">Cancel</button>
</dialog>

'''

h = open('/home/claude/forge/index.html').read()
a = h.index('<style>\n'); b = h.index('/* play screen */')
h = h[:a] + CSS + h[b:]
a = h.index('<div id="home"'); b = h.index('<div id="play"')
h = h[:a] + HOME + h[b:]
open('/home/claude/forge/index.html', 'w').write(h)
open('/home/claude/forge/mute_snippet.html', 'w').write(MUTE)
print('ok')
