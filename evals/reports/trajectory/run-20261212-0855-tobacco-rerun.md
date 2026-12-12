# Trajectory grading report

Source: records.jsonl. Generated 2026-12-12 08:56 UTC by evals/trajectory (code only, no LLM).

**1 of 2 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 1 |
| minor | 0 |
| review | 6 |

End states seen: E01 x1, E07 x1

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 1 |
| untraced_figure | review | 6 |

## Conversations

### J29-01 FAIL

Stages: B > C > F > H1 > H2 > H3 > X. End state: E07. Turns 16, tool calls 13 (0 errors, 0 refused), p50 latency 4115 ms, tokens in/out 489692/7933.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 3 | review | untraced_figure | '5 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '10 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '₹17,790' is not in any tool result or customer message so far (may be from the KB) |

### J28-02 PASS

Stages: B > C > F > H1 > H2 > H3 > H4 > H5 > I. End state: E01. Turns 19, tool calls 13 (0 errors, 0 refused), p50 latency 1591 ms, tokens in/out 425209/11843.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 6 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

