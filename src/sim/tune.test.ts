import { describe, expect, it } from 'vitest';
import { RamSim, type TuneTask } from './engine';
import { presetParams, RANGES, VALVE_SETTINGS } from './presets';
import { TUNE_MIN_HEAD_RATIO, TUNE_STROKE_STEP, TUNE_WEIGHT_STEP, TUNED_REACH_M } from './tune';
import type { RamParams } from './types';

// « Tune the valve to the spring » (tune.ts) and the alarm « too high for this setting ». The figures at 86, 100 and
// 120 m are those of the film « How high can a pump with no motor push water? »: the lab must find them again.

const finish = (task: TuneTask): TuneTask => {
  while (!task.advance(1000)) {
    // the whole search in one go
  }
  return task;
};

/** The video's site and valve as the lab opens, with some settings changed. */
function ram(patch: Partial<RamParams> = {}): RamSim {
  const sim = new RamSim('valve-1');
  sim.set(patch);
  sim.solve();
  sim.set({}); // publish the solved averages
  return sim;
}

/** Search, apply the answer, and read the simulation. */
function tune(patch: Partial<RamParams>) {
  const sim = ram(patch);
  const task = finish(sim.tuneTask());
  if (task.result) sim.setValve(task.result);
  return { sim, task, found: task.result };
}

// a search is a hundred solves, one or two seconds under the test runner
describe('tune the valve to the spring: the figures of the film', { timeout: 30000 }, () => {
  it.each([
    // head (m), stroke (mm), weight (g), L/day of the model, L/day the film says
    [86, 6.3, 140, 428, 430],
    [100, 6.1, 180, 249, 250],
    [120, 8.0, 220, 45, 45],
  ])('at %i m: %f mm and %i g, %i L/day (the film says about %i)', (head, stroke, weight, model, said) => {
    const { sim, found } = tune({ deliveryHead: head });
    expect(found).not.toBeNull();
    expect(sim.params.stroke).toBeCloseTo(stroke, 6);
    expect(sim.params.counterweight).toBe(weight);
    expect(sim.state.deliveredPerDay).toBeCloseTo(model, -0.4); // within 1.3 L/day
    expect(Math.abs(sim.state.deliveredPerDay - said) / said).toBeLessThan(0.02);
    expect(sim.state.driveFlow).toBeLessThanOrEqual(sim.params.sourceFlow);
    expect(sim.state.alarms).not.toContain('headHigh');
    expect(sim.state.alarms).not.toContain('noDelivery');
    expect(sim.state.alarms).not.toContain('tankLow');
    expect(sim.params.preset).toBe('custom');
  });

  it('reaches about 120 m, 16 times the fall: a little at 125 m, nothing at 126 m', () => {
    expect(TUNED_REACH_M / presetParams('valve-1').fall).toBeCloseTo(16, 6);
    expect(tune({ deliveryHead: TUNED_REACH_M }).sim.state.deliveredPerDay).toBeGreaterThan(40);
    const last = tune({ deliveryHead: 125 }).found;
    expect((last?.deliveredFlow ?? 0) * 1440).toBeGreaterThan(0);
    expect((last?.deliveredFlow ?? 0) * 1440).toBeLessThan(10);
    expect(tune({ deliveryHead: 126 }).found).toBeNull();
  });

  it('moves no preset: the lab still opens on 2.2 mm and 360 g, 500 L a day at 65 m and nothing at 86 m', () => {
    expect(VALVE_SETTINGS[1]).toEqual({ stroke: 2.2, counterweight: 360 });
    expect(ram().state.deliveredPerDay).toBeCloseTo(500, -0.7);
    expect(ram({ deliveryHead: 86 }).state.deliveredPerDay).toBe(0);
  });
});

// a search is a hundred solves, one or two seconds under the test runner
describe('tune the valve to the spring: the search', { timeout: 30000 }, () => {
  it('is cheap enough for a phone: a hundred or so solves, not the 3 900 of the whole grid', () => {
    const { task } = tune({ deliveryHead: 100 });
    expect(task.tried).toBeGreaterThan(50);
    expect(task.tried).toBeLessThan(200);
  });

  it('rests on a drive flow that grows with the stroke, and on no better setting around its answer', () => {
    const sim = ram({ deliveryHead: 100 });
    const found = finish(sim.tuneTask()).result!;
    for (const dw of [-TUNE_WEIGHT_STEP, 0, TUNE_WEIGHT_STEP]) {
      let before = 0;
      for (let s = RANGES.stroke.min; s <= RANGES.stroke.max + 1e-9; s += TUNE_STROKE_STEP) {
        const stroke = Math.round(s * 10) / 10;
        const m = sim.sweep({ stroke, counterweight: found.counterweight + dw });
        expect(m.driveFlow, `${stroke} mm`).toBeGreaterThanOrEqual(before - 1e-9);
        before = m.driveFlow;
        if (m.driveFlow <= sim.params.sourceFlow)
          expect(m.deliveredFlow).toBeLessThanOrEqual(found.deliveredFlow + 1e-9);
      }
    }
  });

  it('works for another hill: the visitor’s own fall, height and spring', () => {
    const { sim, found } = tune({ fall: 15, driveLength: 40, deliveryHead: 100, sourceFlow: 7.5 });
    expect(found).not.toBeNull();
    expect(sim.state.deliveredPerDay).toBeGreaterThan(700);
    expect(sim.state.driveFlow).toBeLessThanOrEqual(7.5);
    const dry = tune({ sourceFlow: 3 });
    expect(dry.found).not.toBeNull();
    expect(dry.sim.state.driveFlow).toBeLessThanOrEqual(3);
  });

  it('gives the same answer a slice at a time, and does not touch the running ram before it is applied', () => {
    const sim = ram({ deliveryHead: 101 });
    const before = { ...sim.params };
    const task = sim.tuneTask();
    let slices = 0;
    while (!task.advance(0)) slices += 1;
    expect(slices).toBeGreaterThan(task.tried / 2);
    expect(sim.params).toEqual(before);
    expect(task.result).toEqual(finish(ram({ deliveryHead: 101 }).tuneTask()).result);
  });

  it('proposes nothing when no setting lifts water within the spring, and leaves the valve alone', () => {
    const { sim, task, found } = tune({ deliveryHead: 150 });
    expect(task.done).toBe(true);
    expect(task.lowHead).toBe(false);
    expect(found).toBeNull();
    expect(sim.params.stroke).toBe(2.2);
    expect(sim.params.counterweight).toBe(360);
  });

  it('proposes nothing under twice the fall, where the model gives more energy than the water brings', () => {
    const sim = ram({ deliveryHead: 12 });
    // the corner the search must stay out of: a setting of this site with an efficiency above 1
    expect(sim.sweep({ stroke: 1.6, counterweight: 400 }).etaD).toBeGreaterThan(1);
    const task = finish(sim.tuneTask());
    expect(task.lowHead).toBe(true);
    expect(task.result).toBeNull();
    expect(finish(ram({ deliveryHead: TUNE_MIN_HEAD_RATIO * 7.5 - 1 }).tuneTask()).lowHead).toBe(true);
    const lowest = tune({ deliveryHead: TUNE_MIN_HEAD_RATIO * 7.5 });
    expect(lowest.task.lowHead).toBe(false);
    expect(lowest.sim.state.etaD).toBeLessThanOrEqual(1);
  });

  it('never proposes more energy than the water brings, from twice the fall up', () => {
    for (const head of [15, 20, 40, 65])
      expect(tune({ deliveryHead: head }).sim.state.etaD, `${head} m`).toBeLessThanOrEqual(1);
  });

  it('restarts a ram that had run its tank dry, when water is back in it', () => {
    const sim = ram({ deliveryHead: 86, stroke: 4 });
    sim.set({ timeScale: 3600 });
    while (sim.state.status === 'running' && sim.state.simTime < 48 * 3600) sim.step(1 / 60);
    expect(sim.state.stallReason).toBe('tank');
    sim.step(0.1); // the spring puts water back
    sim.setValve(finish(sim.tuneTask()).result!);
    expect(sim.state.status).toBe('running');
    expect(sim.state.deliveredPerDay).toBeCloseTo(428, -0.4);
  });

  it('shows its figures at once, also while the simulation is paused', () => {
    const sim = ram({ deliveryHead: 100, running: false });
    sim.setValve(finish(sim.tuneTask()).result!);
    expect(sim.state.deliveredPerDay).toBeCloseTo(249, -0.4);
  });
});

describe('« too high for this setting » is said only when nothing arrives', () => {
  it('lights at 100 and 120 m with the valve as the lab opens', () => {
    for (const head of [100, 120]) {
      const { alarms } = ram({ deliveryHead: head }).state;
      expect(alarms).toContain('headHigh');
      expect(alarms).toContain('noDelivery');
    }
  });

  it('stays dark when water arrives above twelve times the fall (a longer stroke alone, or the tuned valve)', () => {
    const long = ram({ deliveryHead: 100, stroke: 4 });
    expect(long.state.deliveredPerDay).toBeGreaterThan(400);
    expect(long.state.alarms).not.toContain('headHigh');
    expect(tune({ deliveryHead: 120 }).sim.state.alarms).not.toContain('headHigh');
  });

  it('stays dark when the ram is stopped for another reason', () => {
    const sim = ram({ deliveryHead: 100 });
    sim.setDriveGate(false);
    expect(sim.state.alarms).toContain('gateClosed');
    expect(sim.state.alarms).not.toContain('headHigh');
  });
});

describe(
  'no quantity is delivered and called nothing: the search and the alarms count alike',
  { timeout: 60000 },
  () => {
    const said = (sim: RamSim) => Math.round(sim.state.deliveredPerDay);

    it.each<[string, Partial<RamParams>, number]>([
      ['124 m', { deliveryHead: 124 }, 14],
      ['125 m', { deliveryHead: 125 }, 6],
      ['a 1 L/min spring', { sourceFlow: 1 }, 1],
    ])('the tuned answer at %s (%o) gives %i L/day and no alarm says nothing arrives', (_, patch, litres) => {
      const { sim } = tune(patch);
      expect(said(sim)).toBe(litres);
      expect(sim.state.alarms).not.toContain('noDelivery');
      expect(sim.state.alarms).not.toContain('headHigh');
    });

    it('a hand setting too: the alarm lights exactly when the screens write 0 L', () => {
      for (let head = 84; head <= 88; head += 0.1) {
        const sim = ram({ deliveryHead: head });
        expect(sim.state.alarms.includes('noDelivery'), `${head.toFixed(1)} m, ${sim.state.deliveredPerDay} L`).toBe(
          said(sim) === 0,
        );
      }
      for (const stroke of [1.4, 1.5, 1.6]) {
        const sim = ram({ stroke });
        expect(sim.state.alarms.includes('noDelivery'), `${stroke} mm`).toBe(said(sim) === 0);
      }
    });
  },
);

describe('the visitor takes the valve over from a scenario', () => {
  it('stops the scripted turns of the stroke nut', () => {
    const sim = new RamSim();
    sim.applyScenario('stroke-nut');
    sim.holdValve();
    const stroke = sim.params.stroke;
    sim.set({ timeScale: 3600 });
    for (let i = 0; i < 600; i++) sim.step(1 / 60);
    expect(sim.params.stroke).toBe(stroke);
  });
});
