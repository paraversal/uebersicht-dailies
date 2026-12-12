#!/bin/bash

wall=$(osascript -e 'tell application "System Events" to get picture of desktop 1' 2>/dev/null)
[ -f "$wall" ] || exit 0

jpeg=$(mktemp "${TMPDIR:-/tmp}/dailies-wall.XXXXXX") || exit 0
trap 'rm -f -- "$jpeg"' EXIT
sips -Z 1000 -s format jpeg -s formatOptions 58 --out "$jpeg" "$wall" >/dev/null 2>&1 || exit 0
printf '%s\n' '--dailies:wall--'
base64 -i "$jpeg"
