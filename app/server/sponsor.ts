import { Chain, FUSD_DENOM, identityFromMnemonic, msg } from "@travelseal/core"
import { jsonHandler, withSequenceRetry } from "./http"

const QOR_GRANT = "2000000" // 2 QOR: key registration plus fees for a few sends
const FUSD_GRANT = "3000000" // 3 fUSD to send
const FUNDER_FLOOR = 3_000_000n // 3 QOR
const QOR1 = /^qor1[02-9ac-hj-np-z]{38,58}$/

/**
 * Funds a brand-new visitor wallet once, so anyone can try TravelSeal without the faucet. Only addresses that do not
 * exist on chain yet are funded, which keeps one wallet from drawing twice. Testnet tokens only.
 */
export default jsonHandler(async (body) => {
  const address = String(body.address ?? "")
  if (!QOR1.test(address)) return { status: 400, body: { error: "Not a qor1 address." } }
  const mnemonic = process.env.FUNDER_MNEMONIC
  if (!mnemonic) return { status: 503, body: { error: "The sponsor is not configured." } }
  const chain = new Chain()
  if (await chain.accountSequence(address)) return { status: 409, body: { error: "This wallet already exists on chain, so it was not funded again." } }
  const funder = await identityFromMnemonic("vasp-mumbai", mnemonic)
  // Keep a floor so the funder can still pay its own fees, and say so plainly when the demo budget runs out.
  const left = (await chain.balances(funder.account.cosmos)).uqor ?? 0n
  if (left < BigInt(QOR_GRANT) + FUNDER_FLOOR) return { status: 503, body: { error: "The demo sponsor has run out of testnet QOR for today. Track a deposit or run the Q-Day simulation instead." } }
  // Coins must be sorted by denom, as the chain requires: erc20:… before uqor.
  const tx = await withSequenceRetry(() =>
    chain.send(funder.account, [msg.bank.send({ fromAddress: funder.account.cosmos, toAddress: address, amount: [{ denom: FUSD_DENOM, amount: FUSD_GRANT }, { denom: "uqor", amount: QOR_GRANT }] })], { gas: 300_000, memo: "travelseal: sponsor a new wallet" }),
  )
  return { body: { hash: tx.hash, qor: QOR_GRANT, fusd: FUSD_GRANT } }
})
