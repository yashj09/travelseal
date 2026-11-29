import { execFile } from "node:child_process"
import { resolve } from "node:path"
import { promisify } from "node:util"
import type { Plugin } from "vite"

export function devSponsor(): Plugin {
  let requested = false
  return {
    name: "local-wallet-demo-sponsor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__dev/sponsor", async (req, res) => {
        const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")
        if (!loopback || req.method !== "POST" || req.headers.origin !== `http://${req.headers.host}` ||
            !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "")) {
          res.statusCode = 403
          return res.end()
        }
        res.setHeader("Content-Type", "application/json")
        const address = new URL(req.url ?? "/", "http://localhost").searchParams.get("address") ?? ""
        if (requested) {
          res.statusCode = 429
          return res.end(JSON.stringify({ error: "This local server has used its one demo sponsorship." }))
        }
        try {
          if (!/^qor1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(address)) throw new Error("Invalid Diana wallet address")
          requested = true
          const { stdout } = await promisify(execFile)(
            "pnpm", ["ts", "sponsored-payment.ts", "--broadcast", "--wallet", address],
            { cwd: resolve(import.meta.dirname, ".."), timeout: 180_000 },
          )
          const [result] = stdout.trim().split("\n").slice(-1)
          res.end(JSON.stringify(JSON.parse(result!)))
        } catch (error) {
          server.config.logger.error(error instanceof Error ? error.message : String(error))
          res.statusCode = 400
          res.end(JSON.stringify({ error: "Could not provision the demo. Check the local Vite terminal and chain activity before retrying." }))
        }
      })
    },
  }
}
