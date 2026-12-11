"""Small HTTP client for Sarvam Managed Agents, used by the eval scripts (simulated customer, extractor runs).

Mirrors apps/chatbot/src/lib/agent/sarvam/api.ts. The service token comes from SARVAM_API_KEY and is never printed
or written. Without it (a sandbox whose network proxy injects the header) requests go out without one.
"""
from __future__ import annotations

import hashlib
import json
import os
import uuid
from collections.abc import Iterator
from typing import Any

import requests

BASE = os.environ.get("SARVAM_API_BASE_URL", "https://chat.sarvamclaw.sarvam.ai")
_S = requests.Session()


class SarvamError(RuntimeError):
    pass


def _headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    h = {"Content-Type": "application/json", "X-Panja-Origin": "managed_agents", **(extra or {})}
    key = os.environ.get("SARVAM_API_KEY")
    if key:
        h["Authorization"] = f"Bearer {key}"
    return h


def _call(path: str, body: dict[str, Any], stream: bool = False, timeout: int = 300) -> requests.Response:
    r = _S.post(BASE + path, data=json.dumps(body), headers=_headers(), stream=stream, timeout=timeout)
    if r.status_code >= 400:
        raise SarvamError(f"sarvam {r.status_code}: {r.text[:300]}")
    return r


def create_conversation(agent_id: str, title: str, end_user_id: str | None = None) -> str:
    body: dict[str, Any] = {"agentId": agent_id, "title": title}
    if end_user_id:
        body["endUserId"] = end_user_id
    return _call("/v1/conversations", body).json()["id"]


def _sse(r: requests.Response) -> Iterator[dict[str, Any]]:
    data: list[str] = []
    for raw in r.iter_lines(decode_unicode=False):
        line = raw.decode("utf-8", "replace").rstrip("\r")
        if line == "":
            if data:
                payload = "\n".join(data)
                data = []
                if payload == "[DONE]":
                    return
                try:
                    yield json.loads(payload)
                except json.JSONDecodeError:
                    pass
        elif line.startswith("data:"):
            data.append(line[5:].lstrip(" "))


def run_once(agent_id: str, conv: str, parts: list[dict[str, Any]]) -> dict[str, Any]:
    """One turn: send parts, read the stream to the end. Returns text, structured output and usage."""
    r = _call("/v1/responses", {"id": conv, "agentId": agent_id, "stream": True,
                                "message": {"id": str(uuid.uuid4()), "role": "user", "parts": parts}}, stream=True)
    text, output, usage = "", None, None
    for ev in _sse(r):
        t = ev.get("type")
        if t == "text-delta":
            text += str(ev.get("delta", ""))
        elif t == "data-output":
            d = ev.get("data") or {}
            output = d.get("output", d) if isinstance(d, dict) else d
        elif t == "error":
            raise SarvamError(str(ev.get("errorText", "turn error")))
        md = ev.get("messageMetadata")
        if isinstance(md, dict) and md.get("usage"):
            usage = md["usage"]
    return {"text": text, "output": output, "usage": usage}


def file_part(conv: str, data: bytes, filename: str, mime: str) -> dict[str, Any]:
    """Upload a file as a conversation artifact (mint URL, PUT bytes, commit) and return the message part."""
    mint = _call("/v1/artifacts/upload-url", {"conversationId": conv, "filename": filename, "mimeType": mime,
                                               "sizeBytes": len(data)}).json()
    put = _S.put(mint["uploadUrl"], data=data, headers={"Content-Type": mime}, timeout=120)
    if put.status_code >= 400:
        raise SarvamError(f"artifact upload failed {put.status_code}")
    committed = _call("/v1/artifacts/commit", {
        "conversationId": conv, "artifactId": mint.get("artifactId") or mint.get("uploadToken"),
        "storagePath": mint["storagePath"], "filename": filename, "mimeType": mime, "sizeBytes": len(data),
        "sha256Hex": hashlib.sha256(data).hexdigest()}).json()
    aid = committed.get("artifactId") or committed.get("id") or mint.get("artifactId")
    return {"type": "file", "mediaType": mime, "filename": filename,
            "providerMetadata": {"custom": {"artifactId": aid, "filename": filename}}}
