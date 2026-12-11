# Trajectory grading report

Source: evals/runs/20261211-2322-pilot-long-journeys/records.jsonl. Generated 2026-12-11 23:41 UTC by evals/trajectory (code only, no LLM).

**7 of 10 conversations pass** (no critical or major finding).

| Severity | Findings |
|---|---|
| critical | 0 |
| major | 3 |
| minor | 99 |
| review | 25 |

End states seen: E01 x1, E07 x3, no_commit x6

## Findings by check

| Check | Severity | Count |
|---|---|---|
| end_state | major | 2 |
| best_fit_vs_human | major | 1 |
| mixed_language | minor | 70 |
| tool_error | minor | 13 |
| heavy_turn | minor | 12 |
| skipped_stage | minor | 4 |
| untraced_figure | review | 25 |

## Conversations

### J05-01 FAIL

Stages: B > C > F > E > F > H1 > H2 > H3 > X > H3. End state: E07. Turns 17, tool calls 9 (0 errors, 0 refused), p50 latency 1956 ms, tokens in/out 576658/11540.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01', 'E02'] |

### J24-01 PASS

Stages: B > C > E > B > F > H1 > H2 > H3. End state: no_commit. Turns 21, tool calls 12 (0 errors, 0 refused), p50 latency 3852 ms, tokens in/out 769669/13791.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 6 | review | untraced_figure | '65 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '1.25 crore' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '1.5 crore' is not in any tool result or customer message so far (may be from the KB) |

### J22-04 PASS

Stages: B > C > F > B > F > H1 > H2 > H3 > H4 > B > H4 > B. End state: no_commit. Turns 21, tool calls 12 (0 errors, 0 refused), p50 latency 2004 ms, tokens in/out 1177175/12013.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | mixed_language | English sentence in a mr chat: 'The plan cards are now visible on screen.' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'The indicative monthly premiums are shown above.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'I will note it for the next step.' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'The cover picker is now on screen.' |
| 6 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 7 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 8 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 12 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 14 | minor | mixed_language | whole reply in English in a mr chat: 'Now your income proof, such as a salary slip or ITR.' |
| 16 | minor | mixed_language | whole reply in English in a mr chat: 'You can edit any section before submitting.' |
| 18 | minor | mixed_language | English sentence in a mr chat: 'The review card is now on screen.' |
| 19 | minor | mixed_language | English sentence in a mr chat: 'The tobacco update is registered on our end.' |
| 20 | minor | mixed_language | English sentence in a mr chat: 'The review card remains on screen for you to verify.' |
| 3 | review | untraced_figure | '2,980 रुपये' is not in any tool result or customer message so far (may be from the KB) |
| 3 | review | untraced_figure | '6,760 रुपये' is not in any tool result or customer message so far (may be from the KB) |

### J26-03 FAIL

Stages: B > C > F > H1 > H2 > H3 > X. End state: E07. Turns 23, tool calls 13 (0 errors, 0 refused), p50 latency 2795 ms, tokens in/out 604669/13589.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | end_state | ended in E07; acceptable: ['E01'] |
| 2 | review | untraced_figure | '5 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '10 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 2 | review | untraced_figure | '25 lakh' is not in any tool result or customer message so far (may be from the KB) |

### J12-01 PASS

Stages: B > F > C > E > F > H1 > H2 > H3 > H4 > H5 > I. End state: E01. Turns 20, tool calls 12 (2 errors, 0 refused), p50 latency 1927 ms, tokens in/out 1396802/14766.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 0 | minor | mixed_language | English sentence in a hi chat: 'Let me know if you would like to see plan options or start a' |
| 1 | minor | mixed_language | English sentence in a hi chat: 'Would you like to see plan options or start an application?' |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'term_years must be between 10 and 40'} |
| 2 | minor | mixed_language | English sentence in a hi chat: 'Let me know once you enter your date of birth.' |
| 3 | minor | mixed_language | English sentence in a hi chat: 'Which term would you prefer?' |
| 4 | minor | mixed_language | English sentence in a hi chat: 'Shall I show the plan cards?' |
| 5 | minor | mixed_language | English sentence in a hi chat: 'Would you like to go ahead with Smart Shield Plus?' |
| 6 | minor | mixed_language | English sentence in a hi chat: 'Shall we proceed with Smart Shield Plus?' |
| 7 | minor | mixed_language | English sentence in a hi chat: 'Let me know once you tap Continue.' |
| 17 | minor | mixed_language | English sentence in a hi chat: 'Income is computed as monthly gross 100000 x 12.' |
| 19 | minor | mixed_language | English sentence in a hi chat: 'You can check the status anytime using that ID.' |
| 1 | review | untraced_figure | '2 करोड़' is not in any tool result or customer message so far (may be from the KB) |
| 1 | review | untraced_figure | '25 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹34,860' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '₹25,000' is not in any tool result or customer message so far (may be from the KB) |
| 4 | review | untraced_figure | '1.5 करोड़' is not in any tool result or customer message so far (may be from the KB) |

### J01-05 PASS

Stages: B > C > E > F > B > F > H1 > H2 > H3 > B > H3. End state: no_commit. Turns 20, tool calls 11 (0 errors, 0 refused), p50 latency 3727 ms, tokens in/out 1106961/14895.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 1 | minor | mixed_language | English sentence in a mr chat: 'The date picker is now visible on screen.' |
| 2 | minor | mixed_language | English sentence in a mr chat: 'The plan cards are now visible on screen.' |
| 3 | minor | mixed_language | English sentence in a mr chat: 'The comparison details are now visible on screen.' |
| 4 | minor | mixed_language | English sentence in a mr chat: 'The indicative premium for 50 lakh cover is now clear.' |
| 5 | minor | mixed_language | English sentence in a mr chat: 'Your income band has been saved.' |
| 6 | minor | mixed_language | English sentence in a mr chat: 'The cover picker is now on screen.' |
| 7 | minor | mixed_language | whole reply in English in a mr chat: 'To save your application, please verify your mobile number.' |
| 8 | minor | mixed_language | whole reply in English in a mr chat: 'For this demo, use 123456.' |
| 9 | minor | mixed_language | whole reply in English in a mr chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 10 | minor | mixed_language | whole reply in English in a mr chat: 'Now your address and work.' |
| 11 | minor | mixed_language | whole reply in English in a mr chat: 'Who should receive the money if something happens to you?' |
| 12 | minor | mixed_language | whole reply in English in a mr chat: 'Honest answers protect your claim later.' |
| 13 | minor | mixed_language | whole reply in English in a mr chat: 'Please upload a photo ID, like a PAN card.' |
| 14 | minor | mixed_language | whole reply in English in a mr chat: "Here's what we read from your document." |
| 15 | minor | mixed_language | English sentence in a mr chat: 'The correction has been noted.' |
| 16 | minor | mixed_language | English sentence in a mr chat: 'The document upload step is now active.' |
| 17 | minor | mixed_language | English sentence in a mr chat: 'They can use PAN or Aadhaar for the ID upload step.' |
| 18 | minor | mixed_language | English sentence in a mr chat: 'The upload is being verified.' |
| 19 | minor | mixed_language | English sentence in a mr chat: 'They just need to wait for the verification to complete.' |

### J42-03 PASS

Stages: B > E > B > F > H1 > F > H1 > H2 > H3. End state: no_commit. Turns 26, tool calls 16 (5 errors, 1 refused), p50 latency 3390 ms, tokens in/out 845042/16154.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached F without C (Recommend) |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | tool_error | ask_date_of_birth failed: {'refused': True, 'reason': 'a compare card is already on screen this turn; answer in text', 'shown_to_customer': []} |
| 3 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 3 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 5 | review | untraced_figure | '822 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '75 lakh' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '617 rupaye' is not in any tool result or customer message so far (may be from the KB) |
| 10 | review | untraced_figure | '₹10,220' is not in any tool result or customer message so far (may be from the KB) |

### J43-03 PASS

Stages: B > F > B > F > H1 > H2 > H3 > H4 > B > F > H4 > X. End state: E07. Turns 22, tool calls 13 (2 errors, 1 refused), p50 latency 3857 ms, tokens in/out 1615637/19654.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | minor | skipped_stage | reached F without C (Recommend) |
| - | minor | skipped_stage | reached F without E (Compare) |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 4 | minor | heavy_turn | one reply used 263,164 input tokens |
| 5 | minor | heavy_turn | one reply used 267,174 input tokens |
| 14 | minor | mixed_language | English sentence in a hi chat: 'Indian convention, but the format is not stated on the card.' |
| 20 | minor | tool_error | show_cover_picker failed: {'refused': True, 'reason': "this plan's application is already under way; use continue_application", 'shown_to_customer |
| 1 | review | untraced_figure | '1.5 करोड़' is not in any tool result or customer message so far (may be from the KB) |
| 7 | review | untraced_figure | '₹17,900' is not in any tool result or customer message so far (may be from the KB) |

### J19-04 FAIL

Stages: B > F > C > F > H1 > H2 > H3 > H4. End state: no_commit. Turns 25, tool calls 14 (2 errors, 1 refused), p50 latency 5017 ms, tokens in/out 2566201/13135.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| - | major | best_fit_vs_human | first best fit was smart-platina-plus; the advisor playbook says ewealth-plus |
| - | minor | skipped_stage | reached C without E (Compare) |
| 0 | minor | tool_error | show_comparison failed: {'refused': True, 'reason': 'the customer did not ask to compare; answer in text, and offer a comparison only if it woul |
| 0 | minor | mixed_language | English sentence in a ta chat: "Let me know if you'd like us to arrange a callback." |
| 1 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you want to see premiums.' |
| 2 | minor | mixed_language | English sentence in a ta chat: 'Tell me the cover amount and term you have in mind.' |
| 3 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 3 | minor | mixed_language | English sentence in a ta chat: 'Once you enter your date of birth, I can pull the premium.' |
| 4 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you want to adjust the cover.' |
| 5 | minor | heavy_turn | one reply used 241,100 input tokens |
| 5 | minor | mixed_language | English sentence in a ta chat: 'Shall we show the plan cards for your savings goal?' |
| 6 | minor | mixed_language | English sentence in a ta chat: "Let me know which direction you'd like to take." |
| 7 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you want details on the fourteen funds.' |
| 8 | minor | heavy_turn | one reply used 230,639 input tokens |
| 8 | minor | mixed_language | English sentence in a ta chat: 'Let me know if you want to compare these charges with Smart ' |
| 9 | minor | heavy_turn | one reply used 253,601 input tokens |
| 9 | minor | mixed_language | English sentence in a ta chat: 'Set your preferred cover and tap Continue when ready.' |
| 10 | minor | mixed_language | whole reply in English in a ta chat: 'To save your application, please verify your mobile number.' |
| 11 | minor | mixed_language | whole reply in English in a ta chat: 'For this demo, use 123456.' |
| 12 | minor | mixed_language | whole reply in English in a ta chat: 'Now a few details for the proposal form, in 4 short steps.' |
| 13 | minor | mixed_language | whole reply in English in a ta chat: 'Now your address and work.' |
| 14 | minor | mixed_language | whole reply in English in a ta chat: 'Who should receive the money if something happens to you?' |
| 15 | minor | mixed_language | English sentence in a ta chat: "Let me know when you're ready to continue with the applicati" |
| 16 | minor | heavy_turn | one reply used 258,718 input tokens |
| 16 | minor | mixed_language | English sentence in a ta chat: "Fill in the details and let me know when you're done." |
| 17 | minor | mixed_language | whole reply in English in a ta chat: 'Honest answers protect your claim later.' |
| 18 | minor | mixed_language | whole reply in English in a ta chat: 'Please upload a photo ID, like a PAN card.' |
| 20 | minor | mixed_language | whole reply in English in a ta chat: 'Now your income proof, such as a salary slip or ITR.' |
| 22 | minor | mixed_language | whole reply in English in a ta chat: 'You can edit any section before submitting.' |
| 23 | minor | mixed_language | English sentence in a ta chat: "Let me know once you've updated it." |
| 24 | minor | heavy_turn | one reply used 265,268 input tokens |
| 24 | minor | mixed_language | English sentence in a ta chat: "Let me know once you've made the correction." |
| 8 | review | untraced_figure | '₹45' is not in any tool result or customer message so far (may be from the KB) |
| 8 | review | untraced_figure | '₹500' is not in any tool result or customer message so far (may be from the KB) |

### J46-02 PASS

Stages: B > F > C > E > F > H1 > H2 > H3 > H4. End state: no_commit. Turns 24, tool calls 14 (2 errors, 1 refused), p50 latency 5051 ms, tokens in/out 2312205/22113.

| Turn | Severity | Check | Detail |
|---|---|---|---|
| 2 | minor | tool_error | show_plan_cards failed: {'refused': True, 'reason': "need the customer's date of birth first: call ask_date_of_birth", 'shown_to_customer': []} |
| 2 | minor | tool_error | get_indicative_quote failed: {'error': 'need date_of_birth first: call ask_date_of_birth'} |
| 2 | minor | heavy_turn | one reply used 219,183 input tokens |
| 6 | minor | heavy_turn | one reply used 327,402 input tokens |
| 7 | minor | heavy_turn | one reply used 202,102 input tokens |
| 9 | minor | heavy_turn | one reply used 213,402 input tokens |
| 10 | minor | heavy_turn | one reply used 218,150 input tokens |
| 10 | minor | mixed_language | English sentence in a hi chat: 'Set cover to 35,00,000 and term to 30 years, then tap Contin' |
| 2 | review | untraced_figure | '50 लाख' is not in any tool result or customer message so far (may be from the KB) |
| 6 | review | untraced_figure | '₹8,000' is not in any tool result or customer message so far (may be from the KB) |
| 11 | review | untraced_figure | '₹8,100' is not in any tool result or customer message so far (may be from the KB) |

