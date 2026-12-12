"""Rule-based first-pass underwriting.

Rules are YAML (see default_rules.yaml). The engine turns an application into a flat dict of
features, evaluates every enabled rule, and returns the worst outcome plus a full trace so a
verdict can always be explained later.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import yaml

from ..catalog import product

OUTCOMES = ("approve", "refer", "decline")
SEVERITY = {"approve": 0, "refer": 1, "decline": 2}
OPS = ("==", "!=", ">", ">=", "<", "<=", "in", "not_in")

DEFAULT_RULES_PATH = Path(__file__).with_name("default_rules.yaml")

# Fields a rule may reference, with a description shown in the staff portal's rule editor.
FIELDS: dict[str, str] = {
    "age": "Age in completed years at submission",
    "age_below_entry": "Age below the product's minimum entry age",
    "age_above_entry": "Age above the product's maximum entry age",
    "sum_assured": "Sum assured in rupees",
    "annual_income": "Annual income in rupees (documents win over typed value)",
    "cover_to_income": "Sum assured divided by annual income",
    "premium_to_income_pct": "Annual premium as a percent of income",
    "bmi": "Body mass index from height and weight",
    "has_diabetes": "Diabetes disclosed",
    "has_hypertension": "High blood pressure disclosed",
    "has_heart_condition": "Heart condition disclosed",
    "has_cancer": "Cancer disclosed",
    "smoker": "Tobacco user",
    "alcohol_regular": "Drinks alcohol regularly",
    "hazardous_occupation": "Occupation is on the hazardous list",
    "doc_mismatch_count": "Number of document fields that differ from what the customer entered",
    "income_proof_missing": "No income proof uploaded",
    "dob_missing": "No date of birth on the application",
    "income_missing": "No income typed and none on a document",
    "height_weight_missing": "Height or weight missing, so BMI cannot be worked out",
    "condition_text_unread": "A condition typed under Other that matches none of the condition rules",
    "occupation_text_unread": "An occupation typed under Other that is not on the hazardous list",
    "min_income_confidence": "Lowest extraction confidence on the income proof",
    "income_proof_age_months": "Calendar months from the salary slip's pay month or the bank statement's last month "
                               "to the assessment month (freshest one if several)",
    "tax_proof_years_behind": "Assessment years the Form 16 or ITR is behind the latest one available on the "
                              "assessment date",
    "product_kind": "term, term-rop, ulip, savings, annuity, child, child-ulip, pension",
}

# Words are matched in English, Hindi, Hinglish, Marathi and Tamil (the chat's five languages).
HAZARDOUS = ("mining", "miner", "army", "armed forces", "military", "navy", "air force", "pilot", "aviation",
             "cabin crew", "diver", "explosive", "fire fighter", "firefighter", "merchant navy", "stunt",
             "fauj", "fauji", "सेना", "फौज", "फ़ौज", "सैनिक", "खदान", "खनन", "खाण", "पायलट", "गोताखोर",
             "अग्निशमन", "विस्फोटक", "இராணுவ", "சுரங்க", "விமானி", "கடற்படை", "தீயணைப்பு")
# Phrases that contain a hazardous word but are not hazardous jobs.
NOT_HAZARDOUS = ("navy blue", "pilot project", "pilot program", "pilot programme")
MATCHERS = {
    "has_diabetes": ("diabetes", "diabetic", "sugar", "मधुमेह", "डायबिटीज", "शुगर", "நீரிழிவு", "சர்க்கரை நோய்"),
    "has_hypertension": ("blood pressure", "hypertension", "bp", "रक्तचाप", "रक्तदाब", "बीपी", "இரத்த அழுத்தம்"),
    "has_heart_condition": ("heart", "हृदय", "cardiac", "हृदयरोग", "இதய", "दिल की", "दिल का", "दिल के", "dil ki",
                            "dil ka", "हार्ट", "stent", "स्टेंट", "angioplasty", "एंजियोप्लास्टी"),
    "has_cancer": ("cancer", "कैंसर", "tumour", "tumor", "कर्करोग", "புற்றுநோய்"),
}
# A condition word right after one of these, or right before one of the AFTER words, is a denial, not a disclosure:
# "no diabetes", "BP normal hai", "sugar nahi hai".
NEGATE_BEFORE = ("no", "not", "non", "without", "never", "koi", "कोई", "नो")
NEGATE_AFTER = ("normal", "nahi", "nahin", "nai", "theek", "thik", "is normal", "नहीं", "नाही", "सामान्य", "இல்லை")
NONE_WORDS = ("none", "कोई नहीं", "koi nahi", "काहीही नाही", "இல்லை", "")


class RuleSetError(ValueError):
    """Raised with a list of human-readable problems when a rule set fails validation."""

    def __init__(self, problems: list[str]):
        super().__init__("; ".join(problems))
        self.problems = problems


@dataclass
class Assessment:
    verdict: str
    features: dict[str, Any]
    trace: list[dict[str, Any]]

    @property
    def fired(self) -> list[dict[str, Any]]:
        return [t for t in self.trace if t["fired"]]


def load_rules(text: str) -> dict[str, Any]:
    try:
        data = yaml.safe_load(text) or {}
    except yaml.YAMLError as e:
        raise RuleSetError([f"YAML error: {e}"]) from e
    validate(data)
    return data


def validate(data: Any) -> None:
    problems: list[str] = []
    if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
        raise RuleSetError(["The rule set needs a top-level 'rules' list."])
    seen: set[str] = set()
    for i, r in enumerate(data["rules"]):
        where = f"rule {i + 1}"
        if not isinstance(r, dict):
            problems.append(f"{where}: must be a mapping")
            continue
        rid = r.get("id")
        if not rid or not isinstance(rid, str):
            problems.append(f"{where}: missing id")
        elif rid in seen:
            problems.append(f"{rid}: duplicate id")
        else:
            seen.add(rid)
            where = rid
        if r.get("outcome") not in ("refer", "decline"):
            problems.append(f"{where}: outcome must be refer or decline")
        if r.get("match", "all") not in ("all", "any"):
            problems.append(f"{where}: match must be all or any")
        conds = r.get("conditions")
        if not isinstance(conds, list) or not conds:
            problems.append(f"{where}: needs at least one condition")
            continue
        for c in conds:
            if not isinstance(c, dict) or c.get("field") not in FIELDS:
                problems.append(f"{where}: unknown field {c.get('field') if isinstance(c, dict) else c!r}")
            elif c.get("op") not in OPS:
                problems.append(f"{where}: unknown operator {c.get('op')!r}")
            elif "value" not in c:
                problems.append(f"{where}: condition on {c['field']} has no value")
        if not r.get("reason"):
            problems.append(f"{where}: needs a reason")
    if problems:
        raise RuleSetError(problems)


def _age(dob: str | None, on: date) -> int | None:
    if not dob:
        return None
    try:
        d = date.fromisoformat(dob[:10])
    except ValueError:
        return None
    return on.year - d.year - ((on.month, on.day) < (d.month, d.day))


# Policy G-DOC-1: money read from a document within 10% of what the customer typed is the same answer (a typed round
# "25 lakh" against 12 x a monthly slip of 2,08,300); text is compared ignoring case and spacing.
MONEY_TOLERANCE = 0.10
MONEY_KEYS = {"annualIncome", "grossIncome", "income"}


def _differs(key: Any, typed: Any, read: Any) -> bool:
    if key in MONEY_KEYS:
        a, b = _num(typed), _num(read)
        if a is not None and b is not None:
            return abs(a - b) > MONEY_TOLERANCE * max(a, 1)
    norm = lambda v: re.sub(r"\s+", "", str(v or "")).lower()  # noqa: E731
    return norm(typed) != norm(read)


def _num(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^\d.]", "", str(v or ""))
    try:
        return float(s) if s else None
    except ValueError:
        return None


def _has(text: str, words: tuple[str, ...], negations: bool = False, exclude: tuple[str, ...] = ()) -> bool:
    t = text.lower()
    for x in exclude:
        t = t.replace(x, " ")
    for w in words:
        if not w:
            continue
        pat = rf"(?<![a-z]){re.escape(w)}(?![a-z])" if w.isascii() else re.escape(w)
        for m in re.finditer(pat, t):
            if negations:
                before = t[: m.start()].split()[-1:] or [""]
                after = t[m.end():].strip(" ,.:;-")
                if before[0].strip(",.;:-") in NEGATE_BEFORE or after.startswith(NEGATE_AFTER):
                    continue
            return True
    return False


def _month_index(v: Any) -> int | None:
    """'2026-11' or '2026-11-30' -> a month count, so two dates subtract into whole calendar months."""
    m = re.match(r"\s*(\d{4})-(\d{1,2})", str(v or ""))
    if not m or not 1 <= int(m.group(2)) <= 12:
        return None
    return int(m.group(1)) * 12 + int(m.group(2)) - 1


def _ay_start(v: Any) -> int | None:
    """'2026-27' (or 'AY 2026-2027') -> 2026, the year the assessment year starts."""
    m = re.search(r"(\d{4})\s*[-/]\s*\d{2,4}", str(v or ""))
    return int(m.group(1)) if m else None


def latest_assessment_year(on: date) -> int:
    """Start year of the latest assessment year whose Form 16 is out on `on`. Employers issue Form 16 by 15 June, so
    from 15 June 2026 the latest is AY 2026-27 (income of FY 2025-26); before that it is AY 2025-26."""
    return on.year if (on.month, on.day) >= (6, 15) else on.year - 1


def _fmt_inr(n: float) -> str:
    if n >= 1e7:
        return f"Rs {n / 1e7:g} crore"
    if n >= 1e5:
        return f"Rs {n / 1e5:g} lakh"
    return f"Rs {n:,.0f}"


def features(app: Any, on: date | None = None) -> dict[str, Any]:
    """Flatten an application (ORM object or dict-like) into the fields rules can use."""
    on = on or date.today()
    get = (lambda k, d=None: app.get(k, d)) if isinstance(app, dict) else (lambda k, d=None: getattr(app, k, d))
    f: dict[str, Any] = dict(get("fields") or {})
    docs = get("documents") or []
    doc_list = [d if isinstance(d, dict) else {"doc_type": d.doc_type, "extracted": d.extracted} for d in docs]
    p = product(get("product_id"))

    age = _age(f.get("dob") or get("dob"), on)
    income_typed = _num(f.get("annualIncome"))
    income_docs = None
    income_conf: list[float] = []
    mismatches: list[str] = []
    period_ages: list[int] = []
    ay_behind: list[int] = []
    for d in doc_list:
        for x in d.get("extracted") or []:
            # Document dates (policy G-DOC-3). Only what the document says counts, never a value the customer typed.
            if d.get("doc_type") == "income" and x.get("key") == "documentPeriod":
                mi = _month_index(x.get("value"))
                if mi is not None:
                    period_ages.append(on.year * 12 + on.month - 1 - mi)
                continue
            if d.get("doc_type") == "income" and x.get("key") == "assessmentYear":
                ay = _ay_start(x.get("value"))
                if ay is not None:
                    ay_behind.append(latest_assessment_year(on) - ay)
                continue
            if d.get("doc_type") == "income" and x.get("key") == "annualIncome":
                income_docs = _num(x.get("value"))
                income_conf.append(float(x.get("confidence", 1)))
            elif d.get("doc_type") == "income":
                income_conf.append(float(x.get("confidence", 1)))
            cv = x.get("customer_value")
            if cv not in (None, "") and _differs(x.get("key"), cv, x.get("value")):
                mismatches.append(x.get("label") or x.get("key"))
    income = income_docs or income_typed
    sa = float(get("sum_assured") or 0)
    premium = float(get("premium") or 0)
    h = _num(f.get("height"))
    w = _num(f.get("weight"))
    bmi = round(w / ((h / 100) ** 2), 1) if h and w and h > 50 else None
    cond_text = " ".join(str(f.get(k) or "") for k in ("conditions", "conditionsOther"))
    occ_text = " ".join(str(f.get(k) or "") for k in ("occupation", "occupationOther"))
    conds_list = [c.strip() for c in str(f.get("conditions") or "").split(",") if c.strip()]
    conds_shown = ", ".join([c for c in conds_list if c.lower() not in NONE_WORDS] + ([f["conditionsOther"]] if f.get("conditionsOther") else []))

    # Thresholds are compared on exact values; the 1-decimal figures are for display only, so 12.001x is over 12x.
    exact = {
        "cover_to_income": round(sa / income, 6) if income else None,
        "premium_to_income_pct": round(premium * 100 / income, 6) if income else None,
    }
    out: dict[str, Any] = {
        "age": age,
        "min_entry_age": p["min_age"],
        "max_entry_age": p["max_age"],
        "age_below_entry": age is not None and age < p["min_age"],
        "age_above_entry": age is not None and age > p["max_age"],
        "sum_assured": int(sa),
        "sum_assured_fmt": _fmt_inr(sa),
        "annual_income": int(income) if income else None,
        "cover_to_income": round(sa / income, 1) if income else None,
        "premium_to_income_pct": round(premium * 100 / income, 1) if income else None,
        "bmi": bmi,
        "smoker": str(f.get("tobacco") or f.get("smoker") or "").strip().lower() in ("yes", "true", "हाँ", "हां", "haan", "1", "होय", "ஆம்"),
        "alcohol_regular": _has(str(f.get("alcohol") or ""), ("regularly", "नियमित", "regular", "தொடர்ந்து")),
        "hazardous_occupation": _has(occ_text, HAZARDOUS, exclude=NOT_HAZARDOUS),
        "occupation": f.get("occupationOther") or f.get("occupation") or "",
        "conditions": conds_shown or "none",
        "doc_mismatch_count": len(mismatches),
        "doc_mismatches": ", ".join(mismatches) or "none",
        "income_proof_missing": not any(d.get("doc_type") == "income" for d in doc_list),
        "min_income_confidence": min(income_conf) if income_conf else None,
        "income_proof_age_months": min(period_ages) if period_ages else None,
        "tax_proof_years_behind": min(ay_behind) if ay_behind else None,
        "income_proof_dates": "; ".join(
            ([f"pay slip or statement {min(period_ages)} month(s) old"] if period_ages else [])
            + ([f"Form 16 or ITR {min(ay_behind)} assessment year(s) behind"] if ay_behind else [])) or "-",
        "income_proof_dates_hi": "; ".join(
            ([f"वेतन पर्ची या स्टेटमेंट {min(period_ages)} महीने पुराना"] if period_ages else [])
            + ([f"फ़ॉर्म 16 या ITR {min(ay_behind)} आकलन वर्ष पीछे"] if ay_behind else [])) or "-",
        "product_kind": p["kind"],
        "dob_missing": age is None,
        "income_missing": not income,
        "height_weight_missing": bmi is None,
        "occupation_text_unread": bool(str(f.get("occupationOther") or "").strip())
        and not _has(occ_text, HAZARDOUS, exclude=NOT_HAZARDOUS),
        "_exact": exact,
    }
    for key, words in MATCHERS.items():
        out[key] = _has(cond_text, words, negations=True)
    other_cond = str(f.get("conditionsOther") or "").strip()
    out["condition_text_unread"] = bool(other_cond) and other_cond.lower() not in NONE_WORDS and not any(
        _has(other_cond, words, negations=True) for words in MATCHERS.values())
    return out


def _cmp(actual: Any, op: str, expected: Any) -> bool:
    if actual is None:
        return False
    try:
        match op:
            case "==":
                return actual == expected
            case "!=":
                return actual != expected
            case ">":
                return actual > expected
            case ">=":
                return actual >= expected
            case "<":
                return actual < expected
            case "<=":
                return actual <= expected
            case "in":
                return actual in (expected or [])
            case "not_in":
                return actual not in (expected or [])
    except TypeError:
        return False
    return False


class _Safe(dict):
    def __missing__(self, key: str) -> str:
        return "-"


def assess(app: Any, rules: dict[str, Any], on: date | None = None) -> Assessment:
    feats = features(app, on)
    exact = feats.get("_exact") or {}
    trace: list[dict[str, Any]] = []
    verdict = "approve"
    for r in rules["rules"]:
        if r.get("enabled", True) is False:
            continue
        results = []
        for c in r["conditions"]:
            actual = exact.get(c["field"], feats.get(c["field"]))
            results.append({"field": c["field"], "op": c["op"], "value": c["value"], "actual": actual,
                            "matched": _cmp(actual, c["op"], c["value"])})
        hits = [x["matched"] for x in results]
        fired = all(hits) if r.get("match", "all") == "all" else any(hits)
        fmt = _Safe({k: ("-" if v is None else v) for k, v in feats.items()})
        trace.append({
            "id": r["id"],
            "name": r.get("name", r["id"]),
            "outcome": r["outcome"],
            "fired": fired,
            "match": r.get("match", "all"),
            "conditions": results,
            "reason": r["reason"].format_map(fmt) if fired else None,
            "reason_hi": r["reason_hi"].format_map(fmt) if fired and r.get("reason_hi") else None,
        })
        if fired and SEVERITY[r["outcome"]] > SEVERITY[verdict]:
            verdict = r["outcome"]
    # Most severe first so the portal's "top reason" is the one that decided the verdict.
    trace.sort(key=lambda t: (not t["fired"], -SEVERITY[t["outcome"]] if t["fired"] else 0))
    return Assessment(verdict=verdict, features=feats, trace=trace)


def default_rules_text() -> str:
    return DEFAULT_RULES_PATH.read_text(encoding="utf-8")
