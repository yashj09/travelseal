import type { IncomingMessage, ServerResponse } from "node:http"

type Req = IncomingMessage & { body?: unknown }

/** Minimal JSON handler wrapper for Vercel's Node runtime: POST only, parsed body, errors as JSON. */
export function jsonHandler(fn: (body: Record<string, unknown>) => Promise<{ status?: number; body: unknown }>) {
  return async (req: Req, res: ServerResponse) => {
    const send = (status: number, body: unknown) => {
      res.statusCode = status
      res.setHeader("content-type", "application/json")
      res.setHeader("cache-control", "no-store")
      res.end(JSON.stringify(body))
    }
    if (req.method !== "POST") return send(405, { error: "POST only" })
    try {
      const body = typeof req.body === "object" && req.body ? (req.body as Record<string, unknown>) : JSON.parse(String(req.body ?? "{}"))
      const out = await fn(body)
      send(out.status ?? 200, out.body)
    } catch (e) {
      send(500, { error: e instanceof Error ? e.message.split("\n")[0]!.slice(0, 300) : String(e) })
    }
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** One account signs everything for a role; concurrent requests can race on its sequence, so retry those. */
export async function withSequenceRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (i >= tries - 1 || !/sequence|nonce|account sequence mismatch|code 32/i.test(m)) throw e
      await sleep(1500 + Math.random() * 1500)
    }
  }
}
