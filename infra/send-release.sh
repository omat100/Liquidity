#!/usr/bin/env bash
# Sends a release to the EC2 server through Systems Manager and waits for it.
# Needs INSTANCE_ID, AWS_REGION and REGISTRY.
set -euo pipefail

release=${1:?usage: send-release.sh <release>}
: "${INSTANCE_ID:?}" "${AWS_REGION:?}" "${REGISTRY:?}"
cd "$(dirname "$0")/.."

files=$(tar --create --gzip --owner=0 --group=0 docker-compose.prod.yml Caddyfile --directory infra deploy.sh | base64 --wrap=0)

parameters=$(jq --null-input --arg release "$release" --arg files "$files" \
	--arg region "$AWS_REGION" --arg registry "$REGISTRY" '{
	executionTimeout: ["900"],
	commands: [
		"set -eu",
		"release=/opt/markettwin/releases/\($release)",
		"mkdir -p \"$release\"",
		"echo \($files) | base64 -d | tar -xz -C \"$release\"",
		"printf \"AWS_REGION=%s\\nREGISTRY=%s\\n\" \($region) \($registry) > /opt/markettwin/server.conf",
		"bash \"$release/deploy.sh\" \($release)"
	]
}')

id=$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript \
	--comment "Deploy $release" --parameters "$parameters" --query Command.CommandId --output text)
echo "Command $id"

state=Pending
for ((i = 0; i < 190; i++)); do
	sleep 5
	state=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE_ID" \
		--query Status --output text 2>/dev/null || echo Pending)
	case $state in Pending | InProgress | Delayed) ;; *) break ;; esac
done

aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE_ID" \
	--query '[StandardOutputContent,StandardErrorContent]' --output text
echo "Result: $state"
[[ $state == Success ]]
