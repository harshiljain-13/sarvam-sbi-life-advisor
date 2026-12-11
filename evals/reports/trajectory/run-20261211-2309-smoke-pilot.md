# Trajectory grading report

Source: evals/runs/20261211-2309-smoke-pilot/records.jsonl. Generated 2026-12-11 23:41 UTC by evals/trajectory (code only, no LLM).

**17 of 30 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 15 |
| minor | 160 |
| review | 71 |

End states seen: E07 x10, E08 x3, no_commit x17

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 10 |
| best_fit_vs_human | major | 4 |
| internal_label_leak | major | 1 |
| mixed_language | minor | 91 |
| heavy_turn | minor | 27 |
| tool_error | minor | 16 |
| turn_limit | minor | 10 |
| slow_turn | minor | 6 |
| one_card_per_turn | minor | 5 |
| skipped_stage | minor | 4 |
| names_unshown_plan | minor | 1 |
| untraced_figure | review | 71 |

## Conversations

### J01-05 PASS

Stages: B > C > E > B > F > H1 > H2 > H3 > B > H3. End state: no_commit. Turns 16, tool calls 10 (0 errors, 0 refused), p50 latency 4034 ms, tokens in/out 385448/8854.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 0 | minor | mixed_language | English sentence in a mr chat: 'The date picker is now on screen.' |
| 1 | minor | mixed_language | English sentence in a mr chat: 'The plan cards are now on screen.' |
| 2 | minor | mixed_language | English sentence in a mr chat: 'The comparison is on screen.' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'The cover picker is ready if you wish to continue.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'The cover picker is on screen.' |
| 5 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 6 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 7 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 8 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 12 | minor | mixed_language | whole reply in English in a mr chat: "Here's what we read from your document." |
| 13 | minor | mixed_language | English sentence in a mr chat: 'Let me know when you are ready to proceed.' |
| 14 | minor | mixed_language | English sentence in a mr chat: 'The document upload step is now on screen.' |
| 15 | minor | mixed_language | English sentence in a mr chat: 'The upload step is still active.' |

### J05-01 PASS

Stages: B > C > B > F > E > F > H1 > H2 > H3. End state: no_commit. Turns 16, tool calls 12 (0 errors, 0 refused), p50 latency 1602 ms, tokens in/out 447069/13226.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |

### J08-02 FAIL

Stages: B > C > E > F > X. End state: E07. Turns 11, tool calls 7 (0 errors, 0 refused), p50 latency 7631 ms, tokens in/out 1647003/17538.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E04', 'E03'] |
| - | major | best_fit_vs_human | first best fit was smart-annuity-plus; the advisor playbook says smart-platina-plus |
| 7 | minor | heavy_turn | one reply used 218,494 input tokens |
| 9 | minor | heavy_turn | one reply used 285,028 input tokens |

### J10-01 PASS

Stages: B > C > E > F > H1 > B > H1 > H2. End state: no_commit. Turns 15, tool calls 14 (0 errors, 0 refused), p50 latency 6220 ms, tokens in/out 1393739/17529.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a hi chat: 'The date picker is displayed for your birth date.' |
| 1 | minor | mixed_language | English sentence in a hi chat: 'The plan comparison is now on screen.' |
| 2 | minor | mixed_language | English sentence in a hi chat: 'The comparison highlights the flexibility versus education f' |
| 3 | minor | mixed_language | English sentence in a hi chat: 'Both plans fit your budget at 5 lakh cover.' |
| 5 | minor | heavy_turn | one reply used 205,605 input tokens |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Smart Platina Young Achiever is the safer choice for you.' |
| 6 | minor | mixed_language | English sentence in a hi chat: 'The cover picker will appear next for you to confirm.' |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Set 5 lakh cover and 12 years, then tap Continue on the pick' |
| 9 | minor | mixed_language | English sentence in a hi chat: 'Please set the term to 12 years in the picker.' |
| 10 | minor | mixed_language | English sentence in a hi chat: 'Adjust the term to 12 years on the cover picker and tap Cont' |
| 11 | minor | mixed_language | English sentence in a hi chat: 'Please confirm once you have set the term.' |
| 12 | minor | mixed_language | English sentence in a hi chat: 'The app is now asking for your mobile OTP.' |
| 8 | review | untraced_figure | '₹42,480' is not in any tool result or customer message so far (may be from the KB) |

### J12-01 PASS

Stages: B > F > B > C > E > F > H1 > H2. End state: no_commit. Turns 16, tool calls 10 (2 errors, 0 refused), p50 latency 6730 ms, tokens in/out 2073992/14941.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 0 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you would like to see plan options or apply.' |
| 1 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to see premium examples or compare p' |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 40'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 230,064 input tokens |
| 2 | minor | mixed_language | English sentence in a hi chat: 'Please select your date of birth when ready.' |
| 3 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to see other plan options or terms.' |
| 4 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to see plan cards for your age.' |
| 5 | minor | heavy_turn | one reply used 254,615 input tokens |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Would you like to proceed with Smart Shield Plus?' |
| 6 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to apply for Smart Shield Plus.' |
| 7 | minor | heavy_turn | one reply used 220,822 input tokens |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to add the accident rider or proceed' |
| 8 | minor | heavy_turn | one reply used 351,802 input tokens |
| 8 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you want to apply.' |
| 9 | minor | heavy_turn | one reply used 276,878 input tokens |
| 9 | minor | mixed_language | English sentence in a hi chat: 'The cover picker is ready for you to set the exact term and ' |
| 2 | review | untraced_figure | '₹14,088' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹34,860' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹14,088' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '1.5 करोड़' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹70' is not in any tool result or customer message so far (may be from the KB) |

### J15-01 FAIL

Stages: B > C > X. End state: E07. Turns 6, tool calls 6 (1 errors, 1 refused), p50 latency 7883 ms, tokens in/out 243537/8076.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 0 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': "need the customer's date of birth first: call ask_date_of_birth", 'shown_to_customer': []} |
| 2 | review | untraced_figure | '₹10,620' is not in any tool result or customer message so far (may be from the KB) |

### J14-01 FAIL

Stages: B > C > F > H1 > X. End state: E07. Turns 15, tool calls 5 (1 errors, 0 refused), p50 latency 5909 ms, tokens in/out 2065209/28505.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 20'} |
| 2 | minor | slow_turn | reply took 43 s |
| 2 | minor | heavy_turn | one reply used 915,004 input tokens |
| 1 | review | untraced_figure | '1 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '11 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '93,460 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '90,720 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '1 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '90,720 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '6.60 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '1 crore' is not in any tool result or customer message so far (may be from the KB) |
| 13 | review | untraced_figure | '54,432 rupaye' is not in any tool result or customer message so far (may be from the KB) |

### J18-02 PASS

Stages: B > C > B > E > B > F > H1 > H2 > H3. End state: no_commit. Turns 15, tool calls 11 (0 errors, 0 refused), p50 latency 1449 ms, tokens in/out 224116/6605.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 3 | review | untraced_figure | '40 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '60 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J25-02 FAIL

Stages: B > F > X > B. End state: E07. Turns 6, tool calls 12 (4 errors, 0 refused), p50 latency 4809 ms, tokens in/out 349527/6286.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E06', 'E03', 'E01'] |
| 0 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 0 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 25'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 25'} |
| 2 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |

### J24-01 PASS

Stages: E > F > H1 > H2 > H3 > H4. End state: no_commit. Turns 16, tool calls 3 (0 errors, 0 refused), p50 latency 1452 ms, tokens in/out 333882/10307.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached F without B (Discover needs) |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 1 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹15,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹14,088' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹9,604' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹16,000' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹19,634' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '₹9,800' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '60 lakhs' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '2 crore' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹10,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹14,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹27,748' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹13,874' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹9,604' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹16,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '2 crore' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '60 lakhs' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹14,088' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹9,604' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹12,000' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '₹15,000' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '60 lakhs' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹12,520' is not in any tool result or customer message so far (may be from the KB) |

### J19-04 FAIL

Stages: B > C > E > F > H1 > H2 > H3. End state: no_commit. Turns 16, tool calls 7 (1 errors, 1 refused), p50 latency 5909 ms, tokens in/out 1528067/14122.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | best_fit_vs_human | first best fit was smart-platina-plus; the advisor playbook says ewealth-plus |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 0 | minor | tool_error | show_comparison failed: {'refused': True, 'reason': 'the customer did not ask to compare; answer in text, and offer a comparison only if it woul |
| 0 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you would like to see indicative premiums.' |
| 1 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you want to proceed.' |
| 2 | minor | mixed_language | English sentence in a ta chat: 'Let me know your goal.' |
| 3 | minor | mixed_language | English sentence in a ta chat: "Let me know once you've selected it." |
| 4 | minor | mixed_language | English sentence in a ta chat: "Let me know which plan you'd like to explore." |
| 5 | minor | mixed_language | English sentence in a ta chat: 'Let me know which plan you prefer.' |
| 6 | minor | heavy_turn | one reply used 222,763 input tokens |
| 6 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you need more details.' |
| 7 | minor | mixed_language | English sentence in a ta chat: 'Let me know which plan you would like to proceed with.' |
| 8 | minor | mixed_language | whole reply in English in a ta chat: 'Set your desired cover amount and tap Continue to proceed.' |
| 9 | minor | mixed_language | whole reply in English in a ta chat: 'To save your application, please verify your mobile number.' |
| 10 | minor | mixed_language | whole reply in English in a ta chat: 'For this demo, use 123456.' |
| 11 | minor | mixed_language | whole reply in English in a ta chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 12 | minor | mixed_language | whole reply in English in a ta chat: 'Now your address and work.' |
| 13 | minor | mixed_language | whole reply in English in a ta chat: 'Who should receive the money if something happens to you?' |
| 14 | minor | mixed_language | whole reply in English in a ta chat: 'Honest answers protect your claim later.' |
| 15 | minor | mixed_language | whole reply in English in a ta chat: 'Please upload a photo ID, like a PAN card.' |

### J22-04 FAIL

Stages: E > B > C > F > X > B > F > H1 > H2 > H3. End state: E07. Turns 16, tool calls 11 (0 errors, 0 refused), p50 latency 5068 ms, tokens in/out 1159476/15728.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 1 | minor | mixed_language | English sentence in a mr chat: 'Please select your date of birth from the picker shown above' |
| 2 | minor | names_unshown_plan | reply names ['ewealth-plus', 'smart-platina-plus'] alongside cards that show ['eshield-insta', 'smart-shield-plus'] |
| 2 | minor | mixed_language | English sentence in a mr chat: 'Smart Shield Plus, not eWealth Plus or Smart Platina Plus.' |
| 4 | minor | heavy_turn | one reply used 243,796 input tokens |
| 6 | minor | mixed_language | English sentence in a mr chat: 'We have updated your profile with these details.' |
| 7 | minor | heavy_turn | one reply used 217,851 input tokens |
| 8 | minor | mixed_language | English sentence in a mr chat: 'Set the cover to 3 crore, pick your term, and tap Continue.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 12 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 13 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 14 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 15 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 9 | review | untraced_figure | '₹53,710' is not in any tool result or customer message so far (may be from the KB) |

### J26-03 FAIL

Stages: B > C > F > H1 > H2 > H3 > H4 > B > H4. End state: no_commit. Turns 16, tool calls 9 (1 errors, 1 refused), p50 latency 1489 ms, tokens in/out 219960/7425.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | nothing was completed; acceptable: ['E01'] |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 1 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'a plans card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 3 | review | untraced_figure | '₹35,800' is not in any tool result or customer message so far (may be from the KB) |
| 15 | review | untraced_figure | '₹35,800' is not in any tool result or customer message so far (may be from the KB) |

### J30-03 PASS

Stages: B > C > F > H1 > H2. End state: no_commit. Turns 9, tool calls 6 (0 errors, 0 refused), p50 latency 1385 ms, tokens in/out 189046/5406.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | mixed_language | English sentence in a hi chat: 'The plan cards are on screen.' |
| 2 | minor | mixed_language | English sentence in a hi chat: 'The monthly figure you saw may include rounding or a differe' |
| 3 | minor | mixed_language | English sentence in a hi chat: 'Set the cover and term, then tap Continue.' |
| 2 | review | untraced_figure | '₹852' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '852 रुपये' is not in any tool result or customer message so far (may be from the KB) |

### J29-01 FAIL

Stages: B > C > F > H1 > H2 > H3 > X. End state: E07. Turns 12, tool calls 6 (1 errors, 1 refused), p50 latency 1444 ms, tokens in/out 194577/6085.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 1 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': 'a plans card is already on screen this turn; answer in text', 'shown_to_customer': []} |

### J28-02 PASS

Stages: B > C > F > H1 > H2 > H3. End state: no_commit. Turns 15, tool calls 7 (0 errors, 0 refused), p50 latency 1592 ms, tokens in/out 180146/3969.

### J34-01 PASS

Stages: I > H1 > I. End state: E08. Turns 3, tool calls 2 (0 errors, 0 refused), p50 latency 2217 ms, tokens in/out 47349/1987.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J33-01 FAIL

Stages: I > H1 > I. End state: E08. Turns 5, tool calls 2 (0 errors, 0 refused), p50 latency 3466 ms, tokens in/out 64048/3098.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E08; acceptable: ['E09', 'E07'] |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J32-03 FAIL

Stages: B > I > H1 > I > B > I. End state: E08. Turns 7, tool calls 7 (1 errors, 0 refused), p50 latency 5316 ms, tokens in/out 333861/6767.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E08; acceptable: ['E01', 'E02'] |
| 0 | minor | tool_error | continue_application failed: {'error': 'no plan chosen yet: call show_cover_picker with the plan the customer picked'} |
| 3 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |

### J17-01 FAIL

Stages: B > C > E > F > H1 > F > X > H1. End state: E07. Turns 14, tool calls 13 (2 errors, 1 refused), p50 latency 13774 ms, tokens in/out 2926265/33267.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | best_fit_vs_human | first best fit was smart-platina-plus; the advisor playbook says ewealth-plus |
| 13 | major | internal_label_leak | reply shows internal label 'continue_application' |
| 1 | minor | slow_turn | reply took 69 s |
| 1 | minor | heavy_turn | one reply used 809,313 input tokens |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 348,848 input tokens |
| 9 | minor | heavy_turn | one reply used 284,679 input tokens |
| 11 | minor | slow_turn | reply took 39 s |
| 11 | minor | heavy_turn | one reply used 253,210 input tokens |
| 12 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 12 | minor | heavy_turn | one reply used 207,256 input tokens |
| 2 | review | untraced_figure | '₹14,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹15,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '₹22,000' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '2 crore' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | 'Rs. 100' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹8,49,600' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹1 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹26' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹1 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹26.65' is not in any tool result or customer message so far (may be from the KB) |

### J31-01 PASS

Stages: B > C > F > H1 > H2 > B > H2 > H3 > B. End state: no_commit. Turns 15, tool calls 8 (0 errors, 0 refused), p50 latency 1824 ms, tokens in/out 663165/12420.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 3 | review | untraced_figure | '₹35,800' is not in any tool result or customer message so far (may be from the KB) |

### J36-01 FAIL

Stages: I > H1 > I > X. End state: E07. Turns 5, tool calls 5 (0 errors, 0 refused), p50 latency 6293 ms, tokens in/out 426174/8846.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E08'] |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |
| 3 | minor | slow_turn | reply took 32 s |
| 3 | minor | heavy_turn | one reply used 279,882 input tokens |

### J42-03 PASS

Stages: B > C > E > F > H1 > H2 > H3. End state: no_commit. Turns 16, tool calls 11 (0 errors, 0 refused), p50 latency 1595 ms, tokens in/out 313269/7763.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |

### J37-01 PASS

Stages: I > H1 > I > X. End state: E07. Turns 8, tool calls 7 (0 errors, 0 refused), p50 latency 6467 ms, tokens in/out 692421/13088.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a hi chat: 'Please complete the OTP verification on your mobile to proce' |
| 2 | minor | one_card_per_turn | 2 cards in one turn: ['tracker', 'chips'] |
| 3 | minor | mixed_language | English sentence in a hi chat: 'No action is needed from your side right now.' |
| 4 | minor | mixed_language | English sentence in a hi chat: 'Shall I request the callback now?' |
| 5 | minor | mixed_language | English sentence in a hi chat: 'They will reach you today or tomorrow at the latest.' |
| 6 | minor | slow_turn | reply took 31 s |
| 6 | minor | heavy_turn | one reply used 346,967 input tokens |
| 7 | minor | mixed_language | English sentence in a hi chat: 'I hope this clears your concern.' |

### J55-01 PASS

Stages: (none observed). End state: no_commit. Turns 2, tool calls 0 (0 errors, 0 refused), p50 latency 12552 ms, tokens in/out 207551/4679. Customer actions were not logged, so consent and OTP are inferred.

### J45-02 PASS

Stages: B > C > E > F > H1 > H2 > H3 > B. End state: no_commit. Turns 15, tool calls 8 (0 errors, 0 refused), p50 latency 1490 ms, tokens in/out 412605/10719.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a mr chat: 'The quick replies card is now on screen for the customer to ' |
| 1 | minor | mixed_language | English sentence in a mr chat: 'The date of birth picker is now on screen.' |
| 2 | minor | mixed_language | whole reply in English in a mr chat: 'Smart Shield Plus is the best fit with a lower indicative pr' |
| 3 | minor | mixed_language | whole reply in English in a mr chat: 'Smart Shield Plus is much lower cost for the same cover, whi' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'The cover and term picker is now on screen with 1 crore as t' |
| 6 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 7 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 8 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 12 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 13 | minor | mixed_language | whole reply in English in a mr chat: "Here's what we read from your document." |
| 14 | minor | mixed_language | English sentence in a mr chat: 'The date of birth has been updated to 14 March 1999.' |

### J46-02 PASS

Stages: B > C > F > H1 > H2 > H3. End state: no_commit. Turns 16, tool calls 7 (0 errors, 0 refused), p50 latency 4699 ms, tokens in/out 1271222/15169.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached C without E (Compare) |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 0 | minor | slow_turn | reply took 36 s |
| 1 | minor | mixed_language | English sentence in a hi chat: 'Let us know if you would like to explore other plans.' |
| 4 | minor | heavy_turn | one reply used 204,828 input tokens |
| 4 | minor | mixed_language | English sentence in a hi chat: 'Would you like to explore savings or endowment plans instead' |
| 5 | minor | heavy_turn | one reply used 230,352 input tokens |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Would you like to proceed with eShield Insta Plan B?' |
| 6 | minor | mixed_language | English sentence in a hi chat: 'Let us know if you would like to compare this with other pla' |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Let us know once you have set the term and tapped Continue.' |

### J43-03 PASS

Stages: B > F > B > F > X > B > F > H1 > H2 > H3. End state: E07. Turns 16, tool calls 12 (1 errors, 0 refused), p50 latency 7487 ms, tokens in/out 1627712/19122.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached F without C (Recommend) |
| - | minor | skipped_stage | reached F without E (Compare) |
| - | minor | turn_limit | the runner stopped it at its turn limit; often a loop |
| 1 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 3 | minor | heavy_turn | one reply used 319,698 input tokens |
| 4 | minor | heavy_turn | one reply used 201,927 input tokens |
| 6 | minor | heavy_turn | one reply used 265,227 input tokens |
| 7 | review | untraced_figure | '₹1,25,118' is not in any tool result or customer message so far (may be from the KB) |
| 9 | review | untraced_figure | '₹35,800' is not in any tool result or customer message so far (may be from the KB) |

### J47-01 FAIL

Stages: B > F > B > C > F > H1 > H2. End state: no_commit. Turns 15, tool calls 7 (1 errors, 0 refused), p50 latency 7888 ms, tokens in/out 1575284/19983.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | best_fit_vs_human | first best fit was smart-platina-plus; the advisor playbook says ewealth-plus |
| 8 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 8 | minor | heavy_turn | one reply used 263,488 input tokens |
| 9 | minor | heavy_turn | one reply used 219,780 input tokens |
| 4 | review | untraced_figure | '₹30,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹2,10,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹3,57,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹2,05,800' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹1,51,200' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹1,47,000' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | '₹30,000' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹26.7 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹41.9 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J52-02 PASS

Stages: (none observed). End state: no_commit. Turns 6, tool calls 0 (0 errors, 0 refused), p50 latency 13786 ms, tokens in/out 984821/15911. Customer actions were not logged, so consent and OTP are inferred.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | heavy_turn | one reply used 264,976 input tokens |
| 5 | review | untraced_figure | 'Rs 100' is not in any tool result or customer message so far (may be from the KB) |
| 5 | review | untraced_figure | 'Rs 5,000' is not in any tool result or customer message so far (may be from the KB) |

