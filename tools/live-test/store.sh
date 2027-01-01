#!/usr/bin/env bash
# The version for the stores on a new person's phone: no test tools, samples, previews or "planned"
# anywhere, by link either, and pictures of it.   store.sh android <store.apk> <out> | ios <Store.app> <out> <simulator id>
set -u
OS="$1"; APP="$2"; OUT="$3"; SIM="${4:-}"; HERE="$(cd "$(dirname "$0")" && pwd)"; ID=app.roadlesstravelled; BAD=0
DEV=(); [ "$OS" = ios ] && DEV=(--device "$SIM")
new_phone() {
  if [ "$OS" = android ]; then adb uninstall $ID > /dev/null; adb install -g "$APP" > /dev/null
  else xcrun simctl uninstall "$SIM" $ID; xcrun simctl install "$SIM" "$APP"; for p in location-always location motion photos; do xcrun simctl privacy "$SIM" grant $p $ID || true; done; fi
}
cd "$OUT" || exit 1
for f in "$HERE"/flows/store/[0-9]*.yaml; do
  # FAMILY=1: the family's private version, which has the new look, in place of the first walk through the shops' one
  [ "$(basename "$f")" = "$([ -n "${FAMILY:-}" ] && echo 18-store.yaml || echo 18-family.yaml)" ] && continue
  n=$(basename "$f" .yaml); T0=$(date +%s); AGAIN=
  for try in 1 2; do
    [[ "$n" = 18-* ]] && new_phone
    SEEN=$(cat touches.txt 2>/dev/null | wc -l); R=PASS
    timeout 900 maestro "${DEV[@]}" test --debug-output "$OUT/debug/$n" "$f" > "$n.txt" 2>&1 && break
    R=FAIL
    # again only when the log proves the test tool lost its own press (see run.sh)
    [ $try = 1 ] && [ "$OS" = ios ] && sleep 3 && tail -n "+$((SEEN + 1))" touches.txt | bash "$HERE/tool-press.sh" || break
    AGAIN=" (second try: the test tool's own touchscreen cancelled its press the first time)"; mv "$OUT/debug/$n" "$OUT/debug/$n-try1"; sleep 10
  done
  echo "$R $n ($(( $(date +%s) - T0 )) s)$AGAIN"
  [ $R = PASS ] || { BAD=1; tail -20 "$n.txt" >&2; if [ "$OS" = android ]; then adb exec-out screencap -p > "fail-$n.png"; else xcrun simctl io "$SIM" screenshot "fail-$n.png" > /dev/null 2>&1; fi; }
done
exit $BAD
