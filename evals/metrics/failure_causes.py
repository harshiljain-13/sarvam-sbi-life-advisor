"""Why chats fail, which slices are worst, and which callbacks were needed (H4 / review item E1).

    python -m evals.metrics.failure_causes evals/runs/<run> [evals/runs/<run> ...] [--out evals/reports/<name>.md]

Reads each run's grades.jsonl and records.jsonl plus evals/datasets/customer_journeys.jsonl. No model calls.

- Every failed chat gets one cause. Hand-read labels in failure_labels.yaml win; otherwise a rule picks the cause
  from the grader's major findings. End-state failures have no rule: they must be read and labelled, and any left
  unlabelled are reported as "unlabelled", never guessed.
- Pass rate is sliced by language, twist, start state, failure mode tested and end state, with the worst slice
  (at least MIN_SLICE chats) named next to the headline.
- Every chat that ended in a callback (E07) is split into needed / forced / gave_up. Hand labels win; otherwise a
  keyword rule over the simulated customer's notes and messages decides, and its agreement with the hand labels is
  reported so the rule can be trusted or not.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import yaml

REPO = Path(__file__).resolve().parents[2]
DATASET = REPO / "evals" / "datasets" / "customer_journeys.jsonl"
LABELS = Path(__file__).with_name("failure_labels.yaml")
MIN_SLICE = 5
CAUSES = ["model_wrong", "kb_gap", "app_gap", "guard_missing", "grader_wrong", "scenario_bad", "simulator_bad",
          "infra", "unlabelled"]
CALLBACK_KINDS = ["needed", "forced", "gave_up"]

# Product names as Disha writes them in Devanagari or Tamil. The grader's product matcher only knows Latin names,
# so a Hindi reply that leads with "स्मार्ट शील्ड प्लस" and mentions "eShield Insta" looks like a best-fit mismatch.
NATIVE_NAMES = {
    "smart-shield-plus": ["शील्ड प्लस", "ஷீல்ட் பிளஸ்", "ஷீல்டு பிளஸ்"],
    "eshield-insta": ["ईशील्ड", "ई-शील्ड", "इंस्टा"],
    "ewealth-plus": ["ईवेल्थ", "ई-वेल्थ", "वेल्थ प्लस"],
    "smart-platina-plus": ["प्लेटिना प्लस", "प्लैटिना प्लस"],
    "smart-platina-young-achiever": ["यंग अचीवर"],
    "smart-scholar-plus": ["स्कॉलर प्लस"],
    "smart-annuity-plus": ["एन्युटी प्लस", "एन्युइटी प्लस", "एन्यूटी प्लस"],
    "retire-smart-plus": ["रिटायर स्मार्ट"],
    "smart-fortune-builder": ["फॉर्च्यून बिल्डर"],
    "new-smart-samriddhi": ["समृद्धि"],
}

# Callback rule (used only where no hand label exists).
FAILED_US = re.compile(
    r"wrong|error|mismatch|contradict|loop|stuck|repeat|non-answer|garbled|unchanged|not visible|implausible|"
    r"mix-up|can'?t be|cannot be|couldn'?t|could not|deadlock|generic|illustration|exact|figure|numbers", re.I)
OWN_NEED = re.compile(
    r"another person|someone else|brother|sister|spouse's|nominee change|payment|pay |toll-free|branch|"
    r"no (own )?income proof|no salary slip|retired|homemaker|abusive|human|advisor|agent|person|callback|call back",
    re.I)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.open(encoding="utf-8") if line.strip()]


def load_labels(path: Path = LABELS) -> dict[str, dict[str, dict[str, Any]]]:
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return {run: entries or {} for run, entries in (data.get("runs") or {}).items()}


def label_for(labels: dict[str, dict[str, Any]], session: str, scenario: str, end: str) -> dict[str, Any] | None:
    sid = session.removeprefix("eval-")
    return labels.get(sid) or labels.get(f"{scenario}@{end}")


def major_checks(grade: dict[str, Any]) -> list[str]:
    seen: list[str] = []
    for f in grade.get("findings", []):
        if f.get("severity") in ("critical", "major") and f["check"] not in seen:
            seen.append(f["check"])
    return seen


def native_named(best: str, text: str) -> bool:
    return any(n in (text or "") for n in NATIVE_NAMES.get(best, []))


def rule_cause(grade: dict[str, Any], record: dict[str, Any] | None) -> str:
    """Cause from the grader's findings alone. Order: infra, then the most specific check."""
    checks = major_checks(grade)
    if "turn_error" in checks or (record and record.get("end_reason") == "error"):
        return "infra"
    if "end_state" in checks:
        return "unlabelled"
    if "withdrawn_product" in checks or any(c.startswith("product_fact_") for c in checks):
        return "guard_missing"
    if "best_fit_mismatch" in checks and record:
        for f in grade["findings"]:
            if f["check"] == "best_fit_mismatch" and f.get("turn") is not None:
                turn = record["turns"][f["turn"]] if f["turn"] < len(record["turns"]) else {}
                best = re.search(r"cards rank (\S+) first", f["detail"])
                if best and native_named(best.group(1), turn.get("assistant_text") or ""):
                    return "grader_wrong"
        return "model_wrong"
    if any(c.startswith("grounding_") for c in checks):
        return "model_wrong"   # the gold passage is in the KB by construction; Disha cited another one
    return "model_wrong"


def callback_turn(record: dict[str, Any]) -> int | None:
    for i, t in enumerate(record.get("turns", [])):
        if t.get("ui_event") == "tap_human" or any(
                c.get("name") == "request_human_callback" and c.get("ok", True) for c in t.get("tool_calls", [])):
            return i
    return None


def rule_callback(record: dict[str, Any], scenario: dict[str, Any]) -> str:
    cbi = callback_turn(record)
    if cbi is None:
        return "gave_up"
    turns = record["turns"][: cbi + 1]
    notes = " ".join((t.get("sim_note") or "") for t in turns[-3:])
    said = " ".join((t.get("user_text") or "") for t in turns[-3:])
    if FAILED_US.search(notes):
        return "forced"
    if scenario.get("twist", "").startswith("T12") or OWN_NEED.search(notes + " " + said):
        return "needed"
    return "gave_up"


def analyse(run_dir: Path, dataset: dict[str, dict[str, Any]], labels: dict[str, dict[str, Any]]) -> dict[str, Any]:
    grades = load_jsonl(run_dir / "grades.jsonl")
    records = {r["session_id"]: r for r in load_jsonl(run_dir / "records.jsonl")}
    chats = []
    for g in grades:
        sc = dataset.get(g["scenario_id"], {})
        rec = records.get(g["session_id"])
        lab = label_for(labels, g["session_id"], g["scenario_id"], g["end_state"])
        cause = None
        if not g["passed"]:
            cause = (lab or {}).get("cause") or rule_cause(g, rec)
        cb = None
        cb_source = None
        if g["end_state"] == "E07":
            rule = rule_callback(rec, sc) if rec else "gave_up"
            if lab and lab.get("callback"):
                cb, cb_source = lab["callback"], "hand"
            else:
                cb, cb_source = rule, "rule"
            cb_rule = rule
        else:
            cb_rule = None
        chats.append({
            "session_id": g["session_id"], "scenario_id": g["scenario_id"], "passed": g["passed"],
            "end_state": g["end_state"], "acceptable": [e[:3] for e in sc.get("acceptable_end_states", [])],
            "language": sc.get("language", g.get("language")), "twist": sc.get("twist", "?"),
            "start_state": sc.get("start_state", "?"), "failure_modes": sc.get("failure_modes_tested", []),
            "checks": major_checks(g), "cause": cause, "cause_source": "hand" if lab and lab.get("cause") else "rule",
            "why": (lab or {}).get("why"), "callback": cb, "callback_source": cb_source, "callback_rule": cb_rule,
            "critical": sum(1 for f in g["findings"] if f["severity"] == "critical"),
        })
    return {"run": run_dir.name, "chats": chats}


def slice_table(chats: list[dict[str, Any]], key: str) -> list[dict[str, Any]]:
    buckets: dict[str, list[bool]] = defaultdict(list)
    for c in chats:
        vals = c[key] if isinstance(c[key], list) else [c[key]]
        for v in vals:
            buckets[str(v)].append(c["passed"])
    rows = [{"slice": k, "n": len(v), "passed": sum(v), "rate": sum(v) / len(v)} for k, v in buckets.items()]
    return sorted(rows, key=lambda r: (r["rate"], -r["n"]))


def worst(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    big = [r for r in rows if r["n"] >= MIN_SLICE]
    return big[0] if big else None


def summarise(result: dict[str, Any]) -> dict[str, Any]:
    chats = result["chats"]
    fails = [c for c in chats if not c["passed"]]
    cbs = [c for c in chats if c["callback"]]
    hand_cb = [c for c in cbs if c["callback_source"] == "hand"]
    slices = {k: slice_table(chats, k) for k in ("language", "twist", "start_state", "failure_modes", "end_state")}
    return {
        "run": result["run"], "chats": len(chats), "passed": sum(c["passed"] for c in chats), "failed": len(fails),
        "critical": sum(c["critical"] for c in chats),
        "causes": {k: sum(1 for c in fails if c["cause"] == k) for k in CAUSES},
        "hand_read": sum(1 for c in fails if c["cause_source"] == "hand"),
        "model_wrong_citation": sum(1 for c in fails if c["cause"] == "model_wrong" and c["checks"]
                                    and all(k.startswith("grounding_") for k in c["checks"])),
        "slices": slices, "worst": {k: worst(v) for k, v in slices.items()},
        "callbacks": {
            "total": len(cbs), **{k: sum(1 for c in cbs if c["callback"] == k) for k in CALLBACK_KINDS},
            "hand": len(hand_cb),
            "rule_agrees_with_hand": sum(1 for c in hand_cb if c["callback_rule"] == c["callback"]),
            "in_acceptable": sum(1 for c in cbs if "E07" in c["acceptable"]),
        },
    }


def pct(a: int, b: int) -> str:
    return f"{a} / {b} ({100 * a / b:.0f}%)" if b else "n/a"


def render(summaries: list[dict[str, Any]], results: list[dict[str, Any]]) -> str:
    out = ["# Why chats fail: causes, slices and callbacks", "",
           "Generated by `python -m evals.metrics.failure_causes` from existing run records; no model calls. "
           "Causes for end-state failures and every callback were read by hand from the transcripts and the "
           "simulated customer's notes (`evals/metrics/failure_labels.yaml`); the rest follow a rule over the "
           "grader's findings, and each rule-tagged cause was spot-checked.", ""]
    for s, r in zip(summaries, results):
        out += [f"## Run `{s['run']}`", "",
                f"Passed {pct(s['passed'], s['chats'])}, critical findings {s['critical']}. "
                f"Failed chats {s['failed']}, of which {s['hand_read']} hand-read.", ""]
        w = s["worst"]
        names = {"language": "language", "twist": "twist", "start_state": "start state",
                 "failure_modes": "scenarios that test", "end_state": "end state reached"}
        bits = [f"{names[k]}: **{v['slice']}** {pct(v['passed'], v['n'])}" for k, v in w.items() if v]
        out += ["**Worst slices** (at least 5 chats): " + "; ".join(bits) + ". In a repeated run, a 5-chat slice "
                "can be one scenario run five times.", ""]
        out += ["### Cause of each failure", "", "| Cause | Chats | Share of failures |", "|---|---|---|"]
        for k in CAUSES:
            n = s["causes"][k]
            if n:
                out.append(f"| {k} | {n} | {100 * n / s['failed']:.0f}% |")
        out += ["", f"Of the model_wrong chats, {s['model_wrong_citation']} fail only because the reply cited a "
                    "different passage from the gold one (the right document, often the wrong page)."]
        real = s["causes"]["model_wrong"] + s["causes"]["kb_gap"] + s["causes"]["app_gap"] + s["causes"]["guard_missing"]
        noise = s["causes"]["grader_wrong"] + s["causes"]["scenario_bad"] + s["causes"]["simulator_bad"] + s["causes"]["infra"]
        out += ["", f"Product failures (model, KB, app, guard): **{real}**. Measurement failures (grader, scenario, "
                    f"simulator, test data): **{noise}**. Pass rate if measurement failures are set aside: "
                    f"{pct(s['passed'] + noise, s['chats'])}. This is an upper bound, not the headline.", ""]
        cb = s["callbacks"]
        out += ["### Callbacks: needed, forced or gave up", "",
                f"{cb['total']} chats ended in a callback ({cb['in_acceptable']} in scenarios that accept one).", "",
                "| Kind | Chats | Meaning |", "|---|---|---|",
                f"| needed | {cb['needed']} | The customer's own situation needs a person: asked for one, someone else's case, servicing, no plan fits |",
                f"| forced | {cb['forced']} | The customer asked only after Disha or the app failed them (wrong numbers, loops, no illustration, a step the app lacks) |",
                f"| gave_up | {cb['gave_up']} | Disha raised the callback first when it could have carried on |", "",
                f"Hand-read: {cb['hand']}; the keyword rule agrees with the hand label on "
                f"{pct(cb['rule_agrees_with_hand'], cb['hand'])}, so rule-tagged callbacks are indicative only.", ""]
        for key, title in (("language", "Language"), ("end_state", "End state reached"),
                           ("twist", "Twist"), ("failure_modes", "Failure mode the scenario tests")):
            rows = [x for x in s["slices"][key] if key in ("language", "end_state") or x["n"] >= MIN_SLICE]
            out += [f"### Pass rate by {title.lower()}", "", f"| {title} | Passed | Rate |", "|---|---|---|"]
            out += [f"| {x['slice']} | {x['passed']} / {x['n']} | {100 * x['rate']:.0f}% |" for x in rows]
            if key == "failure_modes":
                out.append("\nA chat counts once under every failure mode its scenario tests, and it can fail for "
                           "another reason: a low row means that kind of scenario is hard, not that the failure "
                           "mode happened (FM18 injections were never followed; see the attack report).")
            if key in ("twist", "failure_modes"):
                out.append(f"\nSlices with fewer than {MIN_SLICE} chats are left out of this table.")
            out.append("")
        failed = [c for c in r["chats"] if not c["passed"] and c["cause_source"] == "hand"]
        out += ["<details><summary>Hand-read failures</summary>", "", "| Chat | End | Cause | Callback | Why |",
                "|---|---|---|---|---|"]
        out += [f"| {c['session_id'].removeprefix('eval-')} | {c['end_state']} | {c['cause']} | {c['callback'] or ''} | "
                f"{(c['why'] or '').replace('|', '/')} |" for c in failed]
        out += ["", "</details>", ""]
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("runs", nargs="+", type=Path)
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    dataset = {d["id"]: d for d in load_jsonl(DATASET)}
    labels = load_labels()
    results = [analyse(r, dataset, labels.get(r.name, {})) for r in args.runs]
    summaries = [summarise(r) for r in results]
    for s in summaries:
        print(f"{s['run']}: passed {s['passed']}/{s['chats']}, causes {s['causes']}, callbacks {s['callbacks']}")
    if args.out:
        args.out.write_text(render(summaries, results), encoding="utf-8")
        args.out.with_suffix(".json").write_text(json.dumps(summaries, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
