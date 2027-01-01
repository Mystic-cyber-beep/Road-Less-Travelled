#!/usr/bin/env bash
# Runs the app's own Android code that speaks when nothing else of it runs (Watch.kt, and expo-location's service with our patch)
# on a pretend phone, in seconds and without Android's tools. It tries what that code decides; not what Android does with it.
#   tools/native-test/run.sh [folder with expo-location's android sources, patched]     needs Java and Gradle's Kotlin (GRADLE_HOME)
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../.."; SRC="${1:-$ROOT/node_modules/expo-location/android}"
LIB="${GRADLE_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v gradle)")")")}/lib"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/java" "$T/out"
awk -v d="$T/java" '/^\/\/# /{ f = d "/" $2; p = f; sub(/\/[^\/]*$/, "", p); system("mkdir -p " p); next } { print > f }' "$HERE/fakes.txt"
javac -nowarn -d "$T/out" $(find "$T/java" -name '*.java') 2>&1 | grep -v JAVA.*OPTIONS || true
CP=$(ls "$LIB"/kotlin-{compiler-embeddable,stdlib,reflect,script-runtime,daemon-embeddable}-*.jar "$LIB"/kotlinx-coroutines-core-jvm-*.jar "$LIB"/trove4j-*.jar "$LIB"/annotations-*.jar | tr '\n' ':')
STD=$(ls "$LIB"/kotlin-stdlib-2*.jar | head -1)
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -nowarn -no-stdlib -no-reflect -cp "$T/out:$STD" -d "$T/out" "$HERE"/*.kt \
  "$ROOT/modules/rlt-motion/android/src/main/java/app/roadlesstravelled/motion/Watch.kt" "$SRC/src/main/java/expo/modules/location/services/LocationTaskService.kt" 2>&1 | grep -v JAVA.*OPTIONS || true
java -cp "$T/out:$STD" WatchTestKt 2>&1 | grep -v JAVA.*OPTIONS; exit "${PIPESTATUS[0]}"
