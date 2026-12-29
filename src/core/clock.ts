import { aheadTick } from "./ahead";
import { mailTick } from "./mail-archive";
import { contactsFromMailTick, nudgeTick, officeCheckTick, readinessTick, restrictionsDue, trialTick } from "./ops";
import { workerTick } from "./worker";

/** One beat of the platform's clock: everything `/api/worker/tick` does, whoever calls it. */
export async function platformTick() {
  const [picked, nudged, restrictions, readiness, check, trials, ahead, contacts] = await Promise.all([workerTick(), nudgeTick(), restrictionsDue(), readinessTick(), officeCheckTick(), trialTick(), aheadTick(), contactsFromMailTick()]);
  return { picked, nudged, restrictions, readiness, check, trials, ahead, contacts };
}

/** The pauses between two beats on a self-hosted server: what the cloud's schedulers keep from outside. */
export const CLOCK = { platformMs: 5 * 60_000, mailMs: 15_000, firstMs: 10_000 };

/** Runs a job again and again, the next only once the last is over; one that fails is logged and tried at the next beat. */
export function every(name: string, pauseMs: number, job: () => Promise<unknown>, firstMs = CLOCK.firstMs) {
  let timer: ReturnType<typeof setTimeout>, stopped = false;
  const beat = async () => {
    await job().catch((e) => console.error(name, e));
    if (!stopped) timer = setTimeout(beat, pauseMs);
  };
  timer = setTimeout(beat, firstMs);
  return () => { stopped = true; clearTimeout(timer); };
}

/** A self-hosted server is its own scheduler (rule 44). The addresses `/api/…/tick` stay as they are beside it. */
export function clockStart() {
  const stop = [every("platform tick", CLOCK.platformMs, platformTick), every("mail tick", CLOCK.mailMs, () => mailTick())];
  return () => stop.forEach((s) => s());
}
