import { Chain, createFlows, identityFromMnemonic, type RecipientCard, type Step } from "@travelseal/core"
import type { Address } from "viem"
import deployment from "../../deployments/diana.json"
import mumbai from "../../deployments/cards/vasp-mumbai.json"
import singapore from "../../deployments/cards/vasp-singapore.json"
import q3 from "../../deployments/cards/auditor-q3.json"
import q4 from "../../deployments/cards/auditor-q4.json"
import { jsonHandler, withSequenceRetry } from "./http"

const cards = new Map(([mumbai, singapore, q3, q4] as RecipientCard[]).map((c) => [c.address, c]))
const HASH = /^[0-9A-Fa-f]{64}$/

/**
 * The receiving exchange (a labelled testnet stand-in): opens the record the deposit's sender posted, against the
 * deposit that actually landed, and signs accept or reject on chain with its ML-DSA-87 key. Its keys stay server-side.
 */
export default jsonHandler(async (body) => {
  const depositTx = String(body.depositTx ?? "")
  if (!HASH.test(depositTx)) return { status: 400, body: { error: "Not a transaction hash." } }
  const mnemonic = process.env.EXCHANGE_MNEMONIC
  if (!mnemonic) return { status: 503, body: { error: "The exchange is not configured." } }
  const steps: Step[] = []
  const flows = createFlows({
    chain: new Chain(),
    deployment: deployment as { ledger: Address; block: number },
    cardFor: (a) => cards.get(a),
    log: (s) => steps.push(s),
  })
  const exchange = await identityFromMnemonic("vasp-singapore", mnemonic)
  const { outcome, answerTx } = await withSequenceRetry(() => flows.receiveAndAnswer(exchange, depositTx.toUpperCase()))
  return {
    body: {
      decision: outcome.decision,
      ...("reason" in outcome ? { reason: outcome.reason } : {}),
      ...(answerTx ? { answerTx } : {}),
      steps,
    },
  }
})
