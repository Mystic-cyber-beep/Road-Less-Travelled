#!/usr/bin/env bash
# Test screenshots go to a prerelease, as the widget walkthrough's do. Older ones go once the new one exists.
[ -d out ] || exit 0
(cd out && zip -qr "../live-$1.zip" . -x '*.mp4')
P="live-test-$1"; TAG="$P-b$2"
for i in 1 2 3 4; do
  T="$GITHUB_SHA"; [ $i -gt 2 ] && T=main
  gh release create "$TAG" "live-$1.zip" --target "$T" --prerelease --title "Live sharing walkthrough ($1, build $2)" --notes "Automated test on a simulated phone, with made-up people. Not an app release." && break
  # the same run again: its results replace the earlier try's
  gh release upload "$TAG" "live-$1.zip" --clobber && break
  [ $i = 4 ] && exit 1; sleep 30
done
gh release list --limit 100 --json tagName -q '.[].tagName' | grep "^$P-b" | grep -vx "$TAG" | while read -r o; do gh release delete "$o" --cleanup-tag -y || true; done
