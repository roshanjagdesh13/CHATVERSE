import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const nodemailer = createRequire(
  new URL(
    "../packages/backend/dist/modules/auth/auth.service.js",
    import.meta.url,
  ),
)("nodemailer");
delete process.env.BREVO_API_KEY;
process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = "1";
process.env.EMAIL_FROM = "chatverse@example.org";
process.env.SMTP_USER = "fixture";
process.env.SMTP_PASS = "fixture";
import { AuthService } from "../packages/backend/dist/modules/auth/auth.service.js";

test("recovery messages use short-lived digests, require TLS and invalidate failed deliveries", async (t) => {
  const before = process.env.MAIL_ENABLED;
  t.after(() => {
    if (before === undefined) delete process.env.MAIL_ENABLED;
    else process.env.MAIL_ENABLED = before;
  });
  process.env.MAIL_ENABLED = "true";
  const mailbox = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
  });
  const stored = {},
    deliveries = [];
  let fail = false;
  t.mock.method(nodemailer, "createTransport", (options) => {
    assert.equal(options.requireTLS, true);
    return {
      sendMail: async (msg) => {
        if (fail) throw Error("Simulated delivery failure");
        const result = await mailbox.sendMail(msg);
        deliveries.push(result.message.toString());
      },
    };
  });
  const user = { id: "fixture", isVerified: false };
  const auth = new AuthService({
    user: {
      findUnique: async () => user,
      update: async ({ data }) => Object.assign(stored, data),
      updateMany: async ({ where, data }) => {
        assert.ok(
          Object.entries(where).every(
            ([key, val]) => val === (key === "id" ? user.id : stored[key]),
          ),
        );
        Object.assign(stored, data);
      },
    },
  });
  for (const verify of [false, true]) {
    const key = verify ? "verificationToken" : "resetPasswordToken";
    const expiry = verify ? "verificationExpires" : "resetPasswordExpires";
    fail = false;
    const start = Date.now();
    await auth.sendCode("person@example.org", verify);
    const message = deliveries.at(-1);
    assert.match(message, /15 minutes/);
    const token = message
      .match(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g)
      .at(-1);
    assert.equal(createHash("sha256").update(token).digest("hex"), stored[key]);
    assert.ok(
      stored[expiry].getTime() >= start + 900000 &&
        stored[expiry].getTime() <= Date.now() + 900000,
    );
    fail = true;
    if (!verify)
      assert.match(
        (await auth.sendCode("person@example.org")).message,
        /If eligible/,
      );
    else
      await assert.rejects(
        auth.sendCode("person@example.org", verify),
        /Could not send email/,
      );
    assert.equal(stored[key], null);
    assert.equal(stored[expiry], null);
  }
  process.env.BREVO_API_KEY = crypto.randomUUID();
  t.after(() => {
    delete process.env.BREVO_API_KEY;
  });
  let delivered;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["api-key"], process.env.BREVO_API_KEY);
    delivered = JSON.parse(options.body);
    return Response.json(fail ? {} : { messageId: "test" }, {
      status: fail ? 429 : 201,
    });
  });
  fail = false;
  await auth.sendCode("person@example.org", true);
  assert.equal(delivered.to[0].email, "person@example.org");
  assert.equal(
    createHash("sha256")
      .update(delivered.textContent.split("\n")[1])
      .digest("hex"),
    stored.verificationToken,
  );
  fail = true;
  await assert.rejects(
    auth.sendCode("person@example.org", true),
    /Could not send email/,
  );
  assert.equal(stored.verificationToken, null);
});
