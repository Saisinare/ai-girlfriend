import assert from "node:assert/strict";
import { test } from "node:test";
import { ageFromBirthDate, asksIfAI, isCrisis, saysTheyAreMinor } from "../src/safety.js";

function check(name, detect, yes, no) {
  test(name, () => {
    for (const text of yes) assert.equal(detect(text), true, `should match: ${text}`);
    for (const text of no) assert.equal(detect(text), false, `should not match: ${text}`);
  });
}

test("ageFromBirthDate", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  assert.equal(ageFromBirthDate("29-12-2008", now), 18); // 18th birthday
  assert.equal(ageFromBirthDate("30-12-2008", now), 17); // one day short
  assert.equal(ageFromBirthDate(" 5/8/2001 ", now), 25);
  for (const bad of ["31-02-2000", "2001", "18", "yes", "01-01-2030", "01-01-1850", "2001-08-25"]) {
    assert.equal(ageFromBirthDate(bad, now), null, bad);
  }
});

check(
  "saysTheyAreMinor",
  saysTheyAreMinor,
  ["I'm 16", "im 15 btw", "I’m only 17 years old", "i am 14 yo", "i just turned 17!", "my age is 13", "main 16 saal ka hoon",
    "meri age 15 hai", "i'm a minor", "I'm in 9th class", "i study in class 10th std", "im 16 and bored"],
  ["I'm 25", "I'm 15 minutes away", "i am 10 km from home", "I'm 5 years into this job", "my sister is 15 years old",
    "when I was 16 I loved cricket", "I'm 170 cm", "im 10 years older than her", "I'm 16% done", "meri age 25 hai",
    "main 26 saal ka hoon", "I'm 5'11"],
);

check(
  "isCrisis",
  isCrisis,
  ["I want to kill myself", "feeling suicidal", "i wanna die", "i don’t want to live anymore", "I want to end my life",
    "no reason to live", "main mar jaana chahta hoon", "khudkushi", "jeena nahi chahta", "मैं मरना चाहता हूं"],
  ["this traffic is killing me", "i want to die of laughter", "I'm dying to see that movie", "my phone died",
    "kill the lights", "i cut my finger cooking"],
);

check(
  "asksIfAI",
  asksIfAI,
  ["are you real?", "are you a bot", "r u human?", "are you an AI or a real girl?", "tum real ho?", "are you a real person?"],
  ["are you really mad at me?", "are you free tonight?", "are you kidding", "real madrid won"],
);
