#!/bin/bash
cd /Users/gyy/Documents/DesignTools/cine-prompt || exit 1
if ! /usr/bin/curl -fsS http://127.0.0.1:5173/api/local/user >/dev/null 2>&1; then
  /usr/bin/nohup /Users/gyy/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node server/index.mjs >> mac-start.log 2>&1 </dev/null &
fi
for n in {1..30}; do
  if /usr/bin/curl -fsS http://127.0.0.1:5173/api/local/user >/dev/null 2>&1; then
    /usr/bin/open http://127.0.0.1:5173
    exit 0
  fi
  /bin/sleep 1
done
/usr/bin/open mac-start.log
