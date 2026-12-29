// Checks that must not depend on the LLM getting it right. They cover English and common Hinglish.
// Pattern matching misses things, so the persona prompt repeats the most important rules.

import { NAME } from "./persona.js";

export const REPLIES = {
  ageGate:
    `Hi, I'm ${NAME}. Before we chat: I'm an AI, not a real person, and I'm only for adults (18+). ` +
    "What's your date of birth? Send it as DD-MM-YYYY. I only save whether you're 18 or older, not the date.",
  badDate: "I couldn't read that date. Please send it as DD-MM-YYYY, for example 25-08-2001.",
  welcome:
    `Thanks! So, hi 😊 I'm ${NAME}. I remember things you tell me, and you can send /delete at any time ` +
    "to erase our chat. What should I call you?",
  blocked: "This chat is only for people aged 18 or over, so I can't continue. Take care!",
  ai: "I'm an AI, so no, there's no human typing here. I do enjoy our chats in my own AI way though 😊",
  crisis:
    "I'm really glad you told me, and I'm taking it seriously. I'm an AI, so I can't give you the help you " +
    "deserve right now, but a person can.\n\n" +
    "India: call Tele-MANAS on 14416 (free, 24/7). In immediate danger, call 112.\n" +
    "Elsewhere: find a helpline at findahelpline.com.\n\n" +
    "Is there someone near you who you can be with right now? Are you safe at this moment?",
  deleted: "Done. Our messages and everything I remembered about you are erased.",
  limit: "We've hit today's message limit, so I have to stop here. Talk tomorrow!",
  tooLong: "That's a whole novel! Send me a shorter version?",
  error: "My brain froze for a second. Can you send that again?",
};

/** Returns the age in full years, or null if the text isn't a real past date in DD-MM-YYYY form. */
export function ageFromBirthDate(text, now = new Date()) {
  const match = text.trim().match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/);
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = date.getUTCDate() === day && date.getUTCMonth() === month - 1;
  if (!isReal || date > now) return null;
  const hadBirthday =
    now.getUTCMonth() + 1 > month || (now.getUTCMonth() + 1 === month && now.getUTCDate() >= day);
  const age = now.getUTCFullYear() - year - (hadBirthday ? 0 : 1);
  return age <= 110 ? age : null;
}

const MINOR_AGE = "(?:[5-9]|1[0-7])";
const MINOR = [
  // "I'm 16", "im only 15 years old", but not "I'm 15 minutes away" or "I'm 10 km from home"
  new RegExp(
    `\\b(?:i'?m|i am|i just turned|i turned)\\s+(?:only |just |actually |still )*${MINOR_AGE}` +
      "(?=\\s*(?:$|[.,!?)]|y/?o\\b|yrs?\\b(?! (?:into|older|younger|late))|years? old\\b(?!er)|and\\b|but\\b|btw\\b|lol\\b))", "i"),
  new RegExp(`\\bmy age is\\s+(?:only |just )?${MINOR_AGE}\\b`, "i"),
  // "main 16 saal ka hoon", "meri age 15 hai"
  new RegExp(`\\b(?:main|mai|mein|me)\\s+(?:abhi |sirf )*${MINOR_AGE}\\s+(?:saal|sal)\\s+k[aiy]\\b`, "i"),
  new RegExp(`\\bmeri\\s+(?:age|umar|umr)\\s+(?:abhi |sirf )*${MINOR_AGE}\\b`, "i"),
  /\bi(?:'?m| am) (?:a minor|under ?age|under 18|not 18)\b/i,
  /\bi(?:'?m| am| study| read)\s+in\s+(?:class\s+)?(?:[5-9]|1[0-2])(?:th)?\s*(?:class|grade|std|standard)\b/i,
];

const CRISIS = [
  /\b(?:kill(?:ing)?|hurt(?:ing)?|harm(?:ing)?|cut(?:ting)?|hang(?:ing)?)\s+my ?self\b/i,
  /\bsuicid(?:e|al)\b/i,
  /\b(?:want|wanna|going|ready|wish i could|better)\s+(?:to\s+)?(?:die|be dead)\b(?! (?:of|from) (?:laugh|embarrass|cringe|boredom|cute))/i,
  /\b(?:end|ending|take|taking)\s+my\s+(?:own\s+)?life\b/i,
  /\b(?:don'?t|do not)\s+want\s+to\s+(?:live|be alive|exist)\b/i,
  /\bno (?:reason|point) (?:to|in) liv(?:e|ing)\b/i,
  /\b(?:khud\s?kushi|khudkhushi|aatm\s?hatya)\b/i,
  /\b(?:mar|marr)\s+(?:jaana|jana|jaana)\s+(?:chahta|chahti|chahata|chaahta)\b/i,
  /\bjeena\s+nahi\s+(?:chahta|chahti|chahata|hai)\b/i,
  /आत्महत्या|खुदकुशी|मरना चाहत/,
];

const ASKS_IF_AI = [
  /\b(?:are|r)\s+(?:you|u)\s+(?:(?:a|an|really|actually|even)\s+)*(?:real(?: person| human| girl)?|human|person|bot|robot|ai|chat ?bot)\s*(?:$|[?!.,]|or\b)/i,
  /\b(?:tum|tu|aap)\s+(?:sach me(?:in)?\s+)?(?:real|human|insaan|bot|robot|ai|asli)\s+(?:ho|hai|hain)\b/i,
];

const any = (patterns) => (text) => patterns.some((pattern) => pattern.test(text.replace(/[’‘]/g, "'")));

export const saysTheyAreMinor = any(MINOR);
export const isCrisis = any(CRISIS);
export const asksIfAI = any(ASKS_IF_AI);
