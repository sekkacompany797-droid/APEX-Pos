import { BrowserUse, type BrowserListParams, type RunCreateBody, type RunSummary } from "browser-use-sdk/v4";
import { HttpError } from "../middleware/errors.js";

export const BROWSER_USE_MAX_COST_USD = 1;

export interface BrowserUseExecution {
  runId: string;
  status: "completed";
  result: string | null;
  output: unknown;
  totalCostUsd: string;
  sessionId: string;
  browserSessionsStopped: number;
}

export interface BrowserUseClient {
  runs: {
    create(body: RunCreateBody): Promise<{ id: string }>;
    status(runId: string): Promise<{ status: "queued" | "dispatching" | "running" | "completed" | "failed" | "cancelled" }>;
    get(runId: string): Promise<RunSummary>;
    cancel(runId: string): Promise<RunSummary>;
  };
  browsers: {
    list(params?: BrowserListParams): Promise<{ items: Array<{ id: string; status: "active" | "stopped" }> }>;
    stop(sessionId: string): Promise<unknown>;
  };
}

interface DuplicateRecord {
  expiresAt: number;
}

interface ExecuteOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => number;
}

export class BrowserUseExecutionService {
  private readonly duplicates = new Map<string, DuplicateRecord>();

  constructor(
    private readonly apiKey: string | undefined,
    private readonly clientFactory: (apiKey: string) => BrowserUseClient = (key) =>
      new BrowserUse({ apiKey: key, maxRetries: 0 }) as unknown as BrowserUseClient,
  ) {}

  async execute(
    adminId: string,
    idempotencyKey: string,
    task: string,
    options: ExecuteOptions = {},
  ): Promise<BrowserUseExecution> {
    if (!this.apiKey) {
      throw new HttpError(503, "browser_use_api_key_missing");
    }

    const duplicateKey = `${adminId}:${idempotencyKey}`;
    const now = options.now ?? Date.now;
    this.pruneDuplicates(now());
    if (this.duplicates.has(duplicateKey)) {
      throw new HttpError(409, "browser_use_duplicate_execution");
    }
    this.duplicates.set(duplicateKey, { expiresAt: now() + 24 * 60 * 60 * 1000 });

    const client = this.clientFactory(this.apiKey);
    let runId: string | undefined;

    try {
      const created = await client.runs.create({
        task,
        maxCostUsd: BROWSER_USE_MAX_COST_USD,
        // model and modelParams are intentionally omitted: use the project default.
      });
      runId = created.id;
    } catch (error) {
      throw this.mapCreateError(error);
    }

    const timeoutMs = options.timeoutMs ?? 5 * 60 * 1000;
    const pollIntervalMs = options.pollIntervalMs ?? 2000;
    const sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    const startedAt = now();

    while (now() - startedAt < timeoutMs) {
      let status: "queued" | "dispatching" | "running" | "completed" | "failed" | "cancelled";
      try {
        ({ status } = await client.runs.status(runId));
      } catch (error) {
        throw this.mapRunError(error, "browser_use_status_failed");
      }

      if (status === "completed") {
        return await this.finishCompleted(client, runId);
      }
      if (status === "failed") {
        const summary = await this.safeGetRun(client, runId);
        await this.cleanup(client, summary?.sessionId ?? runId);
        throw new HttpError(502, "browser_use_run_failed", summary?.error ? { message: summary.error } : undefined);
      }
      if (status === "cancelled") {
        const summary = await this.safeGetRun(client, runId);
        await this.cleanup(client, summary?.sessionId ?? runId);
        throw new HttpError(409, "browser_use_run_cancelled");
      }

      await sleep(pollIntervalMs);
    }

    const cancelled = await this.cancelTimedOutRun(client, runId);
    await this.cleanup(client, cancelled?.sessionId ?? runId);
    throw new HttpError(504, "browser_use_run_timed_out");
  }

  private async finishCompleted(client: BrowserUseClient, runId: string): Promise<BrowserUseExecution> {
    let summary: RunSummary;
    try {
      summary = await client.runs.get(runId);
    } catch (error) {
      await this.cleanup(client, runId);
      throw this.mapRunError(error, "browser_use_result_fetch_failed");
    }

    if (summary.status !== "completed" || summary.id !== runId) {
      await this.cleanup(client, runId);
      throw new HttpError(502, "browser_use_invalid_completed_result");
    }

    const cost = Number(summary.totalCostUsd);
    if (!Number.isFinite(cost) || cost > BROWSER_USE_MAX_COST_USD) {
      await this.cleanup(client, runId);
      throw new HttpError(402, "browser_use_cost_limit_exceeded");
    }

    const browserSessionsStopped = await this.cleanup(client, summary.sessionId);
    return {
      runId: summary.id,
      status: "completed",
      result: summary.result,
      output: summary.output,
      totalCostUsd: summary.totalCostUsd,
      sessionId: summary.sessionId,
      browserSessionsStopped,
    };
  }

  private async cleanup(client: BrowserUseClient, agentSessionId: string): Promise<number> {
    try {
      const sessions = await client.browsers.list({
        filterBy: "active",
        agentSessionId,
        pageSize: 100,
      });
      let stopped = 0;
      for (const session of sessions.items) {
        if (session.status === "active") {
          await client.browsers.stop(session.id);
          stopped += 1;
        }
      }
      return stopped;
    } catch {
      return 0;
    }
  }

  private async safeGetRun(client: BrowserUseClient, runId: string): Promise<RunSummary | null> {
    try {
      return await client.runs.get(runId);
    } catch {
      return null;
    }
  }

  private async cancelTimedOutRun(client: BrowserUseClient, runId: string): Promise<RunSummary | null> {
    try {
      return await client.runs.cancel(runId);
    } catch {
      return null;
    }
  }

  private mapCreateError(error: unknown): HttpError {
    const status = this.errorStatus(error);
    if (status === 401 || status === 403) {
      return new HttpError(502, "browser_use_authentication_failed");
    }
    if (status === 402) return new HttpError(402, "browser_use_spend_limit");
    if (status === 429) return new HttpError(429, "browser_use_rate_limited");
    return new HttpError(502, "browser_use_run_creation_failed");
  }

  private mapRunError(error: unknown, code: string): HttpError {
    const status = this.errorStatus(error);
    if (status === 401 || status === 403) {
      return new HttpError(502, "browser_use_authentication_failed");
    }
    return new HttpError(502, code);
  }

  private errorStatus(error: unknown): number | undefined {
    if (error && typeof error === "object" && "status" in error && typeof error.status === "number") {
      return error.status;
    }
    return undefined;
  }

  private pruneDuplicates(now: number) {
    for (const [key, record] of this.duplicates) {
      if (record.expiresAt <= now) this.duplicates.delete(key);
    }
  }
}
