import { useState } from "react"
import { EXPLORER, FUSD_DENOM, GAS_PRICE_UQOR, QOR_DENOM, msg, registerPqcKey, type Chain, type Identity } from "@travelseal/core"
import { fusd, toBaseUnits } from "@/lib/session"

const swapGas = 500_000
const networkFee = BigInt(Math.ceil(swapGas * GAS_PRICE_UQOR))
type Quote = { inDenom: string; outDenom: string; input: string; estimate: bigint; minimum: bigint; fee: bigint; expires: number }
const asset = (denom: string) => denom === QOR_DENOM ? "QOR" : "fUSD"

export function PaySwap({ chain, identity, balance, busy, refresh, act }: {
  chain: Chain; identity: Identity; balance?: Record<string, bigint>; busy: boolean
  refresh: () => Promise<void>; act: (action: () => Promise<void>) => Promise<void>
}) {
  const [input, setInput] = useState("")
  const [inDenom, setInDenom] = useState(QOR_DENOM)
  const [quote, setQuote] = useState<Quote>()
  const [receipt, setReceipt] = useState("")
  const [submitted, setSubmitted] = useState(false)

  async function getQuote() {
    const units = toBaseUnits(input)
    if (!units) throw new Error("Enter a positive swap amount with up to six decimal places.")
    const [poolResult, config, registered] = await Promise.all([
      chain.get<{ pool: { token_a: string; token_b: string; reserve_a: string; reserve_b: string; status: string; pool_type: string } }>("/qorechain/amm/v1/pools/2"),
      chain.get<{ params: { swap_fee_bps: number; enabled: boolean } }>("/qorechain/amm/v1/params"),
      chain.pqcAccount(identity.account.cosmos),
    ])
    const pool = poolResult?.pool
    if (!config?.params.enabled || !pool || pool.status !== "active" || pool.pool_type !== "constant_product" ||
        pool.token_a !== FUSD_DENOM || pool.token_b !== QOR_DENOM) throw new Error("The Diana QOR/fUSD pool is unavailable.")
    const inReserve = BigInt(inDenom === QOR_DENOM ? pool.reserve_b : pool.reserve_a)
    const outReserve = BigInt(inDenom === QOR_DENOM ? pool.reserve_a : pool.reserve_b)
    const afterFee = BigInt(units) * (10_000n - BigInt(config.params.swap_fee_bps)) / 10_000n
    const estimate = afterFee * outReserve / (inReserve + afterFee)
    const minimum = estimate * 99n / 100n
    if (minimum < 1n) throw new Error("Increase the amount to get a usable quote.")
    const fee = networkFee + (registered.found ? 0n : BigInt(Math.ceil(900_000 * GAS_PRICE_UQOR)))
    setQuote({ inDenom, outDenom: inDenom === QOR_DENOM ? FUSD_DENOM : QOR_DENOM, input: units, estimate, minimum, fee, expires: Date.now() + 60_000 })
  }

  async function swap() {
    if (!quote) return
    if (Date.now() >= quote.expires) throw new Error("This quote expired. Request a fresh quote.")
    const funds = await chain.balances(identity.account.cosmos)
    const qorRequired = quote.fee + (quote.inDenom === QOR_DENOM ? BigInt(quote.input) : 0n)
    if ((funds[QOR_DENOM] ?? 0n) < qorRequired || (funds[quote.inDenom] ?? 0n) < BigInt(quote.input)) {
      throw new Error("This swap requires the input amount and enough QOR to pay its network fees.")
    }
    await registerPqcKey(chain, identity)
    setSubmitted(true)
    const tx = await chain.send(identity.account, [msg.amm.swapExactIn({
      sender: identity.account.cosmos, poolId: "2", tokenIn: { denom: quote.inDenom, amount: quote.input },
      denomOut: quote.outDenom, minOut: String(quote.minimum),
    })], { gas: swapGas })
    setReceipt(tx.hash)
    setQuote(undefined)
    setInput("")
    setSubmitted(false)
    await refresh()
  }

  return <details className="ts-history"><summary className="text-xl font-semibold">Swap QOR and fUSD</summary>
    <p>Trades use the Diana native AMM. The wallet pays swap fees in QOR.</p>
    <form onSubmit={event => { event.preventDefault(); void act(getQuote) }}>
      <label>From <select value={inDenom} disabled={busy || submitted} onChange={event => { setInDenom(event.target.value); setQuote(undefined) }}>
        <option value={QOR_DENOM}>QOR</option><option value={FUSD_DENOM}>fUSD</option>
      </select></label>
      <label>Swap amount<input required inputMode="decimal" value={input} disabled={busy || submitted} onChange={event => { setInput(event.target.value); setQuote(undefined) }} /></label>
      <button className="ts-button ts-secondary" disabled={busy || submitted}>Get quote</button>
    </form>
    {quote && <div className="mt-4">
      <p>Estimated output {fusd(quote.estimate)} {asset(quote.outDenom)}. Minimum received {fusd(quote.minimum)} {asset(quote.outDenom)}.</p>
      <p>Network fees up to {fusd(quote.fee)} QOR. Available {fusd(balance?.[QOR_DENOM] ?? 0n)} QOR.</p>
      <button className="ts-button" disabled={busy || submitted} onClick={() => act(swap)}>Confirm swap</button>
    </div>}
    {submitted && !busy && <p role="status">Check the explorer before trying another swap. This transaction may have been broadcast.</p>}
    {receipt && <a href={`${EXPLORER}/tx/${receipt}`}>View confirmed swap</a>}
  </details>
}
