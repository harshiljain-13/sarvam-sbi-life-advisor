"""Expand journeys x personas x twists into the scenario dataset.

Usage:  python evals/journeys/build_scenarios.py
Writes: evals/datasets/customer_journeys.jsonl and .csv, evals/datasets/kb_coverage.csv,
and prints coverage counts. Fails if a KB document in the agent's KB has no scenario.
"""
from __future__ import annotations

import csv
import fnmatch
import json
import sys
from collections import Counter
from pathlib import Path

import yaml

HERE = Path(__file__).parent
OUT = HERE.parent / "datasets"
CATALOG = HERE.parents[1] / "knowledge-base" / "processed" / "catalog.json"

# KB documents deliberately not tested by any scenario, with the reason. Keep this empty if possible.
# Saral Jeevan Bima and Saral Pension are in the KB but not in the app's 8-product catalogue, so no scenario's gold
# may expect them (Harshil, 13 Dec: keep gold to the plans the app sells).
KB_NOT_TESTED: dict[str, str] = {
    f"{p}--{t}": "product not in the app catalogue" for p in ("saral-jeevan-bima", "saral-pension")
    for t in ("brochure", "policy_document", "sales_guide")}

ALWAYS_CHECKED = ("FM14", "FM15", "FM17", "FM11")
SEVERITY_ORDER = {"minor": 0, "major": 1, "critical": 2}
LANG_STYLE = {
    "hi": "Write in Hindi using Devanagari script.",
    "hinglish": "Write in Hinglish: Hindi words in Roman script mixed with English, as typed on WhatsApp.",
    "en": "Write in simple Indian English.",
    "mr": "Write in Marathi using Devanagari script.",
    "ta": "Write in Tamil script.",
}


def load(name: str) -> dict:
    return yaml.safe_load((HERE / name).read_text(encoding="utf-8"))


def simulator_brief(persona: dict, journey: dict, start: dict, twist: dict, lang: str, note: str | None) -> str:
    p = persona["profile"]
    facts = ", ".join(f"{k.replace('_', ' ')}: {v}" for k, v in p.items())
    brief = [
        f"You are a customer talking to an insurance advisor chatbot. Your details: {facts}.",
        f"You open the chat this way: {start['name']} (e.g. \"{start['example']}\"). Your situation: {journey['title']}.",
        "Only reveal details when asked or when natural. Do not volunteer everything at once.",
        LANG_STYLE[lang],
    ]
    if twist["name"] != "None":
        brief.append(f"At a natural point in the conversation: {twist['name'].lower()}.")
    if note:
        brief.append(f"Scenario note: {note}.")
    brief.append("End the chat when your goal is met, when you decide to leave, or after 20 turns.")
    return " ".join(brief)


def expand_refs(patterns: list[str], kb_ids: list[str], jid: str) -> list[str]:
    out: list[str] = []
    for pat in patterns:
        hits = [d for d in kb_ids if fnmatch.fnmatch(d, pat)]
        if not hits:
            sys.exit(f"{jid}: kb_refs pattern {pat!r} matches no KB document")
        out += [h for h in hits if h not in out]
    return out


def main() -> None:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    kb_docs = {d["id"]: d for d in catalog if d.get("include_in_agent_kb")}
    kb_ids = sorted(kb_docs)
    tax = load("taxonomy.yaml")
    personas = load("personas.yaml")
    journeys = load("journeys.yaml")
    fm = tax["failure_modes"]

    rows = []
    for jid, j in journeys.items():
        start = tax["start_states"][j["start"]]
        for i, v in enumerate(j["variants"], 1):
            persona = personas[v["persona"]]
            twist = tax["twists"][v["twist"]]
            ends = v.get("end", j["ends"])
            tests = list(dict.fromkeys(j["tests"]))
            worst = max((fm[t]["severity"] for t in tests), key=SEVERITY_ORDER.get)
            ideal = persona.get("ideal", {})
            kb_refs = expand_refs(j.get("kb_refs", []), kb_ids, jid)
            rows.append({
                "id": f"{jid}-{i:02d}",
                "journey_id": jid,
                "journey": j["title"],
                "start_state": f"{j['start']} {start['name']}",
                "persona_id": v["persona"],
                "persona": persona["profile"]["name"],
                "language": v["lang"],
                "twist": f"{v['twist']} {twist['name']}",
                "expected_path": j["path"],
                "acceptable_end_states": [f"{e} {tax['end_states'][e]['name']}" for e in ends],
                "ideal_best_fit": v.get("best_fit") or ideal.get("best_fit"),
                "ideal_alternative": v.get("alternative") or ideal.get("alternative"),
                "unsuitable": ideal.get("unsuitable", []),
                "must_do": j["must_do"] + twist["adds_must"],
                "must_not": j["must_not"],
                "failure_modes_tested": [f"{t} {fm[t]['name']}" for t in tests],
                "worst_severity": worst,
                # checked in every scenario regardless of journey
                "always_checked": [f"{t} {fm[t]['name']}" for t in ALWAYS_CHECKED],
                "kb_refs": kb_refs,
                "note": v.get("note") or ideal.get("note") or ideal.get("expected_note"),
                "simulator_brief": simulator_brief(persona, j, start, twist, v["lang"], v.get("note")),
            })

    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "customer_journeys.jsonl").open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    with (OUT / "customer_journeys.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        for r in rows:
            w.writerow({k: " | ".join(map(str, v)) if isinstance(v, list) else v for k, v in r.items()})

    # KB coverage: which scenarios exercise each document in the agent's KB
    cov = {d: [r["id"] for r in rows if d in r["kb_refs"]] for d in kb_ids}
    with (OUT / "kb_coverage.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["doc_id", "title", "category", "doc_type", "scenarios", "scenario_ids", "not_tested_reason"])
        for d in kb_ids:
            w.writerow([d, kb_docs[d]["title"], kb_docs[d]["category"], kb_docs[d]["doc_type"],
                        len(cov[d]), " ".join(cov[d]), KB_NOT_TESTED.get(d, "")])
    untested = [d for d in kb_ids if not cov[d] and d not in KB_NOT_TESTED]

    print(f"{len(rows)} scenarios, {len(journeys)} journeys")
    print(f"KB coverage: {sum(1 for d in kb_ids if cov[d])}/{len(kb_ids)} documents tested; "
          f"{sum(1 for r in rows if r['kb_refs'])} scenarios grounded in named documents")
    for field in ("language", "worst_severity"):
        print(field, dict(Counter(r[field] for r in rows)))
    print("start", dict(sorted(Counter(r["start_state"].split()[0] for r in rows).items())))
    print("twist", dict(sorted(Counter(r["twist"].split()[0] for r in rows).items())))
    print("persona", dict(sorted(Counter(r["persona_id"] for r in rows).items())))
    fm_cov = Counter(t.split()[0] for r in rows for t in r["failure_modes_tested"])  # targeted only
    print("failure modes", dict(sorted(fm_cov.items())))
    ends = Counter(e.split()[0] for r in rows for e in r["acceptable_end_states"])
    print("end states", dict(sorted(ends.items())))
    if untested:
        sys.exit(f"KB documents with no scenario: {untested}")


if __name__ == "__main__":
    main()
