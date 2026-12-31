# Selling the app from Australia: what the official pages say

Written 30 December 2026. **General information, not legal or tax advice.** It assumes nothing about Kara's own
situation; please don't add personal details here, as this repository is public.

**How it was checked.** Apple's and Android's developer pages were read directly. The ATO, ABR, ASIC, business.gov.au,
Services Australia and Google's help sites are blocked from here, so those lines come from search results of the
official pages, on 30 December 2026. Open the links before relying on them.

## Short answers

| Question | What the pages say |
|---|---|
| Is a company needed? | No. A person can sell as a **sole trader**. They're personally responsible for the business's debts. Income goes in their own tax return. ([ATO](https://www.ato.gov.au/businesses-and-organisations/starting-registering-or-closing-a-business/starting-your-own-business/business-structures-key-tax-obligations)) |
| Is a sole trader's ABN enough? | For the structure, yes. For **iPhone sales, no**: Apple also wants GST registration. An ABN is free, for someone carrying on or starting an enterprise. A hobby doesn't qualify. ([ABR](https://www.abr.gov.au/business-super-funds-charities/applying-abn/abn-entitlement)) |
| Is a business name needed? | Not to trade under your own first name and surname. Otherwise yes, and you need an ABN first. A$47 for one year, A$108 for three. ([ASIC](https://www.asic.gov.au/for-business-and-companies/business-names/register-a-business-name), [prices](https://business.gov.au/registrations/register-your-business-name)) Whether an *app's* name counts is a question to ask |
| When is GST compulsory? | At A$75,000 or more turnover over 12 months, looking back or ahead. Register within 21 days. ([ATO](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/registering-for-gst)) |
| Can you register below that? | Yes, by choice. You generally stay in for at least 12 months, charge GST, claim it back on costs, and lodge activity statements. |
| What does **Apple** want? | "Apple requires that Australia-based developers have a GST registration to sell apps", even if the government doesn't. ABN and proof of GST. A **free** app needs neither. ([Apple](https://developer.apple.com/help/app-store-connect/manage-tax-information/provide-tax-information/)) |
| What does **Google** want? | A payments profile. Nothing found says GST registration is required. Its page says Australian sellers work out and pay their own GST, and Google may add 10% GST to its fee for sellers who aren't registered. ([Google](https://support.google.com/googleplay/android-developer/answer/138000)) Another Google page reads differently, so ask |

## Privacy: what the public sees
- **Apple:** an individual's **legal name** is the seller name ([Apple](https://developer.apple.com/programs/enroll/)).
  A seller in the European Union must also show an address or PO box, phone and email there. Not selling in the EU
  avoids that ([Apple](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/)).
- **Google:** legal name, country and developer email; and for an account that earns money, the **full address**
  ([Google](https://support.google.com/googleplay/android-developer/answer/13628312)).
- **ASIC:** the business names register is public; ASIC has a page on
  [hiding personal details](https://www.asic.gov.au/for-business-and-companies/business-names/register-a-business-name/hide-personal-details-on-the-business-name-register).
- So before step C3 of `OWNER_DECISIONS.md`, and before choosing "trader" in Play Console, read *First: keep your home address private* at the top of
  that page. Google's help says a payments profile can't use a PO box; ask whether a rented street address will do. Don't
  create the profile first: it may be hard to change.
- **ABN Lookup:** legal name, state and postcode are public, the street isn't, and details can be hidden for safety
  ([ABR](https://www.abr.gov.au/business-super-funds-charities/applying-abn/your-abn-details-abr), through search). **ASIC** can hide a home
  address for safety, but never a company's registered office ([ASIC](https://www.asic.gov.au/for-business-and-companies/companies/register-a-company/hide-a-residential-address-on-the-companies-register), through search).
- An organisation account shows the organisation's details and skips the 12-tester rule, but needs a D-U-N-S number.
  Its address is public too.

## Likely order, if the answers are yes
1. Release free. No ABN or GST needed for that by either store, as far as the pages say.
2. Ask the questions below.
3. ABN (free) → business name, if needed → Google payments profile → sell on Google.
4. GST only if the threshold is near or iPhone sales are worth it → Apple's agreement → sell on iPhone.

At A$4.99, being registered for GST costs about 31 cents of what Kara keeps per month from each Google subscriber, and
adds regular forms. Costs of running the app may include GST she could then claim.

---

# One page of questions, from 4 January

The ATO's phones are shut until **8 am Monday 4 January 2027**, and ASIC's online services until 9 am that day. The ATO
says Mondays are busiest. Write down the date, the person's first name and a reference number each time. Tell them only
what they ask for.

**ATO business line, 13 28 66** (Monday to Friday, 8 am to 6 pm)
1. I've made a phone app and may sell a A$4.99 monthly subscription. When does that become a business and not a hobby?
2. Can I get an ABN before my first sale? Should I?
3. If I'm under A$75,000, do I need GST to sell through Google Play?
4. When a customer in Australia buys through Google Play or the App Store, who owes the GST: me, or the store?
5. For GST turnover, do I count the full price or what the store pays me? What about buyers overseas?
6. Apple requires GST registration. If I register by choice, how often do I report, and could it be once a year?
7. If I stop selling, when can I cancel GST, and does anything have to be paid back?
8. The store takes its share before paying me. How do I show that in my tax return?
9. Can I claim things I paid for before I had an ABN?
10. If I make a loss, can it reduce tax on other income?
11. What records do I keep, and for how long?
12. Should I put money aside for tax, and will you ask for instalments?

**Services Australia** (your usual payment line if you get a payment; otherwise the free Financial Information Service,
132 300, Monday to Friday, 8 am to 5 pm)

Its pages say people on some payments must report starting self-employment or business income within 14 days
([page](https://www.servicesaustralia.gov.au/sole-trader-or-partnership-income)). They don't clearly say whether an ABN
with no sales counts. Only ask what applies:
1. If someone gets an ABN but hasn't sold anything, do they have to tell you? By when?
2. Does registering for GST make any difference?
3. How is app income counted: when a customer pays, when the store pays me, or as a yearly profit?
4. What costs can be taken off first? Store fees, server costs, equipment?
5. Would it change a payment, a concession card, or a partner's or family payment? How would I work out by how much?
6. Which form do you need, and how often do I update it?
7. Income may be a few dollars some months and more in others. How do I avoid a debt?
8. Do unpaid hours building the app count as work or activity?
9. If I stop, what do I send you?
10. Can I have that in writing?

**Also worth asking**
- **ASIC, 1300 300 630** (Monday to Friday, 8.30 am to 5 pm; check its Christmas closing dates): my store account is in my own name, but the app is called Road Less
  Travelled. Is that a business name I must register?
- **Google Play support:** can my public address be a rented business street address? (Its pages say no PO boxes.)
- **An accountant or registered tax agent:** is GST registration worth it just for iPhone sales?
