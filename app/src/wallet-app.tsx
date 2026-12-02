import { useCallback, useEffect, useState } from "react"
import { ArrowRightIcon, KeyRoundIcon, LockKeyholeIcon, RouteIcon, SearchIcon, SendIcon } from "lucide-react"
import { errorLine, fusd, toBaseUnits, useSession } from "@/lib/session"
import { EXAMPLES, EXCHANGE, amountOf, trackDeposit, type Tracked } from "@/lib/track"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { BrandMark } from "@/components/travelseal/brand"
import { Inspector } from "@/components/travelseal/inspector"
import { NetworkBadge } from "@/components/travelseal/network-badge"
import { QdayPanel } from "@/components/travelseal/qday-panel"
import { TransferTracker, type TrackStep } from "@/components/travelseal/tracker"
import { FUSD_DENOM, demoRecord, newTransferId } from "@travelseal/core"

function Section({ id, eyebrow, title, lead, children }: { id: string; eyebrow: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-8 border-t py-16">
      <header className="flex max-w-2xl flex-col gap-2">
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">{eyebrow}</p>
        <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
        {lead && <p className="text-base text-muted-foreground">{lead}</p>}
      </header>
      {children}
    </section>
  )
}

function useTracked(hash: string | undefined) {
  const { chain, flows, ledger, version } = useSession()
  const [state, setState] = useState<{ tracked?: Tracked; error?: string; loading: boolean }>({ loading: false })
  useEffect(() => {
    if (!hash) return
    let alive = true
    setState({ loading: true })
    trackDeposit(chain, flows, ledger, hash)
      .then((tracked) => alive && setState({ tracked, loading: false }))
      .catch((e) => alive && setState({ error: errorLine(e), loading: false }))
    return () => {
      alive = false
    }
  }, [chain, flows, ledger, hash, version])
  return state
}

function TrackedCard({ hash, title }: { hash?: string; title: string }) {
  const { tracked, error, loading } = useTracked(hash)
  if (error) return <Alert variant="destructive"><AlertTitle>Couldn't track that deposit</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
  if (loading || !tracked) return <Skeleton className="h-96 w-full rounded-xl" />
  return <TransferTracker title={title} {...tracked} />
}

const HOW = [
  { icon: KeyRoundIcon, title: "Seal your identity once", body: "Your name and ID are encrypted in your browser to each exchange's post-quantum key on QoreChain. Not even TravelSeal can read them." },
  { icon: SendIcon, title: "Send from your own wallet", body: "The sealed record rides with your deposit, bound to the exact amount and accounts, so the exchange has what the travel rule requires." },
  { icon: RouteIcon, title: "See where it stands", body: "Follow your deposit until the exchange accepts it, or see exactly why it's held, with every step on chain." },
]

function IdentityCard({ address }: { address?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>Your sealed identity</CardDescription>
        <CardTitle className="flex items-center gap-2">
          <LockKeyholeIcon className="size-4" />
          Meera Kulkarni
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <span className="text-muted-foreground">Details</span>
          <span>Passport, Mumbai, date of birth (fictional)</span>
          <span className="text-muted-foreground">Who can read it</span>
          <span>{EXCHANGE.name} and its Q4 2026 auditor. Nobody else.</span>
          <span className="text-muted-foreground">Until</span>
          <span>The auditor's key is destroyed at the end of retention</span>
          <span className="text-muted-foreground">Protection</span>
          <span>ML-KEM-1024 + X25519, safe against a future quantum computer</span>
          {address && (
            <>
              <span className="text-muted-foreground">Your wallet</span>
              <span className="truncate font-mono">{address}</span>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

const PENDING: TrackStep[] = [
  { title: "Seal your identity and attach it", detail: "Encrypting in your browser, then signing with your ML-DSA-87 key.", state: "active" },
  { title: "Send the deposit", detail: "A hybrid-signed fUSD transfer carrying the record's id.", state: "todo" },
  { title: "Exchange checks your record", detail: "It opens the record against the deposit that actually landed.", state: "todo" },
  { title: "Credited", detail: "The exchange signs its answer on chain.", state: "todo" },
]

function SendFlow() {
  const { mode, chain, run, busy, version } = useSession()
  const [amount, setAmount] = useState("1")
  const [mismatch, setMismatch] = useState(false)
  const [balance, setBalance] = useState<{ fusd: string; qor: string }>()
  const [live, setLive] = useState<{ amount: string; steps: TrackStep[]; outcome: "waiting" | "accepted" | "held" }>()
  const [error, setError] = useState<string>()
  const me = mode.kind === "live" ? mode.ids["vasp-mumbai"] : undefined

  const loadBalance = useCallback(async () => {
    if (!me) return
    const b = await chain.balances(me.account.cosmos).catch(() => undefined)
    if (b) setBalance({ fusd: fusd(b[FUSD_DENOM] ?? 0n), qor: fusd(b.uqor ?? 0n) })
  }, [chain, me])
  useEffect(() => {
    loadBalance()
  }, [loadBalance, version])

  if (mode.kind === "loading") return <Skeleton className="h-80 w-full rounded-xl" />
  if (mode.kind === "replay" || !me) {
    return (
      <div className="flex flex-col gap-4">
        <IdentityCard />
        <Alert>
          <AlertTitle>This public page holds no keys</AlertTitle>
          <AlertDescription>To send for real, run the app locally with the demo wallet (pnpm app). Below, you can track any real TravelSeal deposit on qorechain-diana.</AlertDescription>
        </Alert>
      </div>
    )
  }

  const units = toBaseUnits(amount)
  const sent = units && mismatch ? ((BigInt(units) * 8n) / 10n).toString() : units
  const ok = !!units && !!sent && sent !== "0"

  const step = (i: number, patch: Partial<TrackStep>) => setLive((l) => (l ? { ...l, steps: l.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : l))

  const send = async () => {
    setError(undefined)
    setLive({ amount: amountOf(units!, FUSD_DENOM), steps: PENDING, outcome: "waiting" })
    try {
      await run("send to exchange", async (flows) => {
        const receiver = mode.ids["vasp-singapore"]!, auditor = mode.ids["auditor-q4"]!
        const record = demoRecord({ transferId: newTransferId(), originatorAddress: me.account.cosmos, beneficiaryAddress: receiver.account.cosmos, amount: units! })
        const posted = await flows.postRecord({ sender: me, receiver, auditor, amount: units!, record })
        step(0, { title: "Identity sealed and attached", detail: `${posted.envelope.length}-byte record, readable only by ${EXCHANGE.name} and the Q4 auditor.`, state: "done", hash: posted.postTx })
        step(1, { state: "active" })
        const deposit = await flows.sendTransfer(me, receiver.account.cosmos, posted.transferId, sent!)
        step(1, { title: "Deposit sent", detail: `${amountOf(sent!, FUSD_DENOM)} landed${mismatch ? ", less than your record says" : ""}.`, state: "done", hash: deposit })
        step(2, { title: `${EXCHANGE.name} is checking your record`, detail: "Testnet stand-in for the exchange: it opens the record against the deposit that landed.", state: "active" })
        const { outcome, answerTx } = await flows.receiveAndAnswer(receiver, deposit)
        if (outcome.decision === "accepted") {
          step(2, { title: "Exchange opened your record", detail: "It matches the deposit exactly.", state: "done" })
          step(3, { title: "Accepted and credited", detail: "The exchange signed its acceptance on chain.", state: "done", ...(answerTx ? { hash: answerTx } : {}) })
          setLive((l) => l && { ...l, outcome: "accepted" })
        } else {
          step(2, { title: "Exchange tried to open your record", detail: "It didn't open: the deposit that landed isn't the one you sealed.", state: "done" })
          step(3, { title: "Held: the deposit doesn't match your record", detail: "The exchange can't credit it. Nothing about your identity was exposed.", state: "held", ...(answerTx ? { hash: answerTx } : {}) })
          setLive((l) => l && { ...l, outcome: "held" })
        }
      })
    } catch (e) {
      setError(errorLine(e))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <IdentityCard address={me.account.cosmos} />
      <Card>
        <CardHeader>
          <CardTitle>Send to an exchange</CardTitle>
          <CardDescription>
            Paying Wei Ling Tan's account at {EXCHANGE.name}. Balance: <span className="font-mono">{balance ? `${balance.fusd} fUSD · ${balance.qor} QOR` : "…"}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={!ok || undefined}>
              <FieldLabel htmlFor="amount">Amount (fUSD)</FieldLabel>
              <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!ok || undefined} className="font-mono" />
              {!ok && <FieldDescription>Enter a positive amount with up to 6 decimals.</FieldDescription>}
            </Field>
            <Field orientation="horizontal">
              <Switch id="mismatch" checked={mismatch} onCheckedChange={setMismatch} />
              <FieldLabel htmlFor="mismatch">Demo: make 20% less arrive than the record says</FieldLabel>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button onClick={send} disabled={!ok || !!busy}>
            {busy ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" />}
            Seal and send
          </Button>
        </CardFooter>
      </Card>
      {error && <Alert variant="destructive"><AlertTitle>The send didn't finish</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {live && <TransferTracker title="Your transfer" amount={live.amount} to={EXCHANGE.name} outcome={live.outcome} steps={live.steps} />}
    </div>
  )
}

function Lookup() {
  const [input, setInput] = useState("")
  const [hash, setHash] = useState<string>()
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          setHash(input.trim())
        }}
      >
        <Field className="flex-1">
          <FieldLabel htmlFor="deposit">Deposit transaction hash</FieldLabel>
          <Input id="deposit" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste your QoreChain deposit hash" className="font-mono" />
        </Field>
        <Button type="submit">
          <SearchIcon data-icon="inline-start" />
          Track
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        Try a real deposit:
        <Button variant="outline" size="sm" onClick={() => (setInput(EXAMPLES.accepted), setHash(EXAMPLES.accepted))}>Accepted</Button>
        <Button variant="outline" size="sm" onClick={() => (setInput(EXAMPLES.held), setHash(EXAMPLES.held))}>Held</Button>
      </div>
      {hash && <TrackedCard key={hash} hash={hash} title="Deposit status" />}
    </div>
  )
}

export function WalletApp() {
  const { mode } = useSession()
  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col px-4 md:px-8">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background/90 py-4 backdrop-blur">
        <a href="#top" className="flex items-center gap-2">
          <BrandMark className="size-7" />
          <span className="text-base font-semibold tracking-tight">TravelSeal</span>
        </a>
        <nav className="hidden items-center gap-1 md:flex">
          {[["#how", "How it works"], ["#send", "Send"], ["#track", "Track"], ["#why", "Why post-quantum"]].map(([href, label]) => (
            <Button key={href} variant="ghost" size="sm" render={<a href={href} />} nativeButton={false}>
              {label}
            </Button>
          ))}
        </nav>
        <div className="hidden items-center gap-2 sm:flex">
          {mode.kind === "live" && <Badge variant="success">Demo wallet</Badge>}
          <NetworkBadge />
        </div>
      </header>

      <main id="top" className="flex flex-col">
        <section className="grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col gap-6">
            <Badge variant="secondary">Post-quantum travel-rule wallet · QoreChain testnet</Badge>
            <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
              Send crypto to an exchange without your deposit getting <em className="font-serif font-normal">stuck.</em>
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              Exchanges must collect who sent every deposit. TravelSeal seals your identity once, attaches it to the deposit itself, and shows you where your transfer stands. Your data stays encrypted for the exchange only, even after quantum computers arrive.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" render={<a href="#send" />} nativeButton={false}>
                Send a transfer
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
              <Button size="lg" variant="outline" render={<a href="#track" />} nativeButton={false}>
                Track a deposit
              </Button>
            </div>
          </div>
          <TrackedCard hash={EXAMPLES.accepted} title="A real transfer on qorechain-diana" />
        </section>

        <Section id="how" eyebrow="How it works" title="Three steps, one wallet">
          <div className="grid gap-4 md:grid-cols-3">
            {HOW.map((h, i) => (
              <Card key={h.title}>
                <CardHeader>
                  <CardDescription className="font-mono">0{i + 1}</CardDescription>
                  <CardTitle className="flex items-center gap-2">
                    <h.icon className="size-4" />
                    {h.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">{h.body}</CardContent>
              </Card>
            ))}
          </div>
        </Section>

        <Section id="send" eyebrow="Your wallet" title="Seal once, send, and watch it land" lead="Everything is signed and encrypted in this browser. The panel on the right shows each step on QoreChain as it happens.">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <SendFlow />
            <div className="lg:sticky lg:top-24 lg:h-[calc(100svh-8rem)]">
              <Inspector />
            </div>
          </div>
        </Section>

        <Section id="track" eyebrow="Track" title="Where does my transfer stand?" lead="Paste a deposit hash. TravelSeal reads the deposit, the sealed record and the exchange's answer straight from the chain.">
          <Lookup />
        </Section>

        <Section id="why" eyebrow="Why post-quantum" title="Your identity stays sealed, even after Q-Day" lead="Exchanges keep these records for 5 to 7 years. Today they're usually protected with RSA, which a future quantum computer breaks. Someone who copies them now can read them then. Try it.">
          <QdayPanel />
        </Section>
      </main>

      <Separator />
      <footer className="flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground">
        <span>TravelSeal · Built for Build Before Q-Day on QoreChain. Fictional identities, testnet funds.</span>
        <Button variant="link" size="sm" render={<a href="https://github.com/yashj09/travelseal" target="_blank" rel="noreferrer" />} nativeButton={false}>
          GitHub
        </Button>
      </footer>
    </div>
  )
}
