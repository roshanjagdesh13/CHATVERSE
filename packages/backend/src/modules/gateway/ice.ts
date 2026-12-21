import { createHmac, randomUUID } from "node:crypto";

// A configured relay is mandatory for that deployment. Never silently fall back to direct ICE.
export function iceConfig(
  url = process.env.TURN_URL,
  secret = process.env.TURN_SECRET,
  now = Date.now(),
) {
  if (!url && !secret) return { iceServers: [], iceTransportPolicy: "all" };
  if (
    !url ||
    !/^turns:[a-z\d.-]+(?::\d{1,5})?(?:\?transport=tcp)?$/i.test(url) ||
    !secret ||
    secret.length < 32
  )
    throw Error(
      "Configure TURN_URL and TURN_SECRET together using a TLS relay",
    );
  const username = Math.floor(now / 1000) + 3600 + ":" + randomUUID();
  const credential = createHmac("sha1", secret)
    .update(username)
    .digest("base64");
  return {
    iceTransportPolicy: "relay",
    iceServers: [{ urls: url, username, credential }],
  };
}
