const $ = (id) => document.getElementById(id);
const [list, typing, text, scroller] = [$("messages"), $("typing"), $("text"), $("scroller")];
const sendButtons = [$("send"), $("heart")];
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s)+$/u;

const GREETING = "Hi, I'm Maya 😊 I'll remember what you tell me. What should I call you?";
let failedMessages = []; // his unanswered message and the error reply, removed when he sends again

const show = (view) => (document.body.dataset.view = view);
const scrollDown = () => (scroller.scrollTop = scroller.scrollHeight);

function addMessage(who, content) {
  const item = document.createElement("li");
  item.className = who;
  const speaker = document.createElement("span");
  speaker.className = "visually-hidden";
  speaker.textContent = who === "him" ? "You: " : "Maya: ";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.append(speaker, content);
  item.append(bubble);
  item.classList.toggle("emoji", content.length <= 12 && ONLY_EMOJI.test(content));
  list.append(item);
  $("preview").textContent = who === "him" ? `You: ${content}` : content;
  scrollDown();
  return item;
}

function setTyping(on) {
  typing.hidden = !on;
  for (const button of [...sendButtons, $("details-button")]) button.disabled = on;
  scrollDown();
}

async function post(message) {
  const response = await fetch("/web/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: message }),
  });
  if (!response.ok) throw new Error(`Server returned ${response.status}`);
  return response.json();
}

function openChat(messages) {
  list.replaceChildren();
  failedMessages = [];
  show("chat");
  if (messages.length === 0) addMessage("maya", GREETING);
  for (const { role, content } of messages) addMessage(role === "user" ? "him" : "maya", content);
  scrollDown();
  // On touch screens this would open the keyboard and cover the chat.
  if (matchMedia("(hover: hover)").matches) text.focus();
}

// Age check

const addOptions = (name, options) => $("gate-form").elements[name].append(...options.map(([label, value]) => new Option(label, value)));
const numbers = (count, from, step) => Array.from({ length: count }, (_, i) => [from + i * step, from + i * step]);
const monthName = new Intl.DateTimeFormat("en", { month: "long" });
addOptions("day", numbers(31, 1, 1));
addOptions("month", numbers(12, 1, 1).map(([month]) => [monthName.format(new Date(2000, month - 1)), month]));
addOptions("year", numbers(100, new Date().getFullYear(), -1));

$("gate-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const [day, month, year] = ["day", "month", "year"].map((name) => form.elements[name].value);
  const error = $("gate-error");
  error.textContent = "";
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const { status } = await post(`${day}-${month}-${year}`);
    if (status === "adult") openChat([]);
    else if (status === "blocked") show("blocked");
    else error.textContent = "That date doesn't exist. Check the day, month and year.";
  } catch {
    error.textContent = "Can't reach Maya. Check your connection and try again.";
  }
  button.disabled = false;
});

// Chat

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(text.value.trim());
});
$("heart").addEventListener("click", () => sendMessage("❤️"));

async function sendMessage(message) {
  if (!message || !typing.hidden) return;

  for (const item of failedMessages) item.remove();
  failedMessages = [];
  $("chat-error").textContent = "";
  text.value = "";
  const sent = addMessage("him", message);
  setTyping(true);

  // Puts the message back so he can send it again, unless he has already started a new one.
  const giveBack = (...items) => {
    failedMessages = items;
    sent.classList.add("failed");
    if (!text.value) text.value = message;
  };
  try {
    const { reply, failed, status } = await post(message);
    setTyping(false);
    if (status === "blocked") return show("blocked");
    const answer = addMessage("maya", reply);
    if (failed) giveBack(sent, answer);
  } catch {
    setTyping(false);
    giveBack(sent);
    $("chat-error").textContent = "That didn't send. Check your connection and try again.";
    scrollDown();
  }
  if (matchMedia("(hover: hover)").matches) text.focus();
}

text.addEventListener("keydown", (event) => {
  // isComposing: Enter is picking a word in a Hindi keyboard, not sending.
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});

// Details and deleting

$("details-button").addEventListener("click", () => $("details").showModal());
$("delete").addEventListener("click", () => {
  $("details").close();
  $("confirm").showModal();
});
$("confirm-delete").addEventListener("click", async () => {
  $("confirm").close();
  $("chat-error").textContent = "";
  try {
    await post("/delete");
    openChat([]);
  } catch {
    $("chat-error").textContent = "Your chat wasn't deleted. Check your connection and try again.";
  }
});

// Start

$("reload").addEventListener("click", () => location.reload());
try {
  const response = await fetch("/web/session");
  if (!response.ok) throw new Error(`Server returned ${response.status}`);
  const session = await response.json();
  if (session.status === "adult") openChat(session.messages);
  else show(session.status === "blocked" ? "blocked" : "gate");
} catch {
  show("offline");
}
