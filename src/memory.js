// Everything that reads or writes the database.

import { generate } from "./llm.js";

const KEEP = 20; // newest messages that are never summarised
const SUMMARISE_AT = 40; // once there are this many, turn the older ones into notes
const MAX_NOTES = 1500; // characters

export async function getUser(db, id) {
  await db.prepare("INSERT OR IGNORE INTO users (id) VALUES (?)").bind(id).run();
  return db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
}

/** Reads the status without creating the user. */
export async function getStatus(db, id) {
  const user = await db.prepare("SELECT status FROM users WHERE id = ?").bind(id).first();
  return user?.status ?? "new";
}

export const setStatus = (db, id, status) =>
  db.prepare("UPDATE users SET status = ? WHERE id = ?").bind(status, id).run();

export const setCareUntil = (db, id, time) =>
  db.prepare("UPDATE users SET care_until = ? WHERE id = ?").bind(time, id).run();

/** Counts this message and returns how many the user has sent today (UTC). */
export async function countToday(db, id) {
  const today = new Date().toISOString().slice(0, 10);
  const row = await db
    .prepare(
      "UPDATE users SET day_count = CASE WHEN day = ?1 THEN day_count + 1 ELSE 1 END, day = ?1 WHERE id = ?2 RETURNING day_count",
    )
    .bind(today, id)
    .first();
  return row.day_count;
}

/** Counts a message from this internet connection and returns today's total (UTC). */
export async function countConnectionToday(db, id) {
  const today = new Date().toISOString().slice(0, 10);
  const [, { results }] = await db.batch([
    db.prepare("DELETE FROM connections WHERE day < ? AND blocked_until < ?").bind(today, Date.now()),
    db
      .prepare(
        "INSERT INTO connections (id, day, day_count) VALUES (?1, ?2, 1) ON CONFLICT (id) DO UPDATE SET " +
          "day_count = CASE WHEN day = ?2 THEN day_count + 1 ELSE 1 END, day = ?2 RETURNING day_count",
      )
      .bind(id, today),
  ]);
  return results[0].day_count;
}

/** Stops new age checks from this internet connection until the given time. */
export const blockConnection = (db, id, until) =>
  db
    .prepare(
      "INSERT INTO connections (id, day, blocked_until) VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET blocked_until = ?3",
    )
    .bind(id, new Date().toISOString().slice(0, 10), until)
    .run();

export async function isConnectionBlocked(db, id) {
  const row = await db.prepare("SELECT blocked_until FROM connections WHERE id = ?").bind(id).first();
  return (row?.blocked_until ?? 0) > Date.now();
}

export async function getHistory(db, id) {
  const { results } = await db
    .prepare("SELECT role, content FROM messages WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .bind(id, SUMMARISE_AT)
    .all();
  return results.reverse();
}

export function saveTurn(db, id, userText, reply) {
  const insert = db.prepare("INSERT INTO messages (user_id, role, content) VALUES (?, ?, ?)");
  return db.batch([insert.bind(id, "user", userText), insert.bind(id, "assistant", reply)]);
}

/** Erases the chat and notes. Keeps the age status and daily count, so neither can be reset this way. */
export function deleteData(db, id) {
  return db.batch([
    db.prepare("DELETE FROM messages WHERE user_id = ?").bind(id),
    db.prepare("UPDATE users SET memory = '', care_until = 0 WHERE id = ?").bind(id),
  ]);
}

/** Turns older messages into short notes, then deletes those messages. */
export async function summariseOldMessages(env, id) {
  const { results } = await env.DB.prepare("SELECT id, role, content FROM messages WHERE user_id = ? ORDER BY id")
    .bind(id)
    .all();
  if (results.length < SUMMARISE_AT) return;

  const old = results.slice(0, -KEEP);
  const { memory } = await env.DB.prepare("SELECT memory FROM users WHERE id = ?").bind(id).first();
  const chat = old.map((m) => `${m.role === "user" ? "Him" : "Her"}: ${m.content}`).join("\n");
  const notes = await generate(
    env,
    [
      {
        role: "system",
        content:
          "You keep short notes about a user of a chat app. Merge the current notes with new facts from the chat: " +
          "name, job, studies, interests, likes, family, friends, pets (with their names), plans and ongoing topics. " +
          "Include every such fact, even small ones. Only write what he said himself. Leave out passwords, " +
          "addresses, phone numbers and payment details. If a fact changed, keep the newest. Reply with at most 15 short lines starting with '- ' and nothing else.",
      },
      { role: "user", content: `Current notes:\n${memory || "(none)"}\n\nChat:\n${chat}` },
    ],
    { maxTokens: 400, temperature: 0.2 },
  );

  // Skip saving if /delete ran while the model was working, so erased facts can't come back.
  const lastOldId = old[old.length - 1].id;
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE users SET memory = ?1 WHERE id = ?2 AND EXISTS (SELECT 1 FROM messages WHERE id = ?3 AND user_id = ?2)",
    ).bind(notes.slice(0, MAX_NOTES), id, lastOldId),
    env.DB.prepare("DELETE FROM messages WHERE user_id = ? AND id <= ?").bind(id, lastOldId),
  ]);
}
