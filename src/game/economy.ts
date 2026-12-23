// "Settle on touch": derive a planet's current state from stored amounts + timestamps.
// Pure functions, no I/O. The server runs settle() inside a transaction with the planet row locked.

import { hourlyRates, storageCap, type Levels, type Stock } from "./config";

export type Amounts = Record<Stock, number>;

export interface EconState {
  stock: Amounts;
  /** ms epoch at which `stock` was valid */
  at: number;
  levels: Levels;
}

export interface Job {
  id: string;
  target: string;
  targetLevel: number;
  finishesAt: number;
}

/** Income from outside the home planet (Frontier colonies) and multipliers on what home makes and stores. */
export interface Extra { flat: Amounts; mult: Amounts; cap: number }

/** Production from state.at until `until`, with storage cap. Stock already above the cap is kept. */
export function accrue(state: EconState, until: number, extra?: Extra): Amounts {
  const hours = Math.max(0, until - state.at) / 3_600_000;
  const rates = hourlyRates(state.levels);
  const cap = storageCap(state.levels.storage_depot ?? 0) * (extra?.cap ?? 1);
  const perHour = (k: Stock) => rates[k] * (extra?.mult[k] ?? 1) + (extra?.flat[k] ?? 0);
  const grow = (k: Stock) => {
    const have = state.stock[k];
    if (have >= cap) return have;
    return Math.min(cap, have + perHour(k) * hours);
  };
  return { metals: grow("metals"), minerals: grow("minerals"), data: grow("data") };
}

/**
 * Walk forward through every job finished by `now`, in time order, applying production
 * at the rates valid in each segment. Returns the new state and the jobs that completed.
 */
export function settle(state: EconState, jobs: Job[], now: number, extra?: Extra): { state: EconState; completed: Job[] } {
  let s: EconState = { ...state, stock: { ...state.stock }, levels: { ...state.levels } };
  const due = jobs.filter((j) => j.finishesAt <= now).sort((a, b) => a.finishesAt - b.finishesAt);
  for (const job of due) {
    const t = Math.max(s.at, job.finishesAt);
    s = { ...s, stock: accrue(s, t, extra), at: t };
    s.levels = { ...s.levels, [job.target]: job.targetLevel };
  }
  s = { ...s, stock: accrue(s, now, extra), at: Math.max(s.at, now) };
  return { state: s, completed: due };
}

export function canPay(stock: Amounts, cost: Partial<Amounts>) {
  return (Object.keys(cost) as Stock[]).every((k) => stock[k] + 1e-9 >= (cost[k] ?? 0));
}

export function pay(stock: Amounts, cost: Partial<Amounts>): Amounts {
  if (!canPay(stock, cost)) throw new Error("insufficient resources");
  return {
    metals: stock.metals - (cost.metals ?? 0),
    minerals: stock.minerals - (cost.minerals ?? 0),
    data: stock.data - (cost.data ?? 0),
  };
}

/** Hours until a stockpile is full: 0 when it is, null when it isn't growing. */
export const hoursToFull = (stock: number, perHour: number, cap: number): number | null => (stock >= cap ? 0 : perHour > 0 ? (cap - stock) / perHour : null);
