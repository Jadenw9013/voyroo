"use client";

import { useState } from "react";
import { useTrip } from "@/client/store";
import { newId } from "@/domain/ids";
import { questionLabels } from "@/domain/pitch";
import type { OwnerAction, OwnerView, ProposalReply, RosterEntry } from "@/domain/proposal";
import { optionalActivities } from "@/domain/proposalOptions";
import { formatDay } from "@/domain/time";
import { Icon } from "@/ui/Icon";
import { btn, field, label } from "@/ui/kit";
import { CopyAction } from "./CopyAction";
import { activityCounts, contextDescription, filters, invitationText, matchesFilter, responseCounts, safeTask, taskSuggestion, type ResponseFilter } from "./responses";

type Command<T> = T extends unknown ? Omit<T, "key" | "version"> : never;
export type OwnerCommand = Command<OwnerAction>;
type Props = { view: OwnerView; busy: boolean; act(command: OwnerCommand): Promise<boolean> };
const status = { in: "In", maybe: "Maybe", out: "Can’t make it" };
const summary = "flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden";
const disclosure = <Icon name="chevronDown" className="size-4 shrink-0 group-open:rotate-180" />;
const actions = "flex flex-wrap items-start gap-2";
const url = (path: string) => typeof window === "undefined" ? path : window.location.origin + path;
const personLabel = (p: RosterEntry, all: RosterEntry[]) => all.some(r => r.name === p.name && r.id !== p.id) ? `${p.name} · Invite ${all.indexOf(p) + 1}` : p.name;

function RosterRow({ person, view, busy, act }: Props & { person: RosterEntry }) {
  const [check, setCheck] = useState<"reissue" | "removeInvite" | null>(null);
  const [notice, setNotice] = useState("");
  const reply = view.replies.find(r => r.rosterId === person.id);
  const path = person.path;
  const active = view.status === "open";
  const disabled = !view.writesEnabled || busy;
  return <li className="space-y-2 py-3">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <strong>{personLabel(person, view.roster)}</strong>
      <span className="text-sm font-semibold text-muted">{reply?.withdrawn ? "Withdrawn" : reply?.needsReview ? "Reconfirm" : reply ? status[reply.answer.status] : "Waiting"}</span>
    </div>
    <div className={actions}>
      {path && active && <>
        <CopyAction key={path} label="Copy invite" text={url(path)} />
        {(!reply || reply.needsReview) && <CopyAction key={"remind-" + path} label="Copy reminder" text={invitationText(view.proposal!.title, url(path), !!reply)} />}
      </>}
      {path && <button type="button" disabled={disabled} className={btn.quiet} onClick={() => setCheck("reissue")}>Reissue link</button>}
      <button type="button" disabled={disabled} className={btn.danger} onClick={() => setCheck("removeInvite")}>Remove</button>
    </div>
    {check && <div className="space-y-2 border-l-2 border-line-strong pl-3">
      <p>{check === "reissue" ? "This will disable the old link and create a fresh, blank invitation. Verify the recipient before sending it." : "Remove this invitation and disable its link?"} {reply && "The existing reply will be unmatched and any confirmation will need review."}</p>
      <div className={actions}>
        <button type="button" className={btn.primary} disabled={disabled} onClick={async () => {
          if (await act({ action: check, rosterId: person.id })) {
            setCheck(null);
            setNotice("New link ready. Use Copy invite to send it privately.");
          }
        }}>{check === "reissue" ? "Create fresh link" : "Remove invitation"}</button>
        <button type="button" className={btn.quiet} onClick={() => setCheck(null)}>Cancel</button>
      </div>
    </div>}
    {!check && notice && <p role="status" className="text-accent">{notice}</p>}
  </li>;
}

function Roster(props: Props) {
  const { view, act, busy } = props;
  const [name, setName] = useState("");
  return <details className="border-y border-line">
    <summary className={summary + " group font-semibold"}><span className="flex items-center gap-2"><Icon name="users" className="size-5 text-accent" />Individual invites ({view.roster.length})</span>{disclosure}</summary>
    <div className="space-y-3 pb-3 pt-1">
      <p className="text-muted">Add each person whose reply you want to track. Send their link privately. Voyroo won’t contact anyone or give them editing access.</p>
      {view.path && <form className="flex items-end gap-2" onSubmit={async e => {
        e.preventDefault();
        if (name.trim() && await act({ action: "invite", name: name.trim() })) setName("");
      }}>
        <label className={label + " min-w-0 grow"}>Guest name<input className={field} value={name} maxLength={60} required autoComplete="off" onChange={e => setName(e.target.value)} /></label>
        <button className={btn.secondary} disabled={busy || !view.writesEnabled || !name.trim()}>Add person</button>
      </form>}
      {!!view.roster.length && <ul className="divide-y divide-line">{view.roster.map(p => <RosterRow {...props} key={p.id} person={p} />)}</ul>}
    </div>
  </details>;
}

function SharedTask({ reply }: { reply: ProposalReply }) {
  const { apply } = useTrip();
  const [step, setStep] = useState<"idle" | "edit" | "review" | "saved">("idle");
  const [text, setText] = useState(() => taskSuggestion(reply));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (step === "idle") return <button type="button" className={btn.secondary} onClick={() => setStep("edit")}>Create a task</button>;
  if (step === "saved") return <p role="status" className="py-2 font-semibold">{message}</p>;
  const valid = safeTask(text, reply);
  return <div className="w-full space-y-3">
    {step === "edit" ? <>
      <label className={label}>Task for the whole group
        <textarea className={field} value={text} maxLength={300} onChange={e => setText(e.target.value)} />
      </label>
      <p className={valid ? "text-muted" : "font-semibold text-danger"}>Leave out names, private answers and contact details. Only the task text will be shared.</p>
    </> : <>
      <p className="font-bold">Everyone who can edit this trip will see this task.</p>
      <p className="border-l-2 border-accent pl-3">{text.trim()}</p>
    </>}
    <div className={actions}>
      {step === "edit" ? <button type="button" className={btn.secondary} disabled={!valid} onClick={() => setStep("review")}>Review task</button> :
        <button type="button" className={btn.primary} disabled={busy || !valid} onClick={async () => {
          setBusy(true);
          try {
            const result = await apply([{ op: "todo.add", todo: { id: newId("t"), text: text.trim(), done: false } }]);
            if (result.ok) {
              setMessage(result.queued ? "Task queued for sync." : "Added to the group’s to-do list.");
              setStep("saved");
            } else setMessage(result.error);
          } finally { setBusy(false); }
        }}>Add to group tasks</button>}
      {step === "review" && <button type="button" disabled={busy} className={btn.quiet} onClick={() => setStep("edit")}>Edit</button>}
      <button type="button" disabled={busy} className={btn.quiet} onClick={() => { setStep("idle"); setMessage(""); }}>Cancel</button>
    </div>
    {message && <p role="alert" className="text-danger">{message}</p>}
  </div>;
}

function ActivitySummary({ options, replies }: { options: ReturnType<typeof optionalActivities>; replies: ProposalReply[] }) {
  const counts = activityCounts(replies);
  const answered = options.filter(option => counts.has(option.id));
  if (!answered.length) return null;
  return <details className="border-b border-line">
    <summary className={summary + " group font-semibold"}>Optional activity interest{disclosure}</summary>
    <p className="text-sm text-muted">Includes current replies from guests who can or might join. People can skip a choice. No bookings or prices change.</p>
    <dl className="divide-y divide-line">
      {answered.map(({ id, title, date, supplement }) => {
        const tally = counts.get(id)!;
        return <div key={id} className="space-y-1 py-3">
          <dt className="font-bold">{title}{date && <span className="ml-2 text-sm font-medium text-muted">{formatDay(date)}</span>}</dt>
          <dd className="flex flex-wrap gap-x-4 tabular-nums"><strong>{tally.Yes} yes</strong><span>{tally.Maybe} maybe</span><span>{tally.No} no</span></dd>
          {supplement && <dd className="text-sm text-muted">{supplement}</dd>}
        </div>;
      })}
    </dl>
  </details>;
}

function ReplyRow({ reply: r, view, busy, act, optionLabels }: Props & { reply: ProposalReply; optionLabels: Map<string, string> }) {
  const [deleting, setDeleting] = useState(false);
  const a = r.answer;
  const person = view.roster.find(p => p.id === r.rosterId);
  const path = person?.path || view.path;
  const disabled = busy || !view.writesEnabled;
  const context = contextDescription(view.proposal!, r);
  const others = view.roster.filter(p => !view.replies.some(other => other.id !== r.id && other.rosterId === p.id));
  const flag = r.confirmationReview ? "Check attendance" : r.needsReview ? "Reconfirm" : a.note && !r.resolved ? "Open question" : r.confirmed ? "Confirmed" : "";
  const duplicate = view.replies.filter(other => other.answer.name === a.name).length > 1;
  return <li><details>
    <summary className={summary + " group"}>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{a.name}{duplicate && <span className="ml-2 text-sm font-normal text-muted">Reply {view.replies.indexOf(r) + 1}</span>}</span>
        {flag && <span className="block text-sm font-semibold text-todo">{flag}</span>}
      </span>
      <span className="font-semibold">{r.withdrawn ? "Withdrawn" : status[a.status]}</span>{disclosure}
    </summary>
    <div className="space-y-4 pb-5 pt-2">
      <p className="text-sm text-muted">Revision {r.revision} · {new Date(r.updatedAt).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
      {r.needsReview && <p className="font-medium text-todo">Plans changed after this reply. Ask for a fresh answer before confirming.</p>}
      {r.confirmationReview && <p className="font-medium text-todo">Previously confirmed. This traveler is no longer included in the confirmed count.</p>}
      {!r.withdrawn && <dl className="space-y-2">
        {(["pto", "budget", "sharing", "training", "shoot"] as const).map(k => a[k] && <div key={k} className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{questionLabels[k]}</dt><dd className="font-semibold">{a[k]}</dd>
        </div>)}
        {Object.entries(a.activities ?? {}).map(([id, answer]) => <div key={id} className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{optionLabels.get(id) ?? (view.retiredActivities?.[id] || "Activity") + " · No longer optional"}</dt>
          <dd className="font-semibold">{answer}</dd>
        </div>)}
      </dl>}
      {a.note && <div className="space-y-3 border-l-2 border-accent pl-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="lock" className="size-4" />{r.resolved ? "Resolved question" : "Private question"}</p>
        {context && <p className="text-sm font-semibold text-muted">{context}</p>}
        <blockquote className="whitespace-pre-wrap text-lg leading-snug">{a.note}</blockquote>
        <div className={actions}>
          <button type="button" className={btn.secondary} disabled={disabled} onClick={() => void act({ action: "resolve", replyId: r.id, resolved: !r.resolved })}>{r.resolved ? "Reopen question" : "Mark resolved"}</button>
          <SharedTask key={r.version} reply={r} />
        </div>
      </div>}
      {!r.withdrawn && !!view.roster.length && <label className={label}>Match to invitation
        <select className={field} value={person?.id ?? ""} disabled={disabled} onChange={e => void act({ action: "match", replyId: r.id, rosterId: e.target.value || null })}>
          <option value="">Unmatched group reply</option>
          {others.map(p => <option key={p.id} value={p.id}>{personLabel(p, view.roster)}</option>)}
        </select>
      </label>}
      <div className={actions}>
        {!r.withdrawn && a.status === "in" && !r.needsReview && <button type="button" className={r.confirmed ? btn.secondary : btn.primary} disabled={disabled} onClick={() => void act({ action: "confirm", replyId: r.id, confirmed: !r.confirmed })}>
          {r.confirmed ? "Remove confirmation" : "Confirm traveler"}
        </button>}
        {r.confirmationReview && <button type="button" className={btn.secondary} disabled={disabled} onClick={() => void act({ action: "confirm", replyId: r.id, confirmed: false })}>Mark reviewed</button>}
        {path && !r.withdrawn && view.status === "open" && <CopyAction label="Copy reminder" text={invitationText(view.proposal!.title, url(path), r.needsReview)} />}
        <button type="button" disabled={busy} onClick={() => setDeleting(true)} className={btn.danger}>Delete reply</button>
      </div>
      {deleting && <div className="space-y-2">
        <p>Permanently delete the answer, private note and attendance decision? Any matching invite will receive a new link.</p>
        <div className={actions}>
          <button type="button" className={btn.danger} disabled={busy} onClick={() => void act({ action: "delete", replyId: r.id })}>Delete permanently</button>
          <button type="button" className={btn.quiet} onClick={() => setDeleting(false)}>Cancel</button>
        </div>
      </div>}
    </div>
  </details></li>;
}

export function ResponseCenter(props: Props) {
  const { view } = props;
  const [filter, setFilter] = useState<ResponseFilter>("all");
  if (!view.proposal) return <p className="text-muted">Publish your proposal to start collecting replies and track individual invitations.</p>;
  const counts = responseCounts(view);
  const options = optionalActivities(view.proposal);
  const optionLabels = new Map(options.map(o => [o.id, o.title + (o.date ? " · " + formatDay(o.date) : "")]));
  const visible = view.replies.filter(r => matchesFilter(r, filter));
  const sections = [
    { name: "Matched replies", rows: visible.filter(r => r.rosterId) },
    { name: "Group link replies", rows: visible.filter(r => !r.rosterId) },
  ];
  return <section aria-label="Response center" className="space-y-5 text-base text-ink [overflow-wrap:anywhere] print:hidden">
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="display-heading text-3xl">Responses</h3>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-accent"><Icon name="lock" className="size-4" />Organizer only</span>
      </div>
      <dl className="my-3 grid grid-cols-4 divide-x divide-line border-y border-line py-3 text-center">
        {([["Replied", counts.replied], ["In", counts.in], ["Maybe", counts.maybe], ["Out", counts.out]] as const).map(([text, n]) =>
          <div key={text} className="flex min-w-0 flex-col-reverse gap-1"><dt className="text-sm font-semibold text-muted">{text}</dt><dd className="display-heading text-3xl tabular-nums">{n}</dd></div>)}
      </dl>
      <p className="text-muted">{counts.waiting !== null && <>{counts.invited} invited · {counts.waiting} waiting · </>}{counts.reconfirm} need reconfirmation</p>
    </div>
    <div className="space-y-1 border-l-2 border-accent pl-3">
      <p className="font-bold">{counts.confirmed} confirmed traveler{counts.confirmed === 1 ? "" : "s"}</p>
      <p className="text-muted">Confirm each traveler yourself. This leaves bookings, estimates and editing access unchanged.</p>
    </div>
    <Roster {...props} />
    <ActivitySummary options={options} replies={view.replies} />
    {!view.replies.length ? <p className="text-muted">No responses yet. Replies will appear here as friends answer.</p> :
      <label className={label}>Filter responses
        <select className={field} value={filter} onChange={e => setFilter(e.target.value as ResponseFilter)}>
          {Object.entries(filters).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>}
    {!!view.replies.length && !visible.length && <p role="status" className="text-muted">No replies match this filter.</p>}
    {sections.map(section => section.rows.length > 0 && <section key={section.name}>
      <h4 className="text-lg font-bold">{section.name} ({section.rows.length})</h4>
      {section.name === "Group link replies" && <p className="mb-2 text-muted">These names are self-reported. Verify a guest’s identity before matching an invitation.</p>}
      <ul className="divide-y divide-line border-y border-line">{section.rows.map(reply => <ReplyRow key={reply.id} {...props} reply={reply} optionLabels={optionLabels} />)}</ul>
    </section>)}
    <p className="text-sm text-muted">Private replies and invitations are deleted 90 days after closing, expiry or revocation unless you reopen the proposal.</p>
  </section>;
}
