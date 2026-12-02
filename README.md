# TravelSeal

[![Built on QoreChain](https://build.qorechain.io/badge/travelseal.svg)](https://build.qorechain.io/p/travelseal)

**A post-quantum travel-rule wallet.** Send crypto to an exchange without your deposit getting stuck.

[Try it live with a free test wallet](https://travelseal.vercel.app/#send) · [Track a real deposit](https://travelseal.vercel.app/#track) · [Try the Q-Day simulation](https://travelseal.vercel.app/#why)

[![Watch the TravelSeal demo (2:59)](https://img.youtube.com/vi/Mc3z_Pj46Ro/maxresdefault.jpg)](https://youtu.be/Mc3z_Pj46Ro)

**[▶ Watch the demo on YouTube (2:59)](https://youtu.be/Mc3z_Pj46Ro)**

Exchanges must collect who sent every deposit (the FATF travel rule), and keep it for 5 to 7 years. Today users re-declare themselves per exchange and per address, deposits sit pending until the data arrives, and the stored data is usually protected with RSA, which a future quantum computer breaks.

TravelSeal is the sender's wallet:

1. **Seal your identity once.** It is encrypted in your browser with ML-KEM-1024 (QoreSeal hybrid mode) to the exchange's key registered on QoreChain, and to that quarter's auditor. Nobody else can read it, including TravelSeal.
2. **Send from your own wallet.** The wallet only sends to an exchange that has published a TravelSeal recipient card, checked against its keys on chain: otherwise there is nothing to seal to. The sealed record is posted to a ledger contract, authorised by your ML-DSA-87 signature checked on chain with QoreChain's `pqcVerify` precompile, and bound to the exact deposit: if what lands differs in amount, asset, sender, beneficiary or transfer id, the record does not open.
3. **See where it stands.** A tracker reads the deposit, the sealed record and the exchange's signed answer from the chain: accepted and credited, or held and why.

Built for **Build Before Q-Day: The QoreChain Developer Fest** (Encrypted Apps). Identities are fictional and funds are testnet fUSD. The receiving exchange is a clearly labelled testnet stand-in; this is a reference design, not a compliance product.

## Screenshots

| | |
|---|---|
| ![The landing page: a real accepted transfer on qorechain-diana](docs/media/hero.png) | ![An honest deposit: sealed, sent, opened and accepted on chain](docs/media/accepted.png) |
| **Landing:** a real accepted transfer, every step linked to the explorer | **Accepted:** sealed, sent, opened against the deposit that landed, accepted on chain |
| ![A mismatched deposit: 0.8 fUSD lands against a 1 fUSD record, held](docs/media/held.png) | ![The Q-Day simulation: the RSA copy opens, the TravelSeal copy stays sealed](docs/media/qday-story.png) |
| **Held:** 0.8 fUSD lands against a 1 fUSD record, so it doesn't open and is held | **Q-Day:** the RSA copy opens; the TravelSeal copy stays sealed |

## Status

- [x] Accounts, ML-DSA-87 registration with proof of possession, ML-KEM-1024 registration, recipient cards (`packages/core`, `scripts/register.ts`)
- [x] Records sealed to the receiver and an auditor quarter, bound to the transfer terms (`packages/core/src/seal.ts`, `binding.ts`)
- [x] On-chain ledger with ML-DSA-87 approvals checked by `pqcVerify` / `pqcKeyStatus` (`contracts/src/TravelRuleLedger.sol`), live at [`0xccdff2afed218fed224811edc18b5ebac569536c`](https://explore.qore.network/address/0xccdff2afed218fed224811edc18b5ebac569536c)
- [x] Transfer, receive and accept or reject: the receiver rebuilds the terms from the deposit that landed (`packages/core/src/observe.ts`); a record that does not open for them is rejected on chain (`scripts/scenario.ts accept|tamper`)
- [x] Auditor quarters: each quarter's auditor opens only its quarter's records, each checked against the transfer that landed, and flags records that don't match (`scripts/audit.ts`); end-of-retention key destruction (`scripts/shred.ts`)
- [x] Simulated Q-Day: a TRISA-style RSA-OAEP envelope opens for whoever gets the RSA key; the TravelSeal envelope stays closed without the ML-KEM secret (`packages/core/src/trisaClassic.ts`, `test/qday.test.ts`)
- [x] App (`app/`): one page with your sealed identity, seal-and-send, a deposit tracker and the Q-Day simulation; sealing, signing and opening run in the browser; every step links to its transaction. Anyone can create a sponsored testnet wallet on the public site and send.

On-chain evidence for every step: [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Run

```sh
pnpm install
pnpm test                 # offline tests
pnpm ts setup.ts          # creates 4 testnet accounts in .secrets/ (git-ignored)
# claim the faucet once for vasp-mumbai: https://dashboard.qorechain.io/faucet
pnpm ts register.ts       # registers keys, funds the other accounts, writes recipient cards
pnpm ts k1.ts             # seals a record from on-chain keys and checks who can open it
pnpm ts deploy-ledger.ts  # opens a one-tx EVM window, deploys the ledger, closes the window
pnpm ts k2.ts             # posts a sealed record, authorised by an ML-DSA-87 signature checked on chain
pnpm ts negative-checks.ts # forged and tampered posts revert on the live ledger
pnpm ts swap.ts 10        # buys demo fUSD with QOR on the native AMM (pool 2)
pnpm ts scenario.ts accept # post record, send 0.25 fUSD, receiver opens it and accepts on chain
pnpm ts scenario.ts tamper # record says 0.25, 0.20 lands: it does not open and is rejected on chain
pnpm ts scenario.ts grief  # a third party copies the memo onto its own deposit: left unanswered, the real one is accepted
pnpm ts scenario.ts accept q3 # same, filed under Q3 for auditor-q3
pnpm ts audit.ts q4       # the Q4 auditor opens Q4 records against their landed transfers
pnpm ts shred.ts q3 --yes # end of retention: remove auditor-q3's ML-KEM key on chain, destroy its mnemonic
(cd contracts && forge test)  # 22 contract tests with the precompiles mocked at their real addresses
```

## App

```sh
pnpm app                                  # vite dev on 127.0.0.1; the demo wallet's keys are served to localhost only
pnpm --filter @travelseal/app e2e:flow    # seal and send through the UI; add "less" to see a held deposit
pnpm --filter @travelseal/app e2e:record  # records the walkthrough video
```

Anyone can use the public build at https://travelseal.vercel.app: "Create my wallet" makes a fresh wallet in the browser (its keys stay there), `/api/sponsor` funds it once with testnet QOR and fUSD, and the browser registers its ML-DSA-87 key, seals the record and sends. `/api/answer` plays the receiving exchange (a labelled testnet stand-in): it opens the record against the deposit that landed and signs accept or reject on chain. The two server keys are testnet-only Vercel environment variables. REST goes through a same-origin `/lcd` rewrite because the public REST endpoint sends no CORS headers.

```sh
cd app && node scripts/build-vercel.mjs && vercel deploy --prebuilt --prod   # needs FUNDER_MNEMONIC and EXCHANGE_MNEMONIC set on the project
node e2e/visitor.mjs https://travelseal.vercel.app/                          # a fresh visitor: create a wallet, one accepted send, one held send
```

## Trust model

| Key | Held by | Can do |
|---|---|---|
| Visitor wallet (secp256k1 + ML-DSA-87) | the visitor's browser (localStorage, testnet only) | sign the visitor's own posts and deposits |
| Exchange stand-in (`EXCHANGE_MNEMONIC`) | the TravelSeal team, as a Vercel env var | open records sealed to Straits Ledger Exchange and sign accept or reject. In production the exchange runs this itself; in this demo we play the exchange, so we can read the fictional records sent to it |
| Demo sponsor (`FUNDER_MNEMONIC`) | the TravelSeal team, as a Vercel env var | give each new wallet 2 testnet QOR and 3 fUSD, once; it stops at a reserve floor |
| Auditor quarters (auditor-q3, auditor-q4) | the TravelSeal team, locally | open that quarter's records; `shred.ts` removes the key at the end of retention |
| `TravelRuleLedger` | nobody | no owner or admin; every write needs an ML-DSA-87 signature checked by `pqcVerify` |

Known gaps, as future work: the exchange checks that a record opens for it and matches the deposit, but not yet that the record is also sealed to the right quarter's auditor; the demo has one exchange and one fictional identity; the sponsor has no per-visitor rate limit beyond "new accounts only".

## Credits

Uses the QoreChain SDK, QoreSeal, QoreSign and qorechain-pqc (Apache-2.0) from [github.com/qorechain](https://github.com/qorechain). See [AI_USAGE.md](AI_USAGE.md) for how AI tools were used.

## License

MIT
