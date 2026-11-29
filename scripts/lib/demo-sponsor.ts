import { AllowedMsgAllowance, BasicAllowance } from "cosmjs-types/cosmos/feegrant/v1beta1/feegrant";
import { type Chain, type Identity, QOR_DENOM, msg } from "@travelseal/core";

export async function grantDemoFees(chain: Chain, sponsor: Identity["account"], address: string) {
  const basic = BasicAllowance.encode(BasicAllowance.fromPartial({
    spendLimit: [{ denom: QOR_DENOM, amount: "250000" }],
    expiration: { seconds: BigInt(Math.floor(Date.now() / 1000) + 600), nanos: 0 },
  })).finish();
  const allowed = AllowedMsgAllowance.encode({
    allowance: { typeUrl: "/cosmos.feegrant.v1beta1.BasicAllowance", value: basic },
    allowedMessages: ["/qorechain.pqc.v1.MsgRegisterPQCKeyV2", "/cosmos.bank.v1beta1.MsgSend"],
  }).finish();
  return chain.send(sponsor, [msg.feegrant.grant({
    granter: sponsor.cosmos,
    grantee: address,
    allowance: { typeUrl: "/cosmos.feegrant.v1beta1.AllowedMsgAllowance", value: allowed },
  })], { gas: 400_000 });
}
