import { RANGES } from './presets';
import type { Means } from './types';

// « Tune the valve to the spring »: the stroke and the weight that lift the most water while the ram takes no more than
// the spring gives, for the site as it is set. It changes no physics and no preset: it only searches the two settings a
// hand can turn, with the cycle model the simulation already runs.
//
// The grid is the one of the film « How high can a pump with no motor push water? » (its run B): every stroke by 0.1 mm
// and every weight by 20 g, over the whole range of the sliders. Solving all of it takes some 3 900 solves, too many for
// a phone. Two properties of the model make most of them useless (checked against the whole grid on many sites,
// tune.test.ts and docs/physics.md §12):
//  - at a given weight, the water taken grows with the stroke, so the longest stroke the spring can feed is found by
//    bisection, and it is the one that delivers most;
//  - a heavier weight never allows a longer stroke, so the search of one weight starts where the previous one ended.
// About a hundred solves are left, with the same answer.
//
// One thing the search must not do: look for a setting where the model itself fails. Up to twice the fall, and at twice
// itself, some hand settings give more energy than the water brings (efficiency up to 2.3, docs/physics.md §7), and a
// search for « the most water » goes straight to them. Nothing is proposed under twice the fall (`TUNE_MIN_HEAD_RATIO`),
// and no setting above an efficiency of 1 is ever kept. That keeps the impossible ones out, not the doubtful ones: at
// twice the fall with a very short drive pipe the answer can still reach 0.91.

/** Stroke step of the search, mm (the step of the slider). */
export const TUNE_STROKE_STEP = RANGES.stroke.step;
/** Weight step of the search, g (twice the step of the slider: the grid of the film). */
export const TUNE_WEIGHT_STEP = 20;

/**
 * How high the tuned ram of the video's site still lifts water within its spring, m, in the model: 45 L/day at 120 m,
 * 6 L/day at 125 m, nothing from 126 m (tune.test.ts). About 16 times the fall. Quoted by the sheets and the texts.
 */
export const TUNED_REACH_M = 120;

/** Lowest H/h the search accepts: under it the model is not reliable (see the head of this file). */
export const TUNE_MIN_HEAD_RATIO = 2;

/**
 * What the lab counts as nothing delivered, L/min: under half a litre a day, which the screens write « 0 L ». The alarms
 * of the engine and this search use the same figure, so that no screen gives a quantity and calls it nothing.
 */
export const NOTHING_DELIVERED = 0.5 / 1440;

/** A valve setting. */
export interface ValveSetting {
  /** Stroke, mm. */
  stroke: number;
  /** Counterweight, g. */
  counterweight: number;
}

/** The setting found, and what the model gives with it. */
export interface TunedValve extends ValveSetting {
  /** Delivered flow, L/min, and water taken, L/min. */
  deliveredFlow: number;
  driveFlow: number;
}

/**
 * The search itself, one solve at a time: it yields the setting it wants solved, receives the cycle averages and, at the
 * end, returns the best setting, or null when no setting delivers half a litre a day without taking more than `sourceFlow`
 * (L/min). Whoever drives it decides how fast the solves are done (at once, or a few milliseconds per frame).
 */
export function* tuneSearch(sourceFlow: number): Generator<ValveSetting, TunedValve | null, Means> {
  const first = Math.round(RANGES.stroke.min / TUNE_STROKE_STEP);
  const last = Math.round(RANGES.stroke.max / TUNE_STROKE_STEP);
  const strokeOf = (k: number) => Math.round(k * TUNE_STROKE_STEP * 10) / 10;
  const within = (m: Means) => !m.valveStaysOpen && m.driveFlow <= sourceFlow + 1e-9;

  let best: TunedValve | null = null;
  let top = last; // longest stroke the spring could feed at the previous weight
  for (let counterweight = RANGES.counterweight.min; counterweight <= RANGES.counterweight.max;) {
    const at = (k: number): ValveSetting => ({ stroke: strokeOf(k), counterweight });
    // the longest stroke within the spring: try the previous one, else step down 1, 2, 4… notches, then bisect
    let k = top;
    let means: Means = yield at(k);
    if (!within(means)) {
      let above = k; // too thirsty
      let below = -1; // within the spring
      for (let step = 1; below < 0 && above > first; step *= 2) {
        const probe = Math.max(first, above - step);
        const m: Means = yield at(probe);
        if (within(m)) {
          below = probe;
          means = m;
        } else above = probe;
      }
      // even the shortest stroke takes too much: a heavier weight takes more still
      if (below < 0) break;
      while (above - below > 1) {
        const mid = (above + below) >> 1;
        const m: Means = yield at(mid);
        if (within(m)) {
          below = mid;
          means = m;
        } else above = mid;
      }
      k = below;
    }
    top = k;
    const delivers = !means.valveStuckShut && means.deliveredFlow >= NOTHING_DELIVERED;
    if (delivers && means.etaD <= 1 && means.deliveredFlow > (best?.deliveredFlow ?? 0))
      best = { ...at(k), deliveredFlow: means.deliveredFlow, driveFlow: means.driveFlow };
    counterweight += TUNE_WEIGHT_STEP;
  }
  return best;
}
