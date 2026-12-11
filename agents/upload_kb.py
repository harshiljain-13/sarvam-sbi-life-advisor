"""Create the `sbi-life-products` knowledge base and upload the agent KB documents into it.

    python -m agents.upload_kb            # create if missing, upload new/changed files, wait until ready
    python -m agents.upload_kb --dry-run  # list what would be uploaded

Source of truth: knowledge-base/manifest.json. Only documents with include_in_agent_kb=true go in (71 of 73).
Each file is the processed markdown (knowledge-base/processed/docs/<id>.md, front matter included) and carries
typed metadata (product_id, category, doc_type, language) that search can filter on. Uploads are idempotent:
the server recognises a file it already has by its sha256 and skips it.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path

import sarvam_agents as sa
from sarvam_agents.compose.catalog import _PlainHttp  # the SDK's own presigned-URL PUT helper

from .client import api_client
from .definitions import KB_NAME

ROOT = Path(__file__).resolve().parent.parent
KB = ROOT / "knowledge-base"

FIELDS = [
    {"name": "product_id", "type": "string", "description": "SBI Life product slug, e.g. smart-shield-plus"},
    {"name": "category", "type": "string", "description": "term, ulip, savings, child, pension, rider, service, "
                                                          "regulatory or application"},
    {"name": "doc_type", "type": "string", "description": "brochure, policy_document, cis, sales_guide, handbook..."},
    {"name": "language", "type": "string", "description": "en or hi"},
]


def documents() -> list[dict]:
    manifest = json.loads((KB / "manifest.json").read_text(encoding="utf-8"))
    out = []
    for d in manifest["documents"]:
        if not d.get("include_in_agent_kb"):
            continue
        path = KB / "processed" / "docs" / f"{d['id']}.md"
        if not path.exists():
            raise SystemExit(f"missing processed doc for {d['id']}: {path}")
        out.append({**d, "path": path})
    return out


def find_or_create(api: sa.CollectionsApi) -> str:
    page = api.list_collections()
    rows = getattr(page, "items", None) or getattr(page, "data", None) or []
    for row in rows:
        if getattr(row, "name", None) == KB_NAME:
            return row.id
    row = api.create_collection(sa.CollectionCreate(
        name=KB_NAME,
        description="SBI Life product brochures, policy documents, CIS, sales guides and the policyholder handbook "
                    "(public documents, retrieved 2026-12-11) for the Disha advisor demo.",
        fieldDefinitions=FIELDS,
    ))
    print(f"created knowledge base {KB_NAME}: {row.id}")
    return row.id


def main(argv: list[str]) -> None:
    docs = documents()
    print(f"{len(docs)} documents, {sum(d['path'].stat().st_size for d in docs) / 1e6:.1f} MB")
    if "--dry-run" in argv:
        for d in docs:
            print(" ", d["id"], d["category"], d["doc_type"], d.get("language"))
        return
    client = api_client()
    api = sa.CollectionsApi(client)
    kb_id = find_or_create(api)
    pending = []
    for d in docs:
        raw = d["path"].read_bytes()
        fields = {"product_id": d.get("product_id") or "general", "category": d.get("category") or "other",
                  "doc_type": d.get("doc_type") or "other", "language": d.get("language") or "en"}
        init = api.init_file_upload(kb_id, sa.FileInitBody(
            filename=d["path"].name, size_bytes=len(raw), content_hash="sha256:" + hashlib.sha256(raw).hexdigest(),
            mime_type="text/markdown", fields=fields))
        if init.duplicate:
            print(f"  = {d['id']} (already there, {init.status})")
            continue
        upload = init.upload or {}
        resp = _PlainHttp(client).external_request(str(upload.get("method") or "PUT"), upload["url"],
                                                   headers=dict(upload.get("headers") or {}), body=raw)
        if not 200 <= resp.status < 300:
            raise SystemExit(f"upload of {d['id']} returned HTTP {resp.status}")
        api.complete_file_upload(kb_id, init.file_id, sa.FileCompleteBody(upload_token=init.upload_token))
        pending.append((d["id"], init.file_id))
        print(f"  + {d['id']}")
    deadline = time.monotonic() + 900
    while pending and time.monotonic() < deadline:
        time.sleep(5)
        still = []
        for doc_id, file_id in pending:
            row = api.get_file(kb_id, file_id)
            if row.status == "failed":
                print(f"  ! {doc_id} failed: {getattr(getattr(row, 'error', None), 'message', '')}")
            elif row.status != "ready":
                still.append((doc_id, file_id))
        pending = still
        print(f"  ... {len(pending)} still processing")
    print(f"SARVAM_KB_ID={kb_id}   # {KB_NAME}")


if __name__ == "__main__":
    main(sys.argv[1:])
