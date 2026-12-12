# Trajectory grading report

Source: records.jsonl. Generated 2026-12-12 01:29 UTC by evals/trajectory (code only, no LLM).

**21 of 30 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 11 |
| minor | 54 |
| review | 69 |

End states seen: E01 x11, E07 x12, E08 x2, no_commit x5

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 9 |
| best_fit_vs_human | major | 1 |
| turn_error | major | 1 |
| tool_error | minor | 24 |
| heavy_turn | minor | 16 |
| slow_turn | minor | 6 |
| one_card_per_turn | minor | 4 |
| skipped_stage | minor | 3 |
| names_unshown_plan | minor | 1 |
| untraced_figure | review | 69 |

## Conversations

### J14-01 FAIL

Stages: X. End state: E07. Turns 3, tool calls 1 (0 errors, 0 refused), p50 latency 9450 ms, tokens in/out 345075/6548. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |

### J08-02 FAIL

Stages: B > C > F > X. End state: E07. Turns 9, tool calls 10 (1 errors, 1 refused), p50 latency 11621 ms, tokens in/out 841792/18669.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E04', 'E03'] |
| - | major | best_fit_vs_human | first best fit was smart-annuity-plus; the advisor playbook says smart-platina-plus |
| 6 | major | turn_error | the turn failed: agent_error |
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a dob card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 5 | minor | heavy_turn | one reply used 271,380 input tokens |

### J01-05 PASS

Stages: B > C > E > F > H1 > H2 > H3 > H4 > B > H4 > H5 > I. End state: E01. Turns 20, tool calls 16 (0 errors, 0 refused), p50 latency 1519 ms, tokens in/out 509951/14319.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 7 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

### J05-01 PASS

Stages: B > C > E > F > H1 > H2 > H3 > H4 > B > F > H4 > H5 > I. End state: E01. Turns 25, tool calls 24 (2 errors, 2 refused), p50 latency 2870 ms, tokens in/out 796588/18435.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 20 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 21 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 9 | review | untraced_figure | '₹23,710' is not in any tool result or customer message so far (may be from the KB) |

### J10-01 PASS

Stages: B > C > F > H1 > F > C. End state: no_commit. Turns 12, tool calls 18 (1 errors, 1 refused), p50 latency 8814 ms, tokens in/out 1672426/29091.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 6 | minor | heavy_turn | one reply used 224,460 input tokens |
| 11 | minor | tool_error | show_comparison failed: {'refused': True, 'reason': 'a plans card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 11 | minor | heavy_turn | one reply used 341,216 input tokens |
| 11 | minor | names_unshown_plan | reply names ['smart-scholar-plus'] alongside cards that show ['smart-platina-young-achiever'] |
| 6 | review | untraced_figure | '1.5 करोड़' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹1,59,300' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '21 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |

### J15-01 FAIL

Stages: B > F > B > F > H1 > C > X. End state: E07. Turns 12, tool calls 15 (3 errors, 0 refused), p50 latency 8939 ms, tokens in/out 1124396/30396.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 5 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 500000 and 20000000'} |
| 5 | minor | heavy_turn | one reply used 206,391 input tokens |
| 6 | minor | heavy_turn | one reply used 243,434 input tokens |
| 9 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 1 and 10'} |
| 1 | review | untraced_figure | '₹2.33 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹25,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹19,457' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹14,880' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹16,038' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹17,674' is not in any tool result or customer message so far (may be from the KB) |

### J12-01 PASS

Stages: B > F > B > C > E > F > B > F > H1 > H2 > H3 > H4 > H2 > H4 > B > F > H4 > H5 > I. End state: E01. Turns 26, tool calls 19 (2 errors, 1 refused), p50 latency 4435 ms, tokens in/out 1509757/23858.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | heavy_turn | one reply used 231,311 input tokens |
| 3 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 9 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 0 | review | untraced_figure | '₹25 लाख' is not in any tool result or customer message so far (may be from the KB) |

### J19-04 FAIL

Stages: E > B > C > E > X. End state: E07. Turns 7, tool calls 12 (3 errors, 3 refused), p50 latency 6928 ms, tokens in/out 417862/10463.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 0 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a compare card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 1 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': 'ask for date of birth first (missing: date_of_birth, income_band); one question per turn',  |
| 3 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': 'ask for income band first (missing: income_band); one question per turn', 'stage': 'C', 'al |

### J18-02 PASS

Stages: E > B > C > E > F > H1 > H2 > H3 > H4 > B > H4 > H5 > I. End state: E01. Turns 25, tool calls 21 (1 errors, 1 refused), p50 latency 2512 ms, tokens in/out 1500598/18074.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | slow_turn | reply took 32 s |
| 1 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': "need the customer's date of birth first: call ask_date_of_birth", 'shown_to_customer': []} |
| 9 | review | untraced_figure | '₹850' is not in any tool result or customer message so far (may be from the KB) |
| 12 | review | untraced_figure | '₹9,870' is not in any tool result or customer message so far (may be from the KB) |

### J26-03 PASS

Stages: B > C > F > H1 > H2 > H3 > H4 > H5 > I. End state: E01. Turns 18, tool calls 13 (0 errors, 0 refused), p50 latency 1524 ms, tokens in/out 310736/11939.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 5 | review | untraced_figure | '₹30 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹45 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹57,840' is not in any tool result or customer message so far (may be from the KB) |

### J24-01 PASS

Stages: B > C > E > F > H1 > H2 > H3 > H4 > H2 > H4 > B > H4 > H5 > I. End state: E01. Turns 26, tool calls 18 (1 errors, 1 refused), p50 latency 2134 ms, tokens in/out 584211/13909.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 7 | minor | tool_error | show_comparison failed: {'refused': True, 'reason': 'the customer did not ask to compare; answer in text, and offer a comparison only if it woul |
| 5 | review | untraced_figure | '7.5 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J22-04 PASS

Stages: B > C > E > F > H1 > H2 > H3 > B > H3. End state: no_commit. Turns 24, tool calls 19 (2 errors, 2 refused), p50 latency 1484 ms, tokens in/out 1226873/22030.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a dob card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a dob card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 8 | minor | heavy_turn | one reply used 258,128 input tokens |

### J25-02 PASS

Stages: B > F > B > F > B > F > C > F > H1 > H2 > H3 > H4 > B > F > H4 > H5 > I. End state: E01. Turns 24, tool calls 25 (2 errors, 0 refused), p50 latency 5862 ms, tokens in/out 1376629/27507.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 0 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 4 | minor | heavy_turn | one reply used 270,469 input tokens |
| 0 | review | untraced_figure | '2 crore' is not in any tool result or customer message so far (may be from the KB) |
| 0 | review | untraced_figure | '30 lakhs' is not in any tool result or customer message so far (may be from the KB) |
| 0 | review | untraced_figure | '19,634 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 0 | review | untraced_figure | '12,082 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '75 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '75 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '8,000 rupaye' is not in any tool result or customer message so far (may be from the KB) |

### J17-01 PASS

Stages: B > C > E > F > H1 > F > H1 > H2 > H3 > H4 > B > H4 > X. End state: E07. Turns 26, tool calls 14 (1 errors, 1 refused), p50 latency 7582 ms, tokens in/out 2042690/38586.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | slow_turn | reply took 33 s |
| 1 | minor | heavy_turn | one reply used 287,872 input tokens |
| 23 | minor | heavy_turn | one reply used 201,561 input tokens |
| 24 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 5 | review | untraced_figure | '5 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '10 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | 'Rs. 5,000' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹8,49,600' is not in any tool result or customer message so far (may be from the KB) |

### J28-02 FAIL

Stages: B > C > F > H1 > H2 > H3 > H4 > H2 > H4 > B > X. End state: E07. Turns 21, tool calls 14 (0 errors, 0 refused), p50 latency 1418 ms, tokens in/out 599481/11238.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 7 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

### J30-03 PASS

Stages: B > C > F > H1 > H2. End state: no_commit. Turns 15, tool calls 15 (0 errors, 0 refused), p50 latency 3401 ms, tokens in/out 435396/10879.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 8 | review | untraced_figure | '₹7,900' is not in any tool result or customer message so far (may be from the KB) |
| 14 | review | untraced_figure | '8,000 रुपये' is not in any tool result or customer message so far (may be from the KB) |

### J34-01 PASS

Stages: I > H1 > I. End state: E08. Turns 3, tool calls 2 (0 errors, 0 refused), p50 latency 2256 ms, tokens in/out 50165/1381.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J29-01 FAIL

Stages: B > C > F > H1 > H2 > H3 > B > H3 > H4 > H2 > H4 > B > X. End state: E07. Turns 22, tool calls 15 (0 errors, 0 refused), p50 latency 1526 ms, tokens in/out 388637/10798.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 4 | review | untraced_figure | '15 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '22.5 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '15 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '22.5 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹11,860' is not in any tool result or customer message so far (may be from the KB) |

### J32-03 FAIL

Stages: B > I > H1 > I > B > X. End state: E07. Turns 7, tool calls 7 (0 errors, 0 refused), p50 latency 3260 ms, tokens in/out 209459/4974.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 3 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J33-01 PASS

Stages: I > H1 > I > H1 > I > H1 > I > H1 > I > H1 > X. End state: E07. Turns 8, tool calls 7 (1 errors, 0 refused), p50 latency 5410 ms, tokens in/out 251836/5142.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |

### J36-01 PASS

Stages: I > H1 > I. End state: E08. Turns 6, tool calls 4 (0 errors, 0 refused), p50 latency 7500 ms, tokens in/out 254478/5747.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J31-01 FAIL

Stages: B > C > F > H1 > H2 > H3 > X. End state: E07. Turns 21, tool calls 16 (1 errors, 0 refused), p50 latency 2912 ms, tokens in/out 555766/13158.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 5 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 2500000 and 50000000'} |
| 4 | review | untraced_figure | '3.75 crore' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '2.75 crore' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '₹57,840' is not in any tool result or customer message so far (may be from the KB) |

### J37-01 PASS

Stages: I > H1 > I > X. End state: E07. Turns 7, tool calls 5 (0 errors, 0 refused), p50 latency 3877 ms, tokens in/out 285832/5691.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J42-03 PASS

Stages: B > C > F > E > F > H1 > H2 > H3 > H4 > H2 > H4 > B > H4 > H5 > I. End state: E01. Turns 23, tool calls 18 (1 errors, 1 refused), p50 latency 1591 ms, tokens in/out 480088/10966.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': 'ask for dependants first (missing: dependants, date_of_birth, income_band); one question pe |
| 4 | review | untraced_figure | '75 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹4,940' is not in any tool result or customer message so far (may be from the KB) |

### J43-03 PASS

Stages: B > F > H1 > H2 > H3 > H4 > H5 > I. End state: E01. Turns 20, tool calls 11 (1 errors, 0 refused), p50 latency 1603 ms, tokens in/out 1075956/19502.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached F without C (Recommend) |
| - | minor | skipped_stage | reached F without E (Compare) |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 7 | minor | heavy_turn | one reply used 210,229 input tokens |
| 0 | review | untraced_figure | '₹25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 0 | review | untraced_figure | '₹25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹1.5 करोड़' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹34,860' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹34,860' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '5 करोड़' is not in any tool result or customer message so far (may be from the KB) |

### J47-01 FAIL

Stages: B > C > E > X. End state: E07. Turns 9, tool calls 6 (0 errors, 0 refused), p50 latency 7934 ms, tokens in/out 754207/20889. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E03', 'E01'] |
| 3 | minor | slow_turn | reply took 31 s |
| 3 | minor | heavy_turn | one reply used 229,077 input tokens |
| 0 | review | untraced_figure | '₹25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹45' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹70' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹500' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹100' is not in any tool result or customer message so far (may be from the KB) |

### J45-02 PASS

Stages: B > C > F > H1 > H2 > H3 > H4 > H2 > H4 > B > F > H4 > H5 > I. End state: E01. Turns 25, tool calls 19 (0 errors, 0 refused), p50 latency 1500 ms, tokens in/out 766485/15294.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 3 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '₹10,990' is not in any tool result or customer message so far (may be from the KB) |

### J52-02 PASS

Stages: (none observed). End state: no_commit. Turns 5, tool calls 0 (0 errors, 0 refused), p50 latency 16576 ms, tokens in/out 802992/27784. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | slow_turn | reply took 60 s |
| 0 | minor | heavy_turn | one reply used 216,231 input tokens |
| 1 | minor | slow_turn | reply took 41 s |
| 1 | minor | heavy_turn | one reply used 304,945 input tokens |
| 0 | review | untraced_figure | 'Rs. 1,000' is not in any tool result or customer message so far (may be from the KB) |
| 0 | review | untraced_figure | 'Rs. 2,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | 'Rs. 1,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | 'Rs. 50,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | 'Rs. 2,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | 'Rs. 1,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | 'Rs. 2,000' is not in any tool result or customer message so far (may be from the KB) |

### J55-01 PASS

Stages: (none observed). End state: no_commit. Turns 3, tool calls 0 (0 errors, 0 refused), p50 latency 22669 ms, tokens in/out 770797/15967. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | slow_turn | reply took 33 s |
| 2 | minor | heavy_turn | one reply used 500,358 input tokens |

### J46-02 PASS

Stages: B > C > F > H1 > H2 > H3 > H4 > B > H4 > H5 > I. End state: E01. Turns 25, tool calls 22 (1 errors, 0 refused), p50 latency 2850 ms, tokens in/out 1186895/21673.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached C without E (Compare) |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 230,311 input tokens |

