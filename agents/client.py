"""One configured Sarvam Agents API client for the scripts in this folder.

The token is read from SARVAM_API_KEY and never printed or written anywhere. When the key is not in the
environment (for example, a sandbox whose network proxy injects the Authorization header), requests go out
without one and the proxy adds it.
"""
from __future__ import annotations

import os

import sarvam_agents as sa

BASE_URL = os.environ.get("SARVAM_AGENTS_BASE_URL", "https://chat.sarvamclaw.sarvam.ai")


def api_client() -> sa.ApiClient:
    token = os.environ.get("SARVAM_API_KEY") or os.environ.get("SARVAM_AGENTS_TOKEN") or None
    config = sa.Configuration(host=BASE_URL, access_token=token)
    ca = os.environ.get("REQUESTS_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE")
    if ca:
        config.ssl_ca_cert = ca
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    if proxy:  # urllib3 ignores proxy env vars, so pass it explicitly
        config.proxy = proxy
    return sa.ApiClient(config, header_name="X-Panja-Origin", header_value="managed_agents")
