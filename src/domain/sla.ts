import type { Priority } from "./enums.js";

const HOUR_MS = 60 * 60 * 1000;

export type Clock = () => Date;
export const systemClock: Clock = () => new Date();

export const SLA_HOURS = {
  urgent: 1,
  high: 4,
  normal: 24,
  low: 72
} as const satisfies Record<Priority, number>;

export function slaDueAt(createdAt: Date, priority: Priority): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[priority] * HOUR_MS);
}
