import { FUSD_DENOM, ledgerAbi, observeTransfer, publicClient, qorToEvm, type Chain, type Flows } from "@travelseal/core"
import type { Address } from "viem"
import type { Outcome, TrackStep } from "@/components/travelseal/tracker"
import { fusd } from "./session"

export const EXCHANGE = { name: "Straits Ledger Exchange", address: "qor1ketaxqdhxccmt92gx8dygqpp0m88csna4mgfws" }

/** Real transfers on qorechain-diana, used by the hero and as one-click examples. */
export const EXAMPLES = {
  accepted: "97E3C812D8D4EAD798F7FF2E8B056175267014526116129143E6A63C9447430A",
  held: "8A31836FB1F0A4770BC9CDBE460F2ED7068B5BBE07A57000A9D00F006DAE38CF",
}

/** Where the examples' records were posted (deployments/transfers), so they never wait on a slow log scan. */
const KNOWN_POST_TX: Record<string, string> = {
  [EXAMPLES.accepted]: "0xa401dc44444e23671844f0121a0fd0eb6089b6e7778d9eb348fddb5cca28bdcb",
  [EXAMPLES.held]: "0x7b889775297cad6e9725ada6e99481249bc251d97821ce4750722170283d9660",
}
const LOG_SCAN_TIMEOUT_MS = 4000

export interface Tracked {
  amount: string
  to: string
  outcome: Outcome
  steps: TrackStep[]
}

export const amountOf = (amount: string, denom: string) => (denom === FUSD_DENOM ? `${fusd(amount)} fUSD` : `${fusd(amount)} ${denom === "uqor" ? "QOR" : denom}`)

/**
 * Where a deposit stands, read entirely from the chain: the deposit itself, the sealed record its sender posted on
 * the ledger, and the exchange’s signed answer. Nothing here needs keys, so it works on the public page too.
 */
export async function trackDeposit(chain: Chain, flows: Flows, ledger: Address, hash: string): Promise<Tracked> {
  const clean = hash.trim().toUpperCase()
  if (!/^[A-F0-9]{64}$/.test(clean)) throw new Error("Enter the 64-character transaction hash of your deposit.")
  const tx = await chain.getTx(clean)
  if (!tx) throw new Error("That transaction isn’t on qorechain-diana (or the testnet has pruned it).")
  const deposit = observeTransfer(tx as never, EXCHANGE.address)
  if (!deposit.ok) throw new Error(deposit.error === "NOT_TO_THIS_RECEIVER" ? `That transaction isn’t a deposit to ${EXCHANGE.name}.` : "That transaction doesn’t carry a TravelSeal transfer id.")
  const { terms } = deposit
  const originator = qorToEvm(terms.originator) as Address
  const record = await flows.readRecord(originator, terms.transferId)
  // The record is posted just before the deposit, so look only in the 10,000 blocks (the RPC’s cap) up to the deposit’s
  // height. The public node can take many seconds on old ranges; the post link is the only thing that waits on it.
  const height = BigInt(deposit.height)
  const scan = async () => {
    const logs = await publicClient().getContractEvents({ address: ledger, abi: ledgerAbi, eventName: "RecordPosted", args: { transferId: `0x${terms.transferId}`, originator }, fromBlock: height > 9_999n ? height - 9_999n : 0n, toBlock: height })
    return logs[0]?.transactionHash
  }
  const postTx = !record.exists ? undefined
    : KNOWN_POST_TX[clean] ?? (await Promise.race([scan().catch(() => undefined), new Promise<undefined>((r) => setTimeout(r, LOG_SCAN_TIMEOUT_MS))]))

  return describe({ hash: clean, amount: terms.amount, denom: terms.denom, originator: terms.originator, exists: record.exists, decision: record.decision, postTx })
}

/** The tracker's plain-language steps for one deposit, from facts already read off the chain. */
function describe(f: { hash: string; amount: string; denom: string; originator: string; exists: boolean; decision: "pending" | "accepted" | "rejected"; postTx?: string; answerTx?: string }): Tracked {
  const record = { exists: f.exists, decision: f.decision }
  const { postTx } = f
  const terms = { amount: f.amount, denom: f.denom, originator: f.originator }
  const clean = f.hash
  const sealed: TrackStep = record.exists
    ? { title: "Identity sealed and attached", detail: "Encrypted in the sender’s browser to the exchange’s post-quantum key, bound to this exact deposit.", state: "done", ...(postTx ? { hash: postTx } : {}) }
    : { title: "No sealed identity", detail: "The sender attached no TravelSeal record, so the exchange would have to ask for it.", state: "held" }
  const sent: TrackStep = { title: "Deposit arrived on chain", detail: `${amountOf(terms.amount, terms.denom)} from ${terms.originator.slice(0, 12)}…`, state: "done", hash: clean }
  const opened: TrackStep =
    !record.exists ? { title: "Exchange check", detail: "Nothing to open.", state: "todo" }
    : record.decision === "pending" ? { title: "Exchange is checking your record", detail: "It opens the record against the deposit that actually landed.", state: "active" }
    : { title: "Exchange opened the sealed record", detail: "Decrypted by the exchange only, and compared with the deposit that landed.", state: "done" }
  const final: TrackStep =
    record.decision === "accepted" ? { title: "Accepted and credited", detail: "The exchange signed its acceptance on chain with its post-quantum key.", state: "done", ...(f.answerTx ? { hash: f.answerTx } : {}) }
    : record.decision === "rejected" ? { title: "Held: the deposit doesn’t match your record", detail: "What arrived differs from what you sealed (amount, asset or accounts), so the exchange can’t credit it. Send a corrected record or contact support with this reference.", state: "held", ...(f.answerTx ? { hash: f.answerTx } : {}) }
    : { title: "Credited", detail: "Waiting for the exchange’s answer.", state: "todo" }

  const outcome: Outcome = !record.exists ? "noRecord" : record.decision === "accepted" ? "accepted" : record.decision === "rejected" ? "held" : "waiting"
  return { amount: amountOf(terms.amount, terms.denom), to: EXCHANGE.name, outcome, steps: [sealed, sent, opened, final] }
}

/**
 * The hero's example, as read from the chain (deployments/transfers). It was accepted on 25 Nov and can't change, so
 * the landing page shows it without waiting on the public testnet node; every hash links to the explorer.
 */
export const HERO_EXAMPLE: Tracked = describe({
  hash: EXAMPLES.accepted,
  amount: "250000",
  denom: FUSD_DENOM,
  originator: "qor1ywtz48pch687hqup4up5ahsdvy93su3s5zk75k",
  exists: true,
  decision: "accepted",
  postTx: KNOWN_POST_TX[EXAMPLES.accepted],
  answerTx: "0x0c4fcff10eff5ea298af7c6f2e88917fe3a98278a17cb6b528e287eb1aa1e40f",
})

/** The two one-click examples, both answered on 25 Nov and final, so they render without waiting on the public node. */
export const SETTLED_EXAMPLES: Record<string, Tracked> = {
  [EXAMPLES.accepted]: HERO_EXAMPLE,
  [EXAMPLES.held]: describe({
    hash: EXAMPLES.held,
    amount: "250000",
    denom: FUSD_DENOM,
    originator: "qor1ywtz48pch687hqup4up5ahsdvy93su3s5zk75k",
    exists: true,
    decision: "rejected",
    postTx: KNOWN_POST_TX[EXAMPLES.held],
    answerTx: "0x2ee75969c313bdc559e685c2dc1fef3479134b6d7109e8897cbe238fc48428d0",
  }),
}
