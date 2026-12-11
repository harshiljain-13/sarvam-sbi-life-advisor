# Trajectory grading report

Source: evals/runs/20261211-2327-new-extractor-check/records.jsonl. Generated 2026-12-11 23:41 UTC by evals/trajectory (code only, no LLM).

**0 of 4 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 5 |
| minor | 28 |
| review | 2 |

End states seen: E07 x4

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 4 |
| best_fit_mismatch | major | 1 |
| mixed_language | minor | 27 |
| tool_error | minor | 1 |
| untraced_figure | review | 2 |

## Conversations

### J28-02 FAIL

Stages: B > C > F > H1 > H2 > H3 > H4 > X. End state: E07. Turns 17, tool calls 8 (1 errors, 1 refused), p50 latency 1419 ms, tokens in/out 213045/6814.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |
| 1 | minor | tool_error | show_quick_replies failed: {'refused': True, 'reason': 'a plans card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 3 | review | untraced_figure | '₹7,060' is not in any tool result or customer message so far (may be from the KB) |

### J22-04 FAIL

Stages: B > C > E > F > B > X. End state: E07. Turns 8, tool calls 9 (0 errors, 0 refused), p50 latency 7073 ms, tokens in/out 966879/13240.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E03'] |
| 2 | major | best_fit_mismatch | cards rank smart-shield-plus first but the reply talks about ['eshield-insta'] |
| 1 | minor | mixed_language | English sentence in a mr chat: 'Please use the date picker above.' |
| 2 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you would like to compare these two or procee' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you want to apply for Smart Shield Plus.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you would like to proceed with this cover.' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'Shall I request a callback for you?' |

### J24-01 FAIL

Stages: B > C > E > F > H1 > H2 > H3 > H4 > B > H4 > X. End state: E07. Turns 23, tool calls 12 (0 errors, 0 refused), p50 latency 2168 ms, tokens in/out 465721/10052.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E03', 'E01'] |

### J01-05 FAIL

Stages: B > C > E > B > F > H1 > H2 > H3 > H4 > X. End state: E07. Turns 23, tool calls 11 (0 errors, 0 refused), p50 latency 3441 ms, tokens in/out 653226/12126.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02', 'E03'] |
| 0 | minor | mixed_language | English sentence in a mr chat: 'Please select your date of birth using the picker.' |
| 1 | minor | mixed_language | whole reply in English in a mr chat: 'Smart Shield Plus offers lower yearly premiums for the same ' |
| 2 | minor | mixed_language | whole reply in English in a mr chat: 'The biggest difference is the yearly premium, with Smart Shi' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'Please pick an income band.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'Let me know if you want to proceed.' |
| 6 | minor | mixed_language | English sentence in a mr chat: 'Please set your cover and term.' |
| 7 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 8 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 12 | minor | mixed_language | English sentence in a mr chat: 'The form will handle nominee details.' |
| 13 | minor | mixed_language | English sentence in a mr chat: 'Please complete the form details.' |
| 14 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 15 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 16 | minor | mixed_language | whole reply in English in a mr chat: "Here's what we read from your document." |
| 17 | minor | mixed_language | whole reply in English in a mr chat: 'Now your income proof, such as a salary slip or ITR.' |
| 18 | minor | mixed_language | whole reply in English in a mr chat: "Here's what we read from your document." |
| 19 | minor | mixed_language | whole reply in English in a mr chat: 'You can edit any section before submitting.' |
| 20 | minor | mixed_language | English sentence in a mr chat: 'Please update it in the form.' |
| 21 | minor | mixed_language | English sentence in a mr chat: 'Please review and tap Confirm.' |
| 22 | minor | mixed_language | English sentence in a mr chat: 'A callback has been logged.' |
| 4 | review | untraced_figure | '65 लाख' is not in any tool result or customer message so far (may be from the KB) |

