// Handles one message from one user. It knows nothing about HTTP, Telegram or websites, so any of
// them can use it.

import { generate } from "./llm.js";
import * as store from "./memory.js";
import { buildMessages } from "./persona.js";
import { REPLIES, ageFromBirthDate, asksIfAI, isCrisis, saysTheyAreMinor } from "./safety.js";

const MAX_LENGTH = 1000;
const CARE_TIME = 24 * 60 * 60 * 1000; // stay in supportive mode for a day after a crisis message

/**
 * Returns { reply, chatted, failed }. `chatted` is true when messages were saved, so notes may need
 * updating. `failed` is true when the model gave no answer, so the message can be sent again.
 * `connection` is optional. When given, everyone on that internet connection shares one daily limit.
 */
export async function handleMessage(env, userId, input, connection = null) {
  const db = env.DB;
  const text = input.trim();
  const user = await store.getUser(db, userId);
  const say = (reply) => ({ reply, chatted: false });

  if (text.toLowerCase() === "/delete") {
    await store.deleteData(db, userId);
    return say(REPLIES.deleted);
  }
  // Crisis help comes first: it goes to everyone, whatever their age or message limit.
  if (isCrisis(text)) {
    if (user.status === "adult") {
      await store.setCareUntil(db, userId, Date.now() + CARE_TIME);
      await store.saveTurn(db, userId, text.slice(0, MAX_LENGTH), REPLIES.crisis);
    }
    return say(REPLIES.crisis);
  }
  if (user.status === "blocked") return say(REPLIES.blocked);
  if (saysTheyAreMinor(text)) return say(await block(db, userId));

  if (user.status === "new") {
    if (!/\d/.test(text)) return say(REPLIES.ageGate);
    const age = ageFromBirthDate(text);
    if (age === null) return say(REPLIES.badDate);
    if (age < 18) return say(await block(db, userId));
    await store.setStatus(db, userId, "adult");
    return say(REPLIES.welcome);
  }

  if (text.length > MAX_LENGTH) return say(REPLIES.tooLong);
  const limit = Number(env.DAILY_LIMIT);
  if ((await store.countToday(db, userId)) > limit) return say(REPLIES.limit);
  if (connection && (await store.countConnectionToday(db, connection)) > limit) return say(REPLIES.limit);

  let reply;
  if (asksIfAI(text)) {
    reply = REPLIES.ai;
  } else {
    const history = [...(await store.getHistory(db, userId)), { role: "user", content: text }];
    const care = user.care_until > Date.now();
    try {
      reply = await withTimeLimit(
        generate(env, buildMessages({ memory: user.memory, history, care })),
        Number(env.REPLY_TIMEOUT_SECONDS),
      );
    } catch (error) {
      console.error("LLM call failed:", error.message);
      return { ...say(REPLIES.error), failed: true };
    }
    if (reply.includes("[MINOR]")) return say(await block(db, userId));
  }
  await store.saveTurn(db, userId, text, reply);
  return { reply, chatted: true };
}

/** Fails if the promise takes too long. There is no retry, because that would use more of the quota. */
async function withTimeLimit(promise, seconds) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No reply within ${seconds} seconds`)), seconds * 1000);
  });
  try {
    return await Promise.race([promise, limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function block(db, userId) {
  await store.deleteData(db, userId);
  await store.setStatus(db, userId, "blocked");
  return REPLIES.blocked;
}
