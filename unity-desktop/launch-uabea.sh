#!/usr/bin/env bash
set -euo pipefail
cd /workspace
UABEA_DLL="$(find /opt/uabea -type f -name 'UABEAvalonia.dll' -print -quit)"
if [ -z "$UABEA_DLL" ]; then
  echo "UABEAvalonia.dll was not found in the installed release." >&2
  exit 1
fi
exec dotnet "$UABEA_DLL"
