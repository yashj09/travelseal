import { useCallback, useEffect, useState } from "react"
import { identityFromMnemonic, newMnemonic, qorToEvm, registerPqcKey, type Identity, type Role } from "@travelseal/core"
import { errorLine, useSession } from "./session"

const STORAGE_KEY = "travelseal-visitor-wallet"

export type Visitor = { kind: "none" } | { kind: "creating"; step: string } | { kind: "ready"; id: Identity } | { kind: "error"; error: string }

/** The other parties as the visitor's browser knows them: public addresses only, matched to their published cards. */
const party = (role: Role, cosmos: string) => ({ role, account: { cosmos, evm: qorToEvm(cosmos) } }) as unknown as Identity
export const EXCHANGE_PARTY = party("vasp-singapore", "qor1ketaxqdhxccmt92gx8dygqpp0m88csna4mgfws")
export const AUDITOR_PARTY = party("auditor-q4", "qor1ws53czmds98wk2am58uxde2nvvrvy7kr5y56nc")

const stored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined
  } catch {
    return undefined
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(json.error ?? `${path}: HTTP ${res.status}`)
  return json
}

/**
 * A wallet that lives in this browser. Its keys never leave the page; the server only sponsors testnet tokens to it
 * once, and plays the receiving exchange.
 */
export function useVisitor() {
  const { chain, run } = useSession()
  const [visitor, setVisitor] = useState<Visitor>({ kind: "none" })

  useEffect(() => {
    const mnemonic = stored()
    if (!mnemonic) return
    let alive = true
    ;(async () => {
      const id = await identityFromMnemonic("you" as Role, mnemonic)
      const pqc = await chain.pqcAccount(id.account.cosmos).catch(() => undefined)
      if (alive && pqc?.found) setVisitor({ kind: "ready", id })
    })()
    return () => {
      alive = false
    }
  }, [chain])

  const create = useCallback(async () => {
    try {
      let mnemonic = stored()
      if (!mnemonic) {
        mnemonic = newMnemonic()
        try {
          localStorage.setItem(STORAGE_KEY, mnemonic)
        } catch {
          // Private windows may refuse storage; the wallet still works for this visit.
        }
      }
      const id = await identityFromMnemonic("you" as Role, mnemonic)
      await run("create your wallet", async (flows) => {
        if (!(await chain.accountSequence(id.account.cosmos))) {
          setVisitor({ kind: "creating", step: "Funding it with testnet QOR and fUSD" })
          const { hash } = await post<{ hash: string }>("/api/sponsor", { address: id.account.cosmos })
          flows.log({ label: "fund wallet", detail: `testnet QOR for fees and fUSD to send, to ${id.account.cosmos.slice(0, 12)}…`, hash, lane: "native" })
          await chain.waitForTx(hash)
        }
        setVisitor({ kind: "creating", step: "Registering your ML-DSA-87 key on QoreChain" })
        const reg = await registerPqcKey(chain, id)
        if (reg.kind === "done") flows.log({ label: "register ML-DSA-87 key", detail: "your post-quantum key, with proof of possession checked by the chain", hash: reg.tx.hash, lane: "native" })
      })
      setVisitor({ kind: "ready", id })
    } catch (e) {
      setVisitor({ kind: "error", error: errorLine(e) })
    }
  }, [chain, run])

  return { visitor, create }
}

export interface ExchangeAnswer {
  decision: "accepted" | "rejected" | "noRecord" | "alreadyAnswered" | "notTravelSeal"
  answerTx?: string
}

/** Ask the testnet exchange stand-in to open the record against this deposit and answer on chain. */
export const askExchange = (depositTx: string) => post<ExchangeAnswer & { steps: { label: string; detail: string; hash?: string; lane: "native" | "evm" | "local" }[] }>("/api/answer", { depositTx })
