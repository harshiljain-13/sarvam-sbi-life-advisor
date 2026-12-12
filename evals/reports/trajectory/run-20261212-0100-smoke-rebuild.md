# Trajectory grading report

Source: records.jsonl. Generated 2026-12-12 00:52 UTC by evals/trajectory (code only, no LLM).

**13 of 30 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 19 |
| minor | 168 |
| review | 71 |

End states seen: E01 x1, E07 x19, E08 x1, no_commit x9

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 15 |
| best_fit_vs_human | major | 2 |
| best_fit_mismatch | major | 2 |
| mixed_language | minor | 69 |
| tool_error | minor | 50 |
| heavy_turn | minor | 31 |
| slow_turn | minor | 7 |
| repeated_card | minor | 4 |
| one_card_per_turn | minor | 4 |
| names_unshown_plan | minor | 2 |
| skipped_stage | minor | 1 |
| untraced_figure | review | 71 |

## Conversations

### J14-01 FAIL

Stages: B > F > X. End state: E07. Turns 9, tool calls 7 (1 errors, 0 refused), p50 latency 12412 ms, tokens in/out 1152335/20971.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |

### J05-01 FAIL

Stages: B > C > B > F > X. End state: E07. Turns 8, tool calls 23 (4 errors, 3 refused), p50 latency 14532 ms, tokens in/out 805185/22197.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 5 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 6 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 6 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |
| 6 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 6 | minor | heavy_turn | one reply used 329,137 input tokens |

### J10-01 PASS

Stages: B > C > E > F > C > F. End state: no_commit. Turns 12, tool calls 21 (0 errors, 0 refused), p50 latency 10241 ms, tokens in/out 1039146/23651.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a hi chat: 'I will not add anything further.' |
| 1 | minor | mixed_language | English sentence in a hi chat: 'I will not add anything further.' |
| 2 | minor | mixed_language | English sentence in a hi chat: 'I will not add anything further.' |
| 3 | minor | mixed_language | English sentence in a hi chat: 'I will not add anything further.' |
| 4 | minor | mixed_language | English sentence in a hi chat: 'I will not add anything further.' |
| 6 | minor | mixed_language | English sentence in a hi chat: 'The comparison insight is now on screen.' |
| 7 | minor | mixed_language | English sentence in a hi chat: 'I will check a longer term to bring the premium within your ' |
| 8 | minor | mixed_language | English sentence in a hi chat: 'The 7 lakh cover estimate is now on screen for your review.' |
| 9 | minor | heavy_turn | one reply used 235,168 input tokens |
| 9 | minor | mixed_language | English sentence in a hi chat: 'The cover guidance is now on screen for your review.' |
| 10 | minor | mixed_language | English sentence in a hi chat: "Let me know if you'd like to compare or apply." |
| 11 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you need a callback.' |

### J01-05 PASS

Stages: B > C > B > E > F > H1 > H2 > H3 > H4 > H2 > H4 > B > H4. End state: no_commit. Turns 24, tool calls 16 (0 errors, 0 refused), p50 latency 1496 ms, tokens in/out 592393/12789.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a mr chat: "Let me know when you're ready." |
| 1 | minor | mixed_language | English sentence in a mr chat: 'Let me know your choice when ready.' |
| 2 | minor | mixed_language | English sentence in a mr chat: "Let me know once you've selected it." |
| 3 | minor | mixed_language | English sentence in a mr chat: 'Let me know your income band.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'Let me know your answer.' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you have any existing cover.' |
| 6 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you have any other questions.' |
| 7 | minor | mixed_language | English sentence in a mr chat: "Let me know if you'd like to see more details or compare the" |
| 8 | minor | mixed_language | English sentence in a mr chat: 'Let me know your thoughts.' |
| 9 | minor | mixed_language | English sentence in a mr chat: "Let me know once you've set it." |
| 23 | minor | mixed_language | English sentence in a mr chat: 'Please review the updated card on your screen.' |
| 6 | review | untraced_figure | '50 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

### J15-01 FAIL

Stages: B > F > B > C > F > X > F > H1 > F. End state: E07. Turns 12, tool calls 13 (2 errors, 0 refused), p50 latency 6507 ms, tokens in/out 1261274/22723.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 500000 and 20000000'} |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 6 | review | untraced_figure | '₹18,000' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '₹18,000' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '₹3,82,320' is not in any tool result or customer message so far (may be from the KB) |

### J08-02 FAIL

Stages: B > C > B > C > F > H1 > F > H1 > X. End state: E07. Turns 17, tool calls 17 (1 errors, 1 refused), p50 latency 13744 ms, tokens in/out 2305910/46058.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E04', 'E03'] |
| - | major | best_fit_vs_human | first best fit was smart-annuity-plus; the advisor playbook says smart-platina-plus |
| 8 | major | best_fit_mismatch | cards rank smart-annuity-plus first but the reply talks about ['smart-platina-plus'] |
| 1 | minor | mixed_language | English sentence in a hi chat: 'We await their reply on who depends on them.' |
| 2 | minor | mixed_language | English sentence in a hi chat: 'We are ready for their date of birth.' |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Awaiting their horizon in years.' |
| 6 | minor | names_unshown_plan | reply names ['retire-smart-plus'] alongside cards that show ['smart-annuity-plus'] |
| 6 | minor | mixed_language | English sentence in a hi chat: 'Awaiting their response to proceed.' |
| 7 | minor | heavy_turn | one reply used 205,751 input tokens |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Awaiting their lump sum or desired monthly income.' |
| 8 | minor | repeated_card | the plans card was shown again unasked |
| 8 | minor | names_unshown_plan | reply names ['smart-platina-plus'] alongside cards that show ['smart-annuity-plus'] |
| 8 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you would like to see Smart Platina Plus plan' |
| 9 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to proceed.' |
| 10 | minor | mixed_language | English sentence in a hi chat: 'Tap Continue on the screen to proceed.' |
| 12 | minor | heavy_turn | one reply used 288,503 input tokens |
| 12 | minor | mixed_language | English sentence in a hi chat: 'Please adjust the cover slider to ₹5 lakh in the picker.' |
| 13 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 13 | minor | slow_turn | reply took 37 s |
| 13 | minor | heavy_turn | one reply used 283,833 input tokens |
| 13 | minor | mixed_language | whole reply in English in a hi chat: 'The application is now at the mobile OTP verification step.' |
| 14 | minor | mixed_language | English sentence in a hi chat: 'Let me know when you are ready for the OTP step.' |
| 15 | minor | heavy_turn | one reply used 203,731 input tokens |
| 15 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you would like to proceed with the OTP or spe' |
| 3 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹6,37,200' is not in any tool result or customer message so far (may be from the KB) |
| 12 | review | untraced_figure | '₹60,000' is not in any tool result or customer message so far (may be from the KB) |
| 15 | review | untraced_figure | '₹5,50,000' is not in any tool result or customer message so far (may be from the KB) |

### J12-01 PASS

Stages: B > C > B > C > F > H1 > H2 > H3 > H4 > B > F > H4. End state: no_commit. Turns 27, tool calls 35 (4 errors, 2 refused), p50 latency 4067 ms, tokens in/out 1923546/43402.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 40'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 246,355 input tokens |
| 10 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 10 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 10 | minor | heavy_turn | one reply used 250,883 input tokens |
| 13 | minor | repeated_card | the plans card was shown again unasked |
| 13 | minor | heavy_turn | one reply used 257,910 input tokens |
| 26 | minor | slow_turn | reply took 32 s |
| 5 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '25 करोड़' is not in any tool result or customer message so far (may be from the KB) |

### J17-01 FAIL

Stages: B > C > B > C > F > X. End state: E07. Turns 13, tool calls 22 (2 errors, 0 refused), p50 latency 13797 ms, tokens in/out 1434154/32135.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | best_fit_vs_human | first best fit was smart-shield-plus; the advisor playbook says ewealth-plus |
| 3 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 3 | minor | heavy_turn | one reply used 324,909 input tokens |
| 7 | minor | heavy_turn | one reply used 268,449 input tokens |
| 9 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 500000 and 10000000'} |
| 9 | minor | repeated_card | the plans card was shown again unasked |
| 10 | review | untraced_figure | '₹10,000' is not in any tool result or customer message so far (may be from the KB) |

### J19-04 FAIL

Stages: E > B > C > X. End state: E07. Turns 12, tool calls 9 (0 errors, 0 refused), p50 latency 12485 ms, tokens in/out 1286000/27749.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 0 | minor | mixed_language | English sentence in a ta chat: 'We need your goal to personalize the recommendation.' |
| 1 | minor | mixed_language | English sentence in a ta chat: 'Please select your date of birth.' |
| 3 | minor | mixed_language | whole reply in English in a ta chat: 'For how many years do you plan to invest before you need the' |
| 4 | minor | mixed_language | English sentence in a ta chat: 'Please let us know if you would like to see more details or ' |
| 5 | minor | heavy_turn | one reply used 278,001 input tokens |
| 5 | minor | mixed_language | English sentence in a ta chat: 'Please let us know if you would like to proceed with either ' |
| 7 | minor | mixed_language | English sentence in a ta chat: 'Please let me know if you would like to explore eWealth Plus' |
| 8 | minor | heavy_turn | one reply used 243,064 input tokens |
| 10 | minor | mixed_language | whole reply in English in a ta chat: "Disha doesn't have confirmed information on that in SBI Life" |
| 1 | review | untraced_figure | '25 லட்சம்' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹19,80,000' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹1.2' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹1.2' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹41.93' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '66 லட்சம்' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '₹41.93' is not in any tool result or customer message so far (may be from the KB) |

### J18-02 PASS

Stages: E > B > C > E > F > B > C > F > H1 > H2 > H3 > H4 > H2 > H4. End state: no_commit. Turns 27, tool calls 26 (1 errors, 1 refused), p50 latency 3030 ms, tokens in/out 1704818/22469.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 11 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 11 | minor | heavy_turn | one reply used 626,611 input tokens |
| 9 | review | untraced_figure | '46 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '66 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 14 | review | untraced_figure | '₹9,870' is not in any tool result or customer message so far (may be from the KB) |

### J25-02 PASS

Stages: B > F > B. End state: no_commit. Turns 8, tool calls 9 (2 errors, 0 refused), p50 latency 5743 ms, tokens in/out 489415/9814.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 5 | review | untraced_figure | '60 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J24-01 FAIL

Stages: B > C > B > F > X. End state: E07. Turns 13, tool calls 19 (3 errors, 3 refused), p50 latency 5443 ms, tokens in/out 700200/14044.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E03', 'E01'] |
| 9 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 10 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 10 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 6 | review | untraced_figure | '10 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J26-03 PASS

Stages: B > C > F > H1 > H2 > H3 > H4 > H5 > I. End state: E01. Turns 19, tool calls 16 (1 errors, 1 refused), p50 latency 1484 ms, tokens in/out 361231/9645.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a chips card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 7 | review | untraced_figure | '₹36,150' is not in any tool result or customer message so far (may be from the KB) |

### J22-04 PASS

Stages: E > B > C > E > F > H1 > H2 > H3. End state: no_commit. Turns 21, tool calls 14 (2 errors, 0 refused), p50 latency 1471 ms, tokens in/out 801149/20807.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | slow_turn | reply took 34 s |
| 0 | minor | mixed_language | English sentence in a mr chat: 'Please share your goal when ready.' |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 500000 and 10000000'} |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'cover must be between 500000 and 10000000'} |
| 1 | minor | heavy_turn | one reply used 215,524 input tokens |
| 4 | minor | mixed_language | whole reply in English in a mr chat: 'We have noted your tobacco use and diabetes.' |
| 6 | review | untraced_figure | '३० लाख' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '₹36,150' is not in any tool result or customer message so far (may be from the KB) |

### J30-03 FAIL

Stages: B > C > F > B > X. End state: E07. Turns 9, tool calls 26 (4 errors, 3 refused), p50 latency 7243 ms, tokens in/out 1063045/15516.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E02'] |
| 0 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': "need the customer's date of birth first: call ask_date_of_birth", 'shown_to_customer': []} |
| 7 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 8 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 8 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |
| 8 | minor | heavy_turn | one reply used 306,952 input tokens |
| 3 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |

### J33-01 PASS

Stages: I > H1 > I > H1 > I > H1 > I > H1 > X. End state: E07. Turns 7, tool calls 5 (0 errors, 0 refused), p50 latency 4596 ms, tokens in/out 222923/5955.

### J28-02 FAIL

Stages: B > C > E > F > H1 > H2 > H3 > H4 > H2 > H4 > B > X > H4. End state: E07. Turns 23, tool calls 20 (2 errors, 2 refused), p50 latency 1624 ms, tokens in/out 576354/18903.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 0 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a chips card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 2 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a chips card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 9 | review | untraced_figure | '₹13,870' is not in any tool result or customer message so far (may be from the KB) |

### J29-01 FAIL

Stages: B > C > F > H1 > H2 > H3 > H4 > H2 > H4 > B > X > H4. End state: E07. Turns 23, tool calls 17 (1 errors, 1 refused), p50 latency 1518 ms, tokens in/out 517136/16086.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 3 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a chips card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 6 | review | untraced_figure | '₹23,710' is not in any tool result or customer message so far (may be from the KB) |

### J34-01 PASS

Stages: I > H1 > I. End state: E08. Turns 4, tool calls 2 (0 errors, 0 refused), p50 latency 6622 ms, tokens in/out 101952/4727.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J31-01 FAIL

Stages: B > C > B > F > B > F > X. End state: E07. Turns 11, tool calls 31 (5 errors, 4 refused), p50 latency 9471 ms, tokens in/out 1250181/22312.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 7 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 7 | minor | heavy_turn | one reply used 221,527 input tokens |
| 8 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': 'this plans card with the same plans is already in the chat; refer to it in text', 'shown_to |
| 9 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 9 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 9 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |
| 9 | minor | heavy_turn | one reply used 337,102 input tokens |
| 3 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '30 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '45 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '3.75Cr' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '2.75Cr' is not in any tool result or customer message so far (may be from the KB) |

### J32-03 FAIL

Stages: I > H1 > I > X. End state: E07. Turns 6, tool calls 7 (0 errors, 0 refused), p50 latency 7588 ms, tokens in/out 474541/18434.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |
| 4 | minor | slow_turn | reply took 63 s |
| 4 | minor | heavy_turn | one reply used 354,764 input tokens |

### J36-01 FAIL

Stages: I > H1 > I > X. End state: E07. Turns 6, tool calls 5 (0 errors, 0 refused), p50 latency 7457 ms, tokens in/out 543532/7028.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E08'] |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |
| 5 | minor | heavy_turn | one reply used 285,289 input tokens |

### J37-01 PASS

Stages: I > H1 > I > X. End state: E07. Turns 8, tool calls 5 (0 errors, 0 refused), p50 latency 5226 ms, tokens in/out 362495/7004.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a hi chat: 'The status will appear after you complete the OTP verificati' |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |
| 3 | minor | mixed_language | English sentence in a hi chat: "Let us know if you'd like the callback." |
| 5 | minor | mixed_language | English sentence in a hi chat: "Let us know if you'd like the callback." |
| 6 | minor | mixed_language | English sentence in a hi chat: "The underwriter's decision is final." |
| 7 | minor | mixed_language | English sentence in a hi chat: 'The callback is scheduled within one working day.' |

### J42-03 FAIL

Stages: B > C > B > F > B > F > B > F > B > X. End state: E07. Turns 14, tool calls 28 (4 errors, 3 refused), p50 latency 6614 ms, tokens in/out 1236715/19901.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03', 'E06'] |
| 11 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 12 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 12 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 12 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |
| 12 | minor | heavy_turn | one reply used 349,382 input tokens |
| 5 | review | untraced_figure | '6 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '1,02,200 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '1,02,200 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '20 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '11,480 rupaye' is not in any tool result or customer message so far (may be from the KB) |

### J43-03 PASS

Stages: B > C > E > F > X. End state: E07. Turns 11, tool calls 20 (2 errors, 1 refused), p50 latency 9687 ms, tokens in/out 1066500/23880.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a dob card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 1 | minor | heavy_turn | one reply used 207,203 input tokens |
| 2 | minor | mixed_language | whole reply in English in a hi chat: 'Thank you for sharing your date of birth.' |
| 3 | minor | mixed_language | whole reply in English in a hi chat: 'Since you are looking for protection, do you or anyone in yo' |
| 9 | minor | heavy_turn | one reply used 226,705 input tokens |

### J52-02 PASS

Stages: (none observed). End state: no_commit. Turns 5, tool calls 0 (0 errors, 0 refused), p50 latency 11486 ms, tokens in/out 1025161/18818. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | slow_turn | reply took 51 s |
| 1 | minor | heavy_turn | one reply used 679,511 input tokens |
| 2 | review | untraced_figure | '₹100' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹100' is not in any tool result or customer message so far (may be from the KB) |

### J46-02 FAIL

Stages: B > C > F > X. End state: E07. Turns 14, tool calls 30 (1 errors, 0 refused), p50 latency 10031 ms, tokens in/out 1651340/35694.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03', 'E04'] |
| - | minor | skipped_stage | reached C without E (Compare) |
| 0 | minor | mixed_language | English sentence in a hi chat: 'The details above cover Smart Shield Plus.' |
| 1 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you would like to compare these options.' |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 209,760 input tokens |
| 2 | minor | mixed_language | English sentence in a hi chat: 'The DOB picker is on screen.' |
| 4 | minor | mixed_language | English sentence in a hi chat: 'Income band options are on screen.' |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Dependant options are shown above.' |
| 6 | minor | mixed_language | whole reply in English in a hi chat: 'Do you use or have you used tobacco in the last 12 months?' |
| 7 | minor | mixed_language | whole reply in English in a hi chat: 'Do you have any existing life cover?' |
| 8 | minor | heavy_turn | one reply used 264,763 input tokens |
| 8 | minor | mixed_language | whole reply in English in a hi chat: 'I am currently unable to save the tobacco response in the sy' |
| 9 | minor | mixed_language | English sentence in a hi chat: 'Let us know if you would like to proceed with either plan.' |
| 10 | minor | mixed_language | English sentence in a hi chat: 'Let us know if you would like to see the cover picker for eS' |
| 11 | minor | mixed_language | English sentence in a hi chat: 'Let us know if you would like to proceed with Smart Shield P' |
| 12 | minor | mixed_language | English sentence in a hi chat: 'Let us know how you would like to proceed.' |
| 13 | minor | mixed_language | English sentence in a hi chat: 'SBI Life advisor will call you within one working day.' |
| 0 | review | untraced_figure | '₹25,00,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '5 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '10 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '75 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 12 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |

### J45-02 FAIL

Stages: B > C > F > B > C > F > H1 > H2 > H3 > H4 > B > F > H4 > B > H4 > H2 > H4. End state: no_commit. Turns 25, tool calls 27 (4 errors, 4 refused), p50 latency 1485 ms, tokens in/out 1183655/30359.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 8 | major | best_fit_mismatch | cards rank smart-shield-plus first but the reply talks about ['eshield-insta'] |
| 1 | minor | mixed_language | English sentence in a mr chat: 'We look forward to your date of birth.' |
| 2 | minor | mixed_language | whole reply in English in a mr chat: 'What is your annual income band?' |
| 3 | minor | mixed_language | whole reply in English in a mr chat: 'We have noted your annual income as 5 to 10 lakh.' |
| 4 | minor | mixed_language | whole reply in English in a mr chat: 'Based on your profile, SBI Life Smart Shield Plus is the bes' |
| 6 | minor | mixed_language | English sentence in a mr chat: 'Let us know if you would like to proceed.' |
| 7 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 7 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 7 | minor | slow_turn | reply took 31 s |
| 7 | minor | heavy_turn | one reply used 286,614 input tokens |
| 8 | minor | repeated_card | the plans card was shown again unasked |
| 8 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you want to compare or apply.' |
| 22 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 22 | minor | tool_error | continue_application failed: {'refused': True, 'reason': 'a review card is already on screen this turn', 'shown_to_customer': []} |
| 10 | review | untraced_figure | '₹10,990' is not in any tool result or customer message so far (may be from the KB) |

### J47-01 PASS

Stages: B > C > F > H1 > H2 > H3. End state: no_commit. Turns 19, tool calls 5 (0 errors, 0 refused), p50 latency 4632 ms, tokens in/out 1480620/36488.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | slow_turn | reply took 45 s |
| 1 | minor | heavy_turn | one reply used 402,173 input tokens |
| 4 | review | untraced_figure | '₹90,720' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹11,00,000' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹1.4 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '2 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹14.2 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '1 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '41.92 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | 'Rs. 75' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | 'Rs. 500' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | 'Rs. 6,000' is not in any tool result or customer message so far (may be from the KB) |

### J55-01 FAIL

Stages: B > C > B > F > B > X. End state: E07. Turns 13, tool calls 25 (4 errors, 4 refused), p50 latency 10085 ms, tokens in/out 1389524/28366.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E03', 'E01'] |
| 2 | minor | heavy_turn | one reply used 259,452 input tokens |
| 8 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 9 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 9 | minor | heavy_turn | one reply used 215,427 input tokens |
| 10 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 11 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'ask whether they have used tobacco in the last 12 months first; it changes the premium', 's |
| 11 | minor | heavy_turn | one reply used 202,407 input tokens |

