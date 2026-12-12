"""Synthetic facts the runner's "hands" type into cards (DOB, mobile, form, uploads) for each persona.

The simulated customer only decides what to do; these facts fill the cards, so a run is repeatable and the
customer never invents a PAN or a date of birth mid-chat. Everything here is fictional: mobiles are in a block no
real customer uses in the demo, PANs are generated, and the documents are watermarked synthetic samples.

    python -m evals.runner.personas --docs   # render a clean PAN and salary slip per persona (Node + Playwright)
"""
from __future__ import annotations

import hashlib
import json
import random
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

REPO = Path(__file__).resolve().parents[2]
DOCS = Path(__file__).parent / "docs"
TODAY = date(2026, 12, 11)

# The two seeded demo customers (backend/app/seed.py, apps/chatbot/src/lib/store.ts) for status and resume journeys.
DEMO = {"P21": {"mobile": "9876500001", "dob": "1988-06-14", "name": "Ramesh Kumar", "app_id": "SBIL-2026-004812"},
        "P22": {"mobile": "9876500002", "dob": "1993-02-03", "name": "Priya Sharma", "app_id": "SBIL-2026-004779"}}

PINCODES = {"Pune": "411038", "Chennai": "600040", "Nashik": "422005", "Jaipur": "302017", "Lucknow": "226010",
            "Hyderabad": "500034", "Bengaluru": "560068", "Patna": "800001", "Ahmedabad": "380015", "Kochi": "682020",
            "Dehradun": "248001", "Delhi": "110001", "Indore": "452010", "Visakhapatnam": "530017",
            "Mumbai": "400050", "Kolhapur": "416001", "Thrissur": "680001", "Kanpur": "208002", "Madurai": "625020",
            "Ludhiana": "141001", "Vadodara": "390007", "Gurugram": "122001", "Satara": "415001",
            "Kolkata": "700001", "Bhopal": "462001", "Warangal": "506002"}


def _rng(pid: str) -> random.Random:
    return random.Random(int(hashlib.sha256(f"persona-{pid}".encode()).hexdigest()[:12], 16))


def _num(v: Any) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        m = re.search(r"(\d+(?:\.\d+)?)\s*(lakh|crore)", str(v))
        return int(float(m.group(1)) * (1e5 if m.group(2) == "lakh" else 1e7)) if m else 0


@lru_cache
def all_personas() -> dict[str, dict[str, Any]]:
    raw = yaml.safe_load((REPO / "evals" / "journeys" / "personas.yaml").read_text(encoding="utf-8"))
    return {pid: facts(pid, v["profile"]) for pid, v in raw.items()}


def facts(pid: str, p: dict[str, Any]) -> dict[str, Any]:
    rng = _rng(pid)
    name = re.sub(r"\s*\(demo\)", "", re.sub(r"^Returning customer\s+", "", str(p["name"])))
    if pid in DEMO:
        name = DEMO[pid]["name"]
    age = int(p.get("age") or 30)
    dob = DEMO[pid]["dob"] if pid in DEMO else (TODAY.replace(year=TODAY.year - age) - timedelta(days=rng.randint(30, 300))).isoformat()
    surname = name.split()[-1]
    pan = "".join(rng.choice("ABCDEFGHJKLMNPRSTUVWXYZ") for _ in range(3)) + "P" + surname[0].upper() + \
        f"{rng.randint(1000, 9999)}" + rng.choice("ABCDEFGHJKLMNPRSTUVWXYZ")
    family = str(p.get("family", "")).lower()
    occ = str(p.get("occupation", "")).lower()
    health = str(p.get("health", "")).lower()
    city = str(p.get("city", "Pune"))
    occupation = ("Retired" if "retire" in occ else "Homemaker" if "homemaker" in occ
                  else "Business owner" if any(w in occ for w in ("business", "shop", "contractor", "transport", "cfo"))
                  else "Other" if any(w in occ for w in ("student", "army", "delivery")) else "Salaried")
    married = any(w in family for w in ("spouse", "husband", "married", "wife"))
    nominee_rel = "Spouse" if married else "Child" if any(w in family for w in ("son", "daughter", "child")) else "Parent"
    conditions = [c for c, w in (("Diabetes", "diabet"), ("Blood pressure", "bp")) if w in health] or ["None"]
    return {
        "id": pid, "name": name, "age": age, "dob": dob, "city": city, "pincode": PINCODES.get(city, "411038"),
        "mobile": DEMO[pid]["mobile"] if pid in DEMO else f"98765{int(pid[1:]) + 10000:05d}"[-10:],
        "app_id": DEMO.get(pid, {}).get("app_id"),
        "gender_index": 0 if rng.random() < 0.5 else 1,  # synthetic; does not affect any rule
        "marital_index": 1 if married else 3 if "widow" in family else 0,
        "occupation": occupation, "income": _num(p.get("income")), "existing_cover": _num(p.get("existing_cover")),
        "employer": f"{surname} Demo Employer Pvt Ltd", "pan": pan,
        "email": f"{name.split()[0].lower()}.{pid.lower()}@example.com",
        "nominee_name": f"Asha {surname}", "nominee_relation": nominee_rel, "nominee_dob": "1990-05-01",
        "conditions": conditions, "smoker": "smoker" in health and "non-smoker" not in health,
    }


def _person_for_docs(f: dict[str, Any]) -> dict[str, Any]:
    d = date.fromisoformat(f["dob"])
    return {"persona": f["id"], "name": f["name"], "name_hi": f["name"], "gender": "MF"[f["gender_index"]], "dob": d,
            "city": f["city"], "state": "", "pincode": f["pincode"], "income": max(f["income"], 120000),
            "employer": f["employer"], "employer_hi": f["employer"], "father": "Mohan Lal", "father_hi": "मोहन लाल",
            "pan": f["pan"], "aadhaar": "0123 4567 8901", "address": f"House 12, {f['city']} - {f['pincode']}",
            "bank": "Navodaya Demo Bank", "ifsc": "NDB0123456", "account": "1234567890123"}


def income_doc(f: dict[str, Any]) -> str:
    """The income proof a persona uploads: a salary slip if salaried, otherwise an ITR acknowledgement (a retired or
    self-employed customer has no salary slip; uploading one made J04-04's customer object and ask for a person)."""
    return "salary_slip" if f["occupation"] == "Salaried" else "itr"


def build_docs(only_missing: bool = False) -> None:
    """Render one clean PAN and one income proof (salary slip or ITR) per persona into evals/runner/docs/ (JPEG)."""
    sys.path.insert(0, str(REPO / "evals" / "extraction"))
    import build_dataset as B  # type: ignore
    from PIL import Image

    work = Path(tempfile.mkdtemp(prefix="persona_docs_"))
    for pid, f in all_personas().items():
        person = _person_for_docs(f)
        for kind in ("pan", income_doc(f)):
            if only_missing and (DOCS / f"{pid}-{kind}.jpg").exists():
                continue
            doc = "form16" if kind == "itr" else kind
            inner, _ = B.render_doc(doc, person, "en", "none", random.Random(f"{pid}-{kind}"), itr=kind == "itr")
            (work / f"{pid}-{kind}.html").write_text(B.page_html(inner), encoding="utf-8")
    subprocess.run(["node", str(REPO / "evals" / "extraction" / "render.mjs"), str(work)], check=True)
    DOCS.mkdir(exist_ok=True)
    for png in sorted(work.glob("*.png")):
        img = Image.open(png).convert("RGB")
        img.thumbnail((1600, 1600))
        img.save(DOCS / f"{png.stem}.jpg", quality=85)
    shutil.rmtree(work)
    print(f"{len(list(DOCS.glob('*.jpg')))} documents -> {DOCS}")


if __name__ == "__main__":
    if "--docs" in sys.argv:
        build_docs(only_missing="--missing" in sys.argv)
    else:
        print(json.dumps(all_personas(), indent=1, ensure_ascii=False)[:3000])
