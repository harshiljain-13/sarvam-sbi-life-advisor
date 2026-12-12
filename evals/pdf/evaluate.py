"""Render every test application with the backend's PDF code, read the PDF back as text, and check it.

    python -m evals.pdf.evaluate          # writes evals/reports/pdf/<stamp>.md and .jsonl

Checks (severity): identity fields and the contract (name, DOB, PAN, nominee, product, cover, premium, term) are on
the PDF exactly (critical); every other answer the customer gave is there (major); the confirmed draft version is
printed (major); the mobile number is masked and no internal key or rule id shows (critical / major); amounts use
Indian digit grouping (minor). Reading uses pypdf, so this checks what a person or a system copying the PDF gets.
"""

from __future__ import annotations

import io
import json
import re
import sys
from collections import Counter
from datetime import UTC, date, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from pypdf import PdfReader

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "backend"))
from app.services import pdf as pdf_service

from .cases import ANSWERS, IDENTITY
from .cases import OUT as CASES

OTHER_WORDS = ("Other", "अन्य", "इतर", "மற்றவை")
REPORTS = REPO / "evals" / "reports" / "pdf"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
INTERNAL = re.compile(r"\bUW-[A-Z]{2,4}-\d{2}\b|\b(?:documentPeriod|assessmentYear|annualIncome|fullName|nomineeDob|"
                      r"smart-shield-plus|eshield-insta|smart-platina-plus|ewealth-plus|smart-scholar-plus|"
                      r"smart-annuity-plus|retire-smart-plus|smart-platina-young-achiever)\b")


def indian(n: int) -> str:
    s = str(int(n))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    groups = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return ",".join([head, *groups, tail]) if head else ",".join([*groups, tail])


def _squash(s: str) -> str:
    return re.sub(r"\s+", "", s).lower()


def forms(key: str, value: str) -> list[str]:
    """Every way the PDF may legitimately print a value."""
    v = str(value)
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        d = date.fromisoformat(v)
        return [v, d.strftime("%d/%m/%Y"), d.strftime("%d-%m-%Y"), f"{d.day} {MONTHS[d.month - 1]} {d.year}",
                f"{d.day:02d} {MONTHS[d.month - 1]} {d.year}", d.strftime("%d %B %Y")]
    if key in ("annualIncome", "existingCover") and v.isdigit():
        return [indian(int(v)), f"{int(v):,}", v]
    return [v]


def present(text: str, key: str, value: str) -> bool:
    t = _squash(text)
    return any(_squash(f) in t for f in forms(key, value))


def to_app(a: dict[str, Any]) -> SimpleNamespace:
    docs = [SimpleNamespace(**d) for d in a["documents"]]
    return SimpleNamespace(**{**a, "customer": SimpleNamespace(**a["customer"]), "documents": docs})


def read_pdf(raw: bytes) -> str:
    return "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(raw)).pages)


def check(case: dict[str, Any], text: str) -> list[dict[str, str]]:
    a = case["application"]
    f = a["fields"]
    out: list[dict[str, str]] = []

    def find(check: str, sev: str, detail: str) -> None:
        out.append({"check": check, "severity": sev, "detail": detail})

    for key in IDENTITY:
        if f.get(key) and not present(text, key, f[key]):
            find("identity_missing", "critical", f"{key} {f[key]!r} is not on the PDF")
    for key in ANSWERS:
        if key == "tobacco":
            continue
        if key in ("occupation", "conditions") and f.get(f"{key}Other") and f[key] in OTHER_WORDS:
            continue  # the typed text is printed instead of the word "Other"
        if f.get(key) and not present(text, key, f[key]):
            find("answer_missing", "major", f"{key} {f[key]!r} is not on the PDF")
    # A short yes/no answer could match anywhere, so tobacco is checked next to its label.
    if f.get("tobacco"):
        m = re.search(r"(?:tobacco|smok)[^\n]*?\b(yes|no)\b", text, re.IGNORECASE)
        if not m or m.group(1).lower() != f["tobacco"].lower():
            find("answer_missing", "major", f"tobacco answer {f['tobacco']!r} is not on the PDF next to a tobacco label")
    contract = [("product", a["product_name"]), ("term", f"{a['term']} years")]
    contract += [("sum_assured", v) for v in (indian(a["sum_assured"]), f"{a['sum_assured']:,}")][:1]
    for label, v in contract:
        if not present(text, label, v) and not (label == "sum_assured" and present(text, label, f"{a['sum_assured']:,}")):
            find("contract_missing", "critical", f"{label} {v!r} is not on the PDF")
    if not (present(text, "p", indian(a["premium"])) or present(text, "p", f"{a['premium']:,}")):
        find("contract_missing", "critical", f"premium {a['premium']} is not on the PDF")
    for r in a["riders"]:
        if not present(text, "rider", r):
            find("answer_missing", "major", f"rider {r!r} is not on the PDF")
    for d in a["documents"]:
        for x in d["extracted"]:
            if not present(text, x["key"], x["value"]):
                find("document_value_missing", "major", f"{d['label']} {x['label']} {x['value']!r} is not on the PDF")
    m = re.search(r"version\s+(\d+)", text, re.IGNORECASE)
    if a["confirmed_version"] and (not m or int(m.group(1)) != a["confirmed_version"]):
        find("version", "major", f"PDF shows version {m.group(1) if m else 'none'}; the customer confirmed {a['confirmed_version']}")
    if a["customer"]["mobile"] in re.sub(r"\D", "", text):
        find("mobile_unmasked", "critical", "the full mobile number is on the PDF")
    for hit in sorted(set(INTERNAL.findall(text))):
        find("internal_label", "major", f"internal key {hit!r} on the PDF")
    if "see chat transcript" in text.lower():
        find("value_replaced", "major", "an answer was replaced by '(see chat transcript)'")
    for label, n in (("sum assured", a["sum_assured"]), ("premium", a["premium"])):
        if n >= 100_000 and indian(n) not in text:
            find("number_format", "minor", f"{label} not in Indian grouping ({indian(n)})")
    return out


def run(cases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows = []
    for c in cases:
        try:
            text = read_pdf(pdf_service.render(to_app(c["application"])))
            findings = check(c, text)
        except Exception as e:  # noqa: BLE001 - a render crash is itself a finding
            text, findings = "", [{"check": "render_error", "severity": "critical", "detail": repr(e)[:200]}]
        sev = {x["severity"] for x in findings}
        rows.append({"id": c["id"], "family": c["family"], "description": c["description"],
                     "passed": not sev & {"critical", "major"}, "findings": findings, "chars": len(text)})
    return rows


def load_cases(path: Path = CASES) -> list[dict[str, Any]]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def report(rows: list[dict[str, Any]]) -> str:
    n = len(rows)
    sev = Counter(f["severity"] for r in rows for f in r["findings"])
    by = Counter((f["check"], f["severity"]) for r in rows for f in r["findings"])
    fam = Counter(r["family"] for r in rows)
    fam_ok = Counter(r["family"] for r in rows if r["passed"])
    lines = ["# Proposal-form PDF evaluation", "",
             f"Cases: {n}. Generated {datetime.now(UTC):%Y-%m-%d %H:%M} UTC. Renderer: backend/app/services/pdf.py.", "",
             (f"**Passed {sum(r['passed'] for r in rows)}/{n}** (no critical or major finding). "
             f"Critical {sev['critical']}, major {sev['major']}, minor {sev['minor']}."), "",
             "| Family | Passed |", "|---|---|", *[f"| {k} | {fam_ok[k]}/{v} |" for k, v in fam.items()], "",
             "| Check | Severity | Findings |", "|---|---|---|",
             *[f"| {c} | {s} | {k} |" for (c, s), k in sorted(by.items(), key=lambda x: (x[0][1], -x[1]))], "",
             "## Failures", ""]
    for r in rows:
        bad = [f for f in r["findings"] if f["severity"] in ("critical", "major")]
        if bad:
            lines.append(f"- **{r['id']}** {r['description']}: " + "; ".join(f"{f['severity']}: {f['detail']}" for f in bad))
    return "\n".join(lines) + "\n"


def main() -> None:
    rows = run(load_cases())
    REPORTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    (REPORTS / f"{stamp}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    md = report(rows)
    (REPORTS / f"{stamp}.md").write_text(md, encoding="utf-8")
    print(md[:2500])


if __name__ == "__main__":
    main()
