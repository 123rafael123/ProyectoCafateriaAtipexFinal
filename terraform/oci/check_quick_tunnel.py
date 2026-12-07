"""Discover the demo tunnel from the VM and verify Atipax over HTTPS."""

import re
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen


TUNNEL_URL = re.compile(rb"https://[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com")


def main():
    origin = f"http://{sys.argv[1]}/__atipax/tunnel-url"
    deadline = time.monotonic() + 420
    found_url = False
    while time.monotonic() < deadline:
        try:
            with urlopen(origin, timeout=5) as response:
                candidate = response.read(256).strip()
            if TUNNEL_URL.fullmatch(candidate):
                found_url = True
                url = candidate.decode("ascii")
                with urlopen(f"{url}/healthz", timeout=10) as response:
                    if response.read(16).strip() == b"ok":
                        print(url)
                        return 0
        except (URLError, TimeoutError):
            pass
        time.sleep(5)

    detail = "la URL no responde en /healthz" if found_url else "la VM no publicó la URL del túnel"
    print(f"No se pudo verificar el túnel de Cloudflare: {detail}.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
