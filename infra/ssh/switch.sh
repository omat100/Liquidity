#!/usr/bin/env bash
# Runs on the EC2 server: switch.sh <release>
# Starts a release that deploy.sh put there and goes back when it doesn't answer.
# Running it with an older release rolls back.
set -euo pipefail

ROOT=${MARKETTWIN_ROOT:-$HOME/markettwin}
OLD=${OLD_SETUP:-$HOME/Liquidity}
HEALTH_TRIES=${HEALTH_TRIES:-30}

release=${1:?usage: switch.sh <release>}
[[ $release =~ ^[0-9a-f]{7,40}$ ]] || { echo "Not a commit id: $release" >&2; exit 2; }

exec 9>"$ROOT/deploy.lock"
flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

# the secrets stay in the .env the server already has
compose() {
	local dir=$ROOT/releases/$1
	shift
	docker compose --env-file "$OLD/.env" --env-file "$dir/release.env" -f "$dir/docker-compose.yml" "$@"
}

status() {
	curl --silent --output /dev/null --write-out '%{http_code}' --max-time 3 "$@" || true
}

# the page loads, Flask answers, Rust asks for a login, the engine accepts a WebSocket
healthy() {
	for ((i = 0; i < HEALTH_TRIES; i++)); do
		if [[ $(status http://127.0.0.1/) == 200 ]] &&
			[[ $(status http://127.0.0.1/api/test/) == 200 ]] &&
			[[ $(status http://127.0.0.1/sessions/health) == 401 ]] &&
			[[ $(status --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
				-H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: bWFya2V0dHdpbi1jaGVjaw==' \
				http://127.0.0.1/engine) == 101 ]]; then
			return 0
		fi
		sleep 2
	done
	return 1
}

previous=$(cat "$ROOT/current" 2>/dev/null || true)
compose "$release" config --quiet

if compose "$release" up --detach && healthy; then
	echo "$release" >"$ROOT/current"
	echo "Release $release is running."
	exit 0
fi

echo "Release $release didn't come up." >&2
compose "$release" ps >&2 || true
compose "$release" logs --tail 20 >&2 || true
if [[ -n $previous && $previous != "$release" ]]; then
	echo "Going back to $previous." >&2
	compose "$previous" up --detach && healthy && echo "Release $previous is running again." >&2
else
	echo "Going back to the setup in $OLD." >&2
	(cd "$OLD" && docker compose up --detach --no-build)
fi
exit 1
