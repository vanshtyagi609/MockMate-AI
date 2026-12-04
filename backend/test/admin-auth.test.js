import test from "node:test";
import assert from "node:assert/strict";
import { requireAdmin } from "../middleware/auth.js";
import { CompanySource } from "../models.js";

test("admin middleware rejects ordinary users", () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let continued = false;
  requireAdmin({ user: { role: "user" } }, response, () => { continued = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.message, "Administrator access required");
  assert.equal(continued, false);
});

test("admin middleware permits administrators", () => {
  let continued = false;
  requireAdmin({ user: { role: "admin" } }, {}, () => { continued = true; });
  assert.equal(continued, true);
});

test("company source schema stores provider status and fetched-job totals", () => {
  const source = new CompanySource({
    companyName: "Example Co",
    companyIdentifier: "exampleco",
    provider: "smartrecruiters",
    careerPageUrl: "https://careers.smartrecruiters.com/exampleco",
    totalJobsFetched: 8
  });
  assert.equal(source.validateSync(), undefined);
  assert.equal(source.lastSyncStatus, "never");
  assert.equal(source.isActive, true);
});
