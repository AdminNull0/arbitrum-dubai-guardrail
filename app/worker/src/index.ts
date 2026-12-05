export interface WorkerEnv {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GEMINI_API_KEY?: string;
  ARBITRUM_SEPOLIA_RPC_URL?: string;
  ALLOWED_ORIGINS?: string;
}

interface RiskCheckInput {
  handle: string;
  expectedPayee: string;
  amount: number;
  memo: string;
  senderType: "human" | "agent";
  copMatched: boolean;
  copRegistered: boolean;
}

const DEFAULT_ORIGINS = [
  "https://guardrail-pay.pages.dev",
  "http://localhost:5173",
];

const HANDLE_RE = /^[a-z0-9._-]{3,48}$/i;
const EVM_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 24;
const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function parseAllowedOrigins(env: WorkerEnv): string[] {
  const raw = env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(",");
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildCorsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  };
  if (origin && allowed.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  return headers;
}

function checkRateLimit(clientKey: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const cur = ipBuckets.get(clientKey);
  if (!cur || now > cur.resetAt) {
    ipBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, remaining: RATE_MAX_REQ - 1 };
  }
  if (cur.count >= RATE_MAX_REQ) {
    return { allowed: false, remaining: 0 };
  }
  cur.count += 1;
  return { allowed: true, remaining: RATE_MAX_REQ - cur.count };
}

function validateInput(raw: unknown): { ok: true; data: RiskCheckInput } | { ok: false; reason: string } {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "Request body must be a JSON object." };
  const obj = raw as Record<string, unknown>;
  const handle = typeof obj.handle === "string" ? obj.handle.trim() : "";
  const expectedPayee = typeof obj.expectedPayee === "string" ? obj.expectedPayee.trim() : "";
  const amount = typeof obj.amount === "number" ? obj.amount : Number(obj.amount);
  const memo = typeof obj.memo === "string" ? obj.memo.trim() : "";
  const senderType = obj.senderType === "agent" ? "agent" : obj.senderType === "human" ? "human" : null;
  const copMatched = Boolean(obj.copMatched);
  const copRegistered = Boolean(obj.copRegistered);

  if (!HANDLE_RE.test(handle)) return { ok: false, reason: "Invalid handle format (3-48 safe characters)." };
  if (!EVM_ADDR_RE.test(expectedPayee)) return { ok: false, reason: "Invalid EVM expectedPayee address." };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return { ok: false, reason: "Amount must be between 0 and 1,000,000 gUSD." };
  }
  if (memo.length > 280) return { ok: false, reason: "Memo must be 280 characters or fewer." };
  if (!senderType) return { ok: false, reason: "senderType must be 'human' or 'agent'." };

  return {
    ok: true,
    data: { handle, expectedPayee, amount, memo, senderType, copMatched, copRegistered },
  };
}

async function fetchBlockNumber(rpcUrl: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string };
    return data.result ? Number.parseInt(data.result, 16) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function handleRequest(
  request: Request,
  env: WorkerEnv,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const allowedOrigins = parseAllowedOrigins(env);
  const cors = buildCorsHeaders(origin, allowedOrigins);

  if (origin && !allowedOrigins.includes(origin)) {
    return new Response(JSON.stringify({ error: "ORIGIN_NOT_ALLOWED" }), {
      status: 403,
      headers: cors,
    });
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    return new Response(
      JSON.stringify({
        status: "ok",
        chainId: 421614,
        aiConfigured: Boolean(env.GROQ_API_KEY?.trim() || env.OPENROUTER_API_KEY?.trim() || env.GEMINI_API_KEY?.trim()),
      }),
      { status: 200, headers: cors }
    );
  }

  if (request.method === "POST" && url.pathname === "/api/risk-check") {
    const clientIp = request.headers.get("CF-Connecting-IP") || "local";
    const rl = checkRateLimit(clientIp);
    if (!rl.allowed) {
      return new Response(JSON.stringify({ error: "RATE_LIMIT_EXCEEDED" }), {
        status: 429,
        headers: { ...cors, "Retry-After": "60" },
      });
    }

    let parsedBody: unknown;
    try {
      const text = await request.text();
      if (text.length > 8192) {
        return new Response(JSON.stringify({ error: "PAYLOAD_TOO_LARGE" }), { status: 413, headers: cors });
      }
      parsedBody = JSON.parse(text);
    } catch {
      return new Response(JSON.stringify({ error: "INVALID_JSON" }), { status: 400, headers: cors });
    }

    const validated = validateInput(parsedBody);
    if (!validated.ok) {
      return new Response(JSON.stringify({ error: "VALIDATION_FAILED", message: validated.reason }), {
        status: 400,
        headers: cors,
      });
    }

    const groqKey = env.GROQ_API_KEY?.trim();
    const openRouterKey = env.OPENROUTER_API_KEY?.trim();
    const geminiKey = env.GEMINI_API_KEY?.trim();
    const providerCfg = groqKey
      ? {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model: "llama-3.3-70b-versatile",
          supportsJsonFormat: true,
          extraHeaders: {} as Record<string, string>,
        }
      : openRouterKey
        ? {
            endpoint: "https://openrouter.ai/api/v1/chat/completions",
            apiKey: openRouterKey,
            model: "nvidia/nemotron-3.5-lightning:free",
            supportsJsonFormat: false,
            extraHeaders: {
              "HTTP-Referer": "https://guardrail-pay.pages.dev",
              "X-Title": "Guardrail Risk Screen",
            },
          }
        : geminiKey
          ? {
              endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
              apiKey: geminiKey,
              model: "gemini-flash-latest",
              supportsJsonFormat: true,
              extraHeaders: {} as Record<string, string>,
            }
          : null;

    if (!providerCfg) {
      return new Response(
        JSON.stringify({
          error: "AI_ADVISORY_UNAVAILABLE",
          message: "Fail-closed: AI runtime secret is not configured. On-chain vault guards remain enforced.",
        }),
        { status: 503, headers: cors }
      );
    }

    const d = validated.data;
    const rpcUrl = env.ARBITRUM_SEPOLIA_RPC_URL?.trim() || "https://sepolia-rollup.arbitrum.io/rpc";
    const arbBlock = await fetchBlockNumber(rpcUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const payload: Record<string, unknown> = {
        model: providerCfg.model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              "You are a conservative stablecoin payment risk screener. Reply with ONLY raw JSON (no markdown fences) containing keys: riskLevel ('LOW'|'MEDIUM'|'HIGH'), recommendedCancelWindowSec (integer 30..86400), rationale (string <= 160 chars), flags (array of <=3 short strings). Flag unverified CoP or mismatched addresses as HIGH.",
          },
          {
            role: "user",
            content: JSON.stringify({
              handle: d.handle,
              expectedPayee: d.expectedPayee,
              amountGusd: d.amount,
              senderType: d.senderType,
              copRegistered: d.copRegistered,
              copMatched: d.copMatched,
              memo: d.memo,
            }),
          },
        ],
      };
      if (providerCfg.supportsJsonFormat) {
        payload.response_format = { type: "json_object" };
      }

      const upstream = await fetchImpl(providerCfg.endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${providerCfg.apiKey}`,
          ...providerCfg.extraHeaders,
        },
        body: JSON.stringify(payload),
      });
      clearTimeout(timer);

      if (!upstream.ok) {
        return new Response(
          JSON.stringify({
            error: "AI_ADVISORY_UNAVAILABLE",
            message: `Fail-closed: upstream model returned HTTP ${upstream.status}.`,
          }),
          { status: 503, headers: cors }
        );
      }

      const llmJson = (await upstream.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = llmJson.choices?.[0]?.message?.content;
      if (!content) throw new Error("Empty model response");

      const stripped = content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const jsonMatch = stripped.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("Missing JSON object in model output");

      const advisory = JSON.parse(jsonMatch[0]) as {
        riskLevel?: string;
        recommendedCancelWindowSec?: number;
        rationale?: string;
        flags?: string[];
      };
      if (!["LOW", "MEDIUM", "HIGH"].includes(String(advisory.riskLevel))) {
        throw new Error("Invalid riskLevel");
      }

      // Deterministic fail-closed override: unverified CoP mismatch is ALWAYS HIGH risk
      const enforcedRisk = !d.copMatched ? "HIGH" : advisory.riskLevel;

      return new Response(
        JSON.stringify({
          riskLevel: enforcedRisk,
          recommendedCancelWindowSec: Number(advisory.recommendedCancelWindowSec || 180),
          rationale: String(advisory.rationale || "").slice(0, 200),
          flags: Array.isArray(advisory.flags) ? advisory.flags.slice(0, 3) : [],
          arbBlock,
          advisoryOnly: true,
          model: String(llmJson.model || providerCfg.model),
        }),
        { status: 200, headers: cors }
      );
    } catch {
      clearTimeout(timer);
      return new Response(
        JSON.stringify({
          error: "AI_ADVISORY_UNAVAILABLE",
          message: "Fail-closed: AI pre-flight timed out or returned malformed output.",
        }),
        { status: 503, headers: cors }
      );
    }
  }

  return new Response(JSON.stringify({ error: "NOT_FOUND" }), { status: 404, headers: cors });
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleRequest(request, env);
  },
};
