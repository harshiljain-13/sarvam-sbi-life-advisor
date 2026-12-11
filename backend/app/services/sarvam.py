"""Server-side calls to Sarvam Managed Agents (staff-only uw-assistant). The service token comes from
SARVAM_API_KEY and never leaves this process; without it (a dev proxy that injects the header) requests go out
without Authorization."""

import json
import uuid
from typing import Any

import httpx

from ..config import get_settings


class SarvamUnavailable(RuntimeError):
    pass


def _headers() -> dict[str, str]:
    s = get_settings()
    h = {"Content-Type": "application/json", "X-Panja-Origin": "managed_agents"}
    if s.sarvam_api_key:
        h["Authorization"] = f"Bearer {s.sarvam_api_key}"
    return h


def run_structured(agent_id: str, text: str, timeout: float = 90.0) -> dict[str, Any]:
    """Send one message to a structured-output agent and return its `output` object."""
    base = get_settings().sarvam_api_base_url.rstrip("/")
    try:
        with httpx.Client(timeout=timeout, headers=_headers()) as http:
            r = http.post(f"{base}/v1/conversations", json={"agentId": agent_id, "title": "uw-assist"})
            r.raise_for_status()
            conv = r.json()["id"]
            body = {"id": conv, "agentId": agent_id, "stream": True,
                    "message": {"id": str(uuid.uuid4()), "role": "user", "parts": [{"type": "text", "text": text}]}}
            output: Any = None
            with http.stream("POST", f"{base}/v1/responses", json=body) as resp:
                resp.raise_for_status()
                for line in resp.iter_lines():
                    if not line.startswith("data:"):
                        continue
                    payload = line[5:].strip()
                    if not payload or payload == "[DONE]":
                        continue
                    try:
                        ev = json.loads(payload)
                    except json.JSONDecodeError:
                        continue
                    if ev.get("type") == "data-output":
                        data = ev.get("data") or {}
                        output = data.get("output", data)
                    elif ev.get("type") == "error":
                        raise SarvamUnavailable(str(ev.get("errorText") or "turn failed"))
    except httpx.HTTPError as e:
        raise SarvamUnavailable(str(e)) from e
    if not isinstance(output, dict):
        raise SarvamUnavailable("no structured output")
    return output
