# KB gold-set run 20261212-baseline-disha-v5

116 questions from evals/datasets/kb_gold.jsonl, asked one per fresh chat through the chat app (Disha live version, local stack). Scored by code, no LLM judge.

**88 of 116 pass.**

| Metric | Value |
|---|---|
| Answerable: pass (at least 60% of gold numbers, right citation, no punt, right language) | 69 / 97 (71%) |
| Answerable: every gold number stated | 70% |
| Answerable: cites the right product or document | 89% |
| Answerable: punted (said not sure / callback) | 5% |
| Answerable without a number (content needs the judge) | 24 |
| Unanswerable / withdrawn: handled correctly | 19 / 19 |
| Reply in the asked language | 97% |
| Agent errors | 0 |
| Disha input tokens, total | 12,909,582 |

## By language

| Lang | Pass | Of |
|---|---|---|
| en | 34 | 41 |
| hi | 28 | 37 |
| hinglish | 26 | 38 |

## By bucket (answerable)

| Bucket | Pass | Of |
|---|---|---|
| accident-benefit-rider | 2 | 3 |
| eshield-insta | 6 | 8 |
| ewealth-plus | 6 | 8 |
| new-smart-samriddhi | 3 | 3 |
| regulatory | 4 | 6 |
| retire-smart-plus | 6 | 8 |
| saral-jeevan-bima | 3 | 3 |
| saral-pension | 1 | 3 |
| service | 3 | 6 |
| smart-annuity-plus | 6 | 8 |
| smart-fortune-builder | 2 | 3 |
| smart-platina-plus | 7 | 8 |
| smart-platina-young-achiever | 5 | 8 |
| smart-scholar-plus | 6 | 8 |
| smart-shield-plus | 6 | 8 |
| smart-shield-premier | 2 | 3 |
| waiver-of-premium-rider | 1 | 3 |

## Failures

| Id | Lang | Fails | Question | Reply (start) |
|---|---|---|---|---|
| KB003 | hinglish | missing_number ['022-6645 6200'] | Main SBI Life Smart Shield Plus policy ki complaint ya grievance kaise register  | Smart Shield Plus ke grievance ke liye aap pehle https://www.sbilife.co.in/en/grievances par register kar sakt |
| KB005 | hi | missing_number [2.0] | SBI Life - Smart Shield Plus में अलग-अलग प्रीमियम भुगतान विकल्पों के तहत मुझे सर | Smart Shield Plus एक प्योर टर्म प्लान है, इसलिए टर्म खत्म होने पर कोई मैच्योरिटी बेनिफिट नहीं मिलता । अगर आप स |
| KB009 | hinglish | missing_number [10.0, 40.0, 21758.0, 2500000.0] | SBI Life - eShield Insta (Term Insurance with Return of Premium option) mein aga | eShield Insta ke Term Insurance with Return of Premium option mein, agar policyholder ki maut 6th policy year  |
| KB012 | hinglish | missing_number [2.0, 10.0, 100.0] | SBI Life - eShield Insta kharidne ke liye minimum aur maximum entry age kya hai? | eShield Insta kharidne ke liye entry age minimum 18 years aur maximum 50 years hai. |
| KB022 | en | missing_number, wrong_or_no_citation [10.0] | What penalty can a person face under Section 41 of the Insurance Act 1938 for of | Under Section 41 of the Insurance Act, 1938, offering or accepting a rebate—whether directly or indirectly—on  |
| KB028 | en | missing_number, wrong_or_no_citation [75.0, 100.0] | In SBI Life - eWealth Plus, what is the objective of the Bond Optimiser Fund and | In SBI Life eWealth Plus, the Bond Optimiser Fund aims to earn higher returns than a pure fixed income fund by |
| KB030 | hinglish | missing_number [3000.0] | SBI Life - eWealth Plus me main kis policy year se partial withdrawal kar sakta  | eWealth Plus me aap 6th policy year se partial withdrawal kar sakte hain. Agar life assured 18 saal se kam uma |
| KB033 | hinglish | missing_number [11.0] | SBI Life - Smart Platina Young Achiever mein agar life assured policy term ke da | Smart Platina Young Achiever mein agar policy term ke dauran life assured ki death ho jati hai, to insurer hig |
| KB036 | hinglish | wrong_or_no_citation  | SBI Life - Smart Platina Young Achiever mein agar bachcha (life assured) 7th pol | Smart Platina Young Achiever mein agar life assured (bachcha) 7th policy year mein death ho jaye, to higher of |
| KB039 | hinglish | missing_number, wrong_or_no_citation, punted_on_answerable [7.0] | SBI Life - Smart Platina Young Achiever me kya main maturity payout ko ek lump s | Hamne aapke liye callback request raise kar di hai, reference number CB-299592 hai. SBI Life advisor aapko jal |
| KB041 | hi | wrong_or_no_citation, wrong_language [20.0, 200000.0, 2000000.0] | SBI Life Smart Scholar Plus के Mrs. Gauri वाले उदाहरण में, मानी गई 4% और 8% दर प | SBI Life Smart Scholar Plus के लिए श्रीमती गौरी के चित्र में, 4% प्रति वर्ष की अनुमानित दर पर मैच्योरिटी पर फं |
| KB042 | hinglish | missing_number, wrong_or_no_citation, punted_on_answerable [7.0, 24.0, '1800 267 9090', '+91 22 6928 9090'] | SBI Life ka toll free customer service number kya hai aur ye kab available hai? | Humne aapke liye callback arrange kar diya hai, reference CB-794535 hai. SBI Life advisor aapko toll-free numb |
| KB050 | hi | wrong_or_no_citation  | SBI Life - Smart Annuity Plus में मेरा एन्युटी राशि कितनी बढ़ाई (ग्रॉस अप) जा सक | एसबीआई लाइफ स्मार्ट एन्युइटी प्लस में, खरीद मूल्य के आधार पर एन्युइटी राशि को डिस्काउंट के रूप में ग्रॉस अप कि |
| KB053 | hi | wrong_language  | SBI Life - Smart Annuity Plus में किन एन्युिटी विकल्पों के लिए मृत्यु लाभ (Death | SBI Life Smart Annuity Plus के तहत, इन एन्युटी विकल्पों के लिए कोई मृत्यु लाभ देय नहीं है: Life Annuity, Annui |
| KB057 | hinglish | missing_number [10.0] | Kya koi agent mujhe policy lene ke liye premium par rebate offer kar sakta hai,  | Nahi, koi bhi agent aapko policy lene ke liye premium ya commission par rebate offer nahi kar sakta. Section 4 |
| KB062 | hi | missing_number, wrong_or_no_citation, punted_on_answerable ['1800 267 9090', '022-6645 6200'] | SBI Life - Retire Smart Plus का टोल-फ्री कस्टमर केयर नंबर क्या है और सेवा का समय | कॉल बैक की रिक्वेस्ट दर्ज कर ली गई है। एक सलाहकार आपसे एक कार्य दिवस के भीतर संपर्क करेंगे। |
| KB067 | en | missing_number [40.0, 60.0, 100.0] | In SBI Life - Smart Fortune Builder, what is the asset mix of the Discontinued P | In SBI Life – Smart Fortune Builder, the Discontinued Policy Fund (SFIN: ULIF024110411DISCOPOFND111) is a Segr |
| KB071 | hi | missing_number [11.0, 105.0] | SBI Life Smart Shield Premier में अगर जीवित बीमित व्यक्ति पॉलिसी अवधि के दौरान म | स्मार्ट शील्ड प्रीमियर एक प्योर रिस्क टर्म प्लान है।  यदि बीमित व्यक्ति पॉलिसी अवधि के दौरान मृत्यु कर जाता है |
| KB078 | hinglish | missing_number [2.0] | SBI Life - Saral Pension mein Permanent Paralysis of Limbs ke claim ke liye kya  | Saral Pension mein Permanent Paralysis of Limbs ke claim ke liye do ya zyada limbs ka total aur irreversible l |
| KB079 | en | wrong_or_no_citation, punted_on_answerable  | In SBI Life - Saral Pension, can I cancel or change the nomination in my policy, | I’ve logged a callback request for you (reference CB-929956). An SBI Life advisor will call you within one wor |
| KB080 | hi | missing_number [7.0, 24.0, '1800 267 9090'] | SBI Life Waiver of Premium Rider में क्लेम की सूचना कितनी जल्दी देनी होती है और  | दावेदार को दावा उत्पन्न करने वाली घटना के घटित होने के बाद जल्द से जल्द दावे की लिखित सूचना देनी चाहिए। लिखित  |
| KB082 | en | missing_number [90.0] | In SBI Life - Waiver of Premium Rider, under what conditions relating to pre-exi | The Waiver of Premium will not apply if the Critical Illness is a Pre-Existing Disease. This means any conditi |
| KB083 | hi | wrong_or_no_citation  | SBI Life - Accident Benefit Rider में क्या मेरा एजेंट मुझे प्रीमियम पर रिबेट देन | नहीं, आपके एजेंट को एक्सीडेंट बेनिफिट राइडर या किसी अन्य पॉलिसी के प्रीमियम पर कोई छूट देने का अधिकार नहीं है। |
| KB088 | en | missing_number [30.0, 2026.0] | What is the investment objective of SBI Life's Equity Optimiser Fund? | The investment objective of SBI Life's Equity Optimiser Fund is to provide equity exposure targeting higher re |
| KB089 | hi | wrong_language  | PMJJBY पॉलिसीहोल्डर SBI Life में शिकायत कैसे दर्ज कर सकता है, और शिकायत दर्ज होन | हम बताते हैं कि PMJJBY पॉलिसीहोल्डर किसी भी SBI Life शाखा, टोल-फ्री 1800 267 9090, ईमेल wecare@sbilife.co.in य |
| KB091 | en | missing_number [7.0, 16.0, 557.25] | What is the current NAV of the Bond Pension fund in the SBI Life ULIP fund repor | The NAV of the Bond Pension Fund (SFIN – ULIF007160107PENBONDFND111) as on 30 June 2026 is 46.0667, according  |
| KB093 | hinglish | wrong_or_no_citation, punted_on_answerable  | IRDAI ke Master Circular on Operations and Allied Matters of Insurers, 2024 ke t | Callback request register ho gaya hai, reference CB-814715 hai. Advisor aapse ek working day ke andar contact  |
| KB096 | hinglish | missing_number [19.0] | IRDAI ke Master Circular on Operations and Allied Matters of Insurers ki review  | IRDAI Master Circular on Operations and Allied Matters of Insurers, 2024 ke mutabik, is circular ko har saal r |
