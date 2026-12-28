import assert from "node:assert/strict";
import { test } from "node:test";
import { honeypotTripped, validateLead } from "./lead.mjs";
const valid = {
  id: "12345678-1234-4234-8234-123456789abc",
  kind: "contact",
  name: "Test User",
  email: "TEST@EXAMPLE.COM",
  phone: "+62 812345678",
  message: "Synthetic contact inquiry",
  consent: true,
};
test("lead validation normalizes contact details and rejects malformed or oversized input", () => {
  assert.equal(validateLead(valid).email, "test@example.com");
  for (const change of [
    { consent: false },
    { id: "../file" },
    { kind: "admin" },
    { email: "bad\r\nBcc:x@y.test" },
    { message: "x".repeat(4001) },
    { phone: "javascript:alert(1)" },
    { name: "\u0000user" },
  ])
    assert.throws(() => validateLead({ ...valid, ...change }));
});

test("the honeypot flags only a filled hidden field", () => {
  assert.equal(honeypotTripped({ ...valid }), false);
  assert.equal(honeypotTripped({ ...valid, gst_ref: "" }), false);
  assert.equal(honeypotTripped({ ...valid, gst_ref: "   " }), false);
  assert.equal(honeypotTripped({ ...valid, gst_ref: "https://spam.example" }), true);
  for (const body of [null, "text", 5, { gst_ref: 1 }, { gst_ref: ["x"] }])
    assert.equal(honeypotTripped(body), false);
  // The legacy field name no longer counts.
  assert.equal(honeypotTripped({ ...valid, website: "https://spam.example" }), false);
});
