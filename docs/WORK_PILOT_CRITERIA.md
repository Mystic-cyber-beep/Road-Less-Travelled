# Work travel: the report, and when a pilot could start

**Built since, for test builds only (30 December 2026):** a report the worker makes on their own phone, from trips they marked
Work, for a shift, a day, a week or a month. Journeys › More › Work report (`src/core/workReport.ts`, `src/app/work-report/`). They
look it over, leave trips out, add a note and share it themselves as a PDF or a spreadsheet. Differences from the plan below:
there is no Start shift button (trips less than 8 hours apart are offered as one shift), corrections are notes and never
figures, and it hasn't been tried on a phone or a real drive.
**Added 31 December 2026:** one page to switch trips to Work by day; part of a trip can be private; two jobs can have separate
reports; pauses are on their own line; with towns on, where a day starts and ends is never named; a nudge when a note seems to
name somebody (it can miss names). Samples: `design/work-report-sample-day.pdf` and `-month.pdf`. Tax: `WORK_REPORT_ATO.md`.
A business version: `BUSINESS_VERSION_PLAN.md`.
**Also added 31 December 2026:** work is off until chosen, with how they work (driving first, or hours first with no driving
boxes). Hours are typed by the worker and kept apart from what the phone recorded. Optional client times by initials can
overlap, and a minute counts once in the total. Driving can be sorted into with a client, between clients, and to or from
home. The report goes by the worker's own email. Initials or a nickname are printed if the worker types them (they can leave
clients off), so rule 4 below needs agreeing again before any pilot. Samples: `design/work-report-sample-clients-day.pdf`,
`design/work-report-sample-hours-week.pdf`. **Everything about employers and a pilot is still only a plan.**

A plan for later (30 December 2026). No organisation has been contacted, and **we make no claim
about accuracy** until it has been measured on real phones. Picture: `design/work-report-sample.html` (made-up data).

**What it is:** a worker's own travel diary. **It is not a timesheet, payroll, tax or wage-compliance record**, not an NDIS
claim, and not a truck driver's work diary. It never works out pay. The employer's payroll records stay separate.

**Who it's for:** delivery drivers, truck drivers, support workers, and anyone who travels between jobs.

## What the app already has, and what it lacks

| Have now | Where | Not enough yet, because |
|---|---|---|
| Work tag, chosen by hand or as the default for new trips. Never guessed | `src/core/purpose.ts`, `src/app/purposes.tsx` | There's no shift start or end. (A tag covers a whole trip; the report can now take a private part out) |
| Work-only roads hidden from family (on by default) | `src/core/purpose.ts`, `src/services/sync.ts` | It hides roads. It isn't a report permission |
| Kilometres from the phone's GPS | `src/core/matcher.ts`, `src/services/processing.ts` | Short GPS gaps are joined with a straight line; long ones are left out. The report must say which |
| Driving, stopped and estimated time | `src/core/driveTime.ts`, `src/services/driveTimes.ts` | Done: a pause is kept apart, in the app and the report |
| Drives and stops within a trip | `legs()` in `src/core/driveTime.ts` | Only stops of 3 minutes or more count, so **quick drop-offs are missed** |
| Two recordings at once counted once | `src/core/overlap.ts` | Good for time; the report's kilometres need the same rule |
| Monthly kilometres by purpose | `src/core/insights.ts` | Untagged trips are guessed there. A report must use only trips the worker tagged Work |
| Export of everything (JSON and GPX) | `src/services/dataExport.ts` | It holds private trips and exact places. **Never give it to an employer** |

## Work mode (optional, off by default)

The worker taps **Start shift** and **End shift** while parked. Only trips inside the shift can enter a report. A shift left
running asks, then closes itself, and that time is marked as unsure. Ending a shift ends Work mode; personal recording
goes back to the worker's own settings. Nothing off shift is ever collected for, or shown in, a report.

## The report: shift, day or week

| Field | Rule |
|---|---|
| Dates, start and finish, time zone | From the shift. The time zone is always printed |
| Measured kilometres | GPS distance only. Kilometres across a gap are on their own line, never quietly added |
| Driving time | Time moving, without gaps |
| Stops | Number and total time, with the rule printed ("3 minutes or longer"). No places, no time for each stop |
| Paused | On its own line |
| GPS missing | On its own line: how long, and roughly how far in a straight line |
| Not included | One line for time not recorded *and* trips the worker left out, so a private trip isn't given away |
| Start to finish | The lines above must add up to it. If they don't, the report says so |
| Corrections | The worker's figure and reason beside the original. The original never changes and totals stay as measured |
| Accuracy | "Not yet tested against a trip meter" until the tests below pass, then the tested error |

Passenger trips and walks are listed apart from driving. No map, address, speed, driving score or client detail, ever.

## Worker first, then sharing

1. **Review.** The worker sees every line, leaves trips out, adds corrections, and warnings show at the top.
2. **Keep.** They save it as a PDF or spreadsheet file for themselves. This is the whole first version.
3. **Send, only if they choose.** They see exactly what goes, to whom, and send that one report themselves.
4. **Scheduled reports: much later.** Needs the employer's and the worker's written yes, and still waits for the worker's review.

| Who | Can |
|---|---|
| Worker | See, correct, export, send, stop, delete |
| Person the worker names | Read the reports sent to them. Nothing live, no trips, no map |
| Employer's administrator (later) | Invite and remove people. Can't open a report that wasn't sent to them |
| Our support | No access to anyone's reports |

- **Consent:** written, separate for each employer, in plain words, and saying no costs the worker nothing.
- **Stop at any time:** no more reports go, and any later in-app access ends. A file already sent can't be pulled back; say so first.
- **Keeping:** trips stay the worker's until they delete them. Suggested for copies held in the app for an employer: 90 days,
  then deleted. An employer may have to keep its own records longer, so get advice before fixing this.

## What must be true before any pilot

1. **Proven on real phones** (none of this is yet). At least 30 work-style drives across two Android phones and two
   iPhones, against a trip meter and a clock. Starting target, from `PHONE_TEST.md`: within 3% and 15 seconds. Kara agrees
   the target first and every miss is written down. Must include: locked phone with another map app open, no
   reception, tunnel or car park, low battery, pauses, short and long stops counted by hand, a 200-step walk, shift end (nothing
   recorded for work after it), and an app update with every trip kept. No trip silently missing or doubled.
2. **The normal app is out and steady.** No known fault that loses trips; backup and restore proven.
3. **The worker chooses.** No pressure from the boss, no live tracking.
4. **No client data.** No names, NDIS numbers, health notes or addresses. Correction reasons come from a short list, not free typing.
5. **Written privacy and legal advice.** Privacy Act, NDIS rules, record keeping, surveillance law in each state, insurance.
6. **A small test that ends.** One organisation, 5 to 10 adult volunteers, four weeks, their current method kept alongside.
   Success and deletion dates agreed first.

**Stop at once if** a private trip or client detail reaches anyone, or the kilometres are out by more than agreed.
**Kara decides** whether to approach anyone, after 1 and 2.

## Official rules to check (all unconfirmed)

The official pages couldn't be opened on 30 December 2026; these come from search summaries. Check each before relying on it.
- **Tax:** the ATO's [logbook method](https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/work-related-deductions/cars-transport-and-travel/motor-vehicle-and-car-expenses/expenses-for-a-car-you-own-or-lease/logbook-method)
  appears to need 12 weeks in a row, car odometer readings, and a reason for each trip. This report has none of those.
- **NDIS:** travel is covered in its [pricing arrangements](https://www.ndis.gov.au/providers/pricing-arrangements). We found no clear rule on what trip records to keep.
- **Trucks:** the heavy vehicle regulator [approves electronic work diaries](https://www.nhvr.gov.au/safety-accreditation-compliance/fatigue-management/electronic-work-diary-ewd). We aren't one.
- **Employers tracking staff:** [NSW law](https://legislation.nsw.gov.au/view/whole/html/inforce/current/act-2005-047) appears to need written notice, usually 14 days ahead. Other states weren't checked.
