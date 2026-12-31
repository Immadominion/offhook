# Every check that costs nothing, all at once. Fails if any of them fails. The phone ones need livekit-server on this computer and say so if it isn't here.
a=0; node --no-warnings tests/rules.mjs & x=$!; node --no-warnings tests/doors.mjs & y=$!; node --no-warnings tests/reach.mjs & z=$!; node --no-warnings tests/phone.mjs & w=$!
for p in $x $y $z $w; do wait $p || a=1; done; exit $a
