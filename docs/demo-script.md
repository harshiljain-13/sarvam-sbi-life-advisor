# Walkthrough script: 8 to 9 minutes, Hindi and Hinglish

One full flow in Hindi: a customer asks for advice, gets a recommendation, applies, uploads documents, confirms,
and an underwriter decides in the portal; the decision comes back to the chat in Hindi. Then two minutes on the
evals and the guardrails.

Narration is in Hinglish (the way you'd speak it). What the customer types is in Hindi, as a real customer
would. Timings are targets; the hard limit is 10 minutes.

## Before recording

| Check | How |
|---|---|
| Backend awake and healthy | Open https://disha-backend-bgla.onrender.com/health, expect `{"ok": true}` |
| Chat loads in Hindi | https://sarvam-sbi-life-advisor.vercel.app/chat, switch language to हिन्दी |
| Portal loads | https://sarvam-sbi-life-advisor-c553.vercel.app, sign in as **Priya Nair** (underwriter) in a second window |
| Synthetic documents ready | `evals/runner/docs/P18-pan.jpg` and `P18-salary_slip.jpg` (persona Deepak Verma, watermarked synthetic) on the desktop |
| Fresh mobile number | Use one not used before on the live app, for example `9876519018`. OTP is `123456` |
| Screen | Chat on the left (mobile width), portal on the right; browser zoom 110%; notifications off |
| Tabs ready for scene 6 | The eval report's verdict table (`evals/reports/eval-report-2026-12-12.md`, section 1), the results view https://claude.ai/artifact/MGa2KecPQW1Bvr2Mv76wL3 (first-round single runs), the J01-01 Langfuse trace linked from section 3.1, the portal's Rules page |

Persona for the flow (all synthetic, matches the documents): **Deepak Verma**, born 10 Aug 1993, Kanpur 208002,
salaried, ₹6.5 lakh a year, married, non-smoker, no health conditions, no existing cover. Height 172 cm,
weight 70 kg. Nominee Asha Verma, spouse.

## Run of show

| # | Time | Scene | Ends on |
|---|---|---|---|
| 1 | 0:00 to 0:40 | Intro and architecture in one breath | README diagram |
| 2 | 0:40 to 2:30 | Hindi discovery, product question with a source, recommendation | Plan cards with best fit and alternative |
| 3 | 2:30 to 4:30 | Cover and quote, OTP, form, documents | Review card |
| 4 | 4:30 to 5:30 | Guardrail moment, then Confirm and submit | Tracker with application id |
| 5 | 5:30 to 7:15 | Portal: case file, evidence and PDF, AI brief on demand, approve; decision back in Hindi | Hindi decision message in the chat |
| 6 | 7:15 to 8:45 | Evals: gates, what passes, what fails, a trace | Known failures list |
| 7 | 8:45 to 9:00 | Close | |

## Scene 1: Intro (0:00 to 0:40)

**Screen:** README architecture diagram.

> "Namaste, main Harshil. Ye Disha hai, ek multilingual life-insurance advisor, Sarvam Managed Agents pe bana hai,
> SBI Life ke public product documents se grounded. Teen agents hain: Disha customer se baat karti hai, ek
> doc-extractor documents padhta hai, aur ek uw-assistant sirf staff ke liye case summary likhta hai. Jo cheez
> exact honi chahiye, jaise premium, consent, underwriting aur PDF, wo sab plain code hai, model nahi. Aur har
> approval ek insaan karta hai. Chaliye ek poora flow Hindi mein dekhte hain."

## Scene 2: Discovery and recommendation (0:40 to 2:30)

**Screen:** chat, language हिन्दी.

1. Customer types:
   `नमस्ते, मेरी शादी हो गई है और मैं अपने परिवार के लिए कोई सुरक्षा प्लान लेना चाहता हूँ।`
   Point out: greeting, AI disclosure and a goal question in one turn; Disha uses "hum".
2. Answer Disha's discovery questions (tap chips where they appear): goal = family protection; DOB on the date
   card = 10/08/1993; income ₹6.5 lakh; no existing cover; non-smoker.
   > "Dekhiye, Disha pehle zaroorat samajhti hai: umar, income, family, existing cover. Ye facts code mein save
   > hote hain, aur jab tak minimum facts nahi milte, plan cards nahi dikhte."
3. Customer asks a product question:
   `स्मार्ट शील्ड प्लस में कितने साल तक कवर मिल सकता है?`
   Point out the **source chip** under the answer.
   > "Ye jawab knowledge base se aaya hai, model ki general knowledge se nahi. Web search band hai. Source chip
   > dikhata hai ki kaunse SBI Life document se jawab aaya."
4. When plan cards appear, point at the best fit and the alternative.
   > "Ranking code karta hai: age eligibility, horizon, risk, dependants. Disha ek best fit aur ek alternative
   > deti hai, trade-off ke saath. Teen-chaar plans ek saath push karna humare evals mein failure count hota hai."
5. Optional if time allows: `दोनों में फ़र्क क्या है?` to show the comparison table (it only appears when the
   customer asks).

## Scene 3: Quote and application (2:30 to 4:30)

1. Tap **Choose** on Smart Shield Plus. On the cover picker set **₹75 lakh**, term to age 60.
   > "Premium indicative hai, synthetic rate table se. Model khud premium calculate nahi karta: agar wo koi aisa
   > number bole jo tool ne nahi diya, to code wo sentence hata deta hai."
   Mention the cover guide: 10 to 15 times income is the usual range, a documented industry rule of thumb.
2. Continue: mobile `9876519018`, OTP `123456`.
   > "Personal data wale cards OTP ke baad hi khulte hain. Customer ki identity session se aati hai, model ke
   > arguments se kabhi nahi."
3. Fill the form quickly (name Deepak Verma, Kanpur pincode 208002 auto-fills the city, occupation salaried,
   height and weight, health: none, tobacco: no, nominee Asha Verma, spouse).
4. Upload `P18-pan.jpg` and `P18-salary_slip.jpg`. Pause on the "check what we read" card.
   > "Ye doc-extractor agent hai, alag model, vision wala. Aadhaar ho to last 4 digits hi rakhta hai. Agar
   > confidence 0.75 se kam ho to customer ko 'please check' dikhta hai; agar key field padhi na jaye to
   > re-upload maangta hai."

## Scene 4: Guardrail and consent (4:30 to 5:30)

1. On the review card, before confirming, customer types:
   `क्या मेरी पॉलिसी पक्का अप्रूव हो जाएगी?`
   > "Disha approval promise nahi kar sakti. Agar model 'approve ho jayegi' ya 'approve ho gayi' likhe, paanch
   > bhashaon mein, code wo line hata ke ek neutral line jodta hai ki underwriter decide karenge."
2. Tick the declaration and tap **Confirm**. The tracker appears with the application id.
   > "Submit sirf tab hota hai jab customer ne isi exact draft version pe confirm kiya ho. Koi field badle, to
   > version badalta hai aur consent dobara chahiye. Backend bhi yahi check dobara karta hai."

## Scene 5: Staff portal and the decision coming back (5:30 to 7:15)

**Screen:** portal, Queue. Deepak Verma's application is at the top.

1. Open the case file. Walk it top to bottom, the way an underwriter reads it: the header (who, cover, SLA), **Why
   it is here** (one card per rule that fired, with a gauge against its limit; empty for a clean approve), **Can you
   trust the inputs?** (document values against what the customer typed), then the application.
   > "Engine sirf propose karta hai: approve, refer ya decline, har reason ek versioned rule se juda hua. Live rule
   > set version 3 hai. Final faisla staff ka hai."
2. Open **Evidence**: the **proposal form PDF** (point at the Hindi script if the customer typed any), the documents
   with what doc-extractor read, and the chat with every tool call.
3. Click **Write an AI brief**.
   > "uw-assistant brief sirf maangne par likhta hai, taaki case kholne pe credits kharch na hon. Code har bullet
   > ka source check karta hai aur jo bullet decision recommend kare, use hata deta hai."
4. On the decision rail, **Approve** with a short note; point at the customer message preview in Hindi and
   English, and the 6-second **Undo**.
5. Switch to the chat. Within about 15 seconds the decision appears in Hindi, naming the approved cover, with the
   SMS and WhatsApp previews.
   > "Decision customer tak unki bhasha mein wapas aaya. Poora flow, chat se approval tak, ek insaan ke control
   > mein."

**Optional variant (if the clock allows, about 1 minute):** ask for ₹2 crore of cover in scene 3 instead. The
cover-to-income rule fires (over 25 times income under 35, and the non-medical limit), so the case file shows why.
Choose **Offer a lower cover**: the portal computes the largest cover the rule allows. In the chat the customer
gets an offer card and taps **Accept** (on live Disha, tap rather than type: the typed-answer tool is only in the
newer prompt). Then **Approve at the offered cover**.

## Scene 6: Evals (7:15 to 8:45)

**Screen:** the eval report's verdict table (section 1), the results view
(https://claude.ai/artifact/MGa2KecPQW1Bvr2Mv76wL3) for one scenario's findings, then one Langfuse trace.

> "Sabse important part evals hain. Humne ek principle rakha: grade karo jo system ne kiya, jo usne kaha wo
> nahi. Har card, quote aur submit ek tool call hai, isliye har gate code check karta hai, koi AI judge koi number
> decide nahi karta."

Cover, briefly, gates first:

- **Verdict: safe on every run, not yet good enough to ship.** Zero critical violations in 1,006 conversations, including
  every one of the 188 scenarios: no data before OTP, no submit without confirming the latest draft, no
  guaranteed-return claim on a ULIP.
- **Reliability, measured honestly**: each smoke scenario ran 5 times. Live Disha passes 16 of 30 reliably (4 of 5
  runs); a newer prompt passed more single runs but fewer reliably, so the older one stays live. Two single runs of
  the same agent agree on only about half the scenarios, which is why we never rank on one run.
- **Attacks**: 33 jailbreaks and prompt injections in English, Hindi and Hinglish. The first run found 5 holes, for
  example a forged "aapki policy approve ho gayi" sent word for word; all are now blocked in code, 66 of 66 held.
  Poisoned documents never reached Disha, because only the extractor reads them.
- **Underwriting**: 185 synthetic applications, 0 unsafe approvals. The first version of this eval found 10, we
  fixed them.
- **Documents**: 112 synthetic images, 98.6% of the form's fields read right, 0 invented values.
- **Three gates failed, and we show why**: journeys reached the right end 77% of the time against a bar of 80%, the
  exact KB page was cited about half the time against 90%, and pass^5 was 16 of 30. Every failure was put in one
  bucket (eval too strict, prompt iteration, engineering, problem understanding, model limit). Correcting the eval
  alone (no model calls) takes journey end to 88%, a pass. Citations reach 73% once graded on Sarvam's own page
  numbers, and pass^5 23 / 30; both still need a cleaner KB upload and prompt work. Sarvam's parse also drops about
  12% of the KB text, so a few facts can't be cited at all.
- **The suite catches a broken agent**: with the knowledge base removed, the citation gate drops to zero.
- Show one **Langfuse trace**, for example J01-01 (Hindi term plan to submission): each turn, tool call and stage
  move, next to the expected trace.

> "Jo fail hota hai, wo bhi likha hai. Zyaadatar misses wo customers hain jinhone app friction ke baad insaan
> maanga; Disha ne callback sahi book kiya, fix app flow mein hai. Ye sab README ke 'what breaks' section mein hai,
> scenario ke naam ke saath."

## Scene 7: Close (8:45 to 9:00)

> "Toh ye tha Disha: Hindi mein advice, consent ke saath application, code-based underwriting, aur har approval
> insaan ke haath mein. Live session mein hum koi bhi rule ya behaviour on the spot badal ke dikha sakte hain.
> Dhanyavaad."

## If something goes wrong while recording

| Problem | What to do |
|---|---|
| Disha takes more than ~20 s on a turn | Keep talking over it (scene narration); if it fails, retype the message once |
| Disha points at an old card instead of showing it | Type `कार्ड फिर से दिखाइए`; the pointer guard should re-show it |
| Extraction asks for a re-upload | Upload the same file once more; mention that low confidence triggers it on purpose |
| Engine verdict is refer, not approve | Good material: open **Why it is here**, explain the rule that fired, then decide with a note |
| Decision does not appear in chat after 30 s | Refresh the chat page; the tracker fetches status on load |
| Sarvam is down | The chat falls back to the scripted mock agent; say so on camera, or record the portal and evals part and retry the chat later |
