import assert from "node:assert/strict";
import { AllowedMsgAllowance, BasicAllowance } from "cosmjs-types/cosmos/feegrant/v1beta1/feegrant";
import { Chain, FUSD_DENOM, QOR_DENOM, identityFromMnemonic, msg, newMnemonic, qorToEvm, registerPqcKey } from "@travelseal/core";
import { loadIdentity } from "./lib/secrets.js";

if (!process.argv.includes("--broadcast")) throw new Error("Pass --broadcast to run the test on Diana.");

const chain = new Chain();
const sponsor = (await loadIdentity("vasp-mumbai")).account;
const recipient = (await loadIdentity("vasp-singapore")).account;
const walletArg = process.argv.indexOf("--wallet");
const wallet = walletArg === -1 ? undefined : process.argv[walletArg + 1];
if (walletArg !== -1 && (!wallet?.startsWith("qor1") || !qorToEvm(wallet))) throw new Error("Provide a Diana wallet address after --wallet.");
const payer = wallet ? undefined : await identityFromMnemonic("vasp-mumbai", newMnemonic());
const address = wallet ?? payer!.account.cosmos;
const send = (fromAddress: string, toAddress: string, amount: string) =>
  msg.bank.send({ fromAddress, toAddress, amount: [{ denom: FUSD_DENOM, amount }] });

const registration = await chain.pqcAccount(address);
if (!wallet) assert.equal(registration.found, false);
const funding = await chain.send(sponsor, [send(sponsor.cosmos, address, "100000")], { gas: 250_000 });
const before = await chain.balances(address);
if (!wallet) {
  assert.equal(before[QOR_DENOM] ?? 0n, 0n);
  assert.equal(before[FUSD_DENOM], 100_000n);
}
console.log("Payer:", address, "fUSD funding:", funding.hash);

const basic = BasicAllowance.encode(BasicAllowance.fromPartial({
  spendLimit: [{ denom: QOR_DENOM, amount: "250000" }],
  expiration: { seconds: BigInt(Math.floor(Date.now() / 1000) + 600), nanos: 0 },
})).finish();
const allowed = AllowedMsgAllowance.encode({
  allowance: { typeUrl: "/cosmos.feegrant.v1beta1.BasicAllowance", value: basic },
  allowedMessages: ["/qorechain.pqc.v1.MsgRegisterPQCKeyV2", "/cosmos.bank.v1beta1.MsgSend"],
}).finish();
const grant = await chain.send(sponsor, [msg.feegrant.grant({
  granter: sponsor.cosmos,
  grantee: address,
  allowance: { typeUrl: "/cosmos.feegrant.v1beta1.AllowedMsgAllowance", value: allowed },
})], { gas: 400_000 });
console.log("Bounded fee grant:", grant.hash);
console.log("Sponsor:", sponsor.cosmos, "Demo recipient:", recipient.cosmos);
if (!payer) process.exit(0);
try {
  const registered = await registerPqcKey(chain, payer, sponsor.cosmos);
  assert.equal(registered.kind, "done");
  console.log("Sponsored ML-DSA registration:", registered.tx.hash);
  assert.equal((await chain.pqcAccount(address)).possessionProven, true);
  const recipientBefore = (await chain.balances(recipient.cosmos))[FUSD_DENOM] ?? 0n;
  const payment = await chain.send(payer.account, [send(address, recipient.cosmos, "100000")], {
    gas: 250_000,
    feeGranter: sponsor.cosmos,
  });
  const [payerAfter, recipientAfter, confirmed] = await Promise.all([
    chain.balances(address), chain.balances(recipient.cosmos), chain.waitForTx(payment.hash),
  ]);
  assert.equal(payerAfter[QOR_DENOM] ?? 0n, 0n);
  assert.equal(payerAfter[FUSD_DENOM] ?? 0n, 0n);
  assert.equal(recipientAfter[FUSD_DENOM], recipientBefore + 100_000n);
  assert.equal(confirmed.tx?.auth_info?.fee?.granter, sponsor.cosmos);
  console.log("Confirmed payment:", payment.hash, "fee granter:", sponsor.cosmos,
    "fee:", confirmed.tx.auth_info.fee.amount, "payer QOR: 0 before and after");
} finally {
  const revoked = await chain.send(sponsor, [msg.feegrant.revoke({ granter: sponsor.cosmos, grantee: address })], { gas: 250_000 });
  console.log("Fee grant revoked:", revoked.hash);
}
