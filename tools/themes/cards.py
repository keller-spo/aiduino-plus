"""AI.duino Plus - Pictures for the cards in the Themes tab (Apache License 2.0)
   python3 tools/themes/cards.py      needs playwright with Chromium and Pillow. Run it after build.mjs."""
import io, os, functools, threading, http.server
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

home = Path(__file__).resolve().parents[2] / 'installer/look'
out = home / 'themes/cards'; out.mkdir(exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(home)))
threading.Thread(target=server.serve_forever, daemon=True).start()
ids = ['original'] + sorted(path.parent.name for path in (home / 'themes').glob('*/theme.js'))
with sync_playwright() as play:
    browser = play.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'])
    for name in ids:
        page = browser.new_page(viewport={'width': 960, 'height': 600})
        page.goto(f'http://127.0.0.1:{server.server_port}/themes/preview.html#{name}'); page.wait_for_selector('html.ready', timeout=60000, state='attached'); page.wait_for_timeout(2200)
        Image.open(io.BytesIO(page.screenshot())).convert('RGB').resize((640, 400), Image.LANCZOS).save(out / f'{name}.webp', quality=82, method=6); page.close()
    browser.close()
print(len(ids), 'cards,', sum(f.stat().st_size for f in out.iterdir()) // 1000, 'KB')
