"""Verify the public HTTPS redirect from the bare domain without following it."""
from http.client import HTTPSConnection
from urllib.parse import urlsplit


def check():
    conn = HTTPSConnection('cakesbysharn.co.uk', timeout=15)
    try:
        conn.request('GET', '/', headers={'User-Agent': 'CakesBySharn-Production-Readiness/1.0'})
        response = conn.getresponse()
        target = urlsplit(response.getheader('Location', ''))
        if response.status != 301:
            raise SystemExit(f'Expected a permanent redirect from the bare domain, received HTTP {response.status}')
        if (target.scheme != 'https' or target.netloc != 'www.cakesbysharn.co.uk'
                or target.path not in ('', '/') or target.query or target.fragment):
            raise SystemExit('The forwarding destination is not the expected secure www homepage')
        print('PASS HTTPS cakesbysharn.co.uk returns 301 to https://www.cakesbysharn.co.uk/')
    finally:
        conn.close()


if __name__ == '__main__':
    check()
