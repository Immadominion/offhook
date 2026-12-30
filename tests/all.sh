# Every check that costs nothing, all at once. Fails if any of them fails.
a=0; node --no-warnings tests/rules.mjs & x=$!; node --no-warnings tests/doors.mjs & y=$!; node --no-warnings tests/reach.mjs & z=$!
for p in $x $y $z; do wait $p || a=1; done; exit $a
