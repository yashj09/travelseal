import { CheckIcon, ClockIcon, ExternalLinkIcon, TriangleAlertIcon } from "lucide-react"
import { EXPLORER } from "@travelseal/core"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { shortHash } from "@/lib/session"
import { cn } from "@/lib/utils"

export type StepState = "done" | "settled" | "active" | "todo" | "held"

export interface TrackStep {
  title: string
  detail: string
  state: StepState
  hash?: string
}

export type Outcome = "accepted" | "held" | "waiting" | "noRecord"

const OUTCOME: Record<Outcome, { label: string; variant: "success" | "warning" | "outline" | "secondary" }> = {
  accepted: { label: "Accepted and credited", variant: "success" },
  held: { label: "Held by the exchange", variant: "warning" },
  waiting: { label: "In progress", variant: "outline" },
  noRecord: { label: "No sealed record", variant: "secondary" },
}

export function Dot({ state }: { state: StepState }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full border",
        state === "done" && "border-transparent bg-primary text-primary-foreground",
        state === "settled" && "border-transparent bg-success text-success-foreground",
        state === "held" && "border-transparent bg-warning text-warning-foreground",
        state === "active" && "border-foreground/20 bg-background",
        state === "todo" && "border-dashed bg-background text-muted-foreground",
      )}
    >
      {(state === "done" || state === "settled") && <CheckIcon className="size-4" />}
      {state === "held" && <TriangleAlertIcon className="size-4" />}
      {state === "active" && <Spinner className="size-4" />}
      {state === "todo" && <ClockIcon className="size-3.5" />}
    </span>
  )
}

/** Where a transfer stands, in plain language. Used by the hero, the live send and the lookup, so they always match. */
export function TransferTracker(props: { title: string; amount?: string; to?: string; outcome: Outcome; steps: TrackStep[]; footnote?: string }) {
  const o = OUTCOME[props.outcome]
  return (
    <Card className="w-full">
      <CardHeader>
        <CardDescription>{props.title}</CardDescription>
        <CardTitle className="flex flex-col gap-1">
          <span className="font-mono text-3xl tracking-tight tabular-nums">{props.amount ?? "…"}</span>
          {props.to && <span className="text-sm font-normal text-muted-foreground">to {props.to}</span>}
        </CardTitle>
        <CardAction>
          {props.outcome === "accepted" ? <span className="stamp">Accepted</span> : <Badge variant={o.variant}>{o.label}</Badge>}
        </CardAction>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col">
          {props.steps.map((step, i) => ({ ...step, state: props.outcome === "accepted" && i === props.steps.length - 1 && step.state === "done" ? ("settled" as const) : step.state })).map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <div className="flex flex-col items-center">
                <Dot state={s.state} />
                {i < props.steps.length - 1 && <span className={cn("my-1 w-px flex-1", s.state === "done" || s.state === "settled" ? "bg-primary/30" : "bg-border")} />}
              </div>
              <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5 pb-5", s.state === "todo" && "text-muted-foreground")}>
                <span className="text-sm font-medium">{s.title}</span>
                <span className="text-sm text-muted-foreground">{s.detail}</span>
                {s.hash && (
                  <a className="inline-flex w-fit items-center gap-1 font-mono text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={`${EXPLORER}/tx/${s.hash}`} target="_blank" rel="noreferrer">
                    {shortHash(s.hash)}
                    <ExternalLinkIcon className="size-3" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
        {props.footnote && <p className="text-xs text-muted-foreground">{props.footnote}</p>}
      </CardContent>
    </Card>
  )
}
