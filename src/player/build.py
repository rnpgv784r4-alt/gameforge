import re, os
HERE=os.path.dirname(os.path.abspath(__file__))
FORGE=os.path.join(HERE,'..','forge')
SITE=os.path.join(HERE,'site')
os.makedirs(SITE,exist_ok=True)
f=open(os.path.join(FORGE,'index.html')).read()
js=re.search(r'<script id="engine">(.*?)</script>',f,re.S).group(1)
ecss=re.search(r'<style id="engine-css">(.*?)</style>',f,re.S).group(1)
home_css=f[f.index('<style>\n'):f.index('/* play screen */')]
logo=re.search(r'<div class="logo".*?</div>',f,re.S).group(0)
hero=re.search(r'<svg class="iso".*?</svg>',f,re.S).group(0)
thumb=re.search(r'<svg class="thumb".*?</svg>',f,re.S).group(0)
friends=re.search(r'<svg class="friends".*?</svg>',f,re.S).group(0)
mute=open(os.path.join(FORGE,'mute_snippet.html')).read()
a=f.index('/* edit panel');ed_css=f[a:f.index('</style>',a)]
ed_html=re.search(r'<aside class="editor".*?</aside>',f,re.S).group(0)
sl=f[f.index('// sliders'):f.index('// change with AI')]
sl=re.sub(r'let saveT=0;','',sl)
sl=re.sub(r'function queueSave\(\)\{.*?\n','',sl,flags=re.S) if 'function queueSave' in sl else sl
assert 'function queueSave' not in sl and 'function buildSliders' in sl
edjs=f[f.index('// ---------- edit panel ----------'):f.index('// ---------- multiplayer ----------')]
assert 'paintMute' in edjs
t=open(os.path.join(HERE,'template.html')).read()
assert '</script' not in js
for k,v in [('/*HOME_CSS*/',home_css+ecss+'\n'),('/*EDITOR_CSS*/',ed_css),('/*EDITOR_HTML*/',ed_html),('/*LOGO*/',logo),('/*HERO*/',hero),('/*THUMB*/',thumb),('/*FRIENDS*/',friends),
            ('/*MUTE1*/',mute.replace('class="icon-btn mute"','class="icon-btn mute" id="muteBtn"')),('/*MUTE2*/',mute.replace('class="icon-btn mute"','class="icon-btn mute" id="muteBtn2"')),
            ('/*SLIDERS_JS*/',sl),('/*EDITOR_JS*/',edjs),('/*ENGINE_JS*/',js)]:
    assert t.count(k)==1,k;t=t.replace(k,v)
open(os.path.join(SITE,'index.html'),'w').write(t)
print('built',len(t))
# the setup page shows the worker code to paste into Cloudflare: always the current ai/worker.js
import html as _h,re as _re
_a=open(os.path.join(HERE,'ai_setup_template.html')).read()
_w=open(os.path.join(HERE,'ai','worker.js')).read()
_a,_n=_re.subn(r'(<textarea id="code"[^>]*>)(.*?)(</textarea>)',lambda m:m.group(1)+_h.escape(_w,quote=False)+m.group(3),_a,count=1,flags=_re.S)
assert _n==1,'worker textarea'
open(os.path.join(SITE,'ai-setup.html'),'w').write(_a)
print('ai-setup built')
