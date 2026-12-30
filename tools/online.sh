#!/bin/sh
# Run once, by the owner of the Fly.io account. It updates Fly's tool, signs you in, makes one machine called offhook,
# caps it at $3 a month, and puts the voice key on it. The key goes straight from .env to your machine and is never shown.
# Nothing is public after this. The app goes on with tools/deploy.sh.
cd "$(dirname "$0")/.." || exit 1
NAME=offhook LIMIT=3
stop() { echo; echo "Stopped: $1"; exit 1; }
grep -q '^DEEPGRAM_API_KEY=.' .env 2>/dev/null || stop "there is no voice key in .env"

echo "1 of 4  Updating Fly's tool"
brew upgrade flyctl || stop "the update did not work"
fly sprites --help >/dev/null 2>&1 || stop "this version of fly still has no sprites command"

echo "2 of 4  Signing in (your browser opens, press the button there)"
fly auth whoami >/dev/null 2>&1 || fly auth login || stop "not signed in"
ORG=$(fly orgs list --json | python3 -c 'import json,sys; o=json.load(sys.stdin); k=list(o) if isinstance(o,dict) else [x.get("slug") or x.get("Slug") for x in o]; print("personal" if "personal" in k else (k[0] if len(k)==1 else ""))')
[ -n "$ORG" ] || { fly orgs list; printf "Which one? Type its slug: "; read -r ORG; }

echo "3 of 4  Making the machine, with a \$$LIMIT limit"
MADE=
if fly sprites list -o "$ORG" --json 2>/dev/null | grep -q "\"$NAME\""; then echo "offhook is already there, so I'm using it."; else
  MADE=1; fly sprites create -o "$ORG" "$NAME" --max-cpus 2 --max-ram-gb 2 --skip-console || stop "the machine was not made"
fi
if ! fly sprites spend-limit set "$NAME" "$LIMIT" -o "$ORG"; then
  [ -n "$MADE" ] && echo "No limit, so no machine. Deleting the one I just made." && fly sprites destroy -o "$ORG" "$NAME" --yes
  stop "the \$$LIMIT limit could not be set"
fi

echo "4 of 4  Putting the voice key on it"
grep '^DEEPGRAM_API_KEY=' .env | fly sprites exec -o "$ORG" -s "$NAME" --stdin -- sh -c 'umask 077; mkdir -p "$HOME/offhook/data"; cat > "$HOME/offhook/.env"' || stop "the key did not arrive"
echo "$ORG" > .fly-org
echo; echo "Done. Go back to the chat."
