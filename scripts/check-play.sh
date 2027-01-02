#!/usr/bin/env bash
# Is this .aab something Google Play would take?   check-play.sh <app.aab> <bundletool.jar> <build number>
set -u
AAB="$1"; BT="$2"; N="$3"; BAD=0
no() { echo "::error::$*"; BAD=1; }
java -jar "$BT" validate --bundle="$AAB" > /dev/null || no "bundletool rejects the package"
M=$(java -jar "$BT" dump manifest --bundle="$AAB")
get() { echo "$M" | grep -oE "$1=\"[^\"]*\"" | head -1 | cut -d'"' -f2; }
[ "$(get package)" = app.roadlesstravelled ] || no "wrong app id"
[ "$(get android:versionCode)" = "$N" ] || no "version code is $(get android:versionCode), not $N"
T=$(get android:targetSdkVersion); [ "${T:-0}" -ge 36 ] || no "targets Android API $T; Play needs 36"
[ "$(get android:debuggable)" = true ] && no "debuggable"
# every permission is one we explain to Google and to people (docs/store/PRIVACY_AND_LOCATION.md)
P=$(echo "$M" | grep -oE '<uses-permission[^>]*android:name="[^"]+"' | cut -d'"' -f2- | grep -oE '(android|com|app)\.[A-Za-z0-9_.]+' | sort -u)
echo "Permissions:"; echo "$P" | sed 's/^/  /'
X=$(echo "$P" | grep -vxFf "$(dirname "$0")/play-permissions.txt"); [ -z "$X" ] || no "permissions nobody has explained: $(echo $X)"
# 64-bit code must load on phones with 16 KB memory pages (Play blocks updates without it from 1 Feb 2027)
D=$(mktemp -d); unzip -q "$AAB" 'base/lib/*' -d "$D"
R=$(find "$D" -name '*.so' -path '*64*' | while read -r f; do
  readelf -lW "$f" | awk '$1=="LOAD"{print $NF}' | while read -r a; do [ $((a)) -ge 16384 ] || { echo "$(basename "$f")"; break; }; done; done | sort -u)
[ -z "$R" ] || no "not ready for 16 KB pages: $(echo $R)"
# from 15 Feb 2027 Google wants apps with more than 10 MB of this code to have a quarter of it shrunk. Said, not refused: it may only mean fewer people see the app
X=$(unzip -l "$AAB" | awk '$4 ~ /\/dex\/classes[0-9]*\.dex$/ {n += $1} END {printf "%d", n / 1048576}'); echo "Java and Kotlin code: $X MB"
unzip -l "$AAB" | grep -q 'obfuscation/proguard.map' || { [ "$X" -lt 10 ] || echo "::warning::$X MB of Java and Kotlin code and none of it shrunk (app.json, enableMinifyInReleaseBuilds). Google wants that from 15 February 2027"; }
echo "$(find "$D" -name '*.so' | wc -l) native libraries checked; package $(du -h "$AAB" | cut -f1), targets API $T"
rm -rf "$D"
[ $BAD = 0 ] && echo "PASS: ready for Play apart from its signature"; exit $BAD
