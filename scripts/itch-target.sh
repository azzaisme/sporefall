#!/usr/bin/env bash
# Normalise the ITCH_URL secret into a butler target (used by .github/workflows/deploy-itch.yml).
#
# Accepted forms (surrounding whitespace, a trailing slash, ?query and #fragment are ignored):
#   user/game                      -> user/game, channel html5
#   user/game:channel              -> user/game, channel "channel"
#   user.itch.io/game              -> user/game, channel html5
#   https://user.itch.io/game      -> user/game, channel html5
#   https://user.itch.io/game:web  -> user/game, channel web
#
# Input: the ITCH_URL environment variable (never an argument, so it stays out of process lists).
# Output: "target=user/game" and "channel=..." lines, appended to $GITHUB_OUTPUT when that is set,
# otherwise printed to stdout. On bad input it exits 1 WITHOUT printing the value.
set -euo pipefail

fail() {
  echo "::error title=ITCH_URL::$1 Expected user/game, user/game:channel or https://user.itch.io/game." >&2
  exit 1
}

raw="${ITCH_URL:-}"
# Trim whitespace (including a stray newline pasted into the secret).
raw="${raw#"${raw%%[![:space:]]*}"}"
raw="${raw%"${raw##*[![:space:]]}"}"
[ -n "$raw" ] || fail "ITCH_URL is empty or not set."

s="$raw"
# Drop the scheme (before looking for ":channel", since "https:" contains a colon).
case "$s" in
  http://*) s="${s#http://}" ;;
  https://*) s="${s#https://}" ;;
esac
s="${s%%#*}"   # fragment
s="${s%%\?*}"  # query

channel="html5"
if [[ "$s" == *:* ]]; then
  channel="${s##*:}"
  s="${s%:*}"
  channel="${channel%/}"
fi
s="${s%/}"

# user.itch.io/game -> user/game (case-insensitive host, usernames are lower-case on itch).
shopt -s nocasematch
if [[ "$s" =~ ^([A-Za-z0-9_-]+)\.itch\.io/([^/]+)$ ]]; then
  s="${BASH_REMATCH[1],,}/${BASH_REMATCH[2]}"
fi
shopt -u nocasematch

[[ "$s" =~ ^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$ ]] || fail "ITCH_URL is not in a recognised format."
[[ "$channel" =~ ^[A-Za-z0-9._-]+$ ]] || fail "The channel part of ITCH_URL (after ':') is empty or invalid."

out="target=$s
channel=$channel"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  printf '%s\n' "$out" >> "$GITHUB_OUTPUT"
else
  printf '%s\n' "$out"
fi
