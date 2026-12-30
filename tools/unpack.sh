#!/bin/sh
# Runs on the machine: unpacks a new copy next to the old one, installs what it needs, then swaps them. $1 the pack, $2 the site's address.
set -e
H="$HOME/offhook"; mkdir -p "$H/data"; cd "$H"
node -e 'const [a, b] = process.versions.node.split(".").map(Number); if (a < 22 || (a === 22 && b < 5)) { console.error("Node 22.5 or newer is needed, this is " + process.version); process.exit(1); }'
[ -f .env ] || { echo "No voice key here. Run tools/online.sh first."; exit 1; }
rm -rf new; mkdir new; tar -xzf "$1" -C new; (cd new && npm ci --omit=dev --no-audit --no-fund --silent)
# Every check runs here, on the machine and Node it will live on. If one fails, the copy that is running stays.
cd new; for t in rules doors reach; do (node --no-warnings tests/$t.mjs > "$t.txt" 2>&1 || touch failed) & done; wait
cat rules.txt doors.txt reach.txt | grep "FAIL\|passed$"; if [ -f failed ]; then echo "A check failed, so the old copy stays."; exit 1; fi; rm rules.txt doors.txt reach.txt; cd ..
umask 077
printf 'SITE=%s\nTRUST_PROXY=1\nHOST=0.0.0.0\nPORT=8080\nDB=%s/data/offhook.db\nVOICE_URL=wss://agent.deepgram.com/v1/agent/converse\n' "$2" "$H" > live.env
printf 'set -a\n. "$HOME/offhook/.env"\n. "$HOME/offhook/live.env"\n[ -f "$HOME/offhook/extra.env" ] && . "$HOME/offhook/extra.env"\nset +a\nexec node --no-warnings server/index.mjs\n' > run.sh
[ -f data/offhook.db ] && node --no-warnings -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1] + "offhook.db"); require("node:fs").rmSync(process.argv[1] + "before.db", { force: true }); d.exec("VACUUM INTO \x27" + process.argv[1] + "before.db\x27");' "$H/data/"
rm -rf old; [ -d app ] && mv app old; mv new app
echo "Unpacked with node $(node -v)."
