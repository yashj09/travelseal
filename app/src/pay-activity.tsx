import { useEffect, useState } from "react"
import { EXPLORER, FUSD_DENOM, type Chain } from "@travelseal/core"
import { errorLine, fusd, shortHash } from "@/lib/session"

export type Payment = { hash: string; recipient: string; units: string }
type Activity = Payment & { direction: "Sent" | "Received"; height: number }

async function recentTransfers(chain: Chain, address: string): Promise<Activity[]> {
  const results = await Promise.all([
    chain.searchTxs(`transfer.sender='${address}'`, 25),
    chain.searchTxs(`transfer.recipient='${address}'`, 25),
  ])
  const rows: Activity[] = []
  const seen = new Set<string>()
  for (const { tx, tx_response: receipt } of results.flat()) {
    const hash = receipt?.txhash
    if (receipt?.code !== 0 || typeof hash !== "string" || seen.has(hash)) continue
    seen.add(hash)
    for (const message of tx?.body?.messages ?? []) {
      if (message["@type"] !== "/cosmos.bank.v1beta1.MsgSend") continue
      const outgoing = message.from_address === address
      if (!outgoing && message.to_address !== address) continue
      const coin = message.amount?.find((value: { denom: string }) => value.denom === FUSD_DENOM)
      if (!coin || !/^\d+$/.test(coin.amount)) continue
      rows.push({ hash, units: coin.amount, recipient: outgoing ? message.to_address : message.from_address,
        direction: outgoing ? "Sent" : "Received", height: Number(receipt.height) })
    }
  }
  return rows.sort((a, b) => b.height - a.height)
}

export function PayActivity({ chain, address, payments, revision }: {
  chain: Chain; address: string; payments: Payment[]; revision: number
}) {
  const [history, setHistory] = useState<Activity[]>()
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    setError("")
    recentTransfers(chain, address).then(rows => {
      if (active) setHistory(rows)
    }).catch(error => {
      if (active) setError(errorLine(error))
    })
    return () => { active = false }
  }, [chain, address, revision, payments.length])

  const indexed = new Set(history?.map(row => row.hash))
  const unindexed = payments.filter(payment => !indexed.has(payment.hash)).map(payment => ({ ...payment, direction: "Sent" as const }))
  const rows = [...unindexed, ...(history ?? [])]
  return <section className="ts-history" aria-labelledby="activity-title">
    <h2 id="activity-title">Recent fUSD activity</h2>
    {error && <p role="alert" className="ts-error">Could not load chain history. {error}</p>}
    {!error && !history && <p role="status">Checking recent transfers…</p>}
    {history && rows.length === 0 && <p>Recent fUSD payments will appear here.</p>}
    {rows.length > 0 && <ul>{rows.map(({ hash, units, recipient, direction }, index) =>
      <li key={`${hash}:${index}`}>
        <span>{direction} {fusd(units)} fUSD · <code>{shortHash(recipient)}</code></span>
        <a href={`${EXPLORER}/tx/${hash}`}>View receipt</a>
      </li>)}</ul>}
  </section>
}
