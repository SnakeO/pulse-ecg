#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if curl --fail --silent --max-time 2 http://localhost:4317/app.webmanifest | grep -q 'Pulse ECG monitor'; then
  open -a 'Google Chrome' http://localhost:4317
else
  BROWSER='Google Chrome' npm run preview -- --open
fi
