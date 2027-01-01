#!/usr/bin/env bash
# Opens a debug simulator build of the iPhone app and checks what no other test can: that it starts,
# that RepCurve's own Swift plugins answer, and that saved data works on real iPhone files.
#
#   apps/web/scripts/ios-launch-check.sh path/to/App.app [folder for screenshots]
#
# The app reports on itself when REPCURVE_LAUNCH_CHECK is set (MainViewController.swift).
set -euo pipefail
app="$1"
shots="${2:-.}"
id="com.repcurve.app"

# The plain model ("iPhone 17") on the newest iOS here.
device="$(xcrun simctl list -j | python3 -c '
import json, re, sys
listed = json.load(sys.stdin)
versions = {r["identifier"]: r["version"] for r in listed["runtimes"] if r.get("isAvailable") and r["name"].startswith("iOS")}
found = [
    ([int(n) for n in re.findall(r"\d+", versions[runtime])], d["name"], d["udid"])
    for runtime, devices in listed["devices"].items() if runtime in versions
    for d in devices if d.get("isAvailable") and re.fullmatch(r"iPhone \d+", d["name"])
]
if not found:
    sys.exit("No plain iPhone simulator in: " + json.dumps({r: [d["name"] for d in ds] for r, ds in listed["devices"].items()}))
version, name, udid = max(found)
print(name, "on iOS", ".".join(map(str, version)), file=sys.stderr)
print(udid)')"
xcrun simctl boot "$device" || true
xcrun simctl bootstatus "$device" -b >/dev/null
xcrun simctl install "$device" "$app"
data="$(xcrun simctl get_app_container "$device" "$id" data)"
saved="$data/Library/repcurve/data"
report="$data/Library/Caches/launch-check.json"

fail() {
  echo "::error::$1"
  echo "Saved files, to show how far loading got:"
  ls -lRT "$data/Library/repcurve" || true
  xcrun simctl io "$device" screenshot "$shots/launch-check.png" || true
  exit 1
}

# The first screen is the account one once the real app has accounts (src/platform/cloudConfig.ts).
first="Set up my plan"
grep -q "^  main: null" "$(dirname "$0")/../src/platform/cloudConfig.ts" || first="Sign in or join"

# opens "what it's for" "text the first screen has to show"
opens() {
  echo "== $1"
  xcrun simctl terminate "$device" "$id" 2>/dev/null || true
  rm -f "$report"
  SIMCTL_CHILD_REPCURVE_LAUNCH_CHECK="$2" xcrun simctl launch "$device" "$id"
  # The first launch after the simulator starts can take minutes on a busy Mac. The app reports by 4.
  for _ in $(seq 300); do
    if [ -s "$report" ]; then break; fi
    sleep 1
  done
  [ -s "$report" ] || fail "$1: the app never reported back, so it probably didn't start."
  cat "$report"
  echo
  python3 - "$report" <<'PY' || fail "$1: see the report above."
import json, sys
r = json.load(open(sys.argv[1]))
missing = {"RepCurveHealth", "RestActivity", "RepCurveStore", "RepCurveSignIn", "Filesystem", "LocalNotifications"} - set(r["plugins"])
silent = [name for name, ok in r["answers"].items() if not ok]
problems = ([] if r["found"] else ["the expected screen didn't show"]) + [f"plugin missing: {m}" for m in sorted(missing)] + [f"plugin not answering: {s}" for s in silent]
print("\n".join(problems) or "OK")
sys.exit(1 if problems else 0)
PY
}

opens "A new install shows the first screen" "$first"
[ -d "$saved" ] || fail "The app didn't create its data folder ($saved)."
xattr -p com.apple.metadata:com_apple_backup_excludeItem "$data/Library/NoCloud" >/dev/null 2>&1 \
  || fail "Library/NoCloud isn't left out of backups, so the weight from Apple Health could reach iCloud."

xcrun simctl terminate "$device" "$id"
printf '{"version":' > "$saved/core.json"
opens "A damaged setup is reported, not treated as a new user" "RepCurve can't read your saved plan"
[ -f "$saved/core.json" ] || fail "The damaged file was removed before the person decided what to do."

xcrun simctl terminate "$device" "$id"
printf '{"core.json":null,"active.json":null}' > "$saved/changes.json"
opens "A save cut short is finished on the next launch" "$first"
[ ! -e "$saved/changes.json" ] && [ ! -e "$saved/core.json" ] || fail "The save that was cut short wasn't finished."

echo "The app opens, its plugins answer and its files work."
