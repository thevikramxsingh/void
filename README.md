# Void

A private aid that sits beside therapy. Void helps you think things through between sessions, and keeps what you say on your own device.

**The promise:** the people who build Void can never see your data. There is no account, no server and no analytics. Everything is encrypted in your browser with a passphrase only you know, and the only network calls go to the AI provider you choose, using your own key.

Void is an aid, not a replacement for a therapist and not a generic mental-health app.

## Status

Early build. **M1 (foundation) is done:** setup flow, passphrase lock, AI key check (Google Gemini or OpenAI), encrypted local vault, backup and restore, delete-everything, and a read-only demo. **Next is M2, the chat.** Nothing here is ready for real use yet.

## How it works

- Web app (React, TypeScript, Vite), installable as a PWA.
- Data lives in IndexedDB, encrypted with AES-GCM. The key is derived from your passphrase with PBKDF2 (600,000 iterations). The passphrase is never stored.
- Your AI key is kept only inside the encrypted vault.
- A strict Content-Security-Policy limits network access to the two supported AI providers.
- Design is deliberately low-stimulation: near-monochrome, minimal motion, dark by default.

## Run it

Needs [Node.js](https://nodejs.org).

```bash
cd app
npm install
npm run build && npm run preview   # then open http://localhost:4173
```

Other commands: `npm run dev` for development, `npm test` for the tests. On a Mac you can also double-click `app/Start Void.command`.

## Docs

- [`docs/decisions.md`](docs/decisions.md): every product decision, with the reason
- [`docs/plan.md`](docs/plan.md): the build plan, milestone by milestone
- [`docs/prd.md`](docs/prd.md): product requirements
- [`docs/agent-system-plan.md`](docs/agent-system-plan.md): how the AI side is planned
- [`docs/handoff.md`](docs/handoff.md): working notes for picking the project back up

## A note on safety

Void has no helpline or crisis-line integrations by design. If you are in danger or thinking of harming yourself, please contact local emergency services or someone you trust.

## License

[MIT](LICENSE)
