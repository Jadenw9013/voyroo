import { z } from "zod";
import { ProposalSettingsSchema, type Proposal, type ProposalSettings } from "./pitch";

const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const key = z.string().regex(/^[A-Za-z0-9_-]{8,96}$/);
const id = z.string().regex(/^[a-f0-9]{32}$/);
const answerText = z.string().trim().min(1).max(180);
const name = z.string().trim().min(1).max(60).regex(/^[^\p{C}]+$/u);
export const AnswerSchema = z.object({
  name,
  status: z.enum(["in", "maybe", "out"]),
  pto: answerText.optional(),
  budget: answerText.optional(),
  sharing: answerText.optional(),
  training: answerText.optional(),
  // Older replies use one preference for all optional activities.
  shoot: answerText.optional(),
  activities: z.record(z.string().regex(/^r[a-z0-9]{1,7}_[a-z0-9]{1,7}$/), z.enum(["Yes", "Maybe", "No"]))
    .refine(a => Object.keys(a).length > 0 && Object.keys(a).length <= 500).optional(),
  note: z.string().trim().min(1).max(600).optional(),
  context: z.object({ kind: z.enum(["day", "item", "cost"]), id: z.string().trim().min(1).max(100) }).strict().optional(),
}).strict();
export type ProposalAnswer = z.infer<typeof AnswerSchema>;
export type FeedbackContext = NonNullable<ProposalAnswer["context"]>;
const base = { key, version };
const guestBase = { ...base, revision: version, browser: z.string().regex(/^[a-f0-9]{64}$/) };
export const GuestActionSchema = z.discriminatedUnion("action", [
  z.object({ ...guestBase, action: z.literal("respond"), answer: AnswerSchema }).strict(),
  z.object({ ...guestBase, action: z.literal("withdraw") }).strict(),
]);
export type GuestAction = z.infer<typeof GuestActionSchema>;

const publish = { ...base, settings: ProposalSettingsSchema, tripVersion: version };
export const OwnerActionSchema = z.discriminatedUnion("action", [
  z.object({ ...publish, action: z.literal("preview") }).strict(),
  z.object({ ...publish, action: z.literal("publish") }).strict(),
  z.object({ ...base, action: z.enum(["close", "reopen", "rotate", "revoke"]) }).strict(),
  z.object({ ...base, action: z.literal("invite"), name }).strict(),
  z.object({ ...base, action: z.enum(["reissue", "removeInvite"]), rosterId: id }).strict(),
  z.object({ ...base, action: z.literal("match"), replyId: id, rosterId: id.nullable() }).strict(),
  z.object({ ...base, action: z.literal("confirm"), replyId: id, confirmed: z.boolean() }).strict(),
  z.object({ ...base, action: z.literal("resolve"), replyId: id, resolved: z.boolean() }).strict(),
  z.object({ ...base, action: z.literal("delete"), replyId: id }).strict(),
]);
export type OwnerAction = z.infer<typeof OwnerActionSchema>;
export type ProposalStatus = "draft" | "open" | "closed" | "expired" | "revoked";
export interface MyReply {
  version: number;
  revision: number;
  answer: ProposalAnswer;
  contextLabel?: string;
  needsReview: boolean;
}
export interface ProposalReply extends MyReply {
  id: string;
  rosterId?: string;
  updatedAt: number;
  confirmed: boolean;
  confirmationReview: boolean;
  resolved: boolean;
  withdrawn: boolean;
}
export interface RosterEntry { id: string; name: string; path: string | null }
export interface OwnerView {
  version: number;
  status: ProposalStatus;
  revision: number;
  settings: ProposalSettings | null;
  proposal: Proposal | null;
  path: string | null;
  roster: RosterEntry[];
  replies: ProposalReply[];
  /** Previous public labels only for choices that no longer have an active option. */
  retiredActivities?: Record<string, string>;
  writesEnabled: boolean;
  preview?: Proposal;
  changes?: string[];
}
export interface GuestView {
  /** Non-authorizing fingerprint for rejecting stale tabs on account changes. */
  browser: string;
  /** Monotonic for this browser, including an answer after withdrawal. */
  editVersion: number;
  proposal: Proposal;
  status: "open" | "closed" | "expired";
  revision: number;
  mine: MyReply | null;
  writesEnabled: boolean;
  /** A link reserved for another browser cannot be used for a new response. */
  inviteTaken: boolean;
}
