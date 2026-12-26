import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { ProposalSchema, type Proposal, type ProposalSettings } from "@/domain/pitch";
import type { GuestAction, OwnerAction, OwnerView, ProposalReply, ProposalStatus } from "@/domain/proposal";
import { instantOf } from "@/domain/time";
import { getStore } from "./db";

/** This shape lives only in the separate private proposal key. Neither a
 * member nor a respondent may receive this object, even as serialized props. */
export interface PrivateReply extends ProposalReply { actor: string }
export interface ProposalRecord {
  schema: 1;
  owner: string;
  version: number;
  lastOwnerVersion: number;
  revision: number;
  proposal: Proposal;
  settings: ProposalSettings;
  address: string;
  group: string | null;
  closedAt?: number;
  roster: { id: string; name: string; token: string }[];
  replies: PrivateReply[];
  retiredActivities?: Record<string, string>;
  receipts: { request: string; payload: string }[];
}
export const capability = () => randomBytes(32).toString("hex");
export const recordId = () => randomBytes(16).toString("hex");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const writesEnabled = () => process.env.VOYROO_PROPOSAL_WRITES !== "0";
export const retention = 90 * 86_400_000;
export function deadlineOf(p: Proposal) {
  if (!p.deadline) return undefined;
  // Invalid legacy deadlines must fail closed.
  return instantOf(p.deadline, p.deadline.tz ?? "UTC") ?? 0;
}

export function statusOf(row: ProposalRecord): Exclude<ProposalStatus, "draft"> {
  if (!row.group) return "revoked";
  if (row.closedAt !== undefined) return "closed";
  const deadline = deadlineOf(row.proposal);
  return deadline !== undefined && deadline <= Date.now() ? "expired" : "open";
}

export async function loadProposal(id: string) {
  const raw = await getStore().readProposal(id);
  if (!raw) return null;
  const row: ProposalRecord & { destinationCoverRevision?: number } = JSON.parse(raw.payload);
  // A newer record that this server cannot understand must never fall back to
  // "new draft" or be silently overwritten during deployment rollback.
  if (row.schema !== 1) throw new Error("Unsupported proposal version.");
  // A rollback can publish a new revision without understanding the marker.
  // Never reapply a stale photo choice to that new publication.
  if (row.destinationCoverRevision === row.revision && row.proposal.cover === "route" && row.settings.cover === "route") {
    row.proposal.cover = row.settings.cover = "destination";
  }
  delete row.destinationCoverRevision;
  row.proposal = ProposalSchema.parse(row.proposal);
  return { row, stamp: raw.stamp };
}

export function ownerView(row?: ProposalRecord): OwnerView {
  const path = (token: string | null) => token && row?.address ? `/r/${row.address}#${token}` : null;
  return {
    version: row?.version ?? 0, status: row ? statusOf(row) : "draft", writesEnabled: writesEnabled(),
    revision: row?.revision ?? 0, proposal: row?.proposal ?? null, settings: row?.settings ?? null,
    path: path(row?.group ?? null),
    roster: row?.roster.map(entry => ({ id: entry.id, name: entry.name, path: row.group ? path(entry.token) : null })) ?? [],
    retiredActivities: row?.retiredActivities,
    replies: row?.replies.map(({ id, version, revision, updatedAt, answer, contextLabel, rosterId, confirmed, confirmationReview, needsReview, resolved, withdrawn }) =>
      ({ id, version, revision, updatedAt, answer, contextLabel, rosterId, confirmed, confirmationReview, needsReview, resolved, withdrawn })) ?? [],
  };
}

export function receiptFor(actor: string, command: OwnerAction | GuestAction) {
  // Do not copy names, notes, credentials or invitation URLs into retry metadata.
  return { request: hash(actor + ":" + command.key), payload: hash(JSON.stringify(command)) };
}
export function replay(row: ProposalRecord, receipt: ReturnType<typeof receiptFor>) {
  const found = row.receipts.find(r => r.request === receipt.request);
  return !found ? null : found.payload === receipt.payload;
}

export async function commit(id: string, previous: string | null, row: ProposalRecord, receipt: ReturnType<typeof receiptFor>, options: { guest?: boolean; tripVersion?: number } = {}) {
  // Keep at most one copy of a retired title, only while a reply references it.
  // Never serve old labels to a guest after an option has been unpublished.
  if (row.retiredActivities) {
    const active = new Set(row.proposal.stops.filter(s => s.optional).map(s => s.id));
    const remembered = new Set(row.replies.flatMap(r => Object.keys(r.answer.activities ?? {})));
    for (const id of Object.keys(row.retiredActivities)) {
      if (active.has(id) || !remembered.has(id)) delete row.retiredActivities[id];
    }
    if (!Object.keys(row.retiredActivities).length) delete row.retiredActivities;
  }
  row.version++;
  if (!options.guest) row.lastOwnerVersion = row.version;
  row.receipts = [receipt, ...row.receipts.slice(0, 255)];
  const deadline = deadlineOf(row.proposal);
  const ended = row.closedAt ?? deadline;
  // Older readers have a strict allowlist of covers. Keep their schema intact
  // so they can display a route-only cover and continue handling responses.
  const stored = row.proposal.cover === "destination" ? {
    ...row, destinationCoverRevision: row.revision,
    proposal: { ...row.proposal, cover: "route" }, settings: { ...row.settings, cover: "route" },
  } : row;
  return getStore().writeProposal(id, {
    previous, owner: row.owner, payload: JSON.stringify(stored), tripVersion: options.tripVersion,
    deadline: options.guest ? deadline : undefined,
    purgeAt: ended === undefined ? undefined : ended + retention,
  });
}
