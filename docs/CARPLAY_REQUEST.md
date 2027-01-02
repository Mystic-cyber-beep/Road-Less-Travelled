# The words for Apple's CarPlay form

**Draft, 2 January 2027. Not sent.** Kara sends it, from her own Apple developer account: [developer.apple.com/contact/carplay](https://developer.apple.com/contact/carplay). Why and when: `CAR_SCREEN.md`.

We couldn't see the form (it needs Kara's sign-in), so the boxes may have other names. Put each answer where it fits. **If it asks something that isn't here, stop and send us the words.** Read the terms before agreeing: they are between Kara and Apple.

Check on the day that every line is still true. Change it if it isn't. **This stays unsent until Kara has done a real drive with our directions and says yes.** So far only practice phones have done it (run 124: the practice Samsung passed all of it. On the practice iPhone every step of the directions passed; the walkthrough was marked failed at its last check, for a 33 second hole in the recorded trip. The phone's own log shows the Mac gave it no new position for 32.6 seconds just then, and the check now measures that). Nobody has driven with them on a real phone.

## Short answers

| If it asks for | Answer |
|---|---|
| Name, company, email, phone, address | *Kara fills these in. Don't write them in this file* |
| App name | Road Less Travelled |
| Bundle ID | app.roadlesstravelled |
| Apple ID of the app, Team ID | *Kara: App Store Connect › the app › App Information; and Membership details* |
| App Store link | Not on the App Store yet. In private beta with TestFlight |
| **Type of CarPlay app** | **Navigation (turn-by-turn directions)**. Only this one |
| Countries | Australia first |
| When it will be released | No date set |

## Tell us about your app

> Road Less Travelled is a driving and walking map for iPhone. It records the roads a person drives on their own map, and gives turn-by-turn directions, including routes that prefer roads they haven't driven before.
>
> The app gives active turn-by-turn route guidance on its own map: the next manoeuvre with its distance and road name, spoken directions, remaining distance and time, stops along the way, arrival, and a new route after a wrong turn. Routes are worked out on the iPhone from OpenStreetMap road data, so guidance and rerouting continue without reception when the road data for the area is already on the phone. The start and destination are not sent to a routing service.
>
> The app is in private beta through TestFlight and is not yet on the App Store. Turn-by-turn directions run in our development build and have been tried with simulated drives. Testing is not finished. They are not in the current TestFlight version yet, and we will test them on real roads before we release them.

## CarPlay features

> We are asking for the navigation entitlement so people can follow our directions on the car's display instead of looking at the iPhone. We have started planning the CarPlay version and have not released it.
>
> The first version will have:
> - our own map in the base view, following the car, in light and dark;
> - route guidance using CPMapTemplate and CPNavigationSession: upcoming manoeuvres, distance, and travel estimates;
> - spoken directions over the car's audio;
> - choosing a destination from a short list of recent and saved places;
> - ending guidance, and stopping at once when the car or CarPlay asks.
>
> It will not have photos, social features, messages, other people's locations or anything typed while driving. Nothing will need the iPhone to be picked up.

## Pictures

One developer says the form asks for some. Use only real ones:

1. Our directions on the iPhone, from a practice phone.
2. Our map in the CarPlay practice window, **once there is one**. Until then there isn't a picture of it. If a drawing is sent instead, it must say "design, not yet built" on it.

Before sending, look for a home address, a saved place, a name or a real trip in the picture.

## When to send it

Apple says to ask early, before building. Ours waits for two things: a real drive by Kara with our directions, and Kara's yes. Picture 2 should be there by then; if it isn't, send it without, because the waiting is the slow part. Change "have started planning" to what is true then.

## After sending

- Write the date here: ____
- Status: Certificates, Identifiers & Profiles › Identifiers › our app › Capability Requests.
- No answer after 4 weeks: ask Apple Developer Support once, quoting the date. Nothing is gained by sending it again and again.
