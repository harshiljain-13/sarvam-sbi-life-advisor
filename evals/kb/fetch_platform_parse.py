"""Snapshot Sarvam's own parsed copy of every knowledge-base file (read-only API calls, no credit).

    SARVAM_API_KEY=... python -m evals.kb.fetch_platform_parse      # writes evals/kb/platform_parse/

Why: a citation Disha returns carries a page number in the PLATFORM's pagination of its parsed copy, not the
`<!-- page N -->` markers in knowledge-base/processed/docs. Across 4,624 citations in all runs, none cites a page
beyond the platform's page count for its file, while 132 cite pages beyond ours. The parse also drops text (about
12% overall), so a fact on our page may simply not be in what Disha can search. evals/metrics/grounding.py grades
citations against this snapshot (`platform_pages`).

The platform does not return page boundaries, only a page count, so page N is taken as the N-th equal slice of the
parsed text. That predicted the cited page exactly on the cases checked by hand (J55-01 policy document p20, CIS p3).
"""
from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

import sarvam_agents as sa

from agents.client import api_client

COLLECTION = "01M9K3SHGEFRPE8WYEMKGEXAWD"   # sbi-life-products
OUT = Path(__file__).resolve().parent / "platform_parse"


def main() -> None:
    api = sa.CollectionsApi(api_client())
    page = api.list_files(COLLECTION, limit=200)
    files = getattr(page, "items", None) or getattr(page, "data", None) or []
    OUT.mkdir(exist_ok=True)
    pages = {}
    for f in files:
        doc = f.filename.removesuffix(".md")
        url = api.get_parsed_markdown(COLLECTION, f.id).url
        with urllib.request.urlopen(url, timeout=60) as r:   # presigned https URL from the API
            (OUT / f"{doc}.md").write_bytes(r.read())
        pages[doc] = {"pageCount": f.page_count}
    (OUT / "_pages.json").write_text(json.dumps(dict(sorted(pages.items())), indent=1), encoding="utf-8")
    print(f"{len(pages)} parsed files written to {OUT}", file=sys.stderr)


if __name__ == "__main__":
    main()
