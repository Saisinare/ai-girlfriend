// The website's API. Each browser is one user, identified by a random ID in a cookie that page
// scripts can't read. APP_SECRET never reaches the browser.

import { handleMessage } from "./chat.js";
import { connectionId } from "./connection.js";
import { blockConnection, getHistory, getStatus, isConnectionBlocked } from "./memory.js";
import { REPLIES } from "./safety.js";

const COOKIE = "maya_session"; // her old name; changing it would lose everyone's chats
const ONE_YEAR = 365 * 24 * 60 * 60;
const AGE_RETRY_TIME = 24 * 60 * 60 * 1000; // after someone is blocked for their age

/** GET /web/session: what the page needs when it opens. */
export async function webSession(request, env) {
  const userId = userIdFrom(request);
  const status = await visitorStatus(env, userId, await connectionId(request, env.APP_SECRET));
  const messages = status === "adult" ? await getHistory(env.DB, userId) : [];
  return Response.json({ status, messages });
}

/** POST /web/chat {"text": "..."} */
export async function webChat(request, env, afterChat) {
  // Browsers send this header, so other websites can't chat using a visitor's cookie.
  const from = request.headers.get("Sec-Fetch-Site");
  if (from && from !== "same-origin") return Response.json({ error: "Not allowed" }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (typeof body?.text !== "string" || !body.text.trim()) {
    return Response.json({ error: "Send text" }, { status: 400 });
  }

  const knownId = userIdFrom(request);
  const sessionId = crypto.randomUUID();
  const userId = knownId ?? `web:${sessionId}`;
  const connection = await connectionId(request, env.APP_SECRET);
  const before = await visitorStatus(env, knownId, connection);
  // Someone was just blocked here, so clearing cookies doesn't give another try at the age check.
  if (before === "blocked" && (await getStatus(env.DB, userId)) === "new") {
    return Response.json({ reply: REPLIES.blocked, failed: false, status: "blocked" });
  }

  const { reply, chatted, failed } = await handleMessage(env, userId, body.text, connection);
  if (chatted) afterChat(userId);
  const status = await getStatus(env.DB, userId);
  if (connection && status === "blocked" && before !== "blocked") {
    await blockConnection(env.DB, connection, Date.now() + AGE_RETRY_TIME);
  }

  const response = Response.json({ reply, failed: Boolean(failed), status });
  if (!knownId) {
    const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
    response.headers.set(
      "Set-Cookie",
      `${COOKIE}=${sessionId}; Path=/; Max-Age=${ONE_YEAR}; HttpOnly; SameSite=Strict${secure}`,
    );
  }
  return response;
}

/** People who already passed the age check keep their chat, even if their connection is blocked. */
async function visitorStatus(env, userId, connection) {
  const status = userId ? await getStatus(env.DB, userId) : "new";
  if (status === "new" && connection && (await isConnectionBlocked(env.DB, connection))) return "blocked";
  return status;
}

function userIdFrom(request) {
  const match = (request.headers.get("Cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f-]{36})(?:;|$)`));
  return match ? `web:${match[1]}` : null;
}
