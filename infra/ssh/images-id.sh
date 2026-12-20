#!/usr/bin/env bash
# Names the backend images after the files they are built from, so commits
# that don't change the backend share them: images-id.sh <commit>
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
for path in Dockerfile .dockerignore requirements.txt core server backend; do
	git rev-parse --verify "${1:-HEAD}:$path"
done | sha256sum | cut -c1-12
