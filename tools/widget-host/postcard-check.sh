# Sourced by run-preview.sh (it uses its adb helpers, $OUT, $DIR and RLT_DB). Emulator only, sample trips only.
# Makes a postcard from a sample trip the way a person does, presses Send, and takes the very file the share sheet was
# given. Checks: its size, the photo is on it, no hidden details, and nothing drawn near home or either end of the trip.
# The trip's photo is one that says where it was taken (made up), put there as an earlier version would have left it.
PC="$OUT/99-postcard-check.txt"; PCD="$OUT/99-postcard"; mkdir -p "$PCD"
RLT_FILES=/data/data/app.roadlesstravelled
adb root > /dev/null 2>&1; sleep 2; adb wait-for-device
pcq() { adb shell "sqlite3 $RLT_DB \"$1\"" 2>/dev/null | tr -d '\r'; }
python3 -c 'import PIL' 2>/dev/null || pip3 install --quiet --break-system-packages pillow 2>/dev/null || pip3 install --quiet --user pillow
PJ=$(pcq "select id from journeys where status='complete' and coalesce(activity,'drive')='drive' and coalesce(purpose,'')<>'work' and distance_m>9000 and new_m>1000 order by distance_m limit 1")
if [ -z "$PJ" ]; then echo "FAIL: no sample trip long enough to have a map on its card" | tee "$PC"
else
  adb shell am force-stop app.roadlesstravelled; sleep 1
  OWNER=$(adb shell stat -c %U:%G $RLT_FILES/files | tr -d '\r')
  adb shell mkdir -p $RLT_FILES/files/photos
  adb push "$DIR/../../test/fixtures/photos/says-where.jpg" $RLT_FILES/files/photos/walkthrough-1.jpg > /dev/null
  adb shell "chown -R $OWNER $RLT_FILES/files/photos; restorecon -R $RLT_FILES/files/photos"
  pcq "update journeys set photos='[{\\\"local\\\":\\\"file://$RLT_FILES/files/photos/walkthrough-1.jpg\\\"}]' where id='$PJ'"
  # home is set halfway along this very trip, so it has to be cut out of the middle too
  PH=$(pcq "select lon||','||lat from points where journey_id='$PJ' order by t limit 1 offset (select count(*)/2 from points where journey_id='$PJ')")
  HAD=$(pcq "select count(*) from kv where k='own:places'")
  [ "$HAD" = 0 ] && pcq "insert into kv (k,v) values ('own:places','{\\\"home\\\":{\\\"lonlat\\\":[$PH],\\\"detail\\\":\\\"\\\"}}')"
  pcq "select 'first',lon,lat from (select lon,lat from points where journey_id='$PJ' order by t limit 1) union all select 'last',lon,lat from (select lon,lat from points where journey_id='$PJ' order by t desc limit 1)" > "$PCD/ends.txt"
  [ "$HAD" = 0 ] && echo "home|$(echo "$PH" | tr ',' '|')" >> "$PCD/ends.txt"
  adb logcat -c
  adb shell am start -W -n app.roadlesstravelled/.MainActivity > /dev/null; sleep 30 # photos kept earlier are looked at 15 s after opening
  adb pull $RLT_FILES/files/photos/walkthrough-1.jpg "$PCD/kept-photo.jpg" > /dev/null 2>&1
  adb shell rm -rf $RLT_FILES/cache/postcards
  for lead in photo map; do
    open_link "postcard?journey=$PJ\\&lead=$lead" 14; appshot "99-postcard-$lead" 1
    adb logcat -c; tap "^Send the postcard"; sleep 12; appshot "99-postcard-$lead-share-sheet" 1
    adb pull $RLT_FILES/cache/postcards/lets-go.jpg "$PCD/$lead.jpg" > /dev/null 2>&1 || adb pull $RLT_FILES/cache/postcards/lets-go.png "$PCD/$lead.png" > /dev/null 2>&1
    adb logcat -d | grep -o '\[postcard\].*' | tail -1 | tr -d "\r" | sed "s/^\[postcard\][', ]*//; s/'$//" > "$PCD/$lead.json"
    adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | grep -qiE "chooser|resolver|intentresolver" && echo "share sheet open: yes" >> "$PC" || echo "FAIL: $lead: the share sheet didn't open" >> "$PC"
    back; adb shell rm -rf $RLT_FILES/cache/postcards
  done
  # the same screen in large letters
  adb shell settings put system font_scale 1.3; sleep 2; open_link "postcard?journey=$PJ" 12; appshot 99-postcard-large-text 1; adb shell settings put system font_scale 1.0; sleep 2
  python3 "$DIR/postcard-check.py" "$PCD" >> "$PC" 2>&1
  [ "$HAD" = 0 ] && pcq "delete from kv where k='own:places'"
  pcq "update journeys set photos='[]' where id='$PJ'"; adb shell rm -f $RLT_FILES/files/photos/walkthrough-1.jpg
  to_tabs
  cat "$PC"; grep -q FAIL "$PC" && echo "::warning::the postcard check failed, see 99-postcard-check.txt" || true
fi
