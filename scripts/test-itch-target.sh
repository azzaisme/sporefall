#!/usr/bin/env bash
# Tests for scripts/itch-target.sh: bash scripts/test-itch-target.sh
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
pass=0 failn=0

ok() { # ok <input> <target> <channel>
  local got
  got="$(unset GITHUB_OUTPUT; ITCH_URL="$1" bash "$here/itch-target.sh" 2>&1)"
  if [ "$got" = "target=$2
channel=$3" ]; then pass=$((pass + 1)); else failn=$((failn + 1)); printf 'FAIL %q\n  got: %s\n' "$1" "$got"; fi
}
bad() { # bad <input>: must exit non-zero and must not echo the input
  local got rc
  got="$(unset GITHUB_OUTPUT; ITCH_URL="$1" bash "$here/itch-target.sh" 2>&1)"; rc=$?
  if [ $rc -ne 0 ] && { [ -z "$1" ] || [[ "$got" != *"$1"* ]]; }; then pass=$((pass + 1)); else failn=$((failn + 1)); printf 'FAIL (expected error) %q\n  got: %s\n' "$1" "$got"; fi
}

ok 'user/sporefall'                        user/sporefall html5
ok 'user/sporefall:web'                    user/sporefall web
ok 'user/sporefall:html5-beta'             user/sporefall html5-beta
ok 'https://user.itch.io/sporefall'        user/sporefall html5
ok 'https://user.itch.io/sporefall/'       user/sporefall html5
ok 'http://user.itch.io/sporefall'         user/sporefall html5
ok 'user.itch.io/sporefall'                user/sporefall html5
ok 'https://User.itch.io/sporefall'        user/sporefall html5
ok 'https://user.itch.io/sporefall:web'    user/sporefall web
ok 'https://user.itch.io/sporefall?x=1#y'  user/sporefall html5
ok '  user/sporefall
'                                          user/sporefall html5
ok 'some-user_1/my-game_2'                 some-user_1/my-game_2 html5
bad ''
bad '   '
bad 'sporefall'
bad 'user/sporefall:'
bad 'https://itch.io/game/123'
bad 'user/sporefall/extra'
bad 'user/spore fall'
bad 'user/sporefall:bad channel'

# GITHUB_OUTPUT mode writes to the file, not stdout.
tmp="$(mktemp)"
got="$(GITHUB_OUTPUT="$tmp" ITCH_URL='https://user.itch.io/sporefall:web' bash "$here/itch-target.sh")"
if [ -z "$got" ] && [ "$(cat "$tmp")" = "target=user/sporefall
channel=web" ]; then pass=$((pass + 1)); else failn=$((failn + 1)); echo "FAIL GITHUB_OUTPUT mode"; fi
rm -f "$tmp"

echo "itch-target: $pass passed, $failn failed"
[ $failn -eq 0 ]
