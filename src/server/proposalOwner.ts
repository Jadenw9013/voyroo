import "server-only";
import { NextResponse } from "next/server";
import { stripCards } from "@/domain/change";
import type { Proposal } from "@/domain/pitch";
import { OwnerActionSchema, type OwnerAction } from "@/domain/proposal";
import { passcodeAccess, proposalAddress, resolveProposalAddress } from "./auth";
import { getStore, rateLimit, readJson, requireSession } from "./http";
import { fail, paused, proposalRoute, unavailable } from "./proposalHttp";
import { proposalDiff, reviewedProjection } from "./proposalProjection";
import {
  capability, commit, deadlineOf, loadProposal, ownerView, receiptFor, recordId, replay,
  type PrivateReply, type ProposalRecord, writesEnabled,
} from "./proposalRecord";

const maxRoster = 200;
const changeConfirmation = (reply: PrivateReply) => {
  if (reply.confirmed) reply.confirmationReview = true;
  reply.confirmed = false;
};

function publish(row: ProposalRecord, proposal: Proposal) {
  const diff = proposalDiff(row.proposal, proposal);
  for (const reply of row.replies) {
    if (diff.affects(reply)) {
      reply.needsReview = true;
      changeConfirmation(reply);
    }
  }
  if (!row.group) {
    row.group = capability();
    row.roster.forEach(person => { person.token = capability(); });
    row.closedAt = undefined;
  }
  if (!row.revision || JSON.stringify(row.proposal) !== JSON.stringify(proposal)) row.revision++;
  for (const stop of row.proposal.stops) {
    if (stop.optional) (row.retiredActivities ??= {})[stop.id] = stop.title;
  }
  row.proposal = proposal;
}

/** Changes to the private response center never modify trip attendance,
 * reservations, estimate basis or membership. */
function manage(row: ProposalRecord, cmd: OwnerAction): string | null {
  const reply = "replyId" in cmd ? row.replies.find(r => r.id === cmd.replyId) : undefined;
  if ("replyId" in cmd && !reply) return "That response has been removed.";
  const person = "rosterId" in cmd ? row.roster.find(r => r.id === cmd.rosterId) : undefined;
  if ("rosterId" in cmd && cmd.rosterId && !person) return "That invitation has been removed.";
  if (!row.group && ["reopen", "rotate", "invite", "reissue", "close"].includes(cmd.action)) return "Publish again before sharing a new link.";
  switch (cmd.action) {
    case "close":
      row.closedAt ??= Date.now();
      break;
    case "reopen":
      if ((deadlineOf(row.proposal) ?? Infinity) <= Date.now()) return "Extend the deadline before reopening.";
      row.closedAt = undefined;
      break;
    case "rotate":
      row.group = capability();
      row.roster.forEach(r => { r.token = capability(); });
      break;
    case "revoke":
      row.closedAt ??= Date.now();
      row.group = null;
      row.roster.forEach(r => { r.token = ""; });
      break;
    case "invite":
      if (row.roster.length >= maxRoster) return "This proposal has reached its invitation limit.";
      row.roster.push({ id: recordId(), name: cmd.name, token: capability() });
      break;
    case "reissue":
    case "removeInvite": {
      // Recovery issues a blank invitation. An old answer can only be read
      // by the original browser or the owner. Preserve it for reconciliation.
      const old = row.replies.find(r => r.rosterId === cmd.rosterId);
      if (old) {
        delete old.rosterId;
        changeConfirmation(old);
      }
      if (cmd.action === "removeInvite") row.roster = row.roster.filter(r => r.id !== cmd.rosterId);
      else person!.token = capability();
      break;
    }
    case "match": {
      if (reply!.withdrawn) return "That response was withdrawn.";
      if (cmd.rosterId && row.replies.some(r => r.id !== cmd.replyId && r.rosterId === cmd.rosterId)) return "This person is already matched. Review the existing response first.";
      const prior = row.roster.find(r => r.id === reply!.rosterId);
      if (prior && prior.id !== cmd.rosterId) prior.token = capability();
      reply!.rosterId = cmd.rosterId ?? undefined;
      break;
    }
    case "confirm":
      if (cmd.confirmed && (reply!.answer.status !== "in" || reply!.withdrawn || reply!.needsReview)) return "Wait for a current yes before confirming.";
      reply!.confirmed = cmd.confirmed;
      reply!.confirmationReview = false;
      break;
    case "resolve":
      if (!reply!.answer.note) return "That question is no longer available.";
      reply!.resolved = cmd.resolved;
      break;
    case "delete": {
      const entry = row.roster.find(r => r.id === reply!.rosterId);
      if (entry) entry.token = capability();
      row.replies = row.replies.filter(r => r.id !== cmd.replyId);
      break;
    }
    default:
      return "Choose a proposal action.";
  }
  return null;
}

export const ownerProposal = proposalRoute(async (request, id) => {
  const auth = await requireSession(request, id);
  if (!auth.ok) return auth.res;
  const owner = auth.session.accountId;
  if (!owner || await passcodeAccess(auth.session) !== "owner") return fail(403, "Only the verified trip organizer can manage responses.");
  const limited = await rateLimit(request, "proposal-owner", 150, 60);
  if (limited) return limited;
  if (request.method === "GET") return NextResponse.json(ownerView((await loadProposal(id))?.row));

  const parsed = await readJson(request, 160_000);
  if (!parsed.ok) return parsed.res;
  const checked = OwnerActionSchema.safeParse(parsed.body);
  if (!checked.success) return fail(422, "Check your settings, names and reply deadline.");
  const cmd = checked.data;
  const typed = "settings" in cmd ? [cmd.settings.title, cmd.settings.summary, cmd.settings.caveat, ...cmd.settings.route, ...cmd.settings.stops.map(s => s.title)]
    : cmd.action === "invite" ? [cmd.name] : [];
  if (typed.some(s => stripCards(s) !== s)) return fail(422, "Remove payment card details before continuing.");
  if (!writesEnabled() && !["preview", "close", "revoke", "delete"].includes(cmd.action)) return paused();
  const receipt = receiptFor(owner, cmd);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await loadProposal(id);
    let row = current?.row;
    const conflict = (message: string) => fail(409, message, ownerView(row));
    if (row && row.owner !== owner) return unavailable();
    if (row) {
      const repeated = replay(row, receipt);
      if (repeated !== null) return repeated ? NextResponse.json(ownerView(row)) : conflict("This request was already used.");
    }
    // Close and revoke win against a concurrent reply. They never overwrite
    // another organizer operation, nor discard the reply which won the race.
    const stop = row && ["close", "revoke"].includes(cmd.action) && cmd.version >= row.lastOwnerVersion && cmd.version <= row.version;
    if (cmd.action !== "preview" && cmd.version !== (row?.version ?? 0) && !stop) return conflict("Responses changed. Review the latest version and try again.");
    if (cmd.action === "preview" || cmd.action === "publish") {
      const trip = await getStore().get(id);
      if (!trip) return unavailable();
      if (trip.version !== cmd.tripVersion) return conflict("Your itinerary changed. Refresh the trip and review it again.");
      const proposal = reviewedProjection(trip.trip, cmd.settings);
      if (!proposal) return fail(422, "Check for private details, hidden prices or an invalid local deadline before sharing.");
      if (cmd.action === "preview") {
        return NextResponse.json({ ...ownerView(row), preview: proposal, changes: proposalDiff(row?.proposal ?? null, proposal).changes });
      }
      if ((deadlineOf(proposal) ?? Infinity) <= Date.now()) return fail(422, "Choose a reply deadline in the future.");
      row ??= { schema: 1, owner, address: "", version: 0, lastOwnerVersion: 0, revision: 0, group: null, proposal, settings: cmd.settings, roster: [], replies: [], receipts: [] };
      if (!row.group || resolveProposalAddress(row.address) !== id) row.address = proposalAddress(id);
      publish(row, proposal);
      row.settings = cmd.settings;
    } else {
      if (!row) return fail(422, "First publish a proposal.");
      if (cmd.action === "rotate") row.address = proposalAddress(id);
      const issue = manage(row, cmd);
      if (issue) return fail(422, issue);
    }
    if (await commit(id, current?.stamp ?? null, row, receipt, { tripVersion: "tripVersion" in cmd ? cmd.tripVersion : undefined })) {
      return NextResponse.json(ownerView(row));
    }
  }
  return fail(503, "Responses are changing quickly. Please try again.");
});
