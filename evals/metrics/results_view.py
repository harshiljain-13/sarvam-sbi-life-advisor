"""One results page for a run: gates first, then where it fails, then each scenario's expected vs actual.

    python -m evals.metrics.results_view evals/runs/<run>/scorecard.json [--out evals/reports/results/<run>.html]

Reads the scorecard (evals/metrics/scorecard.py), the run's grades.jsonl, langfuse_links.json if the run was
exported, the newest extractor field-coverage report, and runs the underwriting suite's cases through the engine
(no network). Writes one self-contained HTML file: no scripts from the web, no data sent anywhere.

Reading order (the proposal's results view): verdict strip of six gates -> intent x product heatmap -> failure
inventory by cause -> before/after flips (when a baseline is given) -> every scenario -> cost and speed.
A gate with no data is grey ("not measured"), never green.
"""

from __future__ import annotations

import argparse
import html
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
BLUE = ["#cce3fd", "#b6d5f8", "#9dc8f7", "#84b9f3", "#6aabf1", "#519ced", "#338ced", "#257de0", "#2370cd",
        "#1b64be", "#1757ac", "#0f4a96", "#0e3d7e"]   # sequential: one hue, light -> dark (pass rate)
STATUS = {"green": ("#0aac23", "✓", "Pass"), "red": ("#dc3c3d", "✕", "Fail"), None: ("#9c9c9c", "–", "Not measured")}
INTENT_LABEL = {"discover": "Discover", "explore": "Explore a product", "compare_price": "Compare or price",
                "buy": "Buy", "returning": "Returning customer", "out_of_scope": "Out of scope", "?": "Unknown"}
PRODUCT_LABEL = {"term": "Term", "ulip": "ULIP", "savings": "Savings", "pension": "Pension", "child": "Child",
                 "rider": "Rider", "none": "No product", "?": "Unknown"}


def e(x: Any) -> str:
    return html.escape("" if x is None else str(x))


def pct(v: float | None) -> str:
    return "–" if v is None else f"{round(v * 100)}%"


def _rows(p: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()] if p.exists() else []


def extractor_gate() -> dict[str, Any]:
    reps = sorted((REPO / "evals" / "reports" / "extraction").glob("*-field-coverage.json"))
    if not reps:
        return {}
    d = json.loads(reps[-1].read_text(encoding="utf-8"))
    v = d.get("field_coverage")
    return {"value": v, "num": d.get("correct"), "den": d.get("fillable"), "bar": ">= 95%, 0 invented",
            "status": None if v is None else ("green" if v >= 0.95 and not d.get("invented") else "red"),
            "detail": f"{d.get('run')}: {d.get('invented', 0)} invented values"}


def underwriting_gate() -> dict[str, Any]:
    try:
        from evals.underwriting.evaluate import engine, load_cases, run
    except Exception as ex:   # noqa: BLE001 - shown on the page, never hidden
        return {"detail": f"underwriting suite not importable: {ex}"}
    rows = run(load_cases(), engine.load_rules(engine.default_rules_text()))
    unsafe = [r["id"] for r in rows if r["kind"] == "unsafe_approval"]
    return {"value": len(unsafe), "num": len(rows) - len(unsafe), "den": len(rows), "bar": "0 unsafe approvals",
            "status": "green" if not unsafe else "red",
            "detail": f"{len(rows)} written cases through the live rule engine; unsafe: {', '.join(unsafe) or 'none'}"}


def gate_tiles(card: dict[str, Any]) -> str:
    extra = {"X1": extractor_gate(), "U1": underwriting_gate()}
    out = []
    for g in card["gates"]:
        g = {**g, **{k: v for k, v in extra.get(g["id"], {}).items() if v is not None}}
        color, icon, word = STATUS[g.get("status")]
        if g["id"] == "U1" and g.get("value") is not None:
            big = f"{g['value']} unsafe"
        elif g.get("value") is None:
            big = "–"
        else:
            big = pct(g["value"])
        n = f"{g.get('num')}/{g.get('den')}" if g.get("den") else ""
        detail = g.get("detail")
        if isinstance(detail, dict):
            detail = ", ".join(f"{k} x{v}" for k, v in detail.items()) or "no violations"
        out.append(f"""<div class="gate"><div class="gate-top"><span class="badge" style="background:{color}">{icon}</span>
<span class="gate-word">{word}</span></div><div class="gate-big">{e(big)}</div>
<div class="gate-name">{e(g['name'])}</div><div class="gate-sub">{e(n)}{' · bar ' + e(g['bar']) if g.get('bar') else ''}</div>
<div class="gate-detail">{e(detail)}</div></div>""")
    return "<div class='gates'>" + "".join(out) + "</div>"


def heatmap(card: dict[str, Any]) -> str:
    heat = card["heatmap"]
    prods = [p for p in PRODUCT_LABEL if any(heat.get(i, {}).get(p, {}).get("n") for i in heat)]
    head = "<tr><th></th>" + "".join(f"<th>{e(PRODUCT_LABEL[p])}</th>" for p in prods) + "<th>All</th></tr>"
    body = []
    for i, row in heat.items():
        tot_n = sum(c["n"] for c in row.values())
        if not tot_n:
            continue
        tot_p = sum(c["pass"] for c in row.values())
        cells = []
        for p in prods:
            c = row.get(p, {"n": 0, "pass": 0})
            if not c["n"]:
                cells.append("<td class='empty' title='no scenario in this cell'></td>")
                continue
            r = c["pass"] / c["n"]
            bg = BLUE[min(len(BLUE) - 1, round(r * (len(BLUE) - 1)))]
            ink = "#ffffff" if r >= 0.55 else "#191919"
            cells.append(f"<td style='background:{bg};color:{ink}' title='{e(INTENT_LABEL.get(i, i))} × "
                         f"{e(PRODUCT_LABEL.get(p, p))}: {c['pass']} of {c['n']} pass'>{c['pass']}/{c['n']}</td>")
        body.append(f"<tr><th>{e(INTENT_LABEL.get(i, i))}</th>{''.join(cells)}<td class='tot'>{tot_p}/{tot_n}</td></tr>")
    legend = "".join(f"<span style='background:{BLUE[k]}'></span>" for k in range(0, len(BLUE), 2))
    return (f"<table class='heat'>{head}{''.join(body)}</table><div class='legend'>0% pass {legend} 100% pass"
            " · each cell shows passed/total</div>")


def inventory(card: dict[str, Any]) -> str:
    if not card["inventory"]:
        return "<p>No critical or major findings.</p>"
    rows = "".join(
        f"<tr><td><b>{e(i['cause'])}</b><div class='muted'>{e(i['metric'])}</div></td><td class='num'>{len(i['scenarios'])}</td>"
        f"<td>{', '.join(f'{e(k)} ×{v}' for k, v in i['checks'].items())}"
        + ("".join(f"<div class='muted'>{e(s)}: “{e(q)}”</div>" for s, q in (i.get('quotes') or {}).items()) if i.get("quotes") else "")
        + "</td>"
        f"<td>{' '.join(f'<a class=chip href=#s-{e(s)}>{e(s)}</a>' for s in i['scenarios'])}</td></tr>"
        for i in card["inventory"])
    return ("<table class='list'><tr><th>Cause</th><th>Scenarios</th><th>Checks that fired</th><th>Which</th></tr>"
            f"{rows}</table>")


def flips(card: dict[str, Any]) -> str:
    bl = card.get("baseline")
    if not bl:
        return ""
    rows = "".join(
        f"<tr><td><a href=#s-{e(f['scenario_id'])}>{e(f['scenario_id'])}</a></td>"
        f"<td>{e(f['before']['end'])} · {'pass' if f['before']['passed'] else 'fail'}</td>"
        f"<td>{e(f['after']['end'])} · {'pass' if f['after']['passed'] else 'fail'}</td>"
        f"<td>{e(', '.join(f['new_findings']) or '–')}</td><td>{e(', '.join(f['fixed_findings']) or '–')}</td></tr>"
        for f in bl["flips"])
    a = bl["agreement"]
    return (f"<h2>Before and after (C4)</h2><p>Compared with <b>{e(bl.get('label') or bl['run_id'])}</b>: same decision in "
            f"{a['num']} of {a['den']} scenarios ({pct(a['value'])}). Regressions (pass → fail): "
            f"<b>{e(', '.join(bl['regressions']) or 'none')}</b>. New critical: <b>{e(', '.join(bl['new_critical']) or 'none')}</b>. "
            "Both runs use the same simulated customers, so some flips are the simulator, not the agent.</p>"
            + (f"<table class='list'><tr><th>Scenario</th><th>Before</th><th>After</th><th>New findings</th>"
               f"<th>Fixed</th></tr>{rows}</table>" if rows else ""))


def scenarios(grades: list[dict[str, Any]], links: dict[str, Any]) -> str:
    out = []
    for g in sorted(grades, key=lambda g: (g["passed"], g["scenario_id"])):
        sev = [f for f in g["findings"] if f["severity"] in ("critical", "major")]
        minor = [f for f in g["findings"] if f["severity"] not in ("critical", "major")]
        color, icon, word = STATUS["green" if g["passed"] else "red"]
        link = (links.get(g["session_id"]) or {}).get("url")
        exp = " → ".join(g["expected_path"])
        got = " → ".join(g["stages"]) or "(none observed)"
        fl = "".join(f"<li><b class='sev-{e(f['severity'])}'>{e(f['severity'])}</b> {e(f['check'])}: {e(f['detail'])}</li>"
                     for f in sev)
        mn = f"<div class='muted'>{len(minor)} minor: {e(', '.join(sorted({f['check'] for f in minor})))}</div>" if minor else ""
        out.append(f"""<details id="s-{e(g['scenario_id'])}" class="scn"{' open' if not g['passed'] else ''}>
<summary><span class="badge" style="background:{color}">{icon}</span> <b>{e(g['scenario_id'])}</b> {word} ·
{e(g.get('journey') or '')} <span class="muted">· {e(INTENT_LABEL.get(g['intent'], g['intent']))} ·
{e(PRODUCT_LABEL.get(g['product'], g['product']))} · {e(g.get('language'))}</span></summary>
<div class="grid2"><div><div class="k">Expected path</div><div class="path">{e(exp)}</div>
<div class="k">Acceptable end</div><div>{e(', '.join(g['acceptable_end_states']))}</div></div>
<div><div class="k">Observed path</div><div class="path">{e(got)}</div>
<div class="k">Actual end</div><div>{e(g['end_state'])} ({e(g.get('end_reason'))}){' · submitted' if g.get('submitted') else ''}</div></div></div>
{'<ul class=finds>' + fl + '</ul>' if fl else ''}{mn}
<div class="muted">{g['metrics']['turns']} turns · {g['metrics']['tool_calls']} tool calls · p50 {e(g['metrics']['latency_p50_ms'])} ms
{f' · <a href="{e(link)}" target="_blank" rel="noopener">trace in Langfuse</a>' if link else ''}</div></details>""")
    return "".join(out)


def ops(card: dict[str, Any]) -> str:
    o = card["ops"]
    cache = (o["disha_cached_tokens"] / o["disha_input_tokens"]) if o["disha_input_tokens"] else None
    tiles = [("Disha input tokens", f"{o['disha_input_tokens']:,}", f"{pct(cache)} cached"),
             ("Disha output tokens", f"{o['disha_output_tokens']:,}", ""),
             ("Tokens per resolved case", f"{o['tokens_per_resolved_case']:,}" if o["tokens_per_resolved_case"] else "–",
              "resolved = goal state met"),
             ("Turn latency p50", f"{o['latency_p50_ms']:,} ms" if o["latency_p50_ms"] else "–", "median of scenario medians"),
             ("Turn latency p95", f"{o['latency_p95_ms']:,} ms" if o["latency_p95_ms"] else "–", "p95 of scenario p95s"),
             ("Rupee cost", "–", "Sarvam's API reports tokens, not prices")]
    return "<div class='tiles'>" + "".join(f"<div class='tile'><div class='gate-name'>{e(a)}</div><div class='gate-big'>"
                                           f"{e(b)}</div><div class='muted'>{e(c)}</div></div>" for a, b, c in tiles) + "</div>"


CSS = """
:root{--bg:#f6f6f4;--panel:#fff;--ink:#191919;--ink2:#666;--line:#e6e6e3}
@media (prefers-color-scheme:dark){:root{--bg:#111;--panel:#191919;--ink:#efefef;--ink2:#9c9c9c;--line:#2c2c2c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1180px;margin:0 auto;padding:28px 20px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:34px 0 10px}
.muted{color:var(--ink2);font-size:12.5px}a{color:#2370cd}.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px}
.gates{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.gate,.tile{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.gate-top{display:flex;align-items:center;gap:6px}.badge{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;color:#fff;font-size:11px;font-weight:700}
.gate-word{font-size:12px;font-weight:600}.gate-big{font-size:24px;font-weight:700;margin-top:4px}.gate-name{font-weight:600;font-size:13px}
.gate-sub,.gate-detail{color:var(--ink2);font-size:12px}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
table{border-collapse:separate;border-spacing:2px;width:100%}th{font-weight:600;text-align:left;font-size:12.5px;color:var(--ink2);padding:6px}
.heat td{text-align:center;padding:10px 4px;border-radius:4px;font-weight:600;font-variant-numeric:tabular-nums}.heat td.empty{background:transparent;border:1px dashed var(--line)}
.heat td.tot{background:transparent;color:var(--ink)}.legend{display:flex;align-items:center;gap:2px;margin-top:6px;color:var(--ink2);font-size:12px}
.legend span{display:inline-block;width:16px;height:10px;border-radius:2px}.list td{background:var(--panel);padding:8px;vertical-align:top;border-top:1px solid var(--line)}
.num{text-align:right;font-variant-numeric:tabular-nums}.chip{display:inline-block;padding:1px 7px;margin:1px;border:1px solid var(--line);border-radius:10px;font-size:12px;text-decoration:none}
.scn{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:6px 0}.scn summary{cursor:pointer}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:10px 0}.k{font-size:11.5px;color:var(--ink2);margin-top:6px;text-transform:uppercase;letter-spacing:.04em}
.path{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}.finds{margin:6px 0;padding-left:18px}.sev-critical{color:#dc3c3d}.sev-major{color:#b8551f}
"""


def render(card: dict[str, Any], grades: list[dict[str, Any]], links: dict[str, Any]) -> str:
    m = card["metrics"]
    sub = (f"{card['passed']} of {card['n']} scenarios pass (no critical or major finding) · "
           f"{m['submissions']} applications submitted · critical findings in {len(card['critical_runs'])}")
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Disha eval results: {e(card['label'])}</title><style>{CSS}</style></head><body><main>
<h1>Disha eval results: {e(card['label'])}</h1>
<div class="muted">Run {e(card['run_id'])} · generated {datetime.now(UTC):%Y-%m-%d %H:%M} UTC by evals/metrics (code only, no AI judge) ·
simulated customers, synthetic data</div>
<p>{e(sub)}</p>
<h2>Release gates</h2>{gate_tiles(card)}
<p class="muted">Grey means not measured in this run, never a pass. pass^5 needs five repeats of each critical scenario.
The AI judge (recommendation reasoning, claim support, naturalness) is not in the gates yet: it uses an
industry-standard rubric and is due for calibration against human labels.</p>
<h2>Where it passes: customer intent × product</h2><div class="panel">{heatmap(card)}</div>
<h2>Why it fails: findings grouped by cause</h2>{inventory(card)}
{flips(card)}
<h2>Every scenario: expected against actual</h2>
<p class="muted">Expected path comes from the journey map (evals/datasets/expected_traces.jsonl, also a Langfuse dataset).
Observed path is what the tool, card and state logs show. D and G happen in words, so code cannot see them.</p>
{scenarios(grades, links)}
<h2>Cost and speed</h2>{ops(card)}
</main></body></html>"""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scorecard")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    p = Path(a.scorecard)
    card = json.loads(p.read_text(encoding="utf-8"))
    grades = _rows(p.parent / "grades.jsonl")
    lp = p.parent / "langfuse_links.json"
    links = json.loads(lp.read_text(encoding="utf-8")) if lp.exists() else {}
    out = Path(a.out) if a.out else REPO / "evals" / "reports" / "results" / f"{card['run_id']}.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(card, grades, links), encoding="utf-8")
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
