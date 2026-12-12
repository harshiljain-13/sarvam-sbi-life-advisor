// Internal names that must never reach the customer: a copy of `internal_label_patterns` in
// evals/trajectory/spec.yaml (the grader's list). journey.test.ts fails if the two drift apart, so rename a tool,
// card or stage in both places in the same change.
export const INTERNAL_LABEL_PATTERNS: string[] = [
  "\\b(?:show_plan_cards|show_comparison|show_cover_picker|show_quick_replies|ask_date_of_birth|save_needs|get_customer_context|get_indicative_quote|continue_application|submit_application|check_application_status|request_application_change|respond_to_offer|request_human_callback|recommend_plans|compare_plans|create_application|get_application_status|submit_offer_response)\\b",
  "\\bUW-[A-Z]{2,4}-\\d{2}[A-Z]?\\b",
  "\\b(?:best_fit|product_id|income_band|tobacco_use|shown_to_customer|confirm_token|draft_version)\\b",
  "\\b(?:smart-shield-plus|eshield-insta|smart-platina-plus|ewealth-plus|smart-platina-young-achiever|smart-scholar-plus|smart-annuity-plus|retire-smart-plus)\\b",
  "\\b(?:refused|ui_event|ui_text|tool call|function call|system prompt|retrieved snippet|knowledge base chunk|sarvam_kb_find)\\b",
  "\\[cite:[^\\]]*\\]",
  "\\b[SE]\\d{2}\\b|\\bFM\\d{2}\\b",
];

// Chat-server words the grader does not list but the customer must not see either: the context block's own keys
// and markers, and new field names.
export const EXTRA_INTERNAL_PATTERNS: string[] = [
  "\\[(?:context|ui_event|state)\\]",
  "\\b(?:latest_card_on_screen|allowed_next|missing_facts|risk_appetite|horizon_years|existing_cover|mobile_verified|form_steps_done|stage_before|stage_after|product_facts|market_linked|lock_in_years|plan_type)\\b",
];
