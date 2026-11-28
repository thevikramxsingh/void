#!/usr/bin/env bash
# Void privacy guard. Fails (exit 1) if code could send user content anywhere but the user's AI provider,
# or if something that looks like a secret is about to be committed. Runs in CI and as a Claude Code hook.
set -u
cd "$(dirname "$0")/.."
fail=0
say() { echo "privacy-check: $*" >&2; }

# 1. Only these hosts (w3.org and c2pa.org are metadata labels inside the icon, never fetched) may appear as URLs in app source (tests excluded).
ALLOWED='generativelanguage\.googleapis\.com|api\.openai\.com|api\.anthropic\.com|console\.anthropic\.com|ollama\.com|aistudio\.google\.com|platform\.openai\.com|wa\.me|web\.whatsapp\.com|www\.w3\.org|c2pa\.org|localhost|github\.com/thevikramxsingh/void'
bad=$(grep -rnoE "https?://[A-Za-z0-9._/-]+" app/src app/index.html app/public --include='*.ts' --include='*.tsx' --include='*.html' --include='*.js' --include='*.svg' --include='*.webmanifest' 2>/dev/null \
  | grep -v '\.test\.ts' | grep -vE "$ALLOWED" || true)
if [ -n "$bad" ]; then say "URL to a host that is not allowed:"; echo "$bad" >&2; fail=1; fi

# 2. No analytics, crash reporting or remote scripts.
if grep -qiE '"(@sentry/[^"]*|sentry[^"]*|posthog[^"]*|mixpanel[^"]*|amplitude[^"]*|@segment/[^"]*|logrocket|hotjar[^"]*|datadog[^"]*|@datadog/[^"]*|react-ga[^"]*|gtag[^"]*|firebase)"' app/package.json; then
  say "analytics or crash-reporting package in app/package.json"; fail=1; fi
if grep -qiE '<script[^>]+src=["'\'']https?:' app/index.html; then say "remote script tag in index.html"; fail=1; fi
if grep -rnE 'navigator\.sendBeacon|gtag\(|dataLayer' app/src 2>/dev/null | grep -v '\.test\.ts'; then say "tracking call in source"; fail=1; fi

# 3. Secrets and personal files must never be tracked (this repo is public).
tracked=$(git ls-files 2>/dev/null || true)
if echo "$tracked" | grep -qE '(^|/)\.env($|\.)|\.pem$|\.void$'; then say ".env, key or backup file is tracked"; fail=1; fi
if [ -n "$tracked" ] && echo "$tracked" | xargs -d '\n' grep -nIE 'AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{32,}' 2>/dev/null | grep -v 'package-lock.json'; then
  say "something that looks like an API key"; fail=1; fi

[ $fail -eq 0 ] && say "ok"
exit $fail
