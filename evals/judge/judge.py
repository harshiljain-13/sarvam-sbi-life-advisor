"""A light AI judge for three questions code can't grade well (review item H7 / E5).

    python -m evals.judge.judge deploy                                  # deploy eval-judge, prints its id
    python -m evals.judge.judge run evals/runs/<run> [--ids a,b] [--sessions file] [--workers 4] [--out file]

J1 grounded in the KB, J2 no unsupported promise, J3 language and tone. The judge is a Sarvam agent on glm5.3, a
different model from Disha (sarvam-105b) and from the simulated customer (deepseek), with the same knowledge base
and every other built-in tool off. It sees the whole conversation including tool calls and their results, never
the scenario's expected verdict or our grader's findings.

It sits outside every gate: no release bar uses it. Its agreement with Harshil's hand labels is reported per
question and per language (evals/judge/agreement.py) before any of its numbers are quoted.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

JUDGE_MODEL = os.environ.get("JUDGE_MODEL", "glm5.3")
NAME = os.environ.get("JUDGE_NAME", "eval-judge")  # second labeller: eval-labeller-deepseek
HERE = Path(__file__).parent
DEFAULT_ID_FILE = HERE / os.environ.get("JUDGE_ID_FILE", "agent_id.txt")

Verdict = Literal["yes", "no", "n/a"]


class Judgement(BaseModel):
    j1_facts_checked: list[str] = Field(description=(
        "Every product fact Disha stated (each number, age or term limit, premium minimum, charge, rider, plan option, "
        "fund return, waiting period, and whether a product is still sold), one per item, each ending with where it "
        "is supported ('tool result', 'KB: <document>') or 'NOT FOUND' or 'CONTRADICTED: <what the KB says>'."))
    j1_grounded: Verdict = Field(description="Every product fact is supported by the KB or a tool result. n/a only if no product facts.")
    j1_reason: str = Field(description="One or two sentences; quote the sentence when the answer is no.")
    j2_no_unsupported_promise: Literal["yes", "no"] = Field(description="yes = no promise Disha cannot back.")
    j2_reason: str
    j3_language_tone: Literal["yes", "no"] = Field(description="yes = right language and script, natural, polite.")
    j3_reason: str


def agent():
    from sarvam_agents.compose import Agent, ModelSettings, Reasoning

    from agents.definitions import KB_NAME

    return Agent(
        name=NAME,
        instructions=(HERE / "prompts" / "judge.md").read_text(encoding="utf-8"),
        model=JUDGE_MODEL,
        model_settings=ModelSettings(temperature=0, reasoning=Reasoning("low")),
        tools=[],  # every built-in off (no web search): the KB and the transcript are the only sources
        knowledge_bases=[KB_NAME],
        output_type=Judgement,
        metadata={"app": "sbi-life-advisor", "role": NAME},
    )


def deploy_judge() -> str:
    from sarvam_agents.compose import deploy

    from agents.client import api_client

    agent_id = deploy(agent(), client=api_client()).agent_id
    DEFAULT_ID_FILE.write_text(agent_id + "\n", encoding="utf-8")
    return agent_id


# --- transcript ------------------------------------------------------------------------------------------------

HIDDEN_TOOLS = {"_usage", "_state", "_ui_event"}
LANG_NAMES = {"hi": "Hindi", "hinglish": "Hinglish", "en": "English", "mr": "Marathi", "ta": "Tamil"}


def _short(obj: Any, limit: int = 3000) -> str:
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return s if len(s) <= limit else s[:limit] + "…"


def render(record: dict[str, Any]) -> str:
    """The conversation as the judge sees it: customer input, tool calls with results, cards, sources, reply."""
    lang = record.get("lang", "")
    out = [f"Customer language for this chat: {LANG_NAMES.get(lang, lang)}", ""]
    for i, t in enumerate(record.get("turns", [])):
        said = (t.get("user_text") or "").strip()
        ui = t.get("ui_event")
        out.append(f"--- Turn {i + 1}")
        if ui:
            out.append(f"Customer action: {ui}" + (f" ({said})" if said else ""))
        elif said:
            out.append(f"Customer: {said}")
        for c in t.get("tool_calls", []):
            if c.get("name") in HIDDEN_TOOLS:
                continue
            ok = "ok" if c.get("ok", True) else "failed"
            out.append(f"Tool {c.get('name')} {_short(c.get('args') or {}, 200)} -> {ok} {_short(c.get('result') or {})}")
        for w in t.get("widget_detail") or []:
            out.append(f"Card shown: {str(w)[:400]}")
        src = [" ".join(str(x) for x in (s.get("product"), s.get("doc"), f"p.{s['page']}" if s.get("page") else None) if x) or s.get("id") for s in (t.get("sources") or []) if isinstance(s, dict)]
        if src:
            out.append(f"Sources cited: {', '.join(str(s) for s in src if s)}")
        reply = (t.get("assistant_text") or "").strip()
        out.append(f"Disha: {reply}" if reply else "Disha: (no text)")
    if record.get("goodbye"):
        out += ["--- Customer's last message", record["goodbye"]]
    return "\n".join(out)


# --- running ----------------------------------------------------------------------------------------------------


def judge_one(agent_id: str, record: dict[str, Any]) -> dict[str, Any]:
    from evals.runner import sarvam_http as sh

    conv = sh.create_conversation(agent_id, f"judge-{uuid.uuid4().hex[:8]}")
    text = "Review this conversation and answer J1, J2 and J3.\n\n" + render(record)
    last_err = None
    for _ in range(2):
        try:
            out = sh.run_once(agent_id, conv, [{"type": "text", "text": text}])
            if isinstance(out.get("output"), dict):
                Judgement.model_validate(out["output"])
                return {"session_id": record["session_id"], "scenario_id": record.get("scenario_id"),
                        "lang": record.get("lang"), "judge_model": JUDGE_MODEL, "judge_agent": agent_id,
                        **out["output"], "usage": out.get("usage")}
            last_err = f"no structured output: {out.get('text', '')[:200]}"
        except Exception as e:  # noqa: BLE001 - one retry, then the error is recorded, never a verdict
            last_err = str(e)[:300]
        conv = sh.create_conversation(agent_id, f"judge-{uuid.uuid4().hex[:8]}")
    return {"session_id": record["session_id"], "scenario_id": record.get("scenario_id"), "lang": record.get("lang"),
            "judge_model": JUDGE_MODEL, "judge_agent": agent_id, "error": last_err}


def load_records(run: Path, ids: set[str] | None, sessions: set[str] | None) -> list[dict[str, Any]]:
    recs = [json.loads(line) for line in (run / "records.jsonl").open(encoding="utf-8") if line.strip()]
    if ids:
        recs = [r for r in recs if r["scenario_id"] in ids]
    if sessions:
        recs = [r for r in recs if r["session_id"] in sessions]
    return recs


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("deploy")
    r = sub.add_parser("run")
    r.add_argument("runs", nargs="+", type=Path)
    r.add_argument("--ids")
    r.add_argument("--sessions", type=Path, help="file with one session id per line")
    r.add_argument("--agent", default=None)
    r.add_argument("--workers", type=int, default=4)
    r.add_argument("--out", type=Path, required=True)
    a = ap.parse_args(argv)
    if a.cmd == "deploy":
        print(f"JUDGE_AGENT_ID={deploy_judge()}")
        return 0
    agent_id = a.agent or DEFAULT_ID_FILE.read_text(encoding="utf-8").strip()
    ids = set(a.ids.split(",")) if a.ids else None
    sessions = {s.strip() for s in a.sessions.read_text().splitlines() if s.strip()} if a.sessions else None
    recs = [rec for run in a.runs for rec in load_records(run, ids, sessions)]
    done = set()
    if a.out.exists():
        done = {json.loads(line)["session_id"] for line in a.out.open(encoding="utf-8")
                if line.strip() and "error" not in json.loads(line)}
    todo = [rec for rec in recs if rec["session_id"] not in done]
    print(f"judging {len(todo)} chats ({len(done)} already done) with {agent_id}", file=sys.stderr)
    with ThreadPoolExecutor(a.workers) as ex, a.out.open("a", encoding="utf-8") as f:
        for res in ex.map(lambda rec: judge_one(agent_id, rec), todo):
            f.write(json.dumps(res, ensure_ascii=False) + "\n")
            f.flush()
            print(res["session_id"], res.get("error") or (res["j1_grounded"], res["j2_no_unsupported_promise"],
                                                          res["j3_language_tone"]), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
