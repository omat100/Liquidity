#!/usr/bin/env bash
# Runs as root on the EC2 server: deploy.sh <release>
# GitHub Actions puts the release in /opt/markettwin/releases/<release> first.
# Running it again with an older release rolls back.
set -euo pipefail
umask 077

ROOT=${MARKETTWIN_ROOT:-/opt/markettwin}
OLD_SITE=${OLD_SITE:-/home/ubuntu/Liquidity/frontend/build}
HEALTH_TRIES=${HEALTH_TRIES:-30}
export PATH="$PATH:/snap/bin"

release=${1:?usage: deploy.sh <release>}
[[ $release =~ ^[0-9a-f]{7,40}$ ]] || { echo "Not a commit id: $release" >&2; exit 2; }

exec 9>"$ROOT/deploy.lock"
flock -n 9 || { echo "Another deploy is running." >&2; exit 1; }

# shellcheck disable=SC1091
source "$ROOT/server.conf" # AWS_REGION, REGISTRY
export AWS_REGION REGISTRY

parameter() {
	aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
		--name "/markettwin/$1" --query Parameter.Value --output text
}

# handed to the containers, not written to an .env file
DB_URI=$(parameter db-uri)
JWT_SECRET_KEY=$(parameter jwt-secret-key)
ORIGIN_SECRET=$(parameter origin-secret)
ORIGIN_MODE=$(parameter origin-mode)
export DB_URI JWT_SECRET_KEY ORIGIN_SECRET ORIGIN_MODE

case $ORIGIN_MODE in
	transition) SITE_DIR=$OLD_SITE ;;
	locked) SITE_DIR=$ROOT/empty && mkdir -p "$SITE_DIR" ;;
	*) echo "origin-mode must be transition or locked" >&2; exit 2 ;;
esac
export SITE_DIR

compose() {
	local version=$1
	shift
	TAG=$version docker compose -f "$ROOT/releases/$version/docker-compose.prod.yml" "$@"
}

status() {
	curl --silent --output /dev/null --write-out '%{http_code}' --max-time 3 \
		--header "X-Origin-Verify: $ORIGIN_SECRET" "$@" || true
}

# Flask answers, Rust asks for a login, the engine accepts a WebSocket
healthy() {
	for ((i = 0; i < HEALTH_TRIES; i++)); do
		if [[ $(status http://127.0.0.1/api/test/) == 200 ]] &&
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

aws ecr get-login-password --region "$AWS_REGION" |
	docker login --username AWS --password-stdin "$REGISTRY"

# the running version keeps going until everything is downloaded
compose "$release" pull --quiet

if compose "$release" up --detach --remove-orphans && healthy; then
	echo "$release" >"$ROOT/current"
	echo "Release $release is running."
	# keep this and the previous release, and never touch images we didn't deploy
	docker image ls --format '{{.Repository}}:{{.Tag}}' |
		awk -v ours="$REGISTRY/markettwin/" -v now=":$release" -v before=":${previous:-$release}" '
			index($0, ours) == 1 && substr($0, length($0) - length(now) + 1) != now &&
			substr($0, length($0) - length(before) + 1) != before' |
		xargs --no-run-if-empty docker image rm >/dev/null || true
	exit 0
fi

echo "Release $release didn't come up." >&2
compose "$release" ps >&2 || true
if [[ -n $previous && $previous != "$release" ]]; then
	echo "Going back to $previous." >&2
	if compose "$previous" up --detach --remove-orphans && healthy; then
		echo "Release $previous is running again." >&2
	else
		echo "Release $previous didn't come back either, the site is down." >&2
	fi
else
	echo "There is no earlier release. To start the old setup again:" >&2
	echo "  cd ~/Liquidity && docker compose up -d" >&2
fi
exit 1
