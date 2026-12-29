import { redirect } from "next/navigation";

/** The pulse moved to the desk, as its tab beside what to decide; an old link lands there, on the run it named. */
export default async function PulsePage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run } = await searchParams;
  redirect(`/desk?v=pulse${run ? `&run=${encodeURIComponent(run)}` : ""}`);
}
