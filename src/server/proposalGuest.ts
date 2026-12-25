import "server-only";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { stripCards } from "@/domain/change";
import { GuestActionSchema, type GuestView } from "@/domain/proposal";
import { readAccount, resolveProposalAddress, seal, unseal } from "./auth";
import { rateLimit, readJson } from "./http";
import { fail, paused, proposalRoute, unavailable } from "./proposalHttp";
import { contextLabel } from "./proposalProjection";
import {
  capability, commit, hash, loadProposal, receiptFor, recordId, replay, statusOf,
  type PrivateReply, type ProposalRecord, writesEnabled,
} from "./proposalRecord";

const maxReplies = 300;
const lifetime = 180 * 86_400;
const equal = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A fragment capability allows a visit, never an edit. On first valid GET
 * issue a separate HttpOnly browser credential. Switching accounts invalidates
 * this device's claim and a POST alone can never mint a new identity. */
async function credential(id: string, issue: boolean) {
  const jar = await cookies();
  const suffix = hash("trip:" + id).slice(0, 32);
  const name = `respond_${suffix}`, purpose = `reply:${suffix}`;
  const account = (await readAccount())?.id ?? null;
  const prior = unseal<{ nonce: string; account: string | null }>(purpose, jar.get(name)?.value);
  if (prior && prior.account === account) return hash(prior.nonce);
  if (!issue) return null;
  const nonce = capability();
  jar.set(name, seal(purpose, { nonce, account }, lifetime), {
    path: "/api", sameSite: "strict", secure: process.env.NODE_ENV === "production", httpOnly: true, maxAge: lifetime,
  });
  return hash(nonce);
}

function guestView(row: ProposalRecord, mine: PrivateReply | undefined, inviteTaken: boolean, actor: string): GuestView {
  const status = statusOf(row);
  if (status === "revoked") throw new Error("Revoked proposal.");
  return {
    browser: hash("browser:" + actor), editVersion: inviteTaken ? 0 : mine?.version ?? 0, status, revision: row.revision, proposal: row.proposal, writesEnabled: writesEnabled(), inviteTaken,
    mine: !mine || mine.withdrawn || inviteTaken ? null : {
      version: mine.version, answer: mine.answer, revision: mine.revision, needsReview: mine.needsReview,
      ...(mine.contextLabel ? { contextLabel: mine.contextLabel } : {}),
    },
  };
}

function replyResponse(view: GuestView, actor: string, request: Request) {
  // A group-wide version must never reveal roster changes or other responses.
  // Scope this private validator to just this browser and its own visible state.
  const tag = '"' + hash(JSON.stringify([actor, view.revision, view.status, view.writesEnabled, view.inviteTaken, view.editVersion, view.mine?.needsReview])) + '"';
  const headers = { ETag: tag };
  if (request.method === "GET" && request.headers.get("If-None-Match") === tag) return new NextResponse(null, { status: 304, headers });
  return NextResponse.json(view, { headers });
}

export const guestProposal = proposalRoute(async (request, id, address) => {
  const token = request.headers.get("X-Proposal-Token");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return unavailable();
  const writing = request.method === "POST";
  const limited = await rateLimit(request, writing ? "proposal-write" : "proposal-read", writing ? 40 : 300, 60);
  if (limited) return limited;
  // Space for up to 500 bounded, aliased activity choices and UTF-8 note text.
  const body = writing ? await readJson(request, 24_000) : undefined;
  if (body && !body.ok) return body.res;
  const parsed = body ? GuestActionSchema.safeParse(body.body) : undefined;
  if (parsed && !parsed.success) return fail(422, "Check your name, answers and note length.");
  const cmd = parsed?.data;
  if (cmd?.action === "respond") {
    const answer = cmd.answer;
    if ([answer.shoot, answer.training].some(s => s && !["Yes", "Maybe", "No"].includes(s))) return fail(422, "Choose a listed preference.");
    if (Object.values(answer).some(s => typeof s === "string" && stripCards(s) !== s)) return fail(422, "Remove payment card details before responding.");
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await loadProposal(id);
    if (!current?.row.group || current.row.address !== address) return unavailable();
    const { row, stamp } = current;
    const person = row.roster.find(r => equal(r.token, token));
    if (!person && !equal(row.group!, token)) return unavailable();
    const actor = await credential(id, !writing);
    if (!actor) return fail(401, "Reopen the proposal in this browser and allow cookies before responding.");
    const mine = row.replies.find(reply => reply.actor === actor);
    const taken = !!person && (row.replies.some(r => r.rosterId === person.id && r.actor !== actor)
      || !!(mine?.rosterId && mine.rosterId !== person.id));
    const view = guestView(row, mine, taken, actor);
    const conflict = (message: string) => fail(409, message, view);
    if (!cmd) return replyResponse(view, actor, request);
    if (cmd.browser !== view.browser) return fail(401, "Your browser session changed. Reopen this invitation.");
    if (taken) return conflict("Ask the organizer for a fresh individual invitation.");
    if (!writesEnabled()) return paused();
    const receipt = receiptFor(actor + ":" + token, cmd);
    const repeated = replay(row, receipt);
    if (repeated !== null) {
      // A lost success can be replayed while its exact outcome is still
      // current. Never report "sent" after withdrawal or a newer edit.
      const currentResult = cmd.revision === view.revision && cmd.version + 1 === view.editVersion && !!mine?.withdrawn === (cmd.action === "withdraw");
      return repeated && currentResult ? replyResponse(view, actor, request) : conflict("This request was already used. Review your latest answer.");
    }
    if (view.status !== "open") return conflict("The organizer is no longer accepting responses.");
    if (cmd.revision !== row.revision) return conflict("The proposal changed. Check the new details before sending.");
    if (cmd.version !== view.editVersion) return conflict("Your answer changed in another window. Review it before sending.");
    const updatedAt = Date.now();
    if (cmd.action === "withdraw") {
      if (!mine || mine.withdrawn) return conflict("There is no response to withdraw.");
      mine.confirmationReview ||= mine.confirmed;
      mine.confirmed = mine.needsReview = mine.resolved = false;
      mine.withdrawn = true;
      mine.version++;
      mine.updatedAt = updatedAt;
      // A tombstone retains the name for attendance reconciliation. Never
      // keep the withdrawn private note, detailed preferences or its context.
      mine.answer = { name: mine.answer.name, status: mine.answer.status };
      delete mine.contextLabel;
    } else {
      const { answer } = cmd;
      for (const field of ["pto", "budget", "sharing", "training", "shoot", "note"] as const) {
        if (answer[field] !== undefined && !row.proposal.questions.includes(field)) return fail(422, "That question isn't part of this proposal.");
      }
      if (answer.activities) {
        const available = new Set(row.proposal.stops.filter(s => s.optional).map(s => s.id));
        if (!row.proposal.questions.includes("shoot") || answer.shoot || answer.status === "out"
          || Object.keys(answer.activities).some(id => !available.has(id))) {
          return fail(422, "Choose only the listed optional activities.");
        }
      }
      const label = answer.context && contextLabel(row.proposal, answer.context);
      if (answer.context && (!answer.note || !label)) return conflict("That detail is no longer in the proposal. Choose a different topic for your question.");
      if (!mine && row.replies.length >= maxReplies) return fail(422, "The proposal is full. Please contact the organizer.");
      const confirmed = !!mine?.confirmed && answer.status === "in";
      const update: PrivateReply = {
        actor, id: mine?.id ?? recordId(), version: (mine?.version ?? 0) + 1, revision: row.revision,
        answer, updatedAt, withdrawn: false, needsReview: false, confirmed,
        confirmationReview: !!mine?.confirmationReview || (!!mine?.confirmed && !confirmed),
        resolved: !!mine?.resolved && answer.note === mine.answer.note && JSON.stringify(answer.context) === JSON.stringify(mine.answer.context),
        contextLabel: label, rosterId: mine?.rosterId ?? person?.id,
      };
      if (mine) row.replies[row.replies.indexOf(mine)] = update;
      else row.replies.push(update);
    }
    if (await commit(id, stamp, row, receipt, { guest: true })) {
      const saved = row.replies.find(reply => reply.actor === actor);
      return replyResponse(guestView(row, saved, false, actor), actor, request);
    }
    // Re-read and re-authorize before any retry. A stale writer can never
    // resurrect a revoked link, move a deadline, or overwrite a newer answer.
  }
  return fail(503, "Responses are arriving quickly. Keep your answer here and try again.");
}, resolveProposalAddress);
