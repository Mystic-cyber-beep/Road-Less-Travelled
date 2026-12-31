# Taking the location out of photos people already have

**Off until Kara says yes.** The switch is `PHOTO_MEND` in `src/config/release.ts`; no build turns it on.
The code is `src/services/photoMend.ts`, and the tests are `photoMend.test.ts` and `cloudTrouble.test.ts`.

## What is always on, and never changes an old photo
- A new photo is cleaned as it is kept. If it can't be, it is kept as it was and stays on the phone.
- Anything leaving the phone is checked. An old photo that says where it was taken goes as a cleaned **copy**; the original isn't touched. If a copy can't be cleaned, sharing is refused kindly.

## What stays true while it is off
A few old photos may still hold a location: those an earlier version couldn't redraw when they were added. If one is
already in the backup, its copy there holds it too, and family can open it if the place was shared with them.
How many there are isn't known: nothing counts them.

## What it would do once it is on
Go over each kept photo at the start, and up to 20 backed-up copies at each backup.

**Proven before the old one goes.** All of these, or the photo is left exactly as it is:
1. The phone itself opens both the old and the new one, at the same size.
2. The file has the same number of dots each way, and is the same way up.
3. The drawing is the same to the last byte. It is never redrawn or squeezed again, so there can be no visible loss.
4. The old file holds only one still picture. One with a short clip, a second picture or an HDR layer is left alone.
5. The new file, read back from storage, is exactly what was meant to be written.
6. The original is copied to `photos-before/` on the phone and checked there.

A copy online is replaced in the same place, then downloaded again and compared. Nothing online is ever removed. One
that can't be proven stays there, still with its location, and is noted (`photos:left:v1`) for Kara to decide about.

**If the phone stops halfway.** The original is whole in at least one place at every step. The next start finishes the
job or puts the original back, even if the switch has been turned off since. A half-sent copy online is sent again from
the original on the phone.

**Undoing it.** Make a build with `EXPO_PUBLIC_PHOTO_MEND=undo`. Every photo on the phone goes back to exactly how it
was. An online copy stays clean, because it is the same picture and sending the old one would put the location back; its
original returns to the phone. Undo needs the same phone: the originals aren't in the backup, so a lost phone or an
uninstalled app loses them (the cleaned photos in the backup are still there).

Originals stay until the photo is deleted, all data is deleted, or it is undone. They use extra space, and they still
hold the location, on that phone only.

## Before switching it on
- [ ] Kara says yes, knowing the above.
- [ ] Tried on a test phone and a test account with real camera photos: Samsung, iPhone, a motion photo, an HDR photo.
      So far it has only run in automated tests, where opening a photo is pretended.
- [ ] The backup server's own copy of the photos is saved first.
- [ ] Decide when the kept originals may go.
