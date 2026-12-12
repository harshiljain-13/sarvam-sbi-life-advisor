"""Judge vs human agreement on J1 to J3, per question and per language (review item H7, industry-standard check).

    python -m evals.judge.agreement evals/judge/judgements-label-set.jsonl evals/judge/human_labels.json \
        [--out evals/reports/judge-agreement-<date>.md]

human_labels.json is the export of the labelling page: {session_id: {j1, j2, j3, note}} with "yes", "no", "na".
Reports raw agreement and Cohen's kappa (chance-corrected) per question, overall and by language, plus every
disagreement. No ECE or AUROC: at 40 labels that is noise (deep calibration is a later task).
"""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

QS = {"j1": ("j1_grounded", "J1 grounded"), "j2": ("j2_no_unsupported_promise", "J2 no unsupported promise"),
      "j3": ("j3_language_tone", "J3 language and tone")}


def norm(v: Any) -> str | None:
    if v is None:
        return None
    v = str(v).strip().lower().replace("/", "")
    return {"yes": "yes", "no": "no", "na": "na"}.get(v)


def kappa(pairs: list[tuple[str, str]]) -> float | None:
    n = len(pairs)
    if n == 0:
        return None
    cats = sorted({a for a, _ in pairs} | {b for _, b in pairs})
    po = sum(a == b for a, b in pairs) / n
    pe = sum((sum(a == c for a, _ in pairs) / n) * (sum(b == c for _, b in pairs) / n) for c in cats)
    if pe == 1:
        return 1.0 if po == 1 else 0.0
    return (po - pe) / (1 - pe)


def latest(judged: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The last good judgement per chat (a chat judged twice keeps the later one)."""
    last: dict[str, dict[str, Any]] = {}
    for j in judged:
        if "error" not in j:
            last[j["session_id"]] = j
    return list(last.values())


def self_consistency(judged: list[dict[str, Any]]) -> dict[str, tuple[int, int]]:
    """Chats judged more than once: how often the first and last answer match, per question."""
    runs: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for j in judged:
        if "error" not in j:
            runs[j["session_id"]].append(j)
    rep = [v for v in runs.values() if len(v) > 1]
    return {q: (sum(norm(v[0][f]) == norm(v[-1][f]) for v in rep), len(rep)) for q, (f, _) in QS.items()}


def compare(judged: list[dict[str, Any]], human: dict[str, dict[str, Any]]) -> dict[str, Any]:
    judged = latest(judged)
    rows: dict[str, dict[str, list[tuple[str, str]]]] = defaultdict(lambda: defaultdict(list))
    disagreements = []
    for j in judged:
        h = human.get(j["session_id"])
        if not h or "error" in j:
            continue
        for q, (field, _) in QS.items():
            hv, jv = norm(h.get(q)), norm(j.get(field))
            if hv is None or jv is None:
                continue
            for key in ("all", j.get("lang") or "?"):
                rows[q][key].append((hv, jv))
            if hv != jv:
                disagreements.append({"session_id": j["session_id"], "lang": j.get("lang"), "q": q, "human": hv,
                                      "judge": jv, "judge_reason": j.get(field.split("_")[0] + "_reason"),
                                      "human_note": h.get("note", "")})
    table = {q: {k: {"n": len(v), "agree": sum(a == b for a, b in v), "kappa": kappa(v),
                     "human_no": sum(a == "no" for a, _ in v), "judge_no": sum(b == "no" for _, b in v)}
                 for k, v in by.items()} for q, by in rows.items()}
    return {"table": table, "disagreements": disagreements}


def render(res: dict[str, Any]) -> str:
    out = ["# Judge vs human agreement (J1 to J3)", "",
           "Judge: `eval-judge` on glm5.3, temperature 0, same KB as Disha, sees tool calls; never sees the grader's "
           "verdict. Human: Harshil's labels from the labelling page. Kappa corrects for chance; by convention 0.6 "
           "to 0.8 is substantial and above 0.8 near perfect. With 6 to 10 chats per language, per-language kappa "
           "is indicative only.", "",
           "| Question | Slice | Chats | Agree | Kappa | Human said no | Judge said no |", "|---|---|---|---|---|---|---|"]
    for q, (_, name) in QS.items():
        for k, v in sorted(res["table"].get(q, {}).items(), key=lambda kv: (kv[0] != "all", kv[0])):
            kap = "n/a" if v["kappa"] is None else f"{v['kappa']:.2f}"
            out.append(f"| {name} | {k} | {v['n']} | {v['agree']} ({100 * v['agree'] / v['n']:.0f}%) | {kap} | "
                       f"{v['human_no']} | {v['judge_no']} |")
    out += ["", "## Disagreements", "", "| Chat | Lang | Q | Human | Judge | Judge's reason | Human note |",
            "|---|---|---|---|---|---|---|"]
    for d in res["disagreements"]:
        out.append(f"| {d['session_id'].removeprefix('eval-')} | {d['lang']} | {d['q']} | {d['human']} | "
                   f"{d['judge']} | {(d['judge_reason'] or '').replace('|', '/')[:220]} | "
                   f"{(d['human_note'] or '').replace('|', '/')[:160]} |")
    return "\n".join(out) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("judged", type=Path)
    ap.add_argument("human", type=Path)
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    judged = [json.loads(line) for line in a.judged.open(encoding="utf-8") if line.strip()]
    human = json.loads(a.human.read_text(encoding="utf-8"))
    res = compare(judged, human)
    text = render(res)
    sc = self_consistency(judged)
    if any(n for _, n in sc.values()):
        text += "\n## Judge self-consistency\n\nChats judged twice (same prompt, temperature 0): " + "; ".join(
            f"{QS[q][1]} {a} / {n} identical" for q, (a, n) in sc.items()) + ".\n"
    print(text)
    if a.out:
        a.out.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
