import { useCallback, useEffect, useState } from "react"
import { ArrowRightIcon, KeyRoundIcon, LockKeyholeIcon, RouteIcon, SearchIcon, SendIcon } from "lucide-react"
import { errorLine, fusd, toBaseUnits, useSession } from "@/lib/session"
import { EXAMPLES, EXCHANGE, HERO_EXAMPLE, SETTLED_EXAMPLES, amountOf, trackDeposit, type Tracked } from "@/lib/track"
import { AUDITOR_PARTY, EXCHANGE_PARTY, askExchange, useVisitor } from "@/lib/visitor"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-8 py-20">
      <header className="flex max-w-2xl flex-col gap-3">
        <h2 className="text-3xl font-semibold md:text-4xl">{title}</h2>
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

function TrackedCard({ hash, title, snapshot }: { hash?: string; title: string; snapshot?: Tracked }) {
  snapshot ??= hash ? SETTLED_EXAMPLES[hash] : undefined
  const live = useTracked(snapshot ? undefined : hash)
  const { tracked, error, loading } = snapshot ? { tracked: snapshot, error: undefined, loading: false } : live
  if (error) return <Alert variant="destructive"><AlertTitle>Couldn’t track that deposit</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
  if (loading || !tracked) return <Skeleton className="h-96 w-full rounded-xl" />
  // Mounts once the chain has answered, so the reveal plays on the real data, not the placeholder.
  return (
    <div className="track-reveal">
      <TransferTracker title={title} {...tracked} />
    </div>
  )
}

const PROBLEM = [
  { title: "You declare yourself again and again", body: "Each exchange, and often each new wallet address, asks who you are before it will credit you." },
  { title: "Your deposit waits", body: "Until the exchange has your details, the funds sit pending, and support tickets pile up." },
  { title: "Your identity outlives the encryption", body: "Exchanges keep these records for years, usually under RSA. A copy stolen today opens once quantum computers break RSA." },
]

const HOW = [
  { icon: KeyRoundIcon, title: "Seal your identity once", body: "Encrypted in your browser to the exchange’s post-quantum key. Only the exchange and its auditor can open it." },
  { icon: SendIcon, title: "Send from your own wallet", body: "The sealed record travels with the deposit, bound to its exact amount." },
  { icon: RouteIcon, title: "See where it stands", body: "Accepted and credited, or held with the reason, every step on chain." },
]

function IdentityCard({ address }: { address?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>Your sealed identity (a fictional demo person)</CardDescription>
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
          <span>The auditor’s key is destroyed at the end of retention</span>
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
  { title: "Send the deposit", detail: "A hybrid-signed fUSD transfer carrying the record’s id.", state: "todo" },
  { title: "Exchange checks your record", detail: "It opens the record against the deposit that actually landed.", state: "todo" },
  { title: "Credited", detail: "The exchange signs its answer on chain.", state: "todo" },
]

function SendFlow() {
  const { mode, chain, run, busy, version } = useSession()
  const { visitor, create } = useVisitor()
  const [amount, setAmount] = useState("1")
  const [mismatch, setMismatch] = useState(false)
  const [to, setTo] = useState(EXCHANGE.address)
  const [balance, setBalance] = useState<{ fusd: string; qor: string }>()
  const [live, setLive] = useState<{ amount: string; steps: TrackStep[]; outcome: "waiting" | "accepted" | "held" }>()
  const [error, setError] = useState<string>()
  const me = mode.kind === "live" ? mode.ids["vasp-mumbai"] : visitor.kind === "ready" ? visitor.id : undefined

  const loadBalance = useCallback(async () => {
    if (!me) return
    const b = await chain.balances(me.account.cosmos).catch(() => undefined)
    if (b) setBalance({ fusd: fusd(b[FUSD_DENOM] ?? 0n), qor: fusd(b.uqor ?? 0n) })
  }, [chain, me])
  useEffect(() => {
    loadBalance()
  }, [loadBalance, version])

  if (mode.kind === "loading") return <Skeleton className="h-80 w-full rounded-xl" />
  if (!me) {
    return (
      <div className="flex flex-col gap-4">
        <IdentityCard />
        <Card>
          <CardHeader>
            <CardTitle>Create your wallet</CardTitle>
            <CardDescription>A fresh wallet made in this browser; its keys stay here. We fund it once with testnet QOR and fUSD so you can send right away. About 15 seconds.</CardDescription>
          </CardHeader>
          <CardFooter className="flex-col items-stretch gap-3">
            <Button size="lg" onClick={create} disabled={visitor.kind === "creating"}>
              {visitor.kind === "creating" ? <Spinner data-icon="inline-start" /> : <KeyRoundIcon data-icon="inline-start" />}
              {visitor.kind === "creating" ? visitor.step : "Create my wallet"}
            </Button>
          </CardFooter>
        </Card>
        {visitor.kind === "error" && (
          <Alert variant="destructive">
            <AlertTitle>Your wallet isn’t ready yet</AlertTitle>
            <AlertDescription>{visitor.error} Try again: it picks up where it stopped.</AlertDescription>
          </Alert>
        )}
      </div>
    )
  }

  const units = toBaseUnits(amount)
  const sent = units && mismatch ? ((BigInt(units) * 8n) / 10n).toString() : units
  const toExchange = to.trim() === EXCHANGE.address
  const ok = !!units && !!sent && sent !== "0" && toExchange

  const step = (i: number, patch: Partial<TrackStep>) => setLive((l) => (l ? { ...l, steps: l.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : l))

  const send = async () => {
    setError(undefined)
    setLive({ amount: amountOf(units!, FUSD_DENOM), steps: PENDING, outcome: "waiting" })
    try {
      await run("send to exchange", async (flows) => {
        const local = mode.kind === "live" ? mode.ids : undefined
        const receiver = local?.["vasp-singapore"] ?? EXCHANGE_PARTY, auditor = local?.["auditor-q4"] ?? AUDITOR_PARTY
        const record = demoRecord({ transferId: newTransferId(), originatorAddress: me.account.cosmos, beneficiaryAddress: receiver.account.cosmos, amount: units! })
        const posted = await flows.postRecord({ sender: me, receiver, auditor, amount: units!, record })
        step(0, { title: "Identity sealed and attached", detail: `${posted.envelope.length}-byte record, readable only by ${EXCHANGE.name} and the Q4 auditor.`, state: "done", hash: posted.postTx })
        step(1, { state: "active" })
        const deposit = await flows.sendTransfer(me, receiver.account.cosmos, posted.transferId, sent!)
        step(1, { title: "Deposit sent", detail: `${amountOf(sent!, FUSD_DENOM)} landed${mismatch ? ", less than your record says" : ""}.`, state: "done", hash: deposit })
        step(2, { title: `${EXCHANGE.name} is checking your record`, detail: "Testnet stand-in for the exchange: it opens the record against the deposit that landed.", state: "active" })
        let decision: string, answerTx: string | undefined
        if (local) ({ outcome: { decision }, answerTx } = await flows.receiveAndAnswer(receiver, deposit))
        else {
          const answer = await askExchange(deposit)
          for (const s of answer.steps) flows.log({ ...s, label: `exchange: ${s.label}` })
          ;({ decision, answerTx } = answer)
        }
        if (decision !== "accepted" && decision !== "rejected") throw new Error(`The exchange didn’t answer (${decision}).`)
        if (decision === "accepted") {
          step(2, { title: "Exchange opened your record", detail: "It matches the deposit exactly.", state: "done" })
          step(3, { title: "Accepted and credited", detail: "The exchange signed its acceptance on chain.", state: "done", ...(answerTx ? { hash: answerTx } : {}) })
          setLive((l) => l && { ...l, outcome: "accepted" })
        } else {
          step(2, { title: "Exchange tried to open your record", detail: "It didn’t open: the deposit that landed isn’t the one you sealed.", state: "done" })
          step(3, { title: "Held: the deposit doesn’t match your record", detail: "The exchange can’t credit it. Nothing about your identity was exposed.", state: "held", ...(answerTx ? { hash: answerTx } : {}) })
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
            Paying Wei Ling Tan’s account. Balance <span className="font-mono">{balance ? `${balance.fusd} fUSD, ${balance.qor} QOR` : "…"}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={!toExchange || undefined}>
              <FieldLabel htmlFor="to">To</FieldLabel>
              <Input id="to" value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={!toExchange || undefined} className="font-mono" spellCheck={false} autoComplete="off" />
              <FieldDescription>
                {toExchange ? `${EXCHANGE.name}. When you send, TravelSeal checks its published keys against the chain before sealing.` : `This demo can only seal to ${EXCHANGE.name}, the one exchange set up with TravelSeal keys.`}
              </FieldDescription>
            </Field>
            <Field data-invalid={!units || undefined}>
              <FieldLabel htmlFor="amount">Amount (fUSD)</FieldLabel>
              <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!units || undefined} className="font-mono" />
              {!units && <FieldDescription>Enter a positive amount with up to 6 decimals.</FieldDescription>}
            </Field>
            <Field orientation="horizontal">
              <Switch id="mismatch" checked={mismatch} onCheckedChange={setMismatch} />
              <FieldLabel htmlFor="mismatch">Demo: make 20% less arrive than the record says</FieldLabel>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button size="lg" onClick={send} disabled={!ok || !!busy}>
            {busy ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" />}
            Seal and send
          </Button>
        </CardFooter>
      </Card>
      {error && <Alert variant="destructive"><AlertTitle>The send didn’t finish</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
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
        <Button type="submit" size="lg">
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
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background py-4">
        <a href="#top" className="flex items-center gap-2">
          <BrandMark className="size-7" />
          <span className="text-lg font-semibold">TravelSeal</span>
        </a>
        <nav className="hidden items-center gap-1 md:flex">
          {[["#problem", "The problem"], ["#how", "How it works"], ["#track", "Track a deposit"], ["#why", "Why post-quantum"]].map(([href, label]) => (
            <Button key={href} variant="ghost" size="sm" render={<a href={href} />} nativeButton={false}>
              {label}
            </Button>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground lg:inline">
            {mode.kind === "live" ? "Demo wallet on " : "Testnet "}
            <NetworkBadge />
          </span>
          <Button render={<a href="#send" />} nativeButton={false}>
            Send a transfer
          </Button>
        </div>
      </header>

      <main id="top" className="flex flex-col">
        <section className="desk -mx-4 grid items-center gap-12 rounded-b-2xl px-4 py-14 md:-mx-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="flex flex-col gap-6">
            <h1 className="text-5xl font-semibold md:text-6xl">Exchange deposits that never get stuck.</h1>
            <p className="max-w-md text-lg text-muted-foreground">Seal your identity once and every deposit carries it, post-quantum.</p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" render={<a href="#send" />} nativeButton={false}>
                Try it with a test wallet
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
              <Button size="lg" variant="outline" render={<a href="#track" />} nativeButton={false}>
                Track a deposit
              </Button>
            </div>
          </div>
          <div className="relative flex flex-col gap-4 lg:block lg:min-h-[640px]">
            <div className="envelope hero-envelope w-full max-w-[360px] lg:absolute lg:top-0 lg:left-0 lg:-rotate-3" aria-hidden>
              <div className="envelope-window">
                <div className="font-medium">Straits Ledger Exchange</div>
                <div className="font-mono text-xs text-muted-foreground">Sealed with ML-KEM-1024</div>
              </div>
            </div>
            <div className="w-full lg:absolute lg:top-44 lg:right-0 lg:w-[400px] lg:rotate-1">
              <TrackedCard snapshot={HERO_EXAMPLE} title="A real transfer on qorechain-diana" />
            </div>
          </div>
        </section>

        <Section id="problem" title="Why deposits get stuck today" lead="Under the travel rule, an exchange must know who sent every deposit, and keep that record for years.">
          <ol className="grid gap-8 md:grid-cols-3">
            {PROBLEM.map((p) => (
              <li key={p.title} className="flex flex-col gap-2 border-t pt-5">
                <h3 className="text-xl font-semibold">{p.title}</h3>
                <p className="text-sm text-muted-foreground">{p.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="how" title="How TravelSeal fixes it">
          <ol className="grid gap-10 md:grid-cols-3 md:gap-8">
            {HOW.map((h, i) => (
              <li key={h.title} className="relative flex flex-col gap-3">
                <div className="flex items-center gap-4">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full border bg-card shadow-sm">
                    <h.icon className="size-5" />
                  </span>
                  {i < HOW.length - 1 && <span className="hidden h-px flex-1 bg-border md:block" aria-hidden />}
                </div>
                <h3 className="text-xl font-semibold">{h.title}</h3>
                <p className="max-w-xs text-sm text-muted-foreground">{h.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="send" title="Your wallet" lead="Everything is signed and encrypted in this browser. Each step appears on the right as it lands on QoreChain.">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <SendFlow />
            <div className="flex flex-col lg:sticky lg:top-24 lg:max-h-[calc(100svh-8rem)] lg:self-start">
              <Inspector />
            </div>
          </div>
        </Section>

        <Section id="track" title="Where does my transfer stand?" lead="Paste a deposit hash. We read the deposit, its sealed record and the exchange’s answer from the chain.">
          <Lookup />
        </Section>

        <Section id="why" title="Sealed, even after Q-Day" lead="Exchanges keep these records for years, usually under RSA. A copy taken today opens once quantum computers break RSA. Yours doesn’t.">
          <QdayPanel />
        </Section>
      </main>

      <Separator />
      <footer className="flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground">
        <span>TravelSeal, built for Build Before Q-Day on QoreChain. Fictional identities and testnet funds.</span>
        <Button variant="link" size="sm" render={<a href="https://github.com/yashj09/travelseal" target="_blank" rel="noreferrer" />} nativeButton={false}>
          GitHub
        </Button>
      </footer>
    </div>
  )
}
