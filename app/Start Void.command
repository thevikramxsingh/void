#!/bin/bash
# Double-click to start Void on your Mac. Needs Node.js (https://nodejs.org) installed once.
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm run build && (sleep 2; open http://localhost:4173) & npx vite preview --port 4173
