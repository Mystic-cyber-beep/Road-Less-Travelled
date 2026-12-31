# Sourced by run-preview.sh (it uses its adb helpers, $OUT, $DIR and RLT_DB). Emulator only, sample trips only.
# Makes a postcard from a made-up trip the way a person does, presses Send, and takes the very file the share sheet was
# given. Checks: its size, the photo is on it, no hidden details, and nothing drawn near home or either end of the trip.
# The trip's photo is one that says where it was taken (made up), put there as an earlier version would have left it.
PC="$OUT/99-postcard-check.txt"; PCD="$OUT/99-postcard"; mkdir -p "$PCD"
RLT_FILES=/data/data/app.roadlesstravelled
adb root > /dev/null 2>&1; sleep 2; adb wait-for-device
pcq() { adb shell "sqlite3 $RLT_DB \"$1\"" 2>/dev/null | tr -d '\r'; }
python3 -c 'import PIL' 2>/dev/null || pip3 install --quiet --break-system-packages pillow 2>/dev/null || pip3 install --quiet --user pillow
PJ=postcard-check; PME=$(pcq "select user_id from journeys limit 1")
if [ -z "$PME" ]; then echo "FAIL: no sample trips, so the card wasn't checked" | tee "$PC"
else
  adb shell am force-stop app.roadlesstravelled; sleep 1
  OWNER=$(adb shell stat -c %U:%G $RLT_FILES/files | tr -d '\r')
  adb shell mkdir -p $RLT_FILES/files/photos
  adb push "$DIR/../../test/fixtures/photos/says-where.jpg" $RLT_FILES/files/photos/walkthrough-1.jpg > /dev/null
  adb shell "chown -R $OWNER $RLT_FILES/files/photos; restorecon -R $RLT_FILES/files/photos"
  # its own trip, 35 km on public roads, so the map is always there and near enough to measure (postcard-trip.sql)
  sed "s/'ME'/'$PME'/g" "$DIR/postcard-trip.sql" > "$PCD/trip.sql"; adb push "$PCD/trip.sql" /data/local/tmp/postcard-trip.sql > /dev/null; rm "$PCD/trip.sql"
  adb shell "sqlite3 $RLT_DB < /data/local/tmp/postcard-trip.sql" >> "$PC" 2>&1
  pcq "update journeys set photos='[{\\\"local\\\":\\\"file://$RLT_FILES/files/photos/walkthrough-1.jpg\\\"}]' where id='$PJ'"
  # home is set halfway along this very trip, so it has to be cut out of the middle too
  PH=138.689454,-35.021088
  HAD=$(pcq "select count(*) from kv where k='own:places'")
  [ "$HAD" = 0 ] && pcq "insert into kv (k,v) values ('own:places','{\\\"home\\\":{\\\"lonlat\\\":[$PH],\\\"detail\\\":\\\"\\\"}}')"
  printf 'first|138.611165|-34.928146\nlast|138.672577|-35.072467\n' > "$PCD/ends.txt"
  [ "$HAD" = 0 ] && echo "home|$(echo "$PH" | tr ',' '|')" >> "$PCD/ends.txt"
  adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 30 # long enough that anything that goes over kept photos (off, src/services/photoMend.ts) would have
  adb shell rm -rf $RLT_FILES/cache/postcards
  for lead in photo map; do
    adb shell am force-stop app.roadlesstravelled; sleep 1; adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 12 # a page already open keeps the side it has
    open_link "postcard?journey=$PJ\\&lead=$lead" 14; appshot "99-postcard-$lead" 1
    tap "^Send the postcard"; sleep 12; appshot "99-postcard-$lead-share-sheet" 1 away
    adb pull $RLT_FILES/cache/postcards/lets-go.jpg "$PCD/$lead.jpg" > /dev/null 2>&1 || adb pull $RLT_FILES/cache/postcards/lets-go.png "$PCD/$lead.png" > /dev/null 2>&1
    adb logcat -d | grep -o '\[postcard\].*' | tail -1 | tr -d "\r" | sed "s/^\[postcard\][', ]*//; s/'$//" > "$PCD/$lead.json"
    adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | grep -qiE "chooser|resolver|intentresolver" && echo "share sheet open: yes" >> "$PC" || echo "FAIL: $lead: the share sheet didn't open" >> "$PC"
    back; adb shell rm -rf $RLT_FILES/cache/postcards
  done
  # the same screen in large letters
  adb shell settings put system font_scale 1.3; sleep 2; open_link "postcard?journey=$PJ" 12; appshot 99-postcard-large-text 1; adb shell settings put system font_scale 1.0; sleep 2
  adb pull $RLT_FILES/files/photos/walkthrough-1.jpg "$PCD/kept-photo.jpg" > /dev/null 2>&1
  python3 "$DIR/postcard-check.py" "$PCD" >> "$PC" 2>&1
  [ "$HAD" = 0 ] && pcq "delete from kv where k='own:places'"
  adb shell am force-stop app.roadlesstravelled; sleep 1
  pcq "delete from explored where first_journey='$PJ'; delete from journeys where id='$PJ'"; adb shell rm -f $RLT_FILES/files/photos/walkthrough-1.jpg
  to_tabs
  cat "$PC"; grep -q FAIL "$PC" && echo "::warning::the postcard check failed, see 99-postcard-check.txt" || true
fi
