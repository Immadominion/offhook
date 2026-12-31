#!/bin/sh
# Rings the live line through the phone company's cloud, talks to it, and saves both sides: sh tools/phone-check.sh heard.wav ["first thing to say" "second" …]
cd "$(dirname "$0")/.." || exit 1
ORG=$(cat .fly-org) OUT=${1:-heard.wav}; [ $# -gt 0 ] && shift; [ $# -gt 0 ] || set -- "Hi, what does Offhook do?" "How much is it?" "Okay, thank you, bye."
P=$(mktemp -d); trap 'rm -rf "$P"' EXIT; mkdir "$P/w"; N=0
for T in "$@"; do say -v Samantha -o "$P/$N.aiff" "$T" && ffmpeg -v error -y -i "$P/$N.aiff" -af highpass=f=300,lowpass=f=3400,aresample=8000,aresample=24000 -f s16le -ar 24000 -ac 1 "$P/w/$N.raw"; N=$((N+1)); done
cp tests/phone-cloud.mjs "$P/w/"; COPYFILE_DISABLE=1 tar --no-xattrs -czf "$P/w.tgz" -C "$P" w && fly sprites file push -o "$ORG" -s offhook "$P/w.tgz" /tmp/w.tgz || exit 1
fly sprites exec -o "$ORG" -s offhook --no-stdin -- sh -c 'rm -rf /tmp/w; tar -xzf /tmp/w.tgz -C /tmp; cd "$HOME/offhook/app" && cp /tmp/w/phone-cloud.mjs tests/ && set -a && . ../extra.env && set +a && timeout 110 node --no-warnings tests/phone-cloud.mjs /tmp/w; R=$?; rm tests/phone-cloud.mjs; gzip -kf /tmp/w/heard.pcm; exit $R' 2>&1 | grep -v '"level"'
fly sprites file pull -o "$ORG" -s offhook /tmp/w/heard.pcm.gz "$P/h.gz" >/dev/null && gunzip -f "$P/h.gz" && ffmpeg -v error -y -f s16le -ar 24000 -ac 1 -i "$P/h" "$OUT" && echo "$OUT"
fly sprites exec -o "$ORG" -s offhook --no-stdin -- rm -rf /tmp/w
