"""Read-only checks for the two public site origins. No POSTs or personal records."""
import re
from pathlib import Path
from urllib.request import Request, urlopen

config = (Path(__file__).resolve().parents[1] / 'order-config.js').read_text()
base = re.search(r"supabaseUrl:\s*'([^']+)'", config)[1]
assert base == 'https://jvnlcbxdlsvhstoivtta.supabase.co'
for origin in ('https://www.cakesbysharn.co.uk', 'https://cakesbysharn.co.uk'):
    for endpoint in ('submit-enquiry', 'manage-enquiries'):
        request = Request(base + '/functions/v1/' + endpoint, method='OPTIONS', headers={
            'Origin': origin, 'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'apikey,authorization,content-type',
        })
        with urlopen(request, timeout=25) as response:
            assert response.status in (200, 204), (endpoint, origin, response.status)
            assert response.headers.get('Access-Control-Allow-Origin') == origin
            assert 'POST' in response.headers.get('Access-Control-Allow-Methods', '')
            allowed = response.headers.get('Access-Control-Allow-Headers', '').lower()
            assert all(name in allowed for name in ('apikey','authorization','content-type'))
        print('PASS', endpoint, 'preflight for', origin)
