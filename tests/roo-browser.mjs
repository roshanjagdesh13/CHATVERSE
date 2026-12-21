import assert from "node:assert/strict";
import { AxeBuilder } from "@axe-core/playwright";
export async function verifyRoo({
  web,
  a,
  b,
  page,
  login,
  maya,
  click,
  shot,
  send,
  scene,
}) {
  async function accessible(p, label) {
    const { violations } = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].target]),
      [],
    );
    console.log(label, "axe []");
  }
  const home = async (p) => {
    await p.goto(web + "/dashboard");
    await p.getByText("Chat with Roo", { exact: true }).waitFor();
  };
  const ready = async (p) => {
    await p.getByText("Live", { exact: true }).waitFor();
    await p.getByText("Mute Roo", { exact: true }).waitFor();
  };
  await home(a);
  await home(b);
  await accessible(a, "Dashboard");
  await click(a, "Find an opponent");
  await a.getByText(/Searching for up to/).waitFor();
  await shot(a, 10, "Opponent_Search");
  await click(a, "Cancel search");
  await click(a, "Chat with Roo");
  await ready(a);
  assert.equal(await a.locator("canvas").count(), 0);
  assert.equal(await a.getByRole("button", { name: /Join voice/ }).count(), 0);
  await send(a, "Hi Roo!");
  await a
    .locator(".bubble p")
    .filter({ hasText: "computer opponent" })
    .waitFor();
  await send(a, "Any football tips?");
  await a.locator(".bubble p").filter({ hasText: "You’re blue" }).waitFor();
  await send(a, "Yes, please");
  await a
    .locator(".bubble p")
    .filter({ hasText: "Protect the left" })
    .waitFor();
  await accessible(a, "Roo text");
  await shot(a, 10, "Roo_Conversation");
  await click(a, "Mute Roo");
  await a.getByText(/Replies paused/).waitFor();
  await a.reload();
  await readyMuted();
  async function readyMuted() {
    await a.getByText("Unmute Roo", { exact: true }).waitFor();
    await a.locator(".log article").nth(5).waitFor();
    assert.equal(await a.locator(".log article").count(), 6);
  }
  await click(a, "Unmute Roo");
  await ready(a);
  const mobile = await page(412, 915, 2.625);
  await login(mobile, maya);
  await click(mobile, "Chat with Roo");
  await ready(mobile);
  await send(mobile, "Hola");
  await mobile
    .locator(".bubble p")
    .filter({ hasText: "jugador automático" })
    .waitFor();
  await send(mobile, "¿Cómo juego al fútbol?");
  await mobile.locator(".bubble p").filter({ hasText: "Eres azul" }).waitFor();
  await accessible(mobile, "Roo mobile");
  await shot(mobile, 9, "Mobile_Roo");
  await mobile.context().close();
  await click(a, "End chat");
  await a.waitForURL("**/dashboard");
  await a.getByLabel("Roo difficulty").selectOption("beginner");
  await click(a, "Practice with Roo");
  await ready(a);
  await scene(a, "FOOTBALL_STADIUM");
  await a.locator(".tag").filter({ hasText: "Roo · Computer" }).waitFor();
  await a.getByText(/Your move/).waitFor();
  await accessible(a, "Roo pitch");
  await shot(a, 7, "Roo_Practice");
  await click(a, "down");
  await a.getByText(/Your move/).waitFor({ state: "hidden" });
  await a.getByLabel("Roo difficulty").selectOption("advanced");
  await a.waitForFunction(
    () =>
      document.querySelector('[aria-label="Roo difficulty"]')?.value ===
      "advanced",
  );
  await a.getByLabel("World", { exact: true }).selectOption("GAMING_ARENA");
  await scene(a, "GAMING_ARENA");
  await click(a, "down");
  await shot(a, 7, "Roo_Beacon_Dash", 1050);
  await a.getByLabel("World", { exact: true }).selectOption("HOUSE");
  await scene(a, "HOUSE");
  await click(a, "find seat");
  await a.getByRole("button", { name: "stand", exact: true }).waitFor();
  await shot(a, 6, "Roo_At_Home", 1400);
  await click(a, "Leave world");
  await a.getByRole("button", { name: "Enter world", exact: true }).waitFor();
  await a.getByText("People and safety").click();
  a.once("dialog", (dialog) => dialog.accept());
  await click(a, "Delete Roo chat");
  await a.waitForURL("**/dashboard");
  await a.getByText("Chat with Roo", { exact: true }).waitFor();
  await click(a, "Find an opponent");
  await a.getByText(/Searching for up to/).waitFor();
  await click(b, "Find an opponent");
  for (const p of [a, b]) {
    await scene(p, "FOOTBALL_STADIUM");
    await p.locator(".tag").nth(1).waitFor();
    assert.equal(
      await p.locator(".tag").filter({ hasText: "Roo · Computer" }).count(),
      0,
    );
  }
  assert.equal(a.url(), b.url());
  await shot(a, 7, "Friends_Match");
  console.log(
    "PASS: Roo desktop and mobile, consent, text, mute, practice, challenge, deletion and two-friend matchmaking",
  );
}
