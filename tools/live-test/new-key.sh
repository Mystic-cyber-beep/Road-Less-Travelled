#!/usr/bin/env bash
# Android only.   new-key.sh <test app.apk> <out>
# Moving to a permanent signing key without uninstalling: today's phones have the app signed with the shared
#    test key. A build signed by both keys goes over the top, then one signed by the new key alone (as Google
#    Play would deliver it). Every trip must still be there each time. The new key is made up here and thrown away.
set -u
BAD=0
APP="$1"; OUT="$2"; HERE="$(cd "$(dirname "$0")" && pwd)"; DIR="$(dirname "$APP")"; STORE="$(ls "$DIR"/store/*.apk | head -1)" # the version for the stores
T=$(mktemp -d); SIGN=$(ls "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -1)
OLD=(--ks "$DIR/debug.keystore" --ks-key-alias androiddebugkey --ks-pass pass:android)
NEW=(--ks "$T/new.jks" --ks-key-alias rlt --ks-pass pass:rehearsal)
keytool -genkeypair -keystore "$T/new.jks" -storepass rehearsal -keypass rehearsal -alias rlt -keyalg RSA -keysize 4096 -validity 10000 -dname CN=Rehearsal 2> /dev/null
"$SIGN" rotate --out "$T/line" --old-signer "${OLD[@]}" --new-signer "${NEW[@]}"
"$SIGN" sign "${OLD[@]}" --next-signer "${NEW[@]}" --lineage "$T/line" --rotation-min-sdk-version 28 --out "$T/both.apk" "$STORE" || BAD=1
"$SIGN" sign "${NEW[@]}" --out "$T/new.apk" "$STORE" || BAD=1
"$SIGN" verify --print-certs -v "$T/both.apk" > "$OUT/16-signatures.txt" 2>&1; "$SIGN" verify --print-certs -v "$T/new.apk" >> "$OUT/16-signatures.txt" 2>&1
# first, that Android really does refuse the new key on its own: otherwise the rest proves nothing
if adb install -r "$T/new.apk" 2>&1 | grep -q INSTALL_FAILED_UPDATE_INCOMPATIBLE; then echo "PASS 16-wrong-key (the new key alone is refused, as expected)"; else echo "FAIL 16-wrong-key"; BAD=1; fi
NAME=16-both-keys bash "$HERE/update.sh" android "$T/both.apk" "$OUT" || BAD=1
NAME=17-new-key bash "$HERE/update.sh" android "$T/new.apk" "$OUT" || BAD=1
rm -rf "$T"
exit $BAD
