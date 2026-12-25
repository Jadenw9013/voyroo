import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { sampleJourney } from "../src/domain/planImport.fixture";
import { reviewPlan } from "../src/domain/planImport";
import { ReviewedPlanSchema, reviewedValues } from "../src/domain/planImportReview";
import { plannerRecovery } from "../src/domain/plannerRecovery";
import { planConversation } from "../src/server/ai/planner";
import { plannerProblems, type PlannerSnapshot } from "../src/domain/planner";

function offline() {
  const sources = [sampleJourney, "# Kyoto, Japan\nMonday\n09:00 Gardens\nTuesday\n10:15 Temple", "# Lisbon, Portugal\nDay 1\n11:00 Lunch\nBudget in EUR per person\nMeals 20–30"];
  for (const source of sources) {
    const review = reviewPlan(source, { startDate: "2027-04-10", items: [] });
    const plan = ReviewedPlanSchema.parse(reviewedValues(review));
    assert(plan.items.length > 0 && !review.overflow);
    const partial = { ...plan, homeCurrency: plan.homeCurrency || null, people: [], notes: "", travelerName: null, items: [] };
    const recovery = plannerRecovery([{ role: "user", content: source }], partial);
    assert(recovery && recovery.count >= plan.items.length);
    if (source === sampleJourney) assert.equal(recovery.dates.length, 2);
    console.log(JSON.stringify({ offline: true, items: plan.items.length, costs: plan.estimates.length, preparation: plan.todos.length, missing: recovery.count }));
  }
}

async function main() {
  if (process.argv.includes("--offline")) return offline();
  const snapshot: PlannerSnapshot = { id: randomUUID(), messages: [{ role: "user", content: "I am Ana. I want a relaxed birthday getaway to Oaxaca, Mexico, from March 1 to March 4, 2027. I love food and culture. Suggest a few things, with plenty of free time." }], draft: null, suggestions: [] };
  const reply = await planConversation(snapshot, { name: "Ana", homeTz: "America/Los_Angeles" });
  if (!reply) throw new Error("Configure GEMINI_API_KEY to run this evaluation.");
  const problems = plannerProblems(reply.draft, "Ana");
  console.log(JSON.stringify({ message: reply.message, destination: reply.draft.destination, startDate: reply.draft.startDate, endDate: reply.draft.endDate, items: reply.draft.items.length, problems }, null, 2));
  if (problems.length || !reply.draft.items.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({ name: error.name, status: error.statusCode, message: "Planner evaluation failed." }));
  process.exitCode = 1;
});
