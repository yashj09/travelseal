import { useEffect, useState } from "react"
import { CHAIN_ID, FUSD_DENOM, observeTransfer, qorToEvm } from "@travelseal/core"
import { errorLine, fusd, shortHash, useSession } from "@/lib/session"

type NativeWallet = {
  enable: (chainId: string) => Promise<void>
  getKey: (chainId: string) => Promise<{ bech32Address: string }>
}
type Deposit = Extract<ReturnType<typeof observeTransfer>, { ok: true }>

export function WalletHistory({ receiptUrl }: { receiptUrl: (hash: string) => string }) {
  const { chain, flows } = useSession()
  const [address, setAddress] = useState("")
  const [rows, setRows] = useState<Deposit[]>()
  const [connectionError, setConnectionError] = useState("")
  const [loadError, setLoadError] = useState("")
  const [connecting, setConnecting] = useState(false)
  const [refresh, setRefresh] = useState(0)

  async function connect() {
    setConnectionError("")
    setConnecting(true)
    try {
      const native = (window as Window & { qorex?: { native?: NativeWallet } }).qorex?.native
      if (!native) throw new Error("Open this page in the QoreX browser or install the QoreX extension, then try again.")
      await native.enable(CHAIN_ID)
      const key = await native.getKey(CHAIN_ID)
      if (!/^qor1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(key.bech32Address)) throw new Error("QoreX did not return a QoreChain account.")
      setAddress(key.bech32Address)
      setRefresh(previous => previous + 1)
    } catch (error) {
      setConnectionError(errorLine(error))
    } finally {
      setConnecting(false)
    }
  }

  useEffect(() => {
    if (!address) return
    let active = true
    setRows(undefined)
    setLoadError("")
    async function load() {
      const batches = await Promise.all([
        chain.searchTxs(`transfer.sender='${address}'`, 25),
        chain.searchTxs(`transfer.recipient='${address}'`, 25),
      ])
      const deposits = new Map<string, Deposit>()
      for (const tx of batches.flat()) {
        const receiver = tx.tx?.body?.messages?.[0]?.to_address
        if (typeof receiver !== "string") continue
        const deposit = observeTransfer(tx, receiver)
        if (deposit.ok && (deposit.terms.originator === address || deposit.terms.beneficiary === address)) deposits.set(deposit.hash, deposit)
      }
      const checked = await Promise.all([...deposits.values()].map(async deposit => {
        const { terms } = deposit
        const record = await flows.readRecord(qorToEvm(terms.originator) as `0x${string}`, terms.transferId)
        return record.exists && record.beneficiary.toLowerCase() === qorToEvm(terms.beneficiary).toLowerCase() ? deposit : undefined
      }))
      if (active) setRows(checked.filter(row => row !== undefined).sort((a, b) => b.height - a.height))
    }
    load().catch(error => { if (active) setLoadError(errorLine(error)) })
    return () => { active = false }
  }, [address, chain, flows, refresh])

  return <section className="ts-history" aria-labelledby="wallet-heading">
    <h2 id="wallet-heading">My transfers</h2>
    <p>Connect your QoreX testnet wallet to find recent TravelSeal transfers for your account.</p>
    <div className="ts-actions">
      <button className="ts-button ts-secondary" onClick={connect} disabled={connecting}>{connecting ? "Connecting…" : address ? "Refresh wallet history" : "Connect QoreX"}</button>
      {address && <button className="ts-button ts-secondary" disabled={connecting} onClick={() => { setAddress(""); setRows(undefined); setLoadError(""); setConnectionError("") }}>Disconnect</button>}
    </div>
    {connectionError && <p className="ts-error" role="alert">{connectionError} <a href="https://www.qorechain.io/qorex">Get QoreX</a></p>}
    {address && <>
      <p className="ts-break">Connected testnet account <code>{address}</code></p>
      {loadError ? <p className="ts-error" role="alert">Could not load history. {loadError}</p> : !rows ? <p role="status">Checking recent deposits…</p> :
        rows.length === 0 ? <p>No matching TravelSeal transfers in your recent activity. You can track a deposit by hash above.</p> :
          <ul>{rows.map(({ hash, terms }) => <li key={hash}>
            <a href={receiptUrl(hash)}>{terms.originator === address ? "Sent" : "Received"} · {terms.denom === FUSD_DENOM ? `${fusd(terms.amount)} fUSD` : terms.denom}</a>
            <code>{shortHash(hash)}</code>
          </li>)}</ul>}
    </>}
  </section>
}
