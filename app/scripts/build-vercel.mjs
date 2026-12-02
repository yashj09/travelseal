// Builds .vercel/output (Vercel Build Output API v3): the static app plus two Node functions, sponsor and answer.
// Deploy with: vercel deploy --prebuilt --prod
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { execSync } from "node:child_process"

const require = createRequire(import.meta.url)
const esbuild = require(require.resolve("esbuild", { paths: [process.cwd(), "../node_modules/.pnpm/esbuild@0.28.2/node_modules"] }))
const out = ".vercel/output"

execSync("npx vite build", { stdio: "inherit" })
rmSync(out, { recursive: true, force: true })
cpSync("dist", `${out}/static`, { recursive: true })

for (const name of ["sponsor", "answer"]) {
  const dir = `${out}/functions/api/${name}.func`
  mkdirSync(dir, { recursive: true })
  await esbuild.build({
    entryPoints: [`server/${name}.ts`],
    outfile: `${dir}/index.mjs`,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
    logLevel: "warning",
  })
  writeFileSync(`${dir}/.vc-config.json`, JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: true, maxDuration: 60 }))
}

writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: "^/lcd/(.*)$", dest: "https://api-testnet.qore.host/$1" },
    { handle: "filesystem" },
    { src: "^/api/(.*)$", status: 404 },
    { src: "^/(.*)$", dest: "/index.html" },
  ],
}, null, 2))
console.log("built", out)
