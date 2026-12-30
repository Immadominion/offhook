#!/bin/sh
# Opens our own front desk's office on the live site in your browser. The link inside works once and is never shown.
cd "$(dirname "$0")/.." || exit 1
L=$(fly sprites exec -o "$(cat .fly-org)" -s offhook --no-stdin -- sh -c 'cd "$HOME/offhook/app" && set -a && . ../live.env && node --no-warnings tools/owner-link.mjs' | tr -d '\r' | grep '^https://' | tail -1)
[ -n "$L" ] && open "$L" && echo "Your office is opening in the browser. Press the button there." || echo "That didn't work. Tell Claude."
