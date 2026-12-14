#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_tmp=$(mktemp -d)
trap 'rm -rf "$task_tmp"' EXIT
set --
if [[ "$(uname -s)" != Darwin ]]; then set -- -lcrypto; fi
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -DLFS_NO_DEBUG -DLFS_NO_WARN -DLFS_NO_ERROR \
  -I tests/host -I main tests/design-store.c main/third_party/littlefs/lfs.c \
  main/third_party/littlefs/lfs_util.c "$@" -o "$task_tmp/test"
"$task_tmp/test"
