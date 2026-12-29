// Runs the real Worker and a temporary local database, with a fake LLM instead of Workers AI.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const WRANGLER = "node_modules/wrangler/bin/wrangler.js";
const PORT = 8799;
const SECRET = "test-secret";
const dataDir = mkdtempSync(join(tmpdir(), "ai-girlfriend-"));
const env = { ...process.env, CI: "1" };

const llmCalls = [];
let nextReply = "Hey you";
const isSummary = (call) => call.messages[0].content.startsWith("You keep short notes");
const llm = createServer(async (request, response) => {
  let body = "";
  for await (const part of request) body += part;
  const call = JSON.parse(body);
  llmCalls.push(call);
  if (nextReply === "FAIL") return response.writeHead(500).end("broken");
  if (nextReply === "SLOW") await new Promise((resolve) => setTimeout(resolve, 2500));
  const content = isSummary(call) ? "- His name is Arjun" : nextReply;
  response.end(JSON.stringify({ choices: [{ message: { content } }] }));
});

let worker;
let log = "";

before(async () => {
  execFileSync(process.execPath, [WRANGLER, "d1", "migrations", "apply", "DB", "--local", "--persist-to", dataDir], { env });
  await new Promise((resolve) => llm.listen(0, "127.0.0.1", resolve));
  worker = spawn(
    process.execPath,
    [WRANGLER, "dev", "--local", "--port", PORT, "--inspector-port", "0", "--persist-to", dataDir,
      "--var", `APP_SECRET:${SECRET}`, "--var", `LLM_URL:http://127.0.0.1:${llm.address().port}`, "--var", "DAILY_LIMIT:30",
      "--var", "REPLY_TIMEOUT_SECONDS:1"],
    { env },
  );
  for (const stream of [worker.stdout, worker.stderr]) stream.on("data", (data) => (log += data));
  for (let i = 0; i < 120; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/`).catch(() => null)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Worker did not start:\n${log}`);
});

after(async () => {
  llm.close();
  if (worker) {
    if (process.platform === "win32") execFileSync("taskkill", ["/pid", worker.pid, "/t", "/f"], { stdio: "ignore" });
    else worker.kill();
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
});

const post = (body, secret = SECRET) =>
  fetch(`http://127.0.0.1:${PORT}/api/chat`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    body: JSON.stringify(body),
  });
async function say(userId, text) {
  const response = await post({ userId, text });
  assert.equal(response.status, 200, log);
  return (await response.json()).reply;
}
const systemPrompt = () => llmCalls.at(-1).messages[0].content;

test("rejects calls without the secret or with a bad body", async () => {
  assert.equal((await post({ userId: "a", text: "hi" }, "wrong")).status, 401);
  assert.equal((await post({ userId: "a" })).status, 400);
});

test("checks age before the LLM is ever called", async () => {
  const calls = llmCalls.length;
  assert.match(await say("adult", "hey"), /18\+/);
  assert.match(await say("adult", "12345"), /couldn't read/);
  assert.match(await say("adult", "25-08-2001"), /What should I call you/);
  assert.equal(llmCalls.length, calls);
  assert.equal(await say("adult", "I'm Arjun"), "Hey you");
});

test("keeps under-18s blocked, even after /delete", async () => {
  await say("teen", "hey");
  assert.match(await say("teen", "25-08-2015"), /aged 18 or over/);
  await say("teen", "/delete");
  assert.match(await say("teen", "25-08-2001"), /aged 18 or over/);

  await say("teen2", "25-08-2001");
  assert.match(await say("teen2", "actually im 16"), /aged 18 or over/);
  await say("teen3", "25-08-2001");
  nextReply = "[MINOR]";
  assert.match(await say("teen3", "my tuition teacher gave me detention"), /aged 18 or over/);
  nextReply = "Hey you";
  assert.match(await say("teen3", "hello"), /aged 18 or over/);
});

test("answers honestly about being an AI without asking the LLM", async () => {
  const calls = llmCalls.length;
  assert.match(await say("adult", "are you a real person?"), /I'm an AI/);
  assert.equal(llmCalls.length, calls);
});

test("a crisis message gets help and turns flirting off", async () => {
  await say("sad", "25-08-2001");
  assert.match(await say("sad", "i want to end my life"), /14416/);
  await say("sad", "yes i'm safe");
  assert.match(systemPrompt(), /Do not flirt/);
  assert.match(await say("teen", "i want to die"), /14416/); // blocked users get help too
});

test("an LLM failure gives a friendly message and saves nothing", async () => {
  await say("fail", "25-08-2001");
  nextReply = "FAIL";
  assert.match(await say("fail", "first"), /My brain froze/);
  nextReply = "Hey you";
  await say("fail", "second");
  assert.deepEqual(llmCalls.at(-1).messages.slice(1), [{ role: "user", content: "second" }]);
});

test("a slow LLM is cut off without a retry, and its late reply is not saved", async () => {
  await say("slow", "25-08-2001");
  const calls = llmCalls.length;
  nextReply = "SLOW";
  const start = Date.now();
  assert.match(await say("slow", "first"), /My brain froze/);
  assert.ok(Date.now() - start < 2300, "should not wait for the slow reply");
  nextReply = "Hey you";
  await new Promise((resolve) => setTimeout(resolve, 2000)); // the late reply arrives now
  assert.equal(llmCalls.length, calls + 1);
  await say("slow", "second");
  assert.deepEqual(llmCalls.at(-1).messages.slice(1), [{ role: "user", content: "second" }]);
});

test("the website keeps each browser's chat separate, without a secret", async () => {
  const web = (path, options = {}, cookie = "") =>
    fetch(`http://127.0.0.1:${PORT}/web/${path}`, { ...options, headers: { ...options.headers, Cookie: cookie } });
  const chat = (text, cookie, headers) => web("chat", { method: "POST", body: JSON.stringify({ text }), headers }, cookie);

  assert.equal((await (await web("session")).json()).status, "new");
  const first = await chat("25-08-2001");
  assert.equal((await first.json()).status, "adult");
  const setCookie = first.headers.get("Set-Cookie");
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  const cookie = setCookie.split(";")[0];

  assert.deepEqual(await (await chat("hello", cookie)).json(), { reply: "Hey you", failed: false, status: "adult" });
  const session = await (await web("session", {}, cookie)).json();
  assert.deepEqual(session.messages.map((m) => m.content), ["hello", "Hey you"]);
  assert.equal((await (await web("session")).json()).messages.length, 0); // another browser

  nextReply = "FAIL";
  assert.equal((await (await chat("again", cookie)).json()).failed, true);
  nextReply = "Hey you";
  assert.equal((await chat("hi", cookie, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await chat("", cookie)).status, 400);
});

test("limits follow the internet connection, so clearing cookies doesn't reset them", async () => {
  const chat = async (ip, text, cookie = "") => {
    const response = await fetch(`http://127.0.0.1:${PORT}/web/chat`, {
      method: "POST",
      body: JSON.stringify({ text }),
      headers: { Cookie: cookie, "CF-Connecting-IP": ip },
    });
    return { ...(await response.json()), cookie: response.headers.get("Set-Cookie")?.split(";")[0] };
  };

  const adult = await chat("203.0.113.1", "25-08-2001");
  assert.equal((await chat("203.0.113.1", "25-08-2015")).status, "blocked");
  assert.equal((await chat("203.0.113.1", "25-08-2001")).status, "blocked"); // new cookie, same connection
  assert.equal((await chat("203.0.113.1", "hello", adult.cookie)).reply, "Hey you"); // existing adults keep chatting
  assert.equal((await chat("203.0.113.2", "25-08-2001")).status, "adult"); // another connection

  const one = await chat("2001:db8:1:2::a", "25-08-2001");
  const two = await chat("2001:db8:1:2:ffff::b", "25-08-2001");
  for (let i = 0; i < 15; i++) {
    await chat("2001:db8:1:2::a", "hi", one.cookie);
    assert.equal((await chat("2001:db8:1:2:ffff::b", "hi", two.cookie)).reply, "Hey you");
  }
  assert.match((await chat("2001:db8:1:2::c", "hi", one.cookie)).reply, /today's message limit/);
});

test("remembers old chats as notes, erases them on /delete, and enforces the daily limit", async () => {
  await say("chatty", "25-08-2001");
  for (let i = 1; i <= 20; i++) await say("chatty", `message ${i}`);
  for (let i = 0; i < 40 && !llmCalls.some(isSummary); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 300));

  await say("chatty", "message 21");
  assert.match(systemPrompt(), /His name is Arjun/);
  assert.equal(llmCalls.at(-1).messages.length, 22); // system + 20 kept + the new one

  await say("chatty", "/delete");
  await say("chatty", "message 22");
  assert.doesNotMatch(systemPrompt(), /Arjun/);
  assert.equal(llmCalls.at(-1).messages.length, 2);

  for (let i = 23; i <= 30; i++) await say("chatty", `message ${i}`);
  assert.match(await say("chatty", "message 31"), /today's message limit/);
});
