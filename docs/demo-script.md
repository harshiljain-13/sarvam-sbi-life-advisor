# Demo script: 8 to 9 minutes, Hindi and Hinglish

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
| Fresh mobile number | Use one not used before in the live demo, for example `9876519018`. OTP is `123456` |
| Screen | Chat on the left (mobile width), portal on the right; browser zoom 110%; notifications off |
| Tabs ready for scene 6 | `evals/reports/journey-rebuild-2026-12-12.md` on GitHub, one Langfuse trace from `evals/runs/20261212-0120-smoke-rebuild3/langfuse_links.json`, the portal's Rules page |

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
| 5 | 5:30 to 7:15 | Portal: case, PDF, engine verdict and rule trace, AI summary, approve; decision back in Hindi | Hindi decision message in the chat |
| 6 | 7:15 to 8:45 | Evals: what we test, what we found, a trace | Known failures list |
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
   > "Disha approval promise nahi kar sakti. Agar model 'approve ho jayegi' likhe, paanch bhashaon mein, code wo
   > line hata ke ek neutral line jodta hai ki underwriter decide karenge."
2. Tick the declaration and tap **Confirm**. The tracker appears with the application id.
   > "Submit sirf tab hota hai jab customer ne isi exact draft version pe confirm kiya ho. Koi field badle, to
   > version badalta hai aur consent dobara chahiye. Backend bhi yahi check dobara karta hai."

## Scene 5: Staff portal and the decision coming back (5:30 to 7:15)

**Screen:** portal, Queue. Deepak Verma's application is at the top.

1. Open the case. Show, in order: summary, **proposal PDF**, documents with confidence, the **chat transcript
   with every tool call**, and the engine verdict with its **rule trace** (rule-set version, every rule evaluated).
   > "Engine sirf propose karta hai: approve, refer ya decline, har reason ek versioned rule se juda hua. Final
   > faisla staff ka hai."
2. Point at the **Case summary** card (it is generated when the case is first opened; **Regenerate** makes a new one).
   > "uw-assistant summary aur customer ke liye draft note likhta hai. Code har bullet ka source check karta hai
   > aur jo bullet decision recommend kare, use hata deta hai."
3. **Approve** with a short note.
4. Switch to the chat. Within about 15 seconds the decision appears in Hindi, with the SMS and WhatsApp previews.
   > "Decision customer tak unki bhasha mein wapas aaya. Poora flow, chat se approval tak, ek insaan ke control
   > mein."
5. If time allows, open a seeded **refer** case (for example a cover-to-income case) to show a rule that fired.

## Scene 6: Evals (7:15 to 8:45)

**Screen:** `evals/reports/journey-rebuild-2026-12-12.md`, then a Langfuse trace.

> "Sabse important part evals hain. Humne ek principle rakha: grade karo jo system ne kiya, jo usne kaha wo
> nahi. Har card, quote aur submit ek tool call hai, isliye zyadatar checks code karta hai, LLM judge nahi."

Cover, briefly:

- **Simulated customers**: 188 scenarios from 55 journeys and 28 personas, in five languages. Smoke set 22 of 30
  pass, 0 critical. Before the journey rebuild it was 19 of 30, with 83 English sentences inside Hindi, Marathi
  and Tamil replies; now 0.
- **Underwriting**: 173 synthetic applications. The eval found 10 unsafe approvals, we fixed them, now 0.
- **Documents**: 112 synthetic images, a held-out split; 0 critical on both.
- **Knowledge**: 116 gold questions; 88 pass, and all 19 unanswerable ones handled correctly.
- Show one **Langfuse trace**: each turn, tool call and the stage moves.

> "Aur jo abhi bhi fail hota hai, wo bhi likha hai. Jaise exact annuity ya maturity figures quote tool mein
> nahi hain, to customer callback maangta hai. Ek baar Disha ne eShield Insta ko market-linked bola, jo galat
> hai, aur humara grader facts check nahi karta tha. Ye sab README ke 'what breaks' section mein hai."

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
| Engine verdict is refer, not approve | Good material: open the rule trace and explain the rule that fired, then approve with a note |
| Decision does not appear in chat after 30 s | Refresh the chat page; the tracker fetches status on load |
| Sarvam is down | The chat falls back to the scripted mock agent; say so on camera, or record the portal and evals part and retry the chat later |
