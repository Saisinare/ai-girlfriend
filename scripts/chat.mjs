// Chat with her in the terminal. Start `npm run dev` in another terminal first.
// Use another name to test as a new user: npm run chat -- rahul
import { createInterface } from "node:readline";

process.loadEnvFile(".dev.vars");
const userId = `cli:${process.argv[2] ?? "me"}`;
const url = process.env.CHAT_URL ?? "http://127.0.0.1:8787/api/chat";

console.log("Type a message. /delete erases her memory of you, Ctrl+C quits.\n");
const askForNext = () => process.stdout.write("you:  ");
askForNext();
for await (const text of createInterface({ input: process.stdin })) {
  if (text.trim()) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.APP_SECRET}` },
        body: JSON.stringify({ userId, text }),
      });
      const { reply, error } = await response.json();
      console.log(`lily: ${reply ?? `[error] ${error}`}\n`);
    } catch {
      console.log("[error] Can't reach the server. Is `npm run dev` running?\n");
    }
  }
  askForNext();
}
