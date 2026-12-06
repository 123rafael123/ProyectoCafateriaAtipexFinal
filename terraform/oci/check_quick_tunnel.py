"""Find the current Cloudflare Quick Tunnel in an OCI instance's serial log."""

import os
import re
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen

import oci


TUNNEL_URL = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com\b")


def capture_console(compute, instance_id):
    details = oci.core.models.CaptureConsoleHistoryDetails(
        instance_id=instance_id, display_name="atipax-tunnel-check"
    )
    capture = compute.capture_console_history(details).data
    try:
        ready = oci.wait_until(
            compute,
            compute.get_console_history(capture.id),
            evaluate_response=lambda response: response.data.lifecycle_state
            in ("SUCCEEDED", "FAILED"),
            max_wait_seconds=45,
            max_interval_seconds=5,
        )
        if ready.data.lifecycle_state != "SUCCEEDED":
            return ""
        response = compute.get_console_history_content(capture.id)
        payload = response.data
        content = payload if isinstance(payload, bytes) else payload.content
        return content.decode("utf-8", errors="replace")
    finally:
        compute.delete_console_history(capture.id)


def ready_url(console):
    urls = dict.fromkeys(reversed(TUNNEL_URL.findall(console)))
    for url in urls:
        try:
            with urlopen(f"{url}/healthz", timeout=10) as response:
                if response.read(16).strip() == b"ok":
                    return url
        except (URLError, TimeoutError):
            continue
    return None


def main():
    config = {
        "tenancy": os.environ["OCI_tenancy_ocid"],
        "user": os.environ["OCI_user_ocid"],
        "fingerprint": os.environ["OCI_fingerprint"],
        "key_file": os.environ["OCI_private_key_path"],
        "region": os.environ["OCI_region"],
    }
    compute = oci.core.ComputeClient(config)
    for _ in range(8):
        url = ready_url(capture_console(compute, sys.argv[1]))
        if url:
            print(url)
            return 0
        time.sleep(10)
    print("La VM está activa, pero el túnel de Cloudflare no respondió.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (oci.exceptions.ServiceError, oci.exceptions.MaximumWaitTimeExceeded) as error:
        print(f"No se pudo consultar la consola OCI ({getattr(error, 'code', type(error).__name__)}).", file=sys.stderr)
        sys.exit(1)
