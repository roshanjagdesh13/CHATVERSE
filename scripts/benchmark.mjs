import { suggest } from "../packages/backend/dist/modules/ai/ai.service.js";
import assert from "node:assert/strict";
const cases = [
  [["Let's play football"], "FOOTBALL_STADIUM"],
  [["Want to play football?", "Sure!"], "FOOTBALL_STADIUM"],
  [["Shall we visit the beach?", "Yes!"], "BEACH"],
  [["Take us to the beach"], "BEACH"],
  [["Switch to the cinema"], "CINEMA"],
  [["Let’s watch a movie"], "CINEMA"],
  [["Yesterday we played football"]],
  [["I love football"]],
  [["Let's not play football"]],
  [["Beach tomorrow?"]],
  [["Should we go to the cinema?"]],
  [["A movie was on TV"]],
  [["We watched football yesterday", "Sure!"]],
  [["No football please"]],
  [["See you at the beach later"]],
  [["What is the time?"]],
];
function keyword(messages) {
  const text = messages.at(-1).toLowerCase();
  return /football/.test(text)
    ? "FOOTBALL_STADIUM"
    : /beach/.test(text)
      ? "BEACH"
      : /cinema|movie/.test(text)
        ? "CINEMA"
        : undefined;
}
for (const fn of [keyword, suggest]) {
  const errors = cases.filter(
    ([history, expected]) => fn(history) !== expected,
  );
  console.log(fn.name, {
    correct: cases.length - errors.length,
    total: cases.length,
    falseTransitions: errors.filter((x) => !x[1]).length,
  });
  if (fn === suggest) assert.equal(errors.length, 0);
}
