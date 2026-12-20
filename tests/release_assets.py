"""Check that www serves the release after a push. Public files only."""
import hashlib
import os
import time
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parents[1]
domain = 'www.cakesbysharn.co.uk'
assets = ['app.js', 'admin.js', 'catalog.js', 'styles.css']
expected = {key: hashlib.sha256((root / key).read_bytes()).digest() for key in assets}
pending = set(assets + ['index.html', 'admin.html'])
for attempt in range(15):
    for key in sorted(pending):
        route = '' if key == 'index.html' else key
        request = Request('https://' + domain + '/' + route + '?release=' + os.environ['GITHUB_SHA'][:12]
                          + '-' + str(attempt), headers={'Cache-Control':'no-cache'})
        try:
            with urlopen(request, timeout=10) as response:
                final = urlparse(response.geturl())
                assert response.status == 200 and final.scheme == 'https' and final.netloc == domain
                content = response.read(2_000_000)
                if key.endswith('.html'):
                    assert content.strip() == (root / key).read_bytes().strip()
                else:
                    assert hashlib.sha256(content).digest() == expected[key]
            pending.remove(key)
            print('PASS live release matches', key, flush=True)
        except (OSError, AssertionError):
            continue
    if not pending:
        break
    print('Awaiting publication:', ', '.join(sorted(pending)), flush=True)
    time.sleep(12)
if pending:
    raise SystemExit('Check the website deployment and cache for ' + ', '.join(sorted(pending)))
