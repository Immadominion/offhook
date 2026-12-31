#!/bin/sh
# Switches phone calls on. Run after `lk cloud auth`, with the site's address and, if you like, an area code: sh tools/phone-on.sh https://the-address 415
# Makes a project that records nothing, takes the free number, sends every call to our site, and puts the keys on the machine. Keys are never shown. Running it again is safe.
cd "$(dirname "$0")/.." || exit 1
SITE=${1:-$(cat .fly-site 2>/dev/null)} AREA=$2 NAME=offhook ORG=$(cat .fly-org 2>/dev/null)
stop() { echo; echo "Stopped: $1"; exit 1; }
[ -n "$SITE" ] && [ -n "$ORG" ] || stop "usage: sh tools/phone-on.sh https://the-address [area code]"
umask 077; P=$(mktemp -d); trap 'rm -rf "$P"' EXIT
# Prints the first value in some JSON that looks right, wherever it sits. $1 the pattern, $2 the name its key must contain, $3 a word the same record must contain.
pick() { python3 -I -c 'import json,re,sys
want,key,near=(sys.argv[1:]+["",""])[:3]
def walk(o):
    if isinstance(o,dict):
        if not near or any(str(v).lower()==near for v in o.values()):
            for k,v in o.items():
                if isinstance(v,str) and key in k.lower().replace("_","") and re.fullmatch(want,v): return v
    for v in (o.values() if isinstance(o,dict) else o if isinstance(o,list) else []):
        f=walk(v)
        if f: return f
try: print(walk(json.load(sys.stdin)) or "")
except Exception: print("")' "$@"; }

echo "1 of 5  Checking the sign-in"
lk cloud whoami >/dev/null 2>&1 || stop "not signed in. Run: lk cloud auth"

echo "2 of 5  The project, with recording off"
lk project list --json > "$P/list" 2>/dev/null || stop "could not read the projects"
ID=$(pick 'p_\w+' id $NAME < "$P/list")
if [ -z "$ID" ]; then lk project create $NAME --private --user-data-recording=false --user-data-training=false --json > "$P/made" || stop "the project was not made"; ID=$(pick 'p_\w+' id < "$P/made"); lk project list --json > "$P/list"; fi
[ -n "$ID" ] || stop "no project"
URL=$(pick 'wss://[\w.-]+' url $NAME < "$P/list"); [ -n "$URL" ] || URL=$(pick 'wss://[\w.-]+' '' < "$P/list"); [ -n "$URL" ] || stop "the project has no address"

echo "3 of 5  A key for our server"
lk project key create --service-account --description "Offhook server" --project "$ID" --json > "$P/key" 2>/dev/null || stop "the key was not made"
KEY=$(pick 'API\w+' '' < "$P/key") SECRET=$(pick '.{30,}' secret < "$P/key"); [ -n "$KEY" ] && [ -n "$SECRET" ] || stop "the key came back empty"

echo "4 of 5  The number, and where its calls go"
lk number list --project "$ID" --json > "$P/numbers" 2>/dev/null; NUMBER=$(pick '\+1\d{10}' '' < "$P/numbers")
if [ -z "$NUMBER" ]; then
  lk number search --country-code US ${AREA:+--area-code "$AREA"} --limit 20 --project "$ID" --json > "$P/free" || stop "could not look for numbers"
  WANT=$(pick '\+1\d{10}' '' < "$P/free"); [ -n "$WANT" ] || stop "no free number there. Try another area code"
  lk number purchase --numbers "$WANT" --project "$ID" --yes --json > "$P/bought" || stop "the number was not taken"; NUMBER=$WANT
fi
lk sip dispatch list --project "$ID" --json 2>/dev/null | grep -q '"call-"' || lk sip dispatch create --name "Every call" --individual call- --project "$ID" >/dev/null || stop "calls have nowhere to go"
OLD=$(lk project webhook list --project "$ID" --json 2>/dev/null | pick '\w+' id "$SITE/phone/hook"); [ -z "$OLD" ] || lk project webhook delete "$OLD" --project "$ID" --yes >/dev/null
lk project webhook create "$SITE/phone/hook" --name Offhook --signing-key "$KEY" --include-event room_started --include-event participant_joined --project "$ID" >/dev/null || stop "our site won't be told about calls"

echo "5 of 5  Putting the keys on the machine"
printf 'LIVEKIT_URL=%s\nLIVEKIT_API_KEY=%s\nLIVEKIT_API_SECRET=%s\nPHONE_NUMBER=%s\nPHONE_MINUTES=50\n' "$URL" "$KEY" "$SECRET" "$NUMBER" | fly sprites exec -o "$ORG" -s $NAME --stdin -- sh -c 'umask 077; cd "$HOME/offhook" && cat > phone.new && { grep -vE "^(LIVEKIT|PHONE)_" extra.env 2>/dev/null; cat phone.new; } > extra.new && mv extra.new extra.env && rm phone.new' || stop "the keys did not arrive"
echo; echo "Done. The number is $NUMBER. Now run: sh tools/deploy.sh $SITE"
