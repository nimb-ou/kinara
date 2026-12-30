#!/bin/sh
# Builds Safar, signs it with the Apple account in Xcode, installs it on the iPhone and starts it.
# It never removes an app, and what Safar saved on the phone stays.
# A free Apple account's signature lasts 7 days, so run this the evening before a trip: after that Safar does not open.
# Usage: ios/phone.sh [web folder]     The web folder is dist unless you name another one.
set -e
stop() { echo "$1"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
WEB=$(cd "${1:-$HERE/../dist}" 2>/dev/null && pwd) || stop "There is no folder ${1:-dist}. Build the web app first."
[ -f "$WEB/index.html" ] || stop "$WEB has no index.html, so it is not the web app. Build it first."
[ -f "$WEB/files.json" ] || echo "Note: $WEB has no files.json, so this copy cannot update itself over the air."
cd "$HERE"
mkdir -p build-phone/old
LOG=build-phone/log.txt
SIGN_IN="Xcode is not signed in. Open Xcode, then Settings, Apple Accounts, and sign in with your Apple account. Then run this again."

TEAM=$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | sed -n 's/.*teamID = \([A-Z0-9]*\);.*/\1/p' | head -1)
[ -n "$TEAM" ] || stop "$SIGN_IN"
# The iPhone that is paired with this Mac, or the one named in KINARA_PHONE when there are several.
LIST=$(mktemp); xcrun devicectl list devices --json-output "$LIST" >/dev/null 2>&1 || true
PHONE=${KINARA_PHONE:-$(python3 -I -c 'import json,sys
for d in json.load(open(sys.argv[1]))["result"]["devices"]:
    h = d["hardwareProperties"]
    if h.get("reality") == "physical" and h.get("deviceType") == "iPhone": print(h["udid"]); break' "$LIST" 2>/dev/null)}
rm -f "$LIST"; [ -n "$PHONE" ] || stop "No iPhone is paired with this Mac. Connect it by cable, unlock it and tap Trust."
answers() { xcrun devicectl device info details --device "$PHONE" --timeout 20 >/dev/null 2>&1; }
AWAY="The iPhone does not answer. Unlock it and connect it by cable, or put it on the same Wi-Fi as this Mac."
# KINARA_WAIT=minutes: build now and wait that long for the phone, instead of giving up at once.
[ -n "$KINARA_WAIT" ] || answers || stop "$AWAY"

# Xcode would use its last signature again, with the old end date. Without that file it gets a new one, for 7 full days.
# There are two: one for Safar and one for its part on the locked screen (app.kinara.trip.live).
PROFILES="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
for f in "$PROFILES"/*.mobileprovision; do
  if [ -f "$f" ] && security cms -D -i "$f" 2>/dev/null | grep -qE '\.app\.kinara\.trip(\.live)?</string>'; then
    mv "$f" build-phone/old/
  fi
done
# The phone itself is named the first time, so that Apple's list of allowed phones gets it. Later it need not be there to build.
build() { for_phone "generic/platform=iOS" || for_phone "id=$PHONE"; }
for_phone() {
  xcodebuild -project Kinara.xcodeproj -scheme Kinara -configuration Release -destination "$1" \
    -derivedDataPath build-phone -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" WEB_DIR="$WEB" build >"$LOG" 2>&1
}
echo "Building…"
if ! build; then
  # No new signature, perhaps no internet: the old one may still do.
  if mv build-phone/old/*.mobileprovision "$PROFILES/" 2>/dev/null && build; then
    echo "Note: there was no new signature this time, so the old end date stays."
  else
    if grep -q "No Accounts" "$LOG"; then stop "$SIGN_IN"; fi
    grep 'error:' "$LOG" | sed 's/.*error: //' | sort -u
    stop "The build failed. The whole story is in ios/$LOG"
  fi
fi
APP=build-phone/Build/Products/Release-iphoneos/Kinara.app

PARTS="$APP $APP/PlugIns/KinaraLive.appex"
named() { for p in $PARTS; do security cms -D -i "$p/embedded.mobileprovision" 2>/dev/null | grep -q "$PHONE" || return 1; done; }
named || for_phone "id=$PHONE" || stop "$AWAY"
LEFT=$((${KINARA_WAIT:-0} * 4))
until answers; do [ "$LEFT" -gt 0 ] || stop "$AWAY"; LEFT=$((LEFT - 1)); sleep 15; done
echo "Installing…"
if ! xcrun devicectl device install app --device "$PHONE" "$APP" >"$LOG" 2>&1; then
  if grep -qi "maximum number of installed apps" "$LOG"; then
    stop "The iPhone already holds the 3 apps that a free Apple account allows. Delete one of those on the phone, then run this again."
  fi
  grep -iE 'error|reason' "$LOG" | head -5
  stop "Safar could not be installed. Unlock the iPhone and run this again."
fi
# The one that ends first counts.
END=$(for p in $PARTS; do security cms -D -i "$p/embedded.mobileprovision" 2>/dev/null | plutil -extract ExpirationDate raw -; done | sort | head -1)
echo "Safar is on the iPhone. It opens until $(date -r "$(date -j -u -f %Y-%m-%dT%H:%M:%SZ "$END" +%s)" '+%A %e %B %Y, %H:%M')."
xcrun devicectl device process launch --device "$PHONE" app.kinara.trip >"$LOG" 2>&1 ||
  echo "It could not be started from here. Unlock the iPhone and tap Safar."
