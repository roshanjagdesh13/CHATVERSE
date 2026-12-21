import { writeGallery } from "./showroom.mjs";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  linkSync,
  renameSync,
  existsSync,
  lstatSync,
  unlinkSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";

const descriptions = {
  Welcome: "Chatverse landing page with the native voxel island illustration.",
  Main_Dashboard:
    "Maya’s recent conversations, group threads and unread counts.",
  Avatar_and_Privacy:
    "Saved avatar palette, hairstyle and invitation preferences. Group invitations are disabled.",
  Session_Security:
    "Authenticator settings, device controls and communication preferences.",
  Direct_Messages:
    "Private conversation and an emoji reaction alongside a shared garden.",
  Live_Voice:
    "A two-way WebRTC call using synthetic audio in separate Chrome sessions.",
  Voice_In_Text_Mode: "Live cue and ongoing call after leaving the world.",
  First_Goal:
    "The score changes after a successful kick in a live two-player match.",
  Cruise_Ship: "A shared deck surrounded by water.",
  City_Drive: "The driver takes control of the shared car on the city street.",
  Find_a_Seat: "Maya seated after the server found a route to a free chair.",
  Three_Friends_at_the_Beach:
    "Three separate Chrome sessions share a beach after Lina moves into the group.",
  Mobile_Dashboard: "Recent threads in a single-column phone layout.",
  Mobile_Shared_Garden:
    "A message search alongside a shared garden with touch controls.",
  Tablet_Beach:
    "A landscape tablet viewport showing the beach and a private chat side by side.",
  Roo_Conversation: "A follow-up in a private, local Roo conversation.",
  Mobile_Roo: "Spanish replies in a mobile chat with Roo.",
  Roo_Practice:
    "A beginner football practice match waiting for the first move.",
  Roo_Beacon_Dash: "Race to the mint diamond against Roo in the gaming arena.",
};
const selection = [
  "Welcome",
  "Main_Dashboard",
  "Three_Friends_at_the_Beach",
  "Roo_Conversation",
  "Roo_Practice",
  "Roo_Beacon_Dash",
  "Live_Voice",
  "Mobile_Shared_Garden",
];
const cover = "Welcome";
const root = "PROJECT_SCREENSHOTS";
const digests = new Set();
const items = [];
const existing = process.argv.includes("--link-existing");
function selectFrame(original, path, data) {
  const source = join(root, original),
    dest = join(root, path);
  assert.ok(lstatSync(source).isFile());
  if (existsSync(dest)) {
    assert.ok(lstatSync(dest).isFile());
    if (existing)
      assert.ok(readFileSync(dest).equals(data), "Changed selection: " + path);
    if (
      lstatSync(dest, { bigint: true }).ino ===
      lstatSync(source, { bigint: true }).ino
    )
      return;
  }
  const staging = dest + ".link-" + process.pid;
  linkSync(source, staging);
  try {
    renameSync(staging, dest);
  } finally {
    if (existsSync(staging)) unlinkSync(staging);
  }
  assert.ok(readFileSync(dest).equals(data));
}
function publish(path, data) {
  const dest = join(root, path);
  writeFileSync(dest, data);
  assert.ok(readFileSync(dest).equals(data), path);
}
for (const folder of ["APPLICATION", "MOBILE", "SOCIAL_MEDIA", "PORTFOLIO"])
  mkdirSync(join(root, folder), { recursive: true });
const ids = [...new Set([cover, ...selection, ...Object.keys(descriptions)])];
for (const id of ids) {
  assert.ok(descriptions[id]);
  const mobile = /^(Mobile|Tablet)/.test(id);
  const folder = mobile ? "MOBILE" : "APPLICATION";
  const path = folder + "/ChatVerse_" + id + ".png";
  const data = readFileSync(
    existing ? join(root, path) : join("tmp", "captures", id + ".png"),
  );
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(data.subarray(-8, -4).toString(), "IEND");
  const w = data.readUInt32BE(16),
    h = data.readUInt32BE(20);
  assert.ok(
    id.startsWith("Mobile") ? w >= 1000 && h >= 1900 : w >= 1920 && h >= 1080,
    id,
  );
  const digest = createHash("sha256").update(data).digest("hex");
  assert.ok(!digests.has(digest), "Duplicate frame " + id);
  digests.add(digest);
  if (!existing) publish(path, data);
  const order = selection.indexOf(id);
  if (order >= 0)
    selectFrame(
      path,
      "SOCIAL_MEDIA/" +
        String(order + 1).padStart(2, "0") +
        "-" +
        id.replaceAll("_", "-") +
        ".png",
      data,
    );
  if (id === cover) {
    assert.equal(w * 9, h * 16);
    selectFrame(path, "PORTFOLIO/ChatVerse-Portfolio-Cover.png", data);
  }
  items.push({ id, folder, path, w, h });
}
if (!existing) writeGallery(root, items, selection, descriptions);
console.log({ unique: items.length, selection, cover });
