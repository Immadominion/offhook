#!/bin/sh
# Copies only what may be public into another folder: code, pages, checks, README. Notes, data, keys and references stay here.
cd "$(dirname "$0")/.." || exit 1
TO=${1:?Usage: sh tools/public-copy.sh ../offhook-public}; mkdir -p "$TO"
for d in server src tests tools web docs; do [ -d "$d" ] && rsync -a --delete --exclude .DS_Store "$d/" "$TO/$d/"; done
cp README.md LICENSE THIRD-PARTY.md package.json package-lock.json .env.example .gitignore "$TO/";
K=$(sed -n 's/^DEEPGRAM_API_KEY=//p' .env 2>/dev/null | tr -d '"' ); [ -n "$K" ] && grep -rqF --exclude-dir=node_modules -- "$K" "$TO" && { echo "STOP: the voice key is in the copy"; exit 1; }
if grep -rniE "joel|immadominion|@gmail|/Users/|xox[bp]-|sk-[a-z0-9]{20}" "$TO" --exclude-dir=node_modules --exclude-dir=.git --exclude=public-copy.sh --exclude=LICENSE | cut -c1-140 | grep .; then echo "Look at these before making it public."; exit 1; fi
echo "Clean copy in $TO: $(find "$TO" -type f -not -path '*/node_modules/*' -not -path '*/.git/*' | wc -l | tr -d ' ') files"
