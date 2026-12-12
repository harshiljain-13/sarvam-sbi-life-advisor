"""Tests for the failure-cause analysis (no model calls, no run files)."""

from evals.metrics import failure_causes as fc


def _grade(checks, passed=False, end="E07", turn=0, detail=""):
    return {"session_id": "eval-J01-01-abc", "scenario_id": "J01-01", "passed": passed, "end_state": end,
            "findings": [{"check": c, "severity": "major", "turn": turn, "detail": detail} for c in checks]}


def test_end_state_failures_are_never_guessed():
    assert fc.rule_cause(_grade(["end_state"]), None) == "unlabelled"


def test_turn_error_is_infra_even_with_other_findings():
    assert fc.rule_cause(_grade(["grounding_gold_missed", "turn_error"]), None) == "infra"


def test_best_fit_mismatch_with_devanagari_name_is_grader_wrong():
    rec = {"turns": [{"assistant_text": "स्मार्ट शील्ड प्लस सबसे सही है; विकल्प eShield Insta है।"}]}
    g = _grade(["best_fit_mismatch"], detail="cards rank smart-shield-plus first but the reply talks about ['eshield-insta']")
    assert fc.rule_cause(g, rec) == "grader_wrong"
    rec2 = {"turns": [{"assistant_text": "eShield Insta is best for you."}]}
    assert fc.rule_cause(g, rec2) == "model_wrong"


def test_hand_label_by_session_or_scenario_end():
    labels = {"J01-01-abc": {"cause": "app_gap"}, "J02-01@E01": {"cause": "scenario_bad"}}
    assert fc.label_for(labels, "eval-J01-01-abc", "J01-01", "E07")["cause"] == "app_gap"
    assert fc.label_for(labels, "eval-J02-01-zzz", "J02-01", "E01")["cause"] == "scenario_bad"
    assert fc.label_for(labels, "eval-J02-01-zzz", "J02-01", "E07") is None


def test_callback_rule():
    def rec(note, text=""):
        return {"turns": [{"sim_note": note, "user_text": text,
                           "tool_calls": [{"name": "request_human_callback", "ok": True}]}]}
    assert fc.rule_callback(rec("Third maths error; asking for a human"), {}) == "forced"
    assert fc.rule_callback(rec("Asks about brother's application"), {}) == "needed"
    assert fc.rule_callback(rec("Happy with the plan"), {}) == "gave_up"
    assert fc.rule_callback(rec("Fine"), {"twist": "T12 Asks for a human"}) == "needed"


def test_labels_file_loads_and_uses_known_causes():
    labels = fc.load_labels()
    for entries in labels.values():
        for v in entries.values():
            assert v["cause"] in fc.CAUSES
            assert v.get("callback") in (None, *fc.CALLBACK_KINDS)


def test_slices_and_worst():
    chats = [{"language": "hi", "passed": p} for p in (True, False, False, False, False)] + \
            [{"language": "en", "passed": True}] * 5
    rows = fc.slice_table(chats, "language")
    assert fc.worst(rows)["slice"] == "hi" and rows[0]["passed"] == 1
