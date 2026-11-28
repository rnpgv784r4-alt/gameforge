# Copies forge/engine.js into forge/index.html (between <script id="engine"> and </script>).
# Run this after editing engine.js, before player/build.py.
import os,re
HERE=os.path.dirname(os.path.abspath(__file__))
e=open(os.path.join(HERE,'engine.js')).read()
assert '</script' not in e
p=os.path.join(HERE,'index.html');f=open(p).read()
m=re.search(r'(<script id="engine">)(.*?)(</script>)',f,re.S);old=m.group(2)
f=f[:m.start(2)]+('\n' if old.startswith('\n') else '')+e.strip('\n')+('\n' if old.endswith('\n') else '')+f[m.end(2):]
open(p,'w').write(f);print('engine synced into forge/index.html')
