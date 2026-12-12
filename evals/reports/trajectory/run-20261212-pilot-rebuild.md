# Trajectory grading report

Source: records.jsonl. Generated 2026-12-12 00:37 UTC by evals/trajectory (code only, no LLM).

**1 of 2 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 1 |
| minor | 19 |
| review | 14 |

End states seen: E07 x1, no_commit x1

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 1 |
| mixed_language | minor | 10 |
| heavy_turn | minor | 4 |
| tool_error | minor | 2 |
| repeated_card | minor | 1 |
| skipped_stage | minor | 1 |
| slow_turn | minor | 1 |
| untraced_figure | review | 14 |

## Conversations

### J01-05 PASS

Stages: B > C > B > C > F > H1 > H2 > H3 > H4 > H2 > H4 > B > F > H4. End state: no_commit. Turns 24, tool calls 24 (1 errors, 1 refused), p50 latency 1482 ms, tokens in/out 683959/26465.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a mr chat: 'Please choose one of the options above.' |
| 1 | minor | mixed_language | English sentence in a mr chat: 'Please select one of the options above.' |
| 2 | minor | mixed_language | English sentence in a mr chat: 'Please enter your date of birth using the picker above.' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'Please select your income band from the chips above.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'Please answer yes or no using the chips above.' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'Please let us know if you would like to see more details or ' |
| 6 | minor | mixed_language | English sentence in a mr chat: 'Please let us know if you would like to proceed with Smart S' |
| 7 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 7 | minor | heavy_turn | one reply used 200,929 input tokens |
| 7 | minor | mixed_language | English sentence in a mr chat: 'Please confirm with yes or no using the chips above.' |
| 8 | minor | repeated_card | the plans card was shown again unasked |
| 3 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹1.125' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹14,640' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹15,000' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

### J46-02 FAIL

Stages: B > F > B > F > B > F > B > F > C > F > X. End state: E07. Turns 13, tool calls 25 (1 errors, 0 refused), p50 latency 12513 ms, tokens in/out 1904422/37213. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03', 'E04'] |
| - | minor | skipped_stage | reached C without E (Compare) |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 4 | minor | heavy_turn | one reply used 268,779 input tokens |
| 5 | minor | slow_turn | reply took 33 s |
| 5 | minor | heavy_turn | one reply used 224,812 input tokens |
| 6 | minor | mixed_language | English sentence in a hi chat: 'Please share who depends on you and whether you use tobacco.' |
| 7 | minor | heavy_turn | one reply used 265,358 input tokens |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to explore a lower cover.' |
| 4 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |

