import type { Metadata } from "next";
import { Guest } from "@/features/proposal/Guest";

// Only the generic shell is rendered here. The fragment never reaches the page request or social bots.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Trip invitation", description: "Review a trip and reply privately to the organizer.",
  referrer: "no-referrer", robots: { index:false, follow:false, nocache:true },
};
export default async function Invitation({params}:{params:Promise<{tripId:string}>}) {
  const {tripId}=await params;
  return <Guest tripId={tripId}/>;
}
