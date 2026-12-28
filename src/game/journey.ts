/**
 * The journey: one save file for the whole story (basement → kitchen → garden → house).
 *
 * Chapters are unlocked in order, and each chapter keeps the player's best result so
 * the title screen and the finale can show a single, accumulated adventure.
 */
import { CHAPTERS } from './story';

export interface Journey {
  /** chapters finished at least once */
  done: number[];
  /** best crumbs collected per chapter */
  crumbs: Record<string, number>;
  /** best (fastest) clear time per chapter, in seconds */
  times: Record<string, number>;
  /** every house ending discovered, across sessions */
  endings: string[];
}

const KEY = 'cheese-rider-journey';

export const EMPTY_JOURNEY: Journey = { done: [], crumbs: {}, times: {}, endings: [] };

export function loadJourney(): Journey {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const done = Array.isArray(raw.done) ? raw.done.filter((n: unknown) => typeof n === 'number' && n >= 1 && n <= 4) : [];
    const crumbs: Record<string, number> = {};
    const times: Record<string, number> = {};
    for (const c of CHAPTERS) {
      const k = String(c.n);
      if (typeof raw.crumbs?.[k] === 'number') crumbs[k] = Math.max(0, Math.floor(raw.crumbs[k]));
      if (typeof raw.times?.[k] === 'number' && raw.times[k] > 0) times[k] = raw.times[k];
    }
    const endings = Array.isArray(raw.endings) ? raw.endings.filter((e: unknown) => typeof e === 'string') : [];
    return { done: [...new Set(done as number[])], crumbs, times, endings: [...new Set(endings as string[])] };
  } catch {
    return { ...EMPTY_JOURNEY };
  }
}

export function saveJourney(j: Journey): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(j));
  } catch {
    /* private mode: the run still plays, it just won't be remembered */
  }
}

/** Fold a finished chapter into the saved journey (best crumbs, fastest time, discoveries). */
export function mergeJourney(
  j: Journey,
  chapter: number,
  crumbs: number,
  time: number,
  endings: string[] = [],
): Journey {
  const k = String(chapter);
  const next: Journey = {
    done: j.done.includes(chapter) ? [...j.done] : [...j.done, chapter].sort((a, b) => a - b),
    crumbs: { ...j.crumbs },
    times: { ...j.times },
    endings: [...new Set([...j.endings, ...endings])],
  };
  next.crumbs[k] = Math.max(next.crumbs[k] ?? 0, Math.max(0, Math.floor(crumbs)));
  if (time > 0) next.times[k] = next.times[k] ? Math.min(next.times[k], time) : time;
  return next;
}

/** Chapters the player may enter: a contiguous run from the basement to the next one along. */
export function unlockedChapters(j: Journey): number[] {
  const top = j.done.length ? Math.min(4, Math.max(...j.done) + 1) : 1;
  return Array.from({ length: top }, (_, i) => i + 1);
}

/** Where "Continue" should drop the player. */
export function resumeChapter(j: Journey): number {
  const open = unlockedChapters(j);
  // the newest chapter the player has unlocked but not finished yet
  const unfinished = open.find((n) => !j.done.includes(n));
  return unfinished ?? Math.min(4, Math.max(...open));
}

export function journeyTotals(j: Journey) {
  let crumbs = 0;
  let time = 0;
  for (const c of CHAPTERS) {
    crumbs += j.crumbs[String(c.n)] ?? 0;
    time += j.times[String(c.n)] ?? 0;
  }
  return { crumbs, time, chapters: j.done.length, endings: j.endings.length };
}

/** Every chapter finished: the house story is closed. */
export function storyComplete(j: Journey): boolean {
  return CHAPTERS.every((c) => j.done.includes(c.n));
}
