import { useEffect, useState } from "react"
import { ArrowUpRight, CircleCheck, Clock, ShieldAlert } from "lucide-react"
import { EXPLORER, FUSD_DENOM, observeTransfer, qorToEvm } from "@travelseal/core"
import { BrandMark } from "@/components/travelseal/brand"
import { errorLine, fusd, useSession } from "@/lib/session"
import { WalletHistory } from "./wallet-history"
import "./customer.css"

export const trackerUrl = (hash: string) => `/demo?tx=${encodeURIComponent(hash)}`
const examples = [
  { label: "Accepted record", hash: "97E3C812D8D4EAD798F7FF2E8B056175267014526116129143E6A63C9447430A", answer: "0x0c4fcff10eff5ea298af7c6f2e88917fe3a98278a17cb6b528e287eb1aa1e40f" },
  { label: "Record needs attention", hash: "8A31836FB1F0A4770BC9CDBE460F2ED7068B5BBE07A57000A9D00F006DAE38CF", answer: "0x2ee75969c313bdc559e685c2dc1fef3479134b6d7109e8897cbe238fc48428d0" },
]
const decisions = {
  accepted: ["Identity record accepted", "The receiving exchange recorded its acceptance.", CircleCheck],
  pending: ["Awaiting exchange decision", "Check again later for the receiving exchange’s decision.", Clock],
  rejected: ["Identity record needs attention", "Contact the sending exchange with your deposit reference before taking further action.", ShieldAlert],
  missing: ["No matching identity record", "Ask the sending exchange whether it posted a TravelSeal record for this deposit.", ShieldAlert],
} as const
type Decision = keyof typeof decisions
type Receipt = { hash: string; amount: string; destination: string; decision: Decision; transferId: string }

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const [copy, setCopy] = useState("")
  const [label, description, Icon] = decisions[receipt.decision]
  const evidence = examples.find(example => example.hash === receipt.hash)
  return <article className="ts-receipt">
    <header><span>QoreChain testnet</span><strong>{receipt.amount}</strong><p>To {receipt.destination}</p></header>
    <div className="ts-step"><CircleCheck /><div><b>Deposit arrived on chain</b><p>The network recorded the transfer.</p></div></div>
    <div className={`ts-step ${receipt.decision === "accepted" ? "" : "ts-attention"}`}><Icon /><div><b>{label}</b><p>{description}</p></div></div>
    <details><summary>Transfer details</summary>
      <p>These statuses describe the deposit and its record. Exchange balance crediting is separate.</p>
      <p>Transfer ID <code>{receipt.transferId}</code></p>
      <a href={`${EXPLORER}/tx/${receipt.hash}`}>View deposit on explorer <ArrowUpRight size={14} /></a>
      {evidence && <a href={`${EXPLORER}/tx/${evidence.answer}`}>View signed decision <ArrowUpRight size={14} /></a>}
    </details>
    <div className="ts-actions">
      <button className="ts-button ts-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(receipt.hash); setCopy("Deposit reference copied") }
        catch { setCopy(receipt.hash) }
      }}>Copy deposit reference</button>
      <button className="ts-button ts-secondary" onClick={async () => {
        const url = new URL(trackerUrl(receipt.hash), location.origin).href
        try { await navigator.clipboard.writeText(url); setCopy("Receipt link copied") }
        catch { setCopy(url) }
      }}>Share receipt</button>
    </div>
    <p className="ts-break" role="status">{copy}</p>
  </article>
}

function Tracker() {
  const initial = new URLSearchParams(location.search).get("tx") ?? ""
  const [input, setInput] = useState(initial)
  const [lookup, setLookup] = useState({ hash: initial, revision: 0 })
  const [receipt, setReceipt] = useState<Receipt>()
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const { chain, flows } = useSession()

  useEffect(() => {
    const hash = lookup.hash.trim().toUpperCase()
    if (!hash) return
    let active = true
    setLoading(true)
    setReceipt(undefined)
    setError("")
    async function load() {
      if (!/^[A-F0-9]{64}$/.test(hash)) throw new Error("Enter a 64-character QoreChain deposit transaction hash.")
      const tx = await chain.getTx(hash)
      if (!tx) throw new Error("This deposit hasn’t been found on the testnet. Check the reference or try again later.")
      const receiver = tx.tx?.body?.messages?.[0]?.to_address
      if (typeof receiver !== "string") throw new Error("This transaction is not a supported TravelSeal deposit.")
      const deposit = observeTransfer(tx, receiver)
      if (!deposit.ok) throw new Error("This transaction is not a confirmed TravelSeal deposit.")
      const { terms } = deposit
      const record = await flows.readRecord(qorToEvm(terms.originator) as `0x${string}`, terms.transferId)
      const matches = record.exists && record.beneficiary.toLowerCase() === qorToEvm(terms.beneficiary).toLowerCase()
      if (active) setReceipt({ hash, amount: terms.denom === FUSD_DENOM ? `${fusd(terms.amount)} fUSD` : `${terms.amount} ${terms.denom} base units`,
        destination: terms.beneficiary, decision: matches ? record.decision : "missing", transferId: terms.transferId })
    }
    load().catch(e => { if (active) setError(errorLine(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [lookup, chain, flows])

  return <section className="ts-tracker">
    <h1>Track a transfer</h1>
    <p>See whether your deposit arrived and whether the receiving exchange accepted its private identity record.</p>
    <form onSubmit={event => {
      event.preventDefault()
      const hash = input.trim()
      history.replaceState(null, "", trackerUrl(hash))
      setLookup(previous => ({ hash, revision: previous.revision + 1 }))
    }}>
      <label htmlFor="deposit-hash">Deposit transaction hash</label>
      <div className="ts-search"><input id="deposit-hash" required value={input} onChange={event => setInput(event.target.value)} placeholder="Paste your QoreChain transaction hash" />
      <button className="ts-button" disabled={loading}>Track transfer</button></div>
    </form>
    <nav className="ts-examples" aria-label="Testnet examples"><span>Try a real example</span>{examples.map(example => <a key={example.hash} href={trackerUrl(example.hash)}>{example.label} <ArrowUpRight size={14} /></a>)}</nav>
    {loading && <p role="status">Checking deposit and exchange record…</p>}
    {error && <p role="alert" className="ts-error">{error}</p>}
    {receipt && <ReceiptCard key={receipt.hash} receipt={receipt} />}
    <WalletHistory receiptUrl={trackerUrl} />
  </section>
}

export function Customer({ home }: { home: boolean }) {
  return <div className="ts-site">
    <header className="ts-shell ts-header"><a className="ts-brand" href="/"><BrandMark />TravelSeal</a><nav><a href="/demo">Tracker</a><a href="/lab">How it works</a></nav></header>
    <main className="ts-shell">{home ? <>
      <section className="ts-hero"><div><span className="ts-kicker">Crypto transfer tracking</span><h1>Know where your crypto transfer stands.</h1>
        <p>Sending crypto between exchanges? Check if your deposit arrived and if the receiving exchange accepted the private record that went with it.</p>
        <div className="ts-actions"><a className="ts-button" href="/demo">Track a transfer</a><a className="ts-button ts-secondary" href={trackerUrl(examples[0].hash)}>Try an example</a></div>
      </div>
      <ReceiptCard receipt={{ hash: examples[0].hash, amount: "0.25 fUSD", destination: "Singapore demo exchange", decision: "accepted", transferId: "View the real example for the full reference." }} />
      </section>
      <section className="ts-explain"><h2>Two checks. One place to look.</h2><p>The deposit is public on QoreChain. The identity record is encrypted for the receiving exchange and its designated auditor. TravelSeal shows the exchange’s decision and a reference you can share with support.</p></section>
    </> : <Tracker />}</main>
    <footer className="ts-shell ts-footer"><span>TravelSeal · QoreChain testnet</span><a href="https://github.com/yashj09/travelseal">GitHub</a></footer>
  </div>
}
