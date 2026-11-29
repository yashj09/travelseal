import { useState } from "react"
import { Chain, FUSD_DENOM, GAS_PRICE_UQOR, QOR_DENOM, identityFromMnemonic, msg, newMnemonic, qorToEvm, registerPqcKey, type Identity } from "@travelseal/core"
import { errorLine, fusd, toBaseUnits } from "@/lib/session"
import { BrandMark } from "@/components/travelseal/brand"
import { PayActivity, type Payment } from "./pay-activity"
import { hasVault, saveVault, unlockVault } from "./wallet-vault"
import { ReceiveQr, ScanQr } from "./pay-qr"
import { PaySwap } from "./pay-swap"
import "./customer.css"

const chain = new Chain("/lcd")
const registrationGas = 900_000
const paymentGas = 250_000
const feeLabel = (gas: number) => `${fusd(String(Math.ceil(gas * GAS_PRICE_UQOR)))} QOR`
const isAddress = (address: string) => {
  if (!address.startsWith("qor1")) return false
  try { return !!qorToEvm(address) } catch { return false }
}

export function PayWallet() {
  const [identity, setIdentity] = useState<Identity>()
  const [backup, setBackup] = useState("")
  const [opening, setOpening] = useState<"create" | "import" | "unlock">(() => hasVault() ? "unlock" : "create")
  const [password, setPassword] = useState("")
  const [phrase, setPhrase] = useState("")
  const [balance, setBalance] = useState<Record<string, bigint>>()
  const [recipient, setRecipient] = useState("")
  const [sponsor, setSponsor] = useState("")
  const [amount, setAmount] = useState("")
  const [review, setReview] = useState<{ recipient: string; sponsor: string; units: string }>()
  const [payments, setPayments] = useState<Payment[]>([])
  const [activityRevision, setActivityRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [uncertain, setUncertain] = useState(false)

  async function act(action: () => Promise<void>) {
    setBusy(true)
    setError("")
    setNotice("")
    try { await action() } catch (error) { setError(errorLine(error)) } finally { setBusy(false) }
  }

  async function openWallet(mnemonic: string, created: boolean) {
    const account = await identityFromMnemonic("vasp-mumbai", mnemonic)
    if (opening !== "unlock") await saveVault(mnemonic, password)
    setIdentity(account)
    setOpening("unlock")
    setPhrase("")
    setPassword("")
    if (created) setBackup(mnemonic)
    setBalance(await chain.balances(account.account.cosmos))
  }

  async function prepareDemo() {
    if (!identity) return
    const address = identity.account.cosmos
    const response = await fetch(`/__dev/sponsor?address=${encodeURIComponent(address)}`, { method: "POST" })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error ?? "Could not arrange sponsorship.")
    setSponsor(result.sponsor)
    setRecipient(result.recipient)
    setAmount("0.1")
    setBalance(await chain.balances(address))
    setActivityRevision(previous => previous + 1)
    setNotice("Demo funds and fee sponsorship are ready. Review the payment below.")
  }

  async function approve() {
    if (!identity || !review) return
    const address = identity.account.cosmos
    const { units, recipient, sponsor } = review
    if (sponsor) {
      const grant = await chain.get<{ allowance?: unknown }>(`/cosmos/feegrant/v1beta1/allowance/${sponsor}/${address}`)
      if (!grant?.allowance) throw new Error("Ask the sponsor to create a fee grant for this wallet, then try again.")
    }
    await registerPqcKey(chain, identity, sponsor || undefined)
    setUncertain(true)
    const payment = await chain.send(identity.account, [msg.bank.send({
      fromAddress: address,
      toAddress: recipient,
      amount: [{ denom: FUSD_DENOM, amount: units }],
    })], { gas: paymentGas, feeGranter: sponsor || undefined })
    setPayments(previous => [{ hash: payment.hash, recipient, units }, ...previous])
    setReview(undefined)
    setUncertain(false)
    setNotice("Payment confirmed")
    setBalance(await chain.balances(address))
  }

  return <div className="ts-site">
    <header className="ts-shell ts-header"><a className="ts-brand" href="/pay-wallet"><BrandMark />Stablecoin Wallet</a><span>Diana testnet</span></header>
    <main className="ts-shell ts-tracker">
      <h1>Pay with fUSD without getting QOR first.</h1>
      <p>Send stablecoins from your own wallet. A sponsor covers the network fee in QOR.</p>
      {!import.meta.env.DEV && <p>Use a funded Diana wallet or an existing testnet fee grant. One-click funding is available in the local demo.</p>}
      {!identity && <p><a className="underline" href="https://explore.qore.network/tx/D0897A96363D6022BF3E878F7C73CEECE208735EA5578BCEAF866B4CF9CB7853">See a confirmed sponsored payment</a></p>}
      {!identity ? <form onSubmit={event => {
        event.preventDefault()
        void act(async () => {
          const mnemonic = opening === "unlock" ? await unlockVault(password) : opening === "import" ? phrase.trim() : newMnemonic()
          await openWallet(mnemonic, opening === "create")
        })
      }}>
        {opening === "import" && <label>Testnet recovery phrase<input type="password" autoComplete="off" required value={phrase} onChange={event => setPhrase(event.target.value)} /></label>}
        <label>Wallet password<input type="password" autoComplete={opening === "unlock" ? "current-password" : "new-password"} minLength={opening === "unlock" ? undefined : 12} required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <div className="ts-actions">
          <button className="ts-button" disabled={busy}>{opening === "unlock" ? "Unlock wallet" : opening === "import" ? "Import wallet" : "Create testnet wallet"}</button>
          {!hasVault() && <button type="button" className="ts-button ts-secondary" disabled={busy} onClick={() => setOpening(opening === "import" ? "create" : "import")}>{opening === "import" ? "Create instead" : "Import testnet wallet"}</button>}
        </div>
      </form> : <>
        <button className="ts-button ts-secondary" disabled={busy || !!backup} onClick={() => {
          setIdentity(undefined)
          setReview(undefined)
          setPayments([])
          setBackup("")
          setError("")
          setNotice("")
        }}>Lock wallet</button>
        {backup && <section className="ts-history"><h2>Back up your wallet</h2>
          <p>Write down this testnet recovery phrase. You’ll need it if you forget your password or lose this browser’s vault.</p>
          <p className="ts-break"><code>{backup}</code></p>
          <button className="ts-button ts-secondary" onClick={() => setBackup("")}>I saved my recovery phrase</button>
        </section>}
        <section className="ts-history">
          <h2>{balance ? `${fusd(balance[FUSD_DENOM] ?? 0n)} fUSD` : "Wallet balance"}</h2>
          {balance && <p>{fusd(balance[QOR_DENOM] ?? 0n)} QOR</p>}
          <p className="ts-break">Receive at <code>{identity.account.cosmos}</code></p>
          <details><summary>Show receive QR</summary><ReceiveQr address={identity.account.cosmos} /></details>
          <div className="ts-actions">
            {import.meta.env.DEV && <button className="ts-button" disabled={busy || !!backup || !!sponsor} onClick={() => act(prepareDemo)}>Prepare demo payment</button>}
            <button className="ts-button ts-secondary" onClick={() => act(async () => {
              await navigator.clipboard.writeText(identity.account.cosmos)
              setNotice("Receive address copied")
            })} disabled={busy}>Copy receive address</button>
            <button className="ts-button ts-secondary" onClick={() => act(async () => {
              setBalance(await chain.balances(identity.account.cosmos))
              setActivityRevision(previous => previous + 1)
            })} disabled={busy}>Refresh wallet</button>
          </div>
        </section>
        <section className="ts-history"><h2>Send fUSD</h2>
          {review ? <>
            <p className="ts-break">{fusd(review.units)} fUSD to <code>{review.recipient}</code></p>
            <p className="ts-break">{review.sponsor ? <>Sponsor <code>{review.sponsor}</code> covers</> : "Your wallet pays"} up to {feeLabel(paymentGas + registrationGas)}, including first-use registration.</p>
            <div className="ts-actions"><button className="ts-button" disabled={busy || uncertain} onClick={() => act(approve)}>Approve and send</button>
              <button className="ts-button ts-secondary" disabled={busy || uncertain} onClick={() => setReview(undefined)}>Edit payment</button></div>
            {uncertain && !busy && <p>Check chain activity before retrying. The payment may have been broadcast.</p>}
          </> : <form onSubmit={event => {
            event.preventDefault()
            const units = toBaseUnits(amount)
            if (!units || !isAddress(recipient.trim()) || (sponsor.trim() && !isAddress(sponsor.trim())) || recipient.trim() === identity.account.cosmos) {
              setError("Enter a positive amount, a different recipient, and a valid QoreChain sponsor address if using sponsorship.")
              return
            }
            setError("")
            setReview({ recipient: recipient.trim(), sponsor: sponsor.trim(), units })
          }}>
            <label>Recipient<input required value={recipient} onChange={e => setRecipient(e.target.value)} /></label>
            <ScanQr onAddress={setRecipient} validate={isAddress} />
            <label>Amount in fUSD<input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
            <label>Fee sponsor address (optional)<input value={sponsor} onChange={e => setSponsor(e.target.value)} /></label>
            <button className="ts-button" disabled={busy || !!backup}>Review payment</button>
          </form>}
        </section>
        {!backup && <PaySwap chain={chain} identity={identity} balance={balance} busy={busy} act={act} refresh={async () => {
          setBalance(await chain.balances(identity.account.cosmos))
          setActivityRevision(previous => previous + 1)
        }} />}
        <PayActivity chain={chain} address={identity.account.cosmos} payments={payments} revision={activityRevision} />
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="ts-error" role="alert">{error}</p>}
    </main>
  </div>
}
