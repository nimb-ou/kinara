#!/bin/sh
# The sums behind the locked screen, compared with what the page's own code says. Needs no phone and no simulator.
set -e
cd "$(dirname "$0")"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
xcrun --sdk macosx swiftc -swift-version 6 -o "$OUT/check" ../Shared/Shown.swift ../Kinara/Ride.swift ../Kinara/Meter.swift time.swift main.swift
"$OUT/check" 66313.json
