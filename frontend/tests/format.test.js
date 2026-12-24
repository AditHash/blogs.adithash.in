import assert from "node:assert/strict";
import test from "node:test";
import { formatDate } from "../src/lib/format.js";

test("dates use the Indian calendar day, not the UTC one", () => {
  assert.equal(formatDate("2026-12-23T18:29:59Z"), "23 Dec 2026");
  assert.equal(formatDate("2026-12-23T18:30:00Z"), "24 Dec 2026");
});
