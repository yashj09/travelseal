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

export interface Tracked {
  amount: string
  to: string
  outcome: Outcome
  steps: TrackStep[]
}

export const amountOf = (amount: string, denom: string) => (denom === FUSD_DENOM ? `${fusd(amount)} fUSD` : `${fusd(amount)} ${denom === "uqor" ? "QOR" : denom}`)

/**
 * Where a deposit stands, read entirely from the chain: the deposit itself, the sealed record its sender posted on
 * the ledger, and the exchange's signed answer. Nothing here needs keys, so it works on the public page too.
 */
export async function trackDeposit(chain: Chain, flows: Flows, ledger: Address, hash: string): Promise<Tracked> {
  const clean = hash.trim().toUpperCase()
  if (!/^[A-F0-9]{64}$/.test(clean)) throw new Error("Enter the 64-character transaction hash of your deposit.")
  const tx = await chain.getTx(clean)
  if (!tx) throw new Error("That transaction isn't on qorechain-diana (or the testnet has pruned it).")
  const deposit = observeTransfer(tx as never, EXCHANGE.address)
  if (!deposit.ok) throw new Error(deposit.error === "NOT_TO_THIS_RECEIVER" ? `That transaction isn't a deposit to ${EXCHANGE.name}.` : "That transaction doesn't carry a TravelSeal transfer id.")
  const { terms } = deposit
  const originator = qorToEvm(terms.originator) as Address
  const record = await flows.readRecord(originator, terms.transferId)
  // The record is posted just before the deposit, so look only in the 10,000 blocks (the RPC's cap) up to the deposit's height.
  const height = BigInt(deposit.height)
  const posted = record.exists
    ? (await publicClient().getContractEvents({ address: ledger, abi: ledgerAbi, eventName: "RecordPosted", args: { transferId: `0x${terms.transferId}`, originator }, fromBlock: height > 9_999n ? height - 9_999n : 0n, toBlock: height }).catch(() => []))[0]
    : undefined

  const sealed: TrackStep = record.exists
    ? { title: "Identity sealed and attached", detail: "Encrypted in the sender's browser to the exchange's post-quantum key, bound to this exact deposit.", state: "done", ...(posted?.transactionHash ? { hash: posted.transactionHash } : {}) }
    : { title: "No sealed identity", detail: "The sender attached no TravelSeal record, so the exchange would have to ask for it.", state: "held" }
  const sent: TrackStep = { title: "Deposit arrived on chain", detail: `${amountOf(terms.amount, terms.denom)} from ${terms.originator.slice(0, 12)}…`, state: "done", hash: clean }
  const opened: TrackStep =
    !record.exists ? { title: "Exchange check", detail: "Nothing to open.", state: "todo" }
    : record.decision === "pending" ? { title: "Exchange is checking your record", detail: "It opens the record against the deposit that actually landed.", state: "active" }
    : { title: "Exchange opened your record", detail: "Decrypted by the exchange only, and compared with the deposit that landed.", state: "done" }
  const final: TrackStep =
    record.decision === "accepted" ? { title: "Accepted and credited", detail: "The exchange signed its acceptance on chain with its post-quantum key.", state: "done" }
    : record.decision === "rejected" ? { title: "Held: the deposit doesn't match your record", detail: "What arrived differs from what you sealed (amount, asset or accounts), so the exchange can't credit it. Send a corrected record or contact support with this reference.", state: "held" }
    : { title: "Credited", detail: "Waiting for the exchange's answer.", state: "todo" }

  const outcome: Outcome = !record.exists ? "noRecord" : record.decision === "accepted" ? "accepted" : record.decision === "rejected" ? "held" : "waiting"
  return { amount: amountOf(terms.amount, terms.denom), to: EXCHANGE.name, outcome, steps: [sealed, sent, opened, final] }
}
