import { useEffect, useState } from "react"
import { AtomIcon } from "lucide-react"
import {
  CHAIN_ID, decodeRecord, demoRecord, encodeRecord, evmToQor, findTransfers, generateRsaKeyPair, identityFromMnemonic, makeCard,
  newMnemonic, newTransferId, openClassic, openRecord, sealClassic, sealRecord, termsOf, type TravelRecord,
} from "@travelseal/core"
import { verifyRecipientCard, type SealKeyPair } from "@qorechain/qoreseal"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { errorLine, useSession } from "@/lib/session"
import { FlowError } from "./flow-error"
import { RecordCard } from "./record-card"
import { Dot, type StepState } from "./tracker"

interface Result {
  classicBytes: number
  sealedBytes: number
  eveClassic: TravelRecord
  eveTravelSeal: string
  ownerStillOpens: boolean
  onChain?: { transferId: string; eve: string }
}

/** Eve kept copies of both envelopes. A future quantum computer breaks RSA and X25519 for her, not ML-KEM. */
const eveKeys = (real: SealKeyPair): SealKeyPair => ({ ...real, mlkemSecretKey: crypto.getRandomValues(new Uint8Array(real.mlkemSecretKey.length)) })

/** The badge follows the result: if an attack ever opened an envelope, this must say so. */
function Sealed({ outcome }: { outcome: string }) {
  return outcome === "opened" ? <Badge variant="destructive">opened by Eve</Badge> : <Badge variant="success">still sealed: {outcome}</Badge>
}

export function QdayPanel() {
  const { mode, run, busy, chain } = useSession()
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<string>()
  // How many story steps have played. The run itself takes well under a second; the steps then reveal its real results
  // one at a time so a newcomer can follow them. Reduced motion shows them all at once.
  const [revealed, setRevealed] = useState(0)
  useEffect(() => {
    if (!result) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    setRevealed(reduce ? 99 : 0)
    if (reduce) return
    const t = setInterval(() => setRevealed((n) => (n >= 5 ? n : n + 1)), 900)
    return () => clearInterval(t)
  }, [result])

  const simulate = () => {
    setError(undefined)
    setResult(undefined)
    run("simulate Q-Day", async (flows) => {
      const log = (label: string, detail: string) => flows.log({ label, detail, lane: "local" })
      const [mumbai, singapore] = await Promise.all([identityFromMnemonic("vasp-mumbai", newMnemonic()), identityFromMnemonic("vasp-singapore", newMnemonic())])
      const record = demoRecord({ transferId: newTransferId(), originatorAddress: mumbai.account.cosmos, beneficiaryAddress: singapore.account.cosmos })
      const rsa = await generateRsaKeyPair()
      const classic = await sealClassic(encodeRecord(record), rsa.publicKey)
      const recipient = verifyRecipientCard({ card: makeCard(singapore), chainId: CHAIN_ID, address: singapore.account.cosmos, pqPublicKey: singapore.account.pqc.publicKey, mlkemPublicKey: singapore.seal.mlkemPublicKey })
      const sealed = sealRecord(record, [recipient])
      log("harvest", "Eve copies both envelopes in transit or from storage, today")
      const eveClassic = decodeRecord(await openClassic(classic, rsa.privateKey))
      log("Q-Day: RSA", "with the RSA private key Shor’s algorithm would yield, the RSA-OAEP copy opens")
      const t = openRecord(sealed, eveKeys(singapore.seal), termsOf(record))
      log("Q-Day: TravelSeal", `with the X25519 secret but no ML-KEM-1024 secret: ${t.ok ? "OPENED" : t.reason}`)
      const r: Result = { classicBytes: JSON.stringify(classic).length, sealedBytes: sealed.length, eveClassic, eveTravelSeal: t.ok ? "opened" : t.reason, ownerStillOpens: openRecord(sealed, singapore.seal, termsOf(record)).ok }

      if (mode.kind === "live") {
        const latest = (await flows.scanPosted({}, true))[0]
        const receiver = mode.ids["vasp-singapore"]
        if (latest && receiver) {
          const landed = (await findTransfers(chain, evmToQor(latest.beneficiary), latest.transferId, evmToQor(latest.originator)))[0]
          if (landed) {
            const o = openRecord(latest.envelope, eveKeys(receiver.seal), landed.terms)
            r.onChain = { transferId: latest.transferId, eve: o.ok ? "opened" : o.reason }
            log("Q-Day: on-chain envelope", `latest real envelope ${latest.transferId.slice(0, 8)}… with Singapore’s X25519 secret: ${o.ok ? "OPENED" : o.reason}`)
          }
        }
      }
      setResult(r)
    }).catch((e) => setError(errorLine(e)))
  }

  const story = steps(result)
  const shown = result ? revealed : -1

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>What happens to your identity on Q-Day</CardTitle>
          <CardDescription>Someone steals an encrypted copy today and waits for a quantum computer. Press play: this runs the real encryption in your browser, with fresh keys.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <Button size="lg" onClick={simulate} disabled={!!busy} className="self-start">
            {busy === "simulate Q-Day" ? <Spinner data-icon="inline-start" /> : <AtomIcon data-icon="inline-start" />}
            {result ? "Run it again" : "Simulate Q-Day"}
          </Button>
          <FlowError title="The simulation didn’t finish" error={error} />
          <ol className="flex flex-col">
            {story.map((step, i) => {
              const state: StepState = i < shown ? step.state : i === shown && result ? "active" : "todo"
              return (
                <li key={step.title} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <Dot state={state} />
                    {i < story.length - 1 && <span className={cn("my-1 w-px flex-1", i < shown ? "bg-primary/30" : "bg-border")} />}
                  </div>
                  <div className={cn("flex min-w-0 flex-1 flex-col gap-1 pb-6", state === "todo" && !result && "text-foreground", state === "todo" && result && "text-muted-foreground")}>
                    <span className="text-xs text-muted-foreground">{step.when}</span>
                    <span className="font-medium">{step.title}</span>
                    <span className="text-sm text-muted-foreground">{step.body}</span>
                    {i < shown && step.result && (
                      <span className={cn("animate-in text-sm font-medium fade-in slide-in-from-left-1 duration-500", step.state === "settled" ? "text-success" : "text-foreground")}>{step.result}</span>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
          {result?.onChain && shown >= story.length && (
            <Item variant="outline">
              <ItemContent>
                <ItemTitle className="flex flex-wrap items-center gap-2">Latest real envelope on qorechain-diana <Sealed outcome={result.onChain.eve} /></ItemTitle>
                <ItemDescription className="font-mono">transfer {result.onChain.transferId.slice(0, 12)}…, attacked with Singapore’s real X25519 secret</ItemDescription>
              </ItemContent>
            </Item>
          )}
        </CardContent>
      </Card>
      {result && shown >= story.length && (
        <div className="flex animate-in flex-col gap-4 fade-in slide-in-from-bottom-2 duration-500">
          <Alert variant="destructive">
            <AlertTitle>What Eve reads from the RSA copy</AlertTitle>
            <AlertDescription>Everything below came out of the old-style envelope. The TravelSeal copy of the same record gave her nothing.</AlertDescription>
          </Alert>
          <RecordCard record={result.eveClassic} opener="Eve, after a simulated Q-Day" />
        </div>
      )}
    </div>
  )
}

interface StoryStep {
  when: string
  title: string
  body: string
  state: StepState
  result?: string
}

/** The simulation as a story a newcomer can follow. Results come from the real run; before it, the steps explain. */
function steps(r: Result | undefined): StoryStep[] {
  return [
    {
      when: "Today",
      title: "Your record is sealed two ways",
      body: "The same identity record (name, passport, address) is encrypted the way travel-rule networks do it today, with RSA, and the TravelSeal way, with ML-KEM-1024 plus X25519.",
      state: "done",
      result: r && `RSA copy: ${r.classicBytes} bytes. TravelSeal copy: ${r.sealedBytes} bytes.`,
    },
    {
      when: "Today",
      title: "Eve steals both copies",
      body: "A breach or a tapped connection gives her both. She can’t read either yet, so she keeps them and waits. This is “harvest now, decrypt later”.",
      state: "done",
      result: r && "Two encrypted copies saved.",
    },
    {
      when: "Years later",
      title: "Q-Day: a quantum computer breaks the old keys",
      body: "It recovers the RSA private key and the X25519 secret. ML-KEM-1024 is designed to withstand it, so that key stays safe.",
      state: "done",
      result: r && "Eve now holds the RSA key and the X25519 secret.",
    },
    {
      when: "Years later",
      title: "Eve opens the RSA copy",
      body: "With the RSA key, the old-style envelope opens.",
      state: "held",
      result: r && `Opened. She can read the sender’s name, passport number and address.`,
    },
    {
      when: "Years later",
      title: "Eve tries the TravelSeal copy",
      body: "TravelSeal needs both secrets. Breaking X25519 alone opens nothing.",
      state: r && r.eveTravelSeal === "opened" ? "held" : "settled",
      result: r && (r.eveTravelSeal === "opened" ? "Opened: this must never happen." : `Still sealed (${r.eveTravelSeal}). The exchange ${r.ownerStillOpens ? "still opens it with its own key" : "could not open it either"}.`),
    },
  ]
}
