#!/usr/bin/env bash
# Deploys a pushed commit to the EC2 server with nothing but its SSH key:
#   infra/ssh/deploy.sh <server ip> <key.pem> [commit]
# Needs gh (logged in), npm and ssh. GitHub has to have built the images already.
# STAGING=1 asks Let's Encrypt for a test certificate, which browsers don't trust.
set -euo pipefail

ip=${1:?usage: deploy.sh <server ip> <key.pem> [commit]}
key=$(realpath "${2:?usage: deploy.sh <server ip> <key.pem> [commit]}")
cd "$(git rev-parse --show-toplevel)"
commit=$(git rev-parse --verify "${3:-HEAD}^{commit}")
images=$(infra/ssh/images-id.sh "$commit")
ca=https://acme-v02.api.letsencrypt.org/directory
[[ -z ${STAGING:-} ]] || ca=https://acme-staging-v02.api.letsencrypt.org/directory

ssh_options=(-i "$key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=15)
server() { ssh "${ssh_options[@]}" "ubuntu@$ip" "$@"; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

build_site() {
	# from the commit, not from the files that happen to be here
	git archive "$commit" frontend | tar -x -C "$work"
	cd "$work/frontend"
	# empty addresses: the page talks to the server it came from, over http or https
	export VITE_AUTH_URL='' VITE_ROOM_URL='' VITE_WS_URL=/engine VITE_API_BASE_URL='' VITE_EXECUTION_ENV=aws
	npm ci --no-audit --no-fund && npm run build
}

send_images() {
	if server "docker image inspect markettwin/cpp:$images markettwin/rust:$images markettwin/flask:$images >/dev/null 2>&1"; then
		echo "The server already has images $images."
		return
	fi
	gh run download --name "images-$images" --dir "$work/images"
	server 'gunzip | docker load' <"$work/images/images.tar.gz"
}

build_site >"$work/site.log" 2>&1 &
site=$!
send_images
wait "$site" || { cat "$work/site.log" >&2; exit 1; }

release=$work/release
mkdir "$release"
git archive "$commit:infra/ssh" docker-compose.yml Caddyfile switch.sh | tar -x -C "$release"
mv "$work/frontend/build" "$release/site"
printf 'TAG=%s\nSERVER_IP=%s\nACME_CA=%s\n' "$images" "$ip" "$ca" >"$release/release.env"

tar -cz --owner=0 --group=0 -C "$release" . |
	server "mkdir -p markettwin/releases/$commit && tar -xz --no-same-owner -C markettwin/releases/$commit"
server "bash markettwin/releases/$commit/switch.sh $commit"
