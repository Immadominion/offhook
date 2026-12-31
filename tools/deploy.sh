#!/bin/sh
# Puts the current code on the machine that tools/online.sh made: packs, sends, runs every check there, swaps, restarts. Calls, lines and settings stay.
cd "$(dirname "$0")/.." || exit 1
ORG=$(cat .fly-org) NAME=offhook; SITE=${1:-$(cat .fly-site 2>/dev/null)}
[ -n "$ORG" ] && [ -n "$SITE" ] || { echo "Usage: sh tools/deploy.sh https://the-address"; exit 1; }
P=$(mktemp -d); npm run build >/dev/null || exit 1
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$P/app.tgz" package.json package-lock.json .env.example server web tests tools/pass.mjs tools/owner-link.mjs tools/number.mjs tools/unpack.sh || exit 1
fly sprites file push -o "$ORG" -s "$NAME" "$P/app.tgz" /tmp/app.tgz && rm -r "$P" || exit 1
fly sprites exec -o "$ORG" -s "$NAME" --no-stdin -- sh -c "tar -xzOf /tmp/app.tgz tools/unpack.sh | sh -s -- /tmp/app.tgz $SITE" || exit 1
fly sprites services register -o "$ORG" "$NAME" http --port 8080 --restart always -- sh -c 'cd "$HOME/offhook/app" && exec sh ../run.sh' || exit 1
fly sprites exec -o "$ORG" -s "$NAME" --no-stdin -- sh -c 'sprite-env service restart http' || exit 1
fly sprites automations create -o "$ORG" -s "$NAME" day-end --cron '1,31 * * * *' --exec --timeout 30s -- sprite-env services signal http USR2 || exit 1   # end-of-day messages go out even if nobody has rung for hours
echo "$SITE" > .fly-site; echo "Sent. Now check $SITE"
