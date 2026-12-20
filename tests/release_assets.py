"""Verify the live release. Distinguish HTTP errors from content differences."""
from hashlib import sha256
from http.client import HTTPException
import os
from pathlib import Path
import time
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = 'www.cakesbysharn.co.uk'
FILES = ('admin.html', 'admin.js', 'app.js', 'catalog.js', 'index.html', 'styles.css')
# Identify this as the same legitimate availability check as live_pages.py.
HEADERS = {'User-Agent': 'CakesBySharn-Production-Readiness/1.0', 'Cache-Control': 'no-cache'}


def verify_asset(key, expected, release):
    path = '' if key == 'index.html' else key
    request = Request(f'https://{DOMAIN}/{path}?release={release}', headers=HEADERS)
    try:
        with urlopen(request, timeout=10) as response:
            final = urlparse(response.geturl())
            if response.status != 200:
                return f'HTTP {response.status}'
            if final.scheme != 'https' or final.netloc != DOMAIN:
                return 'unexpected destination'
            content = response.read(2_000_000)
            mime = response.headers.get_content_type()
    except HTTPError as error:
        return f'HTTP {error.code}'
    except (OSError, HTTPException) as error:
        return type(getattr(error, 'reason', error)).__name__
    if key.endswith('.html'):
        content, expected = content.strip(), expected.strip()
    if sha256(content).digest() != sha256(expected).digest():
        # No response bodies, cookies, contact details or tokens in CI logs.
        note = ', email transformation present' if b'data-cfemail' in content else ''
        return f'content differs ({mime}, received {len(content)}, expected {len(expected)} bytes{note})'
    return None


def main():
    # A pull request has not been published. Compare to the checked-out base revision.
    on_pr = os.environ.get('GITHUB_EVENT_NAME') == 'pull_request'
    folder = ROOT / 'published-base' if on_pr else ROOT
    revision = os.environ['PUBLISHED_SHA'][:12]
    attempts = 2 if on_pr else 15
    pending = {key: (folder / key).read_bytes() for key in FILES}
    previous = {}
    for attempt in range(attempts):
        for key in list(pending):
            issue = verify_asset(key, pending[key], f'{revision}-{attempt}')
            if issue is None:
                del pending[key]
                print('PASS live release matches', key, flush=True)
            elif previous.get(key) != issue:
                print('Checking', key, issue, flush=True)
                previous[key] = issue
        if not pending:
            return
        if attempt < attempts - 1:
            time.sleep(12)
    raise SystemExit('Live release check failed. ' + ', '.join(f'{k} ({previous[k]})' for k in pending))


if __name__ == '__main__':
    main()
