// HTTP entry point. Files in public/ are served first; everything else comes here.
//   GET  /web/session, POST /web/chat   the website (see web.js)
//   POST /api/chat                      trusted code, such as the terminal chat or a bot

import { handleMessage } from "./chat.js";
import { summariseOldMessages } from "./memory.js";
import { webChat, webSession } from "./web.js";

export default {
  async fetch(request, env, ctx) {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    // Runs after the reply is sent, so he never waits for it.
    const afterChat = (userId) =>
      ctx.waitUntil(
        summariseOldMessages(env, userId).catch((error) => console.error("Summary failed:", error.message)),
      );

    if (route === "GET /web/session") return webSession(request, env);
    if (route === "POST /web/chat") return webChat(request, env, afterChat);
    if (route === "POST /api/chat") return apiChat(request, env, afterChat);
    return Response.json({ error: "Not found" }, { status: 404 });
  },
};

/** {"userId": "...", "text": "..."} -> {"reply": "..."} */
async function apiChat(request, env, afterChat) {
  // Callers choose the userId, so only trusted code may call this.
  if (!env.APP_SECRET) return Response.json({ error: "APP_SECRET is not set" }, { status: 500 });
  if (request.headers.get("Authorization") !== `Bearer ${env.APP_SECRET}`) {
    return Response.json({ error: "Wrong or missing secret" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const isText = (value) => typeof value === "string" && value.trim() !== "";
  if (!isText(body?.userId) || !isText(body?.text)) {
    return Response.json({ error: "Send userId and text" }, { status: 400 });
  }

  const { reply, chatted } = await handleMessage(env, body.userId, body.text);
  if (chatted) afterChat(body.userId);
  return Response.json({ reply });
}
