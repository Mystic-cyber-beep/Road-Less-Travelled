# A business version: one page for Kara to decide

**Nothing here is decided, promised or built.** No business has been contacted. Costs were found by search on
31 December 2026 and need checking on the seller's own page before any spending.

## What exists now, at no extra cost to run

Work is off until somebody turns it on. Then they put in their hours, and their clients' times if they need them, beside
the trips the phone recorded. It becomes a PDF or spreadsheet, made on their phone, which they email from their own email app. There's no server, no boss's login and no tracking. It's in test builds only.

## Three ways it could go

| | What a business gets | What it would need | Extra cost to run |
|---|---|---|---|
| **A. Worker's report** (built, not proven) | Reports emailed by each worker | Real drives checked against a trip meter; people trying it | **A$0** |
| **B. Send to my workplace** | A shared inbox of reports each worker chose to send, with "seen" and "question" | Workplace accounts, invitations, roles, storage, delete rules, a simple website, support | Server about **US$25 a month** ([Supabase Pro](https://supabase.com/pricing), likely shared with the main app), plus email and support time |
| **C. Business subscription** | B for a whole team on one bill, with company settings | All of B, plus business billing, contracts, GST, insurance, a promised response time | B, plus card fees and insurance. **Needs quotes** |

**Live tracking of staff is not in any of them.** It would change what this app is, and brings workplace surveillance law.

**Kara decided on 31 December 2026: no workplace inbox.** Reports go by email from the worker's own phone, free, and nothing
passes through a server of ours. B and C stay here only as a record of what they would take.

## Before B or C

1. **Accuracy.** Meet the limits in `WORK_PILOT_CRITERIA.md` on real phones and real shifts.
2. **Legal advice** (cost: needs a quote). Privacy, workplace surveillance in each state, health information in support work,
   who owns a report, and what happens when someone leaves.
3. **A structure.** ABN, GST and who carries the risk: see `BUSINESS_PATHWAY_AU.md`.
4. **Security.** A review of the server rules, so one workplace can never see another's.
5. **Promises.** Never "ATO approved", "payroll ready" or "award compliant": see `WORK_REPORT_ATO.md`.

## Decisions for Kara

| # | Decide | Suggestion |
|---|---|---|
| 1 | Is the worker's report free, or part of Premium? | Leave it free while it's being tested |
| 2 | May two or three people you know try it on real shifts? | Yes, after you've tried it on your own drives |
| 3 | Do you want a workplace side at all (B)? | **Decided: no.** Email from the worker's phone |
| 4 | Is live staff tracking ruled out for good? | Yes |
| 5 | Is there a budget for legal advice before B? | Get one quote first |
| 6 | Should it stay inside this app, or be a separate app later? | Inside for now. An adventure app and a staff app may not suit one name |

## Still to find out from people who do the work

The app guesses none of these. What might change sits together in `SHIFT_RULES` (`src/core/workShift.ts`) and `CLIENT_RULES`
(`src/core/workClients.ts`).

1. **Paid from where to where?** From leaving home, from the first pick-up, or from the first client's door? And at the end?
2. **Breaks.** Unpaid ones? Fixed or as taken? Does a long gap between clients count as paid?
3. **Two clients at once.** Is that time paid once, or claimed for each client?
4. **Driving.** Which is paid or claimed: with a client, between clients, to and from home? By the kilometre, by time, or both?
5. **A limit for each client.** Is there one, over a day, a week or a month, and does driving use it up?
6. **What the workplace wants.** Which form, how often, sent to whom, and are initials all right?
7. **After midnight and public holidays.** Which day does the time go on?
