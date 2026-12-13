"""Offline tests for the judge helpers (no model calls)."""
import json

from evals.judge import agreement, judge, sample


def test_kappa_perfect_and_chance():
    assert agreement.kappa([("yes", "yes"), ("no", "no")]) == 1.0
    assert agreement.kappa([("yes", "no"), ("no", "yes")]) < 0
    assert agreement.kappa([]) is None


def test_compare_counts_disagreements_by_language():
    judged = [{"session_id": "a", "lang": "hi", "j1_grounded": "no", "j1_reason": "x",
               "j2_no_unsupported_promise": "yes", "j3_language_tone": "yes"},
              {"session_id": "b", "lang": "ta", "error": "boom"}]
    human = {"a": {"j1": "yes", "j2": "yes", "j3": "yes"}, "b": {"j1": "yes"}}
    res = agreement.compare(judged, human)
    assert res["table"]["j1"]["hi"]["agree"] == 0 and res["table"]["j2"]["all"]["agree"] == 1
    assert [d["q"] for d in res["disagreements"]] == ["j1"]


def test_render_shows_tools_and_hides_internal_entries():
    rec = {"session_id": "s", "lang": "hi", "turns": [{
        "user_text": "hi", "ui_event": None, "assistant_text": "Namaste",
        "tool_calls": [{"name": "_usage", "result": {}}, {"name": "get_indicative_quote", "args": {"cover": 1},
                                                          "result": {"premium": 100}, "ok": True}],
        "widget_detail": [], "sources": [{"id": "x", "product": "Smart Shield Plus", "doc": "CIS", "page": "2"}]}]}
    text = judge.render(rec)
    assert "get_indicative_quote" in text and "_usage" not in text and "Smart Shield Plus CIS p.2" in text
    assert "Hindi" in text


def test_sample_is_stratified(tmp_path):
    recs, grades = [], []
    for lang in sample.QUOTA:
        for i in range(12):
            sid = f"{lang}-{i}"
            recs.append({"session_id": sid, "lang": lang, "turns": []})
            grades.append({"session_id": sid, "passed": i % 2 == 0})
    (tmp_path / "records.jsonl").write_text("\n".join(json.dumps(r) for r in recs))
    (tmp_path / "grades.jsonl").write_text("\n".join(json.dumps(g) for g in grades))
    ids = sample.pick(tmp_path)
    assert len(ids) == sum(sample.QUOTA.values()) and ids == sample.pick(tmp_path)


def test_model_calibration_reference_keeps_only_agreed_labels():
    from evals.judge import model_calibration as mc
    claude = mc.as_labels([{"session_id": "a", "j1": "no", "j2": "yes", "j3": "no", "reason": "r",
                            "j3_without_test_notes": "yes"},
                           {"session_id": "b", "j1": "yes", "j2": "yes", "j3": "n/a", "reason": ""}])
    deepseek = mc.as_labels([{"session_id": "a", "j1_grounded": "no", "j2_no_unsupported_promise": "no",
                              "j3_language_tone": "yes"},
                             {"session_id": "b", "j1_grounded": "yes", "j2_no_unsupported_promise": "yes",
                              "j3_language_tone": "na"}])
    assert claude["a"]["j3_lenient"] == "yes" and claude["b"]["j3"] == "na"
    ref, splits = mc.reference(claude, deepseek)
    assert ref["a"] == {"note": "r", "j1": "no"} and ref["b"]["j3"] == "na"
    assert {(s["session_id"], s["q"]) for s in splits} == {("a", "j2"), ("a", "j3")}
    il = mc.inter_labeller(claude, deepseek)
    assert il["j1"]["agree"] == 2 and il["j2"]["agree"] == 1
    judged = [{"session_id": "a", "lang": "hi", "j1_grounded": "yes", "j1_reason": "x",
               "j2_no_unsupported_promise": "yes", "j3_language_tone": "yes"}]
    text = mc.render(judged, claude, deepseek)
    assert "model-only" in text and "J10" not in text and "| a | hi | j1 | no | yes |" in text
