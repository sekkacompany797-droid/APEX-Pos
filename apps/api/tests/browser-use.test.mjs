import assert from "node:assert/strict";
import { test } from "node:test";

const { BrowserUseExecutionService, BROWSER_USE_MAX_COST_USD } =
  await import("../dist/services/browser-use.js");

const completedSummary = (overrides = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  task: "Test task",
  title: null,
  model: "bu-4.0",
  modelParams: null,
  contextLimit: 100,
  status: "completed",
  result: "done",
  output: { ok: true },
  outputSchema: null,
  error: null,
  sessionId: "22222222-2222-4222-8222-222222222222",
  workspaceId: null,
  attachedFileIds: null,
  judgement: null,
  totalInputTokens: 10,
  totalOutputTokens: 5,
  totalCostUsd: "0.25",
  createdAt: "2026-12-15T08:00:00Z",
  updatedAt: "2026-12-15T08:00:01Z",
  ...overrides,
});

function mockClient({ status = "completed", summary = completedSummary(), createError, statusError } = {}) {
  const calls = [];
  return {
    calls,
    client: {
      runs: {
        async create(body) {
          calls.push(["create", body]);
          if (createError) throw createError;
          return { id: summary.id };
        },
        async status(runId) {
          calls.push(["status", runId]);
          if (statusError) throw statusError;
          return { status };
        },
        async get(runId) {
          calls.push(["get", runId]);
          return summary;
        },
        async cancel(runId) {
          calls.push(["cancel", runId]);
          return summary;
        },
      },
      browsers: {
        async list(params) {
          calls.push(["browser-list", params]);
          return { items: [{ id: "33333333-3333-4333-8333-333333333333", status: "active" }] };
        },
        async stop(sessionId) {
          calls.push(["browser-stop", sessionId]);
          return { status: "stopped" };
        },
      },
    },
  };
}

test("creates and completes a V4 run with fixed cost and project defaults", async () => {
  const mock = mockClient();
  const service = new BrowserUseExecutionService("test-key", () => mock.client);
  const result = await service.execute(
    "admin-1",
    "11111111-1111-4111-8111-111111111111",
    "Find one safe test result",
  );

  assert.equal(result.status, "completed");
  assert.equal(result.result, "done");
  assert.equal(BROWSER_USE_MAX_COST_USD, 1);
  assert.deepEqual(mock.calls[0][1], {
    task: "Find one safe test result",
    maxCostUsd: 1,
  });
  assert.equal("model" in mock.calls[0][1], false);
  assert.equal("modelParams" in mock.calls[0][1], false);
});

test("handles failed runs and stops owned browsers", async () => {
  const summary = completedSummary({ status: "failed", error: "mock failure" });
  const mock = mockClient({ status: "failed", summary });
  const service = new BrowserUseExecutionService("test-key", () => mock.client);

  await assert.rejects(
    service.execute("admin-1", "11111111-1111-4111-8111-111111111112", "test"),
    (error) => error.code === "browser_use_run_failed",
  );
  assert.ok(mock.calls.some(([name]) => name === "browser-stop"));
});

test("handles cancelled runs and stops owned browsers", async () => {
  const summary = completedSummary({ status: "cancelled" });
  const mock = mockClient({ status: "cancelled", summary });
  const service = new BrowserUseExecutionService("test-key", () => mock.client);

  await assert.rejects(
    service.execute("admin-1", "11111111-1111-4111-8111-111111111113", "test"),
    (error) => error.code === "browser_use_run_cancelled",
  );
  assert.ok(mock.calls.some(([name]) => name === "browser-stop"));
});

test("maps API authentication errors without retrying creation", async () => {
  const mock = mockClient({ createError: { status: 401 } });
  const service = new BrowserUseExecutionService("bad-key", () => mock.client);

  await assert.rejects(
    service.execute("admin-1", "11111111-1111-4111-8111-111111111114", "test"),
    (error) => error.code === "browser_use_authentication_failed",
  );
  assert.equal(mock.calls.filter(([name]) => name === "create").length, 1);
});

test("rejects execution when the API key is missing", async () => {
  const service = new BrowserUseExecutionService(undefined, () => {
    throw new Error("client factory must not run");
  });

  await assert.rejects(
    service.execute("admin-1", "11111111-1111-4111-8111-111111111115", "test"),
    (error) => error.code === "browser_use_api_key_missing",
  );
});

test("enforces the one-dollar cost limit", async () => {
  const summary = completedSummary({ totalCostUsd: "1.01" });
  const mock = mockClient({ summary });
  const service = new BrowserUseExecutionService("test-key", () => mock.client);

  await assert.rejects(
    service.execute("admin-1", "11111111-1111-4111-8111-111111111116", "test"),
    (error) => error.code === "browser_use_cost_limit_exceeded",
  );
});

test("protects against duplicate execution by idempotency key", async () => {
  let release;
  const service = new BrowserUseExecutionService("test-key", () => ({
    runs: {
      create: async () => new Promise((resolve) => {
        release = resolve;
      }),
    },
  }));

  const first = service.execute(
    "admin-1",
    "11111111-1111-4111-8111-111111111117",
    "test",
  );
  await assert.rejects(
    service.execute(
      "admin-1",
      "11111111-1111-4111-8111-111111111117",
      "test",
    ),
    (error) => error.code === "browser_use_duplicate_execution",
  );
  release({ id: "11111111-1111-4111-8111-111111111118" });
  await assert.rejects(first);
});

test("browser cleanup lists active sessions and stops each owned session", async () => {
  const mock = mockClient();
  const service = new BrowserUseExecutionService("test-key", () => mock.client);
  const result = await service.execute(
    "admin-1",
    "11111111-1111-4111-8111-111111111119",
    "test",
  );

  assert.equal(result.browserSessionsStopped, 1);
  assert.ok(mock.calls.some(([name, value]) =>
    name === "browser-list" &&
    value.agentSessionId === "22222222-2222-4222-8222-222222222222",
  ));
  assert.ok(mock.calls.some(([name, value]) =>
    name === "browser-stop" &&
    value === "33333333-3333-4333-8333-333333333333",
  ));
});

test("times out, cancels, and cleans up abandoned runs", async () => {
  const mock = mockClient({ status: "running" });
  const service = new BrowserUseExecutionService("test-key", () => mock.client);

  await assert.rejects(
    service.execute(
      "admin-1",
      "11111111-1111-4111-8111-111111111120",
      "test",
      {
        timeoutMs: 1,
        pollIntervalMs: 0,
        now: (() => {
          let tick = 0;
          return () => tick++;
        })(),
      },
    ),
    (error) => error.code === "browser_use_run_timed_out",
  );
  assert.ok(mock.calls.some(([name]) => name === "cancel"));
  assert.ok(mock.calls.some(([name]) => name === "browser-stop"));
});
