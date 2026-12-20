"""Check the shipped CSP and real, pinned SDK. Never sign in or contact a live database."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1] / 'dist'
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as driver:
        browser = driver.chromium.launch(**(
            {'channel':'chrome'} if os.environ.get('CAKES_USE_SYSTEM_CHROME') == '1' else {}))
        try:
            page = browser.new_page()
            page.route('**/*.supabase.co/**', lambda route: route.abort())
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(f'http://127.0.0.1:{server.server_port}/admin.html', wait_until='domcontentloaded')
            expect(page.locator('#login-form button[type=submit]')).to_be_enabled(timeout=30000)
            expect(page.locator('#admin-dashboard')).to_be_hidden()
            assert not errors, errors
            print('PASS login SDK loaded and dashboard remains private')
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
