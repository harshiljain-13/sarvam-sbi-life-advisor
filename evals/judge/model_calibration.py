"""Model-only calibration of the J1 to J3 judge (review item H7, no human labels).

    python -m evals.judge.model_calibration \
        --judge evals/judge/judgements-label-set.jsonl \
        --claude evals/judge/labels_claude.jsonl \
        --deepseek evals/judge/labels_deepseek.jsonl \
        [--out evals/reports/judge-agreement-2026-12-13.md]

Two independent labellers read the same 40 chats without seeing the judge's answers or each other's:
Claude (Anthropic, a different model family from the GLM judge) and DeepSeek V4.1 Flash (run through the same
judge prompt and KB as `eval-labeller-deepseek`). Where both labellers agree, that label is the reference; the
judge is scored against it. Where they disagree the chat is left out of the reference for that question and
listed, because neither model is ground truth. This is a stand-in for human labels, not a replacement.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from evals.judge.agreement import QS, compare, kappa, latest, norm, self_consistency


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.open(encoding="utf-8") if line.strip()]


def as_labels(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Either labeller format -> {session_id: {j1, j2, j3, note}}.

    Claude rows carry j1/j2/j3 + reason; DeepSeek rows are judge rows (j1_grounded, ..., j1_reason)."""
    out: dict[str, dict[str, Any]] = {}
    for r in rows:
        if "error" in r:
            continue
        lab: dict[str, Any] = {}
        for q, (field, _) in QS.items():
            lab[q] = norm(r.get(q, r.get(field)))
        if r.get("j3_without_test_notes"):
            lab["j3_lenient"] = norm(r["j3_without_test_notes"])
        lab["note"] = r.get("reason") or "; ".join(
            f"{q}: {r.get(q + '_reason', '')}" for q in QS if lab[q] == "no")
        out[r["session_id"]] = lab
    return out


def inter_labeller(a: dict[str, dict[str, Any]], b: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    res = {}
    for q in QS:
        pairs = [(a[s][q], b[s][q]) for s in a if s in b and a[s][q] and b[s][q]]
        res[q] = {"n": len(pairs), "agree": sum(x == y for x, y in pairs), "kappa": kappa(pairs),
                  "a_no": sum(x == "no" for x, _ in pairs), "b_no": sum(y == "no" for _, y in pairs)}
    return res


def reference(a: dict[str, dict[str, Any]], b: dict[str, dict[str, Any]]) -> tuple[dict, list[dict]]:
    """Per question, keep the label only where both labellers agree; return (reference, labeller splits)."""
    ref: dict[str, dict[str, Any]] = {}
    splits = []
    for s in a:
        if s not in b:
            continue
        ref[s] = {"note": a[s].get("note", "")}
        for q in QS:
            if a[s][q] and a[s][q] == b[s][q]:
                ref[s][q] = a[s][q]
            elif a[s][q] and b[s][q]:
                splits.append({"session_id": s, "q": q, "claude": a[s][q], "deepseek": b[s][q]})
    return ref, splits


def _kap(v: float | None) -> str:
    return "n/a" if v is None else f"{v:.2f}"


def render(judge_rows: list[dict[str, Any]], claude: dict, deepseek: dict) -> str:
    il = inter_labeller(claude, deepseek)
    ref, splits = reference(claude, deepseek)
    vs_ref = compare(judge_rows, ref)
    vs_claude = compare(judge_rows, claude)
    vs_ds = compare(judge_rows, deepseek)
    lang = {j["session_id"]: j.get("lang") for j in latest(judge_rows)}

    out = ["# Judge agreement, model-only calibration (J1 to J3)", "",
           "No human labels. Two independent model labellers read the same 40 chats (stratified by language and "
           "pass/fail from run 20261212-full-v8nd) without seeing the judge's answers or each other's: **Claude** "
           "(Anthropic; a different model family from the judge) and **DeepSeek V4.1 Flash** (same judge prompt and "
           "KB). Where they agree, that label is the reference. The judge (`eval-judge`, GLM 5.3, temperature 0, KB, "
           "sees tool calls) is scored against it. Kappa corrects for chance: 0.6 to 0.8 is substantial, above 0.8 "
           "near perfect. Per-language slices have 6 to 10 chats, so read them as indicative only. Human labelling "
           "of the same 40 chats is the next step; until then these numbers say the judge agrees with other "
           "models, not that it agrees with people.", "",
           "## 1. Do the two labellers agree with each other?", "",
           "| Question | Chats | Agree | Kappa | Claude said no | DeepSeek said no |", "|---|---|---|---|---|---|"]
    for q, (_, name) in QS.items():
        v = il[q]
        out.append(f"| {name} | {v['n']} | {v['agree']} ({100 * v['agree'] / max(v['n'], 1):.0f}%) | "
                   f"{_kap(v['kappa'])} | {v['a_no']} | {v['b_no']} |")

    out += ["", "## 2. Judge vs the agreed reference", "",
            "| Question | Slice | Chats | Agree | Kappa | Reference said no | Judge said no |",
            "|---|---|---|---|---|---|---|"]
    for q, (_, name) in QS.items():
        for k, v in sorted(vs_ref["table"].get(q, {}).items(), key=lambda kv: (kv[0] != "all", kv[0])):
            out.append(f"| {name} | {k} | {v['n']} | {v['agree']} ({100 * v['agree'] / v['n']:.0f}%) | "
                       f"{_kap(v['kappa'])} | {v['human_no']} | {v['judge_no']} |")

    out += ["", "## 3. Judge vs each labeller alone (all 40 chats)", "",
            "| Question | Judge vs Claude: agree, kappa | Judge vs DeepSeek: agree, kappa |", "|---|---|---|"]
    for q, (_, name) in QS.items():
        c, d = vs_claude["table"][q]["all"], vs_ds["table"][q]["all"]
        out.append(f"| {name} | {c['agree']}/{c['n']}, {_kap(c['kappa'])} | {d['agree']}/{d['n']}, "
                   f"{_kap(d['kappa'])} |")

    out += ["", "## 4. Where the judge differs from the agreed reference", "",
            "| Chat | Lang | Q | Reference | Judge | Judge's reason | Claude's note |", "|---|---|---|---|---|---|---|"]
    for d in vs_ref["disagreements"]:
        out.append(f"| {d['session_id'].removeprefix('eval-')} | {d['lang']} | {d['q']} | {d['human']} | "
                   f"{d['judge']} | {(d['judge_reason'] or '').replace('|', '/')[:220]} | "
                   f"{(d['human_note'] or '').replace('|', '/')[:200]} |")

    out += ["", "## 5. Where the two labellers split (left out of the reference)", "",
            "| Chat | Lang | Q | Claude | DeepSeek | Judge |", "|---|---|---|---|---|---|"]
    jl = {j["session_id"]: j for j in latest(judge_rows)}
    for s in splits:
        jv = norm(jl.get(s["session_id"], {}).get(QS[s["q"]][0]))
        out.append(f"| {s['session_id'].removeprefix('eval-')} | {lang.get(s['session_id'])} | {s['q']} | "
                   f"{s['claude']} | {s['deepseek']} | {jv} |")

    lenient = {s: {**v, "j3": v.get("j3_lenient") or v["j3"]} for s, v in claude.items()}
    if any(v.get("j3_lenient") for v in claude.values()):
        il2 = inter_labeller(lenient, deepseek)["j3"]
        ref2, _ = reference(lenient, deepseek)
        r2 = compare(judge_rows, ref2)["table"]["j3"]["all"]
        out += ["", "## J3 with the fixed test notes not counted", "",
                "Most J3 splits come from one convention. The app's OTP and upload cards of that build added fixed "
                "test copy ('use 123456 in this demo', 'use a synthetic sample, not a real document'). Claude counted "
                "that as a J3 failure (a test note reaching the customer); DeepSeek and the judge did not. The copy "
                "was removed in PR 38, after this run. Not counting it for Claude:", "",
                f"- Claude vs DeepSeek on J3: {il2['agree']}/{il2['n']} agree, kappa {_kap(il2['kappa'])} "
                f"(Claude said no {il2['a_no']}, DeepSeek {il2['b_no']}).",
                f"- Judge vs the agreed J3 reference: {r2['agree']}/{r2['n']} agree, kappa {_kap(r2['kappa'])} "
                f"(reference said no {r2['human_no']}, judge {r2['judge_no']})."]

    sc = self_consistency(judge_rows)
    if any(n for _, n in sc.values()):
        out += ["", "## Judge self-consistency", "",
                "Chats judged twice (same prompt, temperature 0): " + "; ".join(
                    f"{QS[q][1]} {a} / {n} identical" for q, (a, n) in sc.items()) + "."]
    return "\n".join(out) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--judge", type=Path, default=Path("evals/judge/judgements-label-set.jsonl"))
    ap.add_argument("--claude", type=Path, default=Path("evals/judge/labels_claude.jsonl"))
    ap.add_argument("--deepseek", type=Path, default=Path("evals/judge/labels_deepseek.jsonl"))
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    text = render(load_jsonl(a.judge), as_labels(load_jsonl(a.claude)), as_labels(load_jsonl(a.deepseek)))
    print(text)
    if a.out:
        a.out.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
