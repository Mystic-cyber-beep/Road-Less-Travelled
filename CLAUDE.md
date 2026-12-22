# Road Less Travelled — notes for development sessions

Before starting work, read these in order:
1. `docs/PRODUCT_VISION.md`: the owner's standing product brief (a commercial app, worldwide, privacy first).
2. `docs/ROADMAP.md`: audit, phases, free/premium split, risks, costs.
3. `docs/PROGRESS.md`: what is done, what is next, and the rules. Update it at the end of each session.
4. `ROAD_LESS_TRAVELLED_HANDOVER.md` (repository root): the shared briefing Kara uploads to ChatGPT
   and other assistants. At the end of every significant session, update the affected sections,
   the "Last updated" line and build numbers, and add a dated row to its change log. Keep the
   status marks honest (✅ tested, ☑️ built but not yet proven on a phone, 🟡 partial, 📋 planned).
   Never put passwords, keys, secrets, emails or user data in it.

Key rules:
- Never lose user data. Schema changes are additive and migrate existing rows.
- Never purchase, publish, switch on payments or broaden tokens without the owner's approval.
- This project is separate from Rediscovery Isle: never touch it.
- Work on the assigned branch, and don't merge to `main` without the owner's approval.
- Checks: `npx tsc --noEmit`, `npm test` (needs local Postgres; see README), and CI must stay green.
