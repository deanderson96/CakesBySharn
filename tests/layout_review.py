"""Temporary visual check on the local fixture only, never on a live or signed-in site."""
from base64 import b64encode
from urllib.parse import urlparse

def review(page, label, width):
    if width not in (390, 1280):
        return
    assert urlparse(page.url).hostname == "127.0.0.1"
    preview = page.screenshot(type="jpeg", quality=58, animations="disabled")
    data = b64encode(preview).decode("ascii")
    for n in range(0, len(data), 4000):
        print(f"visualcheck-{label}-{width} {data[n:n+4000]}", flush=True)
