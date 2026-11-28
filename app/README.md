# Void app

React + TypeScript + Vite, a web app (PWA). Data is encrypted in the browser (IndexedDB, AES-GCM, key from the passphrase via PBKDF2).

Run: `npm install`, then `npm run build && npm run preview`, then open http://localhost:4173. Or double-click `Start Void.command`.
Tests: `npm test`. Dev: `npm run dev`.

Note: don't run `npm install` inside the shared project folder; it can't hold symlinks. Copy the app out first.

## Layout
- `src/lib/crypto.ts`, `store.ts`: encryption, vault, backup/restore, delete everything
- `src/lib/providers.ts`: Gemini/OpenAI key check (chat arrives in M2)
- `src/screens/`: Welcome (setup and restore), Unlock, Shell (sidebar, demo), SettingsView
- `src/lib/demo.ts`: the sample story (Riya), never stored
