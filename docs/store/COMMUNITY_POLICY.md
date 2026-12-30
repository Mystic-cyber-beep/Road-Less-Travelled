# Community guidelines and moderation plan (draft)

> **Not in the first release.** The store version has no Feed, Hidden Gems or public photos. Keep this for the release
> that adds them; nothing here goes in the first listing or forms.

Covers member posts in the Feed (photos and routes of public places), hidden-gem suggestions and
place photos. Needed for Apple App Review Guideline 1.2 and Google Play's User Generated Content
policy. The in-app rules already enforced by code are marked ✅ (`src/core/communityPosts.ts`).
The live community needs the server migrations and a moderator rota (`docs/OWNER_DECISIONS.md`);
until then the Feed runs as an on-phone test community.

## Guidelines shown to members (short version for the app; ≈ 120 words)

**Share places worth the trip.** Post a public place you've been: a beach, a walk, a lookout, a
market. Tell people what's there and how to enjoy it.
- **Public places only.** No homes, private property, or places you need permission to enter.
- **Keep people private.** No faces of people who haven't agreed, no number plates, no contact
  details, links or exact times.
- **Safe and legal access.** Don't post closed areas, trespass, dangerous stunts or driving
  footage.
- **Your own photos.** Only photos you took or have the right to share.
- **Be decent.** No hate, harassment, sexual content, violence, spam or advertising.

Every post is checked before other members see it. Report anything that breaks these rules from
the ⋯ menu on the post; you can also block a member.

## What the app enforces before a post can be sent (✅ built)
- A public place must be tagged; only public kinds can be tagged (lookouts, waterfalls, beaches,
  picnic spots, reserves, campgrounds, gardens, heritage sites, scenic spots, op shops, cafés,
  markets, farm gates, and towns or suburbs as an area). Addresses and homes are refused.
- 10–500 characters; emails, phone numbers and links are refused.
- A route must start and finish at named public places, be trimmed, and the member confirms it's
  safe to share; up to 400 points.
- Photos are re-encoded, which removes location and camera data.
- The member confirms they're happy for the post to be shown to other members.
- Posts show the month, never the exact date or time.

## Moderation (✅ the flow is built; 👤 people and response times to decide)
1. **Before publication:** every post starts as *pending* and is visible only to its author and
   moderators. A moderator approves or turns it down (with an optional note the author sees).
2. **Reports:** one tap from the post's ⋯ menu, reason required: private property or someone's
   home · unsafe or illegal access · closed or no longer there · inappropriate photo or words ·
   not this place · something else. The post leaves the reporter's feed at once. One report per
   person per post. **Three reports hide the post** for everyone until a moderator looks.
3. **Block:** hides all of that member's posts from the blocker, at once. (Unblocking exists in
   the service code; 📋 an "Unblock all" control still needs adding to the Feed.)
4. **Withdraw:** authors can withdraw their own post at any time.
5. **Review queue:** pending posts first, then hidden and reported ones.

Proposed service levels (👤 to confirm; publish the chosen numbers in the terms):
| Item | Target |
|---|---|
| New posts reviewed | within 24 hours (beta: best effort, daily) |
| Reports of private property, people's safety, illegal or sexual content | within 24 hours; hidden at once if 3 reports |
| Other reports | within 72 hours |
| Appeals (author disagrees with removal) | reply within 7 days |

## What gets removed, and consequences
| Content | Action |
|---|---|
| Private homes, addresses, private property, places needing permission | Remove |
| Identifiable people without consent, children, number plates | Remove (or ask the author to re-post without them) |
| Contact details, links, advertising, spam, duplicate posts | Remove |
| Unsafe or illegal access, closed areas, dangerous driving or stunts | Remove |
| Hate, harassment, threats, sexual content, graphic violence | Remove; suspend the account; report illegal content to authorities where required |
| Photos the member didn't take / no right to share | Remove on report or a valid takedown notice |
| Out-of-date (closed, gone) | Hide, or add a note if useful history |

Repeat or serious breaches: warning → 30-day posting suspension → account removal from the
community (the rest of the app keeps working). Child sexual abuse material: removed, the account
closed, and reported to the relevant authority (in Australia the eSafety Commissioner / ACCCE).

## Records
Moderation decisions keep: post id, decision, reason, moderator, time. No other personal data.
Kept for 12 months (👤 to confirm) for appeals and store enquiries.

## Contact for content complaints
The support email on the store listing (👤). The terms of use (`docs/legal/TERMS_DRAFT.md`) need a
community section with these rules, shown and accepted, before the first public post.

## Still needed before it can go live
Moderators and response times (Kara), the two server updates for gems and posts plus a private photo store (Kara
approves), new content-rating and data-safety answers, and pictures of the Feed.
