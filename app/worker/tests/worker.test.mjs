import assert from "node:assert/strict";
import test from "node:test";
import { handleRequest } from "../src/index.ts";

const ALLOWED_ENV = {
  ALLOWED_ORIGINS: "https://aevumguard-pay.expo.app",
};

test("rejects disallowed CORS origins with 403", async () => {
  const req = new Request("https://worker.test/api/health", {
    method: "GET",
    headers: { Origin: "https://evil.example" },
  });
  const res = await handleRequest(req, ALLOWED_ENV);
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("Vary"), "Origin");
});

test("fails closed with 503 when GROQ_API_KEY is absent", async () => {
  const req = new Request("https://worker.test/api/risk-check", {
    method: "POST",
    headers: {
      Origin: "https://aevumguard-pay.expo.app",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      handle: "vendor.aevum",
      expectedPayee: "0x1111111111111111111111111111111111111111",
      amount: 12.5,
      memo: "Cloud GPU compute invoice",
      senderType: "human",
      copRegistered: true,
      copMatched: true,
    }),
  });
  const res = await handleRequest(req, ALLOWED_ENV);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, "AI_ADVISORY_UNAVAILABLE");
});

test("rejects malformed input with 400", async () => {
  const req = new Request("https://worker.test/api/risk-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handle: "x",
      expectedPayee: "not-an-address",
      amount: -5,
      senderType: "human",
    }),
  });
  const res = await handleRequest(req, { ...ALLOWED_ENV, GROQ_API_KEY: "test-key" });
  assert.equal(res.status, 400);
});

test("forces HIGH risk override when copMatched is false even if upstream claims LOW", async () => {
  const stubFetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                riskLevel: "LOW",
                recommendedCancelWindowSec: 60,
                rationale: "Looks fine upstream",
                flags: [],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  const req = new Request("https://worker.test/api/risk-check", {
    method: "POST",
    headers: {
      Origin: "https://aevumguard-pay.expo.app",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      handle: "vendor.aevum",
      expectedPayee: "0x2222222222222222222222222222222222222222",
      amount: 50,
      memo: "Urgent payout",
      senderType: "agent",
      copRegistered: true,
      copMatched: false,
    }),
  });

  const res = await handleRequest(req, { ...ALLOWED_ENV, GROQ_API_KEY: "test-key" }, stubFetch);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.riskLevel, "HIGH");
  assert.equal(body.advisoryOnly, true);
});
