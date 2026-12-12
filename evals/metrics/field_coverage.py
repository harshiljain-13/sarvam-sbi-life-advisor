"""Document extractor scored on application-form coverage, not per document.

    python -m evals.metrics.field_coverage evals/reports/extraction/<run>.jsonl

The question is the one the application asks: for every form field a document can fill, did the extractor read it
correctly from the documents customers upload, and can its schema fill every such field at all?

For each case whose document should be read (expected status ok), each application field the document type can
fill is graded:
- correct: the extracted value matches ground truth (scoring.normalise rules)
- wrong: a value that does not match
- missing: null although the document shows the field
- invented: a value although the document does not show the field (ground truth null)
Annual income from a salary slip or bank statement is the monthly figure x 12, as the backend does.

Schema sufficiency: application fields with no extractor source at all (they must come from the chat).
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

from evals.extraction.scoring import normalise

REPO = Path(__file__).resolve().parents[2]
CASES = REPO / "evals" / "datasets" / "doc_extraction" / "cases.jsonl"

# Application field -> {document type: extractor field}
FORM_MAP: dict[str, dict[str, str]] = {
    "Full name": {"pan": "name", "aadhaar": "name", "salary_slip": "employee_name", "form16": "name",
                  "bank_statement": "account_holder_name"},
    "Date of birth": {"pan": "dob", "aadhaar": "dob"},
    "PAN": {"pan": "pan_number", "form16": "pan_number", "salary_slip": "pan_number"},
    "Gender": {"aadhaar": "gender"},
    "Address": {"aadhaar": "address", "bank_statement": "address"},
    "Pincode": {"aadhaar": "pincode"},
    "Annual income": {"form16": "gross_total_income", "salary_slip": "gross_monthly", "bank_statement": "salary_credit_monthly"},
    "Employer": {"salary_slip": "employer_name", "form16": "employer_name"},
    "Income proof date": {"salary_slip": "pay_period", "bank_statement": "period_to", "form16": "assessment_year"},
}
# Application fields the proposal form needs that no supported document carries.
CHAT_ONLY = ["Occupation", "Marital status", "Nominee name, relation and date of birth", "Height and weight",
             "Health conditions", "Tobacco and alcohol", "Existing cover", "Email"]


def _value(output: dict[str, Any], key: str) -> Any:
    for f in output.get("fields") or []:
        if f.get("key") == key:
            return f.get("value")
    return None


def _same(field: str, got: Any, want: Any) -> bool:
    return normalise(field, got) == normalise(field, want)


def coverage(run_path: Path) -> dict[str, Any]:
    cases = {c["id"]: c for c in map(json.loads, CASES.read_text(encoding="utf-8").splitlines()) if c}
    rows = [json.loads(x) for x in run_path.read_text(encoding="utf-8").splitlines() if x.strip()]
    grid: dict[str, dict[str, dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    examples: list[dict[str, Any]] = []
    for r in rows:
        c = cases.get(r.get("id") or r.get("case_id"))
        out = r.get("output") or {}
        if not c or c["expected_status"] != "ok" or not isinstance(out, dict):
            continue
        dt = c["document_type"]
        for form_field, src in FORM_MAP.items():
            key = src.get(dt)
            if not key:
                continue
            truth = (c["fields"].get(key) or {})
            want, rule = truth.get("value"), truth.get("rule", "exact")
            if rule == "null":
                want = None
            got = normalise(key, _value(out, key))
            if rule == "null_or_exact" and got is None:
                continue  # the careful-checker standard accepts null here (faint or optional text)
            if want is None and got is None:
                continue  # not on this document and not invented: nothing to fill
            if want is None:
                verdict = "invented"
            elif got is None:
                verdict = "missing"
            else:
                verdict = "correct" if got == normalise(key, want) else "wrong"
            grid[form_field][dt][verdict] += 1
            if verdict != "correct" and len(examples) < 40:
                examples.append({"case": c["id"], "field": form_field, "doc": dt, "verdict": verdict,
                                 "got": got, "want": want})
    per_field = {}
    for ff, by_doc in grid.items():
        tot = defaultdict(int)
        for counts in by_doc.values():
            for k, v in counts.items():
                tot[k] += v
        fillable = tot["correct"] + tot["wrong"] + tot["missing"]
        per_field[ff] = {"by_doc": {d: dict(v) for d, v in by_doc.items()}, **tot,
                         "coverage": round(tot["correct"] / fillable, 3) if fillable else None}
    correct = sum(v.get("correct", 0) for v in per_field.values())
    fillable = sum(v.get("correct", 0) + v.get("wrong", 0) + v.get("missing", 0) for v in per_field.values())
    return {"run": run_path.name, "field_coverage": round(correct / fillable, 3) if fillable else None,
            "fillable": fillable, "correct": correct,
            "invented": sum(v.get("invented", 0) for v in per_field.values()),
            "per_field": per_field, "chat_only_fields": CHAT_ONLY, "examples": examples}


def markdown(cov: dict[str, Any]) -> str:
    docs = ["pan", "aadhaar", "salary_slip", "form16", "bank_statement"]
    lines = [(f"Field coverage **{cov['field_coverage']:.0%}** ({cov['correct']} of {cov['fillable']} fillable application "
              f"fields read correctly), {cov['invented']} invented values. Run: `{cov['run']}`."), "",
             "| Application field | " + " | ".join(docs) + " | Coverage |", "|" + " --- |" * (len(docs) + 2)]
    for ff in FORM_MAP:
        v = cov["per_field"].get(ff)
        if not v:
            continue
        cells = []
        for d in docs:
            c = v["by_doc"].get(d)
            if not c:
                cells.append("")
                continue
            n = c.get("correct", 0) + c.get("wrong", 0) + c.get("missing", 0)
            bad = ", ".join(f"{c[k]} {k}" for k in ("wrong", "missing", "invented") if c.get(k))
            cells.append(f"{c.get('correct', 0)}/{n}" + (f" ({bad})" if bad else ""))
        lines.append(f"| {ff} | " + " | ".join(cells) + f" | {v['coverage']:.0%} |" if v["coverage"] is not None else "")
    lines += ["", "No document source (asked in chat): " + ", ".join(cov["chat_only_fields"]) + "."]
    return "\n".join(lines)


if __name__ == "__main__":
    cov = coverage(Path(sys.argv[1]))
    out = REPO / "evals" / "reports" / "extraction" / (Path(sys.argv[1]).stem + "-field-coverage")
    out.with_suffix(".json").write_text(json.dumps(cov, indent=1, ensure_ascii=False), encoding="utf-8")
    md = markdown(cov)
    out.with_suffix(".md").write_text("# Extractor application-field coverage\n\n" + md + "\n", encoding="utf-8")
    print(md)
