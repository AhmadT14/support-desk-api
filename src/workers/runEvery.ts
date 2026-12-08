import { setTimeout } from "node:timers/promises";
import { errorMessage } from "../errors/errorMessage.js";

export async function runEvery(
  name: string,
  intervalMs: number,
  signal: AbortSignal,
  tick: () => Promise<void>
): Promise<void> {
  while (!signal.aborted) {
    try {
      await tick();
    } catch (error: unknown) {
      console.error(`${name}: run failed:`, errorMessage(error));
    }
    try {
      await setTimeout(intervalMs, undefined, { signal });
    } catch {
      return;
    }
  }
}
