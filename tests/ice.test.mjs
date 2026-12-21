import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { iceConfig } from "../packages/backend/dist/modules/gateway/ice.js";
test("relay configuration fails closed and issues ephemeral credentials", () => {
  const secret = "x".repeat(40);
  assert.equal(iceConfig("", "").iceTransportPolicy, "all");
  assert.throws(() => iceConfig("turn:unsafe.invalid", secret));
  assert.throws(() => iceConfig("turns:voice.invalid", ""));
  const settings = iceConfig(
    "turns:voice.invalid:5349?transport=tcp",
    secret,
    5000,
  );
  assert.equal(settings.iceTransportPolicy, "relay");
  const [server] = settings.iceServers;
  assert.match(server.username, /^3605:/);
  assert.equal(
    server.credential,
    createHmac("sha1", secret).update(server.username).digest("base64"),
  );
  assert.ok(!JSON.stringify(settings).includes(secret));
});
