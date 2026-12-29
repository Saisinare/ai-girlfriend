# AI girlfriend (18+)

Maya, a flirty but non-explicit AI companion. The app runs on Cloudflare Workers, the model on Workers AI, and the
memory in a D1 database.

## The website

With `npm run dev` running, open http://localhost:8787. The page is in `public/` (plain HTML, CSS and JavaScript, no
build step) and its API is `src/web.js`. Each browser gets its own private chat through a cookie.

It runs on Cloudflare; `npm run deploy` prints the address.

- **Limits:** 150 messages a day for each browser and for each internet connection, so clearing cookies doesn't reset it.
- **Age check:** visitors enter a date of birth, which people can fake. After someone under 18 is blocked, that connection
  can't start new age checks for 24 hours.

## Run it locally

You need Node.js 22.19+ and a free Cloudflare account.

```powershell
npm install
npm run setup          # creates .dev.vars and the local database
npx wrangler login     # once: opens your browser
npm run dev            # terminal 1
npm run chat           # terminal 2
```

`npm test` runs every check with a fake model, so it needs no login and uses no quota.

The app and database run on your laptop, but the model always runs on Cloudflare, so chatting uses your free daily
quota. To use a local model instead, install Ollama, pull a model and run `npm run dev:ollama`.

## Put changes online

```powershell
npm test
npx wrangler d1 migrations apply DB --remote   # only after adding a file to migrations/
npm run deploy
```

The live site has its own database and its own `APP_SECRET`, which is stored on Cloudflare. To take the site offline, run
`npx wrangler delete`.

## Files

| File | What it does |
|---|---|
| `src/persona.js` | Her personality, texting style and limits. **Start here to change her.** |
| `src/chat.js` | Handles one message, step by step |
| `src/safety.js` | Age check, crisis help, "are you an AI?" |
| `src/memory.js` | Chat history, notes about the user, `/delete` |
| `src/llm.js` | Calls the model |
| `src/index.js` | Sends each request to the right place |
| `src/web.js` | The website's API |
| `src/connection.js` | Identifies an internet connection without storing its IP address |
| `public/` | The website |

The model name, daily message limit and reply time limit are in `wrangler.jsonc`.

## Memory

She sees the last 20 to 40 messages. Older ones are turned into short notes and then deleted.
