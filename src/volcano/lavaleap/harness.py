import os, threading, functools, http.server, socketserver, contextlib
from playwright.sync_api import sync_playwright
THREE=os.environ.get('THREE_DIR', '/home/claude/scratch/node_modules/three')   # three@0.128.0 from npm (stands in for the CDN)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def make_route(block=None):
    def route(r):
        u=r.request.url
        if block and block in u: return r.fulfill(status=404,body='not found')
        if 'three' in u and 'three.min.js' in u: return r.fulfill(path=f'{THREE}/build/three.min.js',content_type='text/javascript')
        if '/examples/js/' in u and 'three' in u:
            f=f'{THREE}/examples/js/'+u.split('/examples/js/')[1].split('?')[0]
            return r.fulfill(path=f,content_type='text/javascript') if os.path.exists(f) else r.fulfill(status=404,body='')
        if u.startswith('http://127.0.0.1'): return r.continue_()
        return r.abort()
    return route
@contextlib.contextmanager
def page(repo, block=None, size=(1180,820), query=''):
    srv=socketserver.TCPServer(('127.0.0.1',0),functools.partial(Q,directory=repo));port=srv.server_address[1]
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        br=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ctx=br.new_context(viewport={'width':size[0],'height':size[1]});ctx.route('**/*',make_route(block));ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
        pg=ctx.new_page();pg.errs=[]
        pg.on('console',lambda m: pg.errs.append(f'{m.type}: {m.text[:300]}') if m.type=='error' else None);pg.on('pageerror',lambda e: pg.errs.append('PAGE '+str(e)[:300]))
        pg.goto(f'http://127.0.0.1:{port}/index.html{query}',wait_until='load');pg.wait_for_timeout(1500)
        pg.D=lambda *a: pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
        def wait_vol(t=60000):
            k=0
            while k<t:
                v=pg.D('volcano')
                if v['st']!='loading': return v
                pg.wait_for_timeout(500);k+=500
            return pg.D('volcano')
        pg.wait_vol=wait_vol
        try: yield pg
        finally: br.close();srv.shutdown()
