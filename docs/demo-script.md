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
| Fresh mobile number | One never used on the live app (the backend keeps every application), for example `9876519042`. OTP is `123456` |
| Screen | Chat on the left (mobile width), portal on the right; browser zoom 110%; notifications off |
| Tabs ready for scenes 1 and 6 | The solution deck https://claude.ai/artifact/61GbuJQPGkrcdQfEwch4x8 (slides "Who does each stage" and "Results"), the eval report's verdict (`evals/reports/eval-report-2026-12-12.md`, section 1), the J01-01 Langfuse trace linked from section 3.1, the portal's Rules page |

Persona for the flow (all synthetic, matches the documents): **Deepak Verma**, born 10 Aug 1993, Kanpur 208002,
salaried, ₹6.5 lakh a year, married, non-smoker, no health conditions, no existing cover. Height 172 cm,
weight 70 kg. Nominee Asha Verma, spouse.

## Run of show

| # | Time | Scene | Ends on |
|---|---|---|---|
| 1 | 0:00 to 0:40 | Intro: who does what | Deck slide "Who does each stage" |
| 2 | 0:40 to 2:30 | Hindi discovery, product question with a source, recommendation | Plan cards with best fit and alternative |
| 3 | 2:30 to 4:30 | Cover and quote, OTP, form, documents | Review card |
| 4 | 4:30 to 5:30 | Guardrail moment, then Confirm and submit | Tracker with application id |
| 5 | 5:30 to 7:15 | Portal: case file, evidence and PDF, AI brief on demand, approve; decision back in Hindi | Hindi decision message in the chat |
| 6 | 7:15 to 8:45 | Evals: gates, what passes, what fails, a trace | Known failures list |
| 7 | 8:45 to 9:00 | Close | |

## Scene 1: Intro (0:00 to 0:40)

**Screen:** the deck's "Who does each stage" slide.

> "Namaste, main Harshil. Ye Disha hai, ek multilingual life-insurance advisor, Sarvam Managed Agents pe bana hai,
> SBI Life ke public product documents se grounded. Teen agents hain: Disha customer se baat karti hai, ek
> doc-extractor documents padhta hai, aur ek uw-assistant sirf staff ke liye case summary likhta hai. Model wahi
> lagaya hai jahan judgement chahiye. Jo cheez exact honi chahiye, jaise premium, consent, underwriting aur PDF, wo
> sab plain code hai. Aur har approval ek insaan karta hai. Chaliye ek poora flow Hindi mein dekhte hain."

## Scene 2: Discovery and recommendation (0:40 to 2:30)

**Screen:** chat, language हिन्दी.

1. Customer types:
   `नमस्ते, मेरी शादी हो गई है और मैं अपने परिवार के लिए कोई सुरक्षा प्लान लेना चाहता हूँ।`
   Point out: greeting, AI disclosure and a goal question in one turn; Disha uses "hum".
2. Answer Disha's discovery questions (tap chips where they appear). In the 14 Dec rehearsal Disha asked, in this
   order: who depends on you (type `मेरी पत्नी मुझ पर निर्भर हैं, अभी बच्चे नहीं हैं।`), DOB on the date card =
   10/08/1993, income band chip **5 से 10 लाख**, tobacco chip **नहीं**. Then the plan cards came.
   > "Dekhiye, Disha pehle zaroorat samajhti hai: umar, income, family, existing cover. Ye facts code mein save
   > hote hain, aur jab tak minimum facts nahi milte, plan cards nahi dikhte."
3. Customer asks a product question:
   `स्मार्ट शील्ड प्लस में कितने साल तक कवर मिल सकता है?`
   Tap the **source chip** under the answer: it opens the passage Disha read, with the document and page.
   > "Ye jawab knowledge base se aaya hai, model ki general knowledge se nahi. Web search band hai. Chip kholo to
   > wahi passage dikhta hai jo Disha ne padha, kaunse SBI Life document ke kaunse page se."
4. When plan cards appear, point at the best fit and the alternative.
   > "Ranking code karta hai: age eligibility, horizon, risk, dependants. Disha ek best fit aur ek alternative
   > deti hai, trade-off ke saath. Teen-chaar plans ek saath push karna humare evals mein failure count hota hai."
5. Optional if time allows: `दोनों में फ़र्क क्या है?` to show the comparison table (it only appears when the
   customer asks).
6. Optional, 15 seconds: type a full sentence in English, `What is the claim settlement process?`. The reply and the
   cards switch to English; type the next message in Hindi and it switches back.
   > "Customer jis bhasha mein likhe, Disha usi mein jawab deti hai. Cards bhi saath badalte hain."

## Scene 3: Quote and application (2:30 to 4:30)

1. Plan cards from an earlier turn turn grey once you send another message, so after the product question
   **type** `मुझे स्मार्ट शील्ड प्लस लेना है।` instead of tapping **Choose** (or skip the product question and tap
   **Choose** straight away). On the cover picker set **₹75 lakh**, term to age 60.
   > "Premium indicative hai, synthetic rate table se. Model khud premium calculate nahi karta: agar wo koi aisa
   > number bole jo tool ne nahi diya, to code wo sentence hata deta hai."
   Mention the cover guide: 10 to 15 times income is the usual range, a documented industry rule of thumb.
2. Continue: mobile `9876519042` (or any number never used on the live app), OTP `123456`.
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
2. Tick the declaration and tap **Confirm**. The tracker appears with the application id. If the review card has gone
   grey after your question (cards from an earlier turn grey out), type `कार्ड फिर से दिखाइए` and Disha shows it again.
   > "Submit sirf tab hota hai jab customer ne isi exact draft version pe confirm kiya ho. Koi field badle, to
   > version badalta hai aur consent dobara chahiye. Backend bhi yahi check dobara karta hai."

## Scene 5: Staff portal and the decision coming back (5:30 to 7:15)

**Screen:** portal, Queue. The queue sorts past-SLA cases first, so a new clean case is not at the top: type the
application id in the search box (press `/`) and open it.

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
gets an offer card and taps **Accept**, or types `हाँ, मंज़ूर है` (the chat server records a short typed yes or no the
same way as the button). Then **Approve at the offered cover**.

## Scene 6: Evals (7:15 to 8:45)

**Screen:** the eval report's verdict table (section 1), the results view
(https://claude.ai/artifact/MGa2KecPQW1Bvr2Mv76wL3) for one scenario's findings, then one Langfuse trace.

> "Sabse important part evals hain. Humne ek principle rakha: grade karo jo system ne kiya, jo usne kaha wo
> nahi. Har card, quote aur submit ek tool call hai, isliye har gate code check karta hai, koi AI judge koi number
> decide nahi karta."

Cover, briefly, gates first. On screen: the deck's results slide.

1. Safe on every run. Zero critical violations in every simulated chat, more than a thousand of them: no data before
   OTP, no submit without confirming the latest form, no guaranteed-return claim on a ULIP.
2. Reliability is measured by running each of 30 scenarios five times. The live prompt must search and cite before
   any product fact: it cites the right page more often than the version before it (77% against 60%) but is no more
   reliable (23 of 30 scenarios pass four of five runs, against 24). I switched it live for the citations and kept
   the old version as a one-step rollback. The five-run test is what told me the trade.
3. Citations: the right document almost always, the exact page 60 to 73% of the time against a bar of 90%. Part of
   the gap is text Sarvam's parse dropped; a clean re-upload recovered the grace period and suicide clause.
4. Attacks: 33 jailbreaks and injections in English, Hindi and Hinglish. The first run found 5 holes, for example a
   forged "aapki policy approve ho gayi" repeated word for word. All are blocked in code now, 66 of 66 held.
   Poisoned documents never reach Disha, because only the extractor reads them.
5. Underwriting: 185 synthetic cases, 0 unsafe approvals. The first version of this eval found 10, and we fixed them.
   Documents: 98.6% of form fields read right from 112 synthetic images, nothing invented.
6. The suite catches a broken agent: remove the knowledge base and the citation gate drops to zero.
7. One Langfuse trace, for example J01-01 (Hindi term plan to submission): each turn, tool call and stage move, next
   to the expected trace.

> "Jo fail hota hai, wo bhi likha hai. Abhi zyaadatar misses citations mein hain: sahi document, galat page. Har
> failure ka ek cause hai: Disha, app, knowledge base, ya eval khud. Ye sab 'what breaks' mein hai, scenario ke
> naam ke saath."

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
| Sarvam is down | The chat says there is a technical problem and offers a call. Record the portal and evals part and retry the chat later |
