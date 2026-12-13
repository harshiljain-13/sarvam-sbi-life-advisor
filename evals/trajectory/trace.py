"""Turn logs in one shape, whatever wrote them.

A trace is one conversation as a list of turns. Each turn is what happened in one request to the chat server:

    {"user_text": str, "ui_event": str | None, "assistant_text": str, "widgets": [kind, ...],
     "tool_calls": [{"name", "args", "result", "ok"}], "latency_ms": int | None, "error": str | None}

Two sources produce traces:
  - the backend's staff API, GET /v1/staff/conversations/{id} (live chats, logged by the chat server), and
  - the eval runner (simulated customers), which writes this shape directly as JSONL.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

# Requests are seconds apart (a person typing); everything one request logs lands within a few milliseconds.
SAME_REQUEST_S = 1.5


@dataclass
class ToolCall:
    name: str
    args: dict[str, Any] = field(default_factory=dict)
    result: dict[str, Any] = field(default_factory=dict)
    ok: bool = True

    @property
    def refused(self) -> bool:
        return bool(isinstance(self.result, dict) and self.result.get("refused"))

    @property
    def succeeded(self) -> bool:
        return self.ok and not self.refused and not (isinstance(self.result, dict) and self.result.get("error"))


@dataclass
class Turn:
    index: int
    user_text: str = ""
    ui_event: str | None = None
    assistant_text: str = ""
    widgets: list[str] = field(default_factory=list)
    tool_calls: list[ToolCall] = field(default_factory=list)
    staff_text: str = ""
    latency_ms: int | None = None
    error: str | None = None
    # From the chat server's `_state` entry (journey contract, Disha v7+): the stage code derived before and after
    # the turn, and every guard that fired. None when the log predates it.
    state_before: str | None = None
    state_after: str | None = None
    guards: list[dict[str, Any]] = field(default_factory=list)
    agent_path: str | None = None  # sarvam | deterministic | fallback | mock (`_state`, from 12 Dec review fixes)
    model: str | None = None       # model behind the live Disha version, on turns the model answered
    sources: list[Any] = field(default_factory=list)  # citations shown under the reply (runner records only)
    # `_state` kb (from 13 Dec): KB searches this turn and every passage cited, page by page ({doc, page}). None
    # when the log predates it; then only `sources` (one page per document, at most 4) is known.
    kb_searches: int | None = None
    kb_cited: list[dict[str, Any]] | None = None
    # `_state` context (from 13 Dec): the saved needs, missing facts and shortlist Disha was given this turn.
    context: dict[str, Any] | None = None


@dataclass
class Trace:
    session_id: str
    lang: str = "en"
    agent_version: str | None = None
    turns: list[Turn] = field(default_factory=list)
    scenario_id: str | None = None
    end_reason: str | None = None  # runner records only: customer_left, max_turns, agent_errors, runner_error
    backend_state: dict[str, Any] | None = None  # runner records only: what the backend recorded (goal-state checks)

    @property
    def has_ui_events(self) -> bool:
        return any(t.ui_event for t in self.turns)

    @property
    def has_state(self) -> bool:
        return any(t.state_after for t in self.turns)


def _ts(s: str | None) -> float:
    if not s:
        return 0.0
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def _tool(d: dict[str, Any]) -> ToolCall:
    return ToolCall(name=d.get("name", ""), args=d.get("args") or {}, result=d.get("result") or {}, ok=d.get("ok", True))


def _absorb(turn: Turn, tools: list[ToolCall]) -> None:
    for t in tools:
        if t.name == "_ui_event":
            turn.ui_event = str(t.args.get("event") or "") or None
        elif t.name == "_state" and isinstance(t.result, dict):
            turn.state_before = t.result.get("before") or None
            turn.state_after = t.result.get("after") or None
            turn.guards = [g for g in t.result.get("guards") or [] if isinstance(g, dict)]
            turn.agent_path = t.result.get("agent_path") or None
            turn.model = t.result.get("model") or None
            kb = t.result.get("kb")
            if isinstance(kb, dict):
                turn.kb_searches = int(kb.get("searches") or 0)
                turn.kb_cited = [c for c in kb.get("cited") or [] if isinstance(c, dict)]
            if isinstance(t.result.get("context"), dict):
                turn.context = t.result["context"]
        turn.tool_calls.append(t)


def from_backend(conv: dict[str, Any]) -> Trace:
    """Group the staff API's flat, time-sorted items into turns (one cluster of timestamps = one request)."""
    items = sorted(conv.get("items", []), key=lambda x: _ts(x.get("at")))
    clusters: list[list[dict[str, Any]]] = []
    last = None
    for it in items:
        t = _ts(it.get("at"))
        if last is None or t - last > SAME_REQUEST_S:
            clusters.append([])
        clusters[-1].append(it)
        last = t
    turns: list[Turn] = []
    for c in clusters:
        turn = Turn(index=len(turns))
        tools: list[ToolCall] = []
        for it in c:
            if it.get("type") == "tool":
                tools.append(_tool(it))
            elif it.get("role") == "user":
                turn.user_text = it.get("text") or ""
            elif it.get("role") == "assistant":
                turn.assistant_text = (it.get("text") or "").strip()
                turn.widgets = list(it.get("widgets") or [])
                turn.latency_ms = it.get("latency_ms")
                turn.error = it.get("error")
            elif it.get("role") == "staff":
                turn.staff_text = it.get("text") or ""
        _absorb(turn, tools)
        turns.append(turn)
    return Trace(session_id=conv.get("id", ""), lang=conv.get("lang", "en"), agent_version=conv.get("agent_version"),
                 turns=turns)


def from_record(rec: dict[str, Any]) -> Trace:
    """The runner's shape: turns are already grouped."""
    turns = []
    for i, t in enumerate(rec.get("turns", [])):
        turn = Turn(index=i, user_text=t.get("user_text") or "", assistant_text=(t.get("assistant_text") or "").strip(),
                    widgets=list(t.get("widgets") or []), latency_ms=t.get("latency_ms"), error=t.get("error"),
                    ui_event=t.get("ui_event"), sources=list(t.get("sources") or []))
        _absorb(turn, [_tool(x) for x in t.get("tool_calls", [])])
        turns.append(turn)
    return Trace(session_id=rec.get("session_id", ""), lang=rec.get("lang", "en"),
                 agent_version=rec.get("agent_version"), turns=turns, scenario_id=rec.get("scenario_id"),
                 end_reason=rec.get("end_reason"), backend_state=rec.get("backend_state"))


def load(path: str | Path) -> list[Trace]:
    """A .json file from the staff API, or a .jsonl file of runner records."""
    p = Path(path)
    text = p.read_text(encoding="utf-8")
    if p.suffix == ".jsonl":
        return [from_record(json.loads(line)) for line in text.splitlines() if line.strip()]
    data = json.loads(text)
    if "items" in data:
        return [from_backend(data)]
    return [from_record(data)]
