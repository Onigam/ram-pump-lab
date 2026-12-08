import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getLang, setLang } from '@onigam/lab-kit/i18n';
import type { AppContext } from '@onigam/lab-kit/ui';
import { t, type UiKey } from '../i18n/ui';
import { RamSim } from '../sim/engine';
import { SCENARIO_IDS } from '../sim/presets';
import {
  headPatches,
  HEADS,
  KEY_READOUTS,
  MORE_READOUTS,
  panelPatches,
  pumpQueues,
  SCENARIO_CAPTION_KEYS,
  SCENARIO_KEYS,
  STROKES,
  strokePatches,
  SWEEP_BUDGET_MS,
  WEIGHTS,
  type CurveJob,
} from './model';
import { SimPanel } from './sim';
import { FakeElement, installFakeDom } from './test-dom';

// The simulation panel rendered by a stand-in for the DOM: what it opens on, how the figures are grouped, what the chips
// say, how the curves are computed, in both languages. The wording itself is held by strings.test.ts.

beforeAll(() => installFakeDom());
afterEach(() => setLang('fr'));

interface Fixture {
  sim: RamSim;
  panel: SimPanel;
  root: FakeElement;
}

function open(lang: 'fr' | 'en' = 'fr', sim = new RamSim('valve-1')): Fixture {
  setLang(lang);
  const ctx = { sim, ui: { scene: 'ram' }, gotoScene: () => undefined } as unknown as AppContext<RamSim>;
  const panel = new SimPanel(ctx);
  panel.render();
  return { sim, panel, root: panel.el as unknown as FakeElement };
}

/** A string as the panel shows it (the kit adds the fixed spaces of French typography when it resolves a text). */
const str = (key: string, lang: 'fr' | 'en' = 'fr'): string => {
  const before = getLang();
  setLang(lang);
  const text = t(key as UiKey);
  setLang(before);
  return text;
};
const buttons = (root: FakeElement): FakeElement[] => root.find('button');
const button = (root: FakeElement, label: string): FakeElement => {
  const found = buttons(root).find((b) => b.textContent === label);
  if (!found) throw new Error(`no button « ${label} »`);
  return found;
};
/** The titles of the blocks, in reading order: eyebrows and the summary of every section. */
const outline = (root: FakeElement): string[] =>
  root
    .all()
    .filter((e) => e.classList.contains('eyebrow') || e.tagName === 'summary')
    .map((e) => e.textContent);
const cells = (grid: FakeElement): string[] => grid.find('div.readout').map((c) => c.textContent);

describe('the simulation panel opens on its purpose and the story, then the cycle, before the figures', () => {
  it('reads in the order intro → story → cycle → scenarios → figures → site → ram → calculator → charts', () => {
    const { root } = open();
    const titles = outline(root);
    const at = (title: string) => {
      const i = titles.findIndex((x) => x.startsWith(title));
      expect(i, `« ${title} » in ${JSON.stringify(titles)}`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = [
      str('simTitle'),
      str('story'),
      str('secCycle'),
      str('scenarios'),
      str('readouts'),
      str('moreFigures'),
      str('readFigures'),
      str('secSite'),
      str('secRam'),
      str('secSize'),
      str('chartScope'),
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const text = root.textContent;
    expect(text).toContain(str('simIntro'));
    expect(text).toContain(str('presetHint'));
  });

  it('shows the three valves of the video as chips, the present one lit, and a disabled "Custom" chip', () => {
    const { root, sim } = open();
    const chips = [str('presetValve3'), str('presetValve2'), str('presetValve1'), str('custom')].map((l) =>
      button(root, l),
    );
    expect(chips[2].classList.contains('is-on')).toBe(true);
    expect(chips[0].classList.contains('is-on')).toBe(false);
    expect(chips[3].disabled).toBe(true);
    // editing a site value leaves the story: "Custom" lights up at the next refresh
    sim.set({ fall: 9 });
    const fixture = open('fr', sim);
    expect(button(fixture.root, str('custom')).classList.contains('is-on')).toBe(true);
    expect(button(fixture.root, str('presetValve1')).classList.contains('is-on')).toBe(false);
  });

  it('choosing the n°3 valve speeds time up like a scenario, and never slows a faster pace', () => {
    const { root, sim } = open();
    button(root, str('presetValve3')).click();
    expect(sim.params.preset).toBe('valve-3');
    expect(sim.params.timeScale).toBe(600);
    sim.set({ timeScale: 3600 });
    button(root, str('presetValve2')).click();
    expect(sim.params.timeScale).toBe(3600);
  });
});

describe('the figures are grouped: six main ones, nine behind "More figures"', () => {
  it('shows the six main figures and keeps the nine others in a collapsed section', () => {
    const { root } = open();
    const main = cells(root.find('div.readouts')[0]);
    expect(main).toHaveLength(KEY_READOUTS.length);
    for (const d of KEY_READOUTS)
      expect(
        main.some((c) => c.startsWith(str(d.key as string))),
        d.key,
      ).toBe(true);
    const more = root.find('details').find((d) => d.find('summary')[0]?.textContent === str('moreFigures'));
    expect(more, 'the More figures section').toBeDefined();
    expect(more?.open).toBe(false);
    const nine = cells(more!.find('div.readouts')[0]);
    expect(nine).toHaveLength(MORE_READOUTS.length);
    for (const d of MORE_READOUTS)
      expect(
        nine.some((c) => c.startsWith(str(d.key as string))),
        d.key,
      ).toBe(true);
  });

  it('keeps the section open or closed when the panel is rendered again', () => {
    const { root, panel } = open();
    const section = (title: string) =>
      root.find('details').find((d) => d.find('summary')[0]?.textContent === title) as FakeElement;
    const more = section(str('moreFigures'));
    more.open = true;
    more.dispatch('toggle');
    const help = section(str('readFigures'));
    help.open = true;
    help.dispatch('toggle');
    panel.render(); // a change of language or of a control rebuilds the panel
    expect(section(str('moreFigures')).open).toBe(true);
    expect(section(str('readFigures')).open).toBe(true);
    expect(section(str('secCycle')).open).toBe(true);
    section(str('moreFigures')).open = false;
    section(str('moreFigures')).dispatch('toggle');
    panel.render();
    expect(section(str('moreFigures')).open).toBe(false);
  });

  it('explains the figures in a "Reading the figures" section, one paragraph per idea', () => {
    for (const lang of ['fr', 'en'] as const) {
      const { root } = open(lang);
      const help = root.find('details').find((d) => d.find('summary')[0]?.textContent === str('readFigures', lang));
      expect(help, lang).toBeDefined();
      const paragraphs = help!.find('p');
      expect(paragraphs.length, lang).toBeGreaterThanOrEqual(5);
      // every figure is explained under its own label (the per-day figure is explained with the per-minute one)
      for (const d of [...KEY_READOUTS, ...MORE_READOUTS].filter((x) => x.key !== 'liveDeliveredDay')) {
        const label = str(d.key as string, lang);
        expect(help!.textContent, `${lang}: ${label}`).toContain(label);
      }
    }
  });

  it('shows the pressure peak of the last stroke, not the instantaneous sawtooth that flickers between 0 and 7 bar', () => {
    const { root, sim, panel } = open();
    for (let i = 0; i < 180; i++) sim.step(1 / 60); // 3 s: several strokes
    const peaks: number[] = [];
    for (let i = 0; i < 40; i++) {
      sim.step(0.2); // five times a second, as the panel samples
      panel.tick(0.2, true);
      const cell = root
        .find('div.readouts')
        .flatMap(cells)
        .find((c) => c.startsWith(str('livePeak')));
      expect(cell, 'the pressure peak cell').toBeDefined();
      peaks.push(
        Number(
          cell!
            .slice(str('livePeak').length)
            .replace(',', '.')
            .replace(/[^\d.]/g, ''),
        ),
      );
    }
    expect(Math.min(...peaks)).toBeGreaterThan(5);
    expect(Math.max(...peaks) - Math.min(...peaks)).toBeLessThan(0.3);
  });
});

describe('the scenarios say what to look at', () => {
  it('shows a prompt first, then the caption of the last scenario clicked, and lights its chip', () => {
    const { root, sim } = open();
    expect(root.textContent).toContain(str('scenarioPrompt'));
    for (const id of SCENARIO_IDS) {
      const key = SCENARIO_CAPTION_KEYS[id] as string;
      const name = str(SCENARIO_KEYS[id]);
      button(root, name).click();
      const fresh = root; // render() rebuilds the children of the same root element
      expect(fresh.textContent, id).toContain(str(key));
      expect(button(fresh, name).classList.contains('is-on'), id).toBe(true);
      expect(sim.params.preset, id).toBe('custom');
    }
  });

  it('forgets the caption when a preset is chosen', () => {
    const { root } = open();
    button(root, str('scenarioWaterLogged')).click();
    expect(root.textContent).toContain(str('capWaterLogged'));
    button(root, str('presetValve1')).click();
    expect(root.textContent).not.toContain(str('capWaterLogged'));
    expect(root.textContent).toContain(str('scenarioPrompt'));
  });

  it('is written in English too, with the same structure', () => {
    const { root } = open('en');
    button(root, str('scenarioPlasticPipe', 'en')).click();
    expect(root.textContent).toContain(str('capPlasticPipe', 'en'));
    expect(root.textContent).toContain(str('simIntro', 'en'));
    expect(buttons(root).map((b) => b.textContent)).toContain(str('presetValve3', 'en'));
    expect(root.textContent).not.toMatch(/n°/);
    expect(root.textContent).toContain('No.');
  });
});

describe('tune the valve to the spring, from the panel', { timeout: 30000 }, () => {
  /** Frames until the search is over. */
  const frames = (f: Fixture): number => {
    const busy = () => (f.panel as unknown as { tuning: unknown }).tuning !== null;
    let n = 0;
    for (; busy() && n < 5000; n++) f.panel.tick(1 / 60);
    return n;
  };
  const at = (lang: 'fr' | 'en', head: number): Fixture => {
    const sim = new RamSim('valve-1');
    sim.set({ deliveryHead: head });
    sim.solve();
    sim.set({});
    return open(lang, sim);
  };
  /** The text with plain spaces (the kit puts fixed spaces before units and French punctuation). */
  const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');
  const specs = (root: FakeElement): Record<string, string> => {
    const dl = root.find('dl')[0];
    const dt = dl.find('dt').map((e) => plain(e.textContent));
    const dd = dl.find('dd').map((e) => plain(e.textContent));
    return Object.fromEntries(dt.map((k, i) => [k, dd[i]]));
  };

  it('at 100 m: one click sets 6.1 mm and 180 g, over several frames, and says what it gives, in both languages', () => {
    for (const lang of ['fr', 'en'] as const) {
      const f = at(lang, 100);
      expect(f.root.textContent).toContain(str('statusNoDelivery', lang));
      expect(f.root.textContent).toContain(str('tuneHint', lang));
      button(f.root, str('tuneAction', lang)).click();
      expect(button(f.root, str('tuneAction', lang)).disabled).toBe(true);
      frames(f);
      f.panel.tick(0, true);
      expect(f.sim.params.stroke).toBeCloseTo(6.1, 6);
      expect(f.sim.params.counterweight).toBe(180);
      expect(button(f.root, str('tuneAction', lang)).disabled).toBe(false);
      const text = plain(f.root.textContent);
      expect(text).toContain(lang === 'fr' ? 'course 6,1 mm, poids 180 g' : 'stroke 6.1 mm, weight 180 g');
      expect(text).toContain(lang === 'fr' ? '249 L par jour à 100 m' : '249 L a day at 100 m');
      expect(text).not.toContain(str('statusNoDelivery', lang));
      // another height: the answer was for 100 m, it goes
      f.sim.set({ deliveryHead: 101 });
      f.panel.tick(1, true);
      expect(plain(f.root.textContent)).not.toContain(lang === 'fr' ? 'course 6,1 mm' : 'stroke 6.1 mm');
    }
  });

  it('gives up when the site is changed while it searches', () => {
    const f = at('en', 103); // a height nobody has solved yet: the search takes many frames
    button(f.root, str('tuneAction', 'en')).click();
    f.panel.tick(1 / 60);
    f.sim.set({ deliveryHead: 110 });
    f.panel.tick(1 / 60);
    expect(frames(f)).toBe(0);
    expect(f.sim.params.stroke).toBe(2.2);
    expect(button(f.root, str('tuneAction', 'en')).disabled).toBe(false);
  });

  it('says why when it proposes nothing', () => {
    const high = at('en', 150);
    button(high.root, str('tuneAction', 'en')).click();
    frames(high);
    expect(plain(high.root.textContent)).toContain('No setting of this valve lifts water to 150 m');
    const low = at('en', 12);
    button(low.root, str('tuneAction', 'en')).click();
    frames(low);
    expect(plain(low.root.textContent)).toContain('under twice the fall');
    expect(low.sim.params.stroke).toBe(2.2);
  });

  it('the calculator names what its textbook figure assumes, beside what the simulated ram does on the same site', () => {
    const f = at('en', 100);
    const textbook = 'Textbook delivery (η 0.60)';
    const live = plain(str('sizeDeliveryLive', 'en'));
    expect(specs(f.root)[textbook]).toBe('486 L/day');
    expect(specs(f.root)[live]).toBe('0 L/day');
    expect(f.root.textContent).toContain(str('sizeAssumption', 'en'));
    expect(f.root.textContent).not.toContain('simulation’s η');
    button(f.root, str('tuneAction', 'en')).click();
    frames(f);
    f.panel.tick(1, true);
    expect(specs(f.root)[textbook]).toBe('486 L/day');
    expect(specs(f.root)[live]).toBe('249 L/day');
    // another site in the simulation than in the calculator: no line that would mix the two
    f.sim.set({ deliveryHead: 80 });
    f.panel.tick(1, true);
    expect(specs(f.root)[live]).toBeUndefined();
  });

  it('at the video’s site the live line reads what the simulation reads, 500 L a day, not 563', () => {
    const f = open('en');
    const live = specs(f.root)[plain(str('sizeDeliveryLive', 'en'))];
    expect(live).toBe(`${Math.round(f.sim.state.deliveredPerDay)} L/day`);
    expect(Math.abs(f.sim.state.deliveredPerDay - 500)).toBeLessThan(5);
  });
});

describe('the curves are computed a few milliseconds at a time', () => {
  it('start at once the first time and finish within a few seconds of frames, with the placeholder in between', () => {
    const { panel, root } = open();
    const sweeps = panel as unknown as {
      sweepHead: { queue: unknown[] };
      sweepStroke: { queue: unknown[] };
      sweepTrace: { queue: unknown[] };
    };
    const pending = () =>
      sweeps.sweepHead.queue.length + sweeps.sweepStroke.queue.length + sweeps.sweepTrace.queue.length;
    expect(pending()).toBeGreaterThan(0);
    expect(root.textContent).toContain(str('computing'));
    let frames = 0;
    while (pending() > 0 && frames < 4000) {
      panel.tick(1 / 60);
      frames += 1;
    }
    expect(pending()).toBe(0);
    panel.tick(1, true);
    expect(root.textContent).not.toContain(str('computing'));
  });

  it('answer a panel opened again from the cache: nothing left to compute after one frame', () => {
    const first = open();
    for (let i = 0; i < 4000 && first.panel['sweepHead' as never]; i++) {
      first.panel.tick(1 / 60);
      const q = first.panel as unknown as { sweepHead: { queue: unknown[] }; sweepStroke: { queue: unknown[] } };
      if (q.sweepHead.queue.length + q.sweepStroke.queue.length === 0) break;
    }
    const again = open('fr', first.sim);
    again.panel.tick(1 / 60);
    const q = again.panel as unknown as {
      sweepHead: { queue: unknown[] };
      sweepStroke: { queue: unknown[] };
      sweepTrace: { queue: unknown[] };
    };
    expect(q.sweepHead.queue.length + q.sweepStroke.queue.length + q.sweepTrace.queue.length).toBe(0);
  });

  it('are all cached by a prefetch at idle time, so that the panel then opens with nothing left to compute', () => {
    vi.useFakeTimers();
    try {
      const sim = new RamSim('valve-1');
      sim.set({ fall: 9.5, driveLength: 31 }); // a site nobody solved in this file yet
      const patches = panelPatches();
      expect(patches).toHaveLength(HEADS.length * 3 + STROKES.length);
      sim.prefetch(patches);
      expect(sim.prefetchPending).toBeGreaterThan(0);
      for (let i = 0; i < 2000 && sim.prefetchPending > 0; i++) vi.advanceTimersByTime(16);
      expect(sim.prefetchPending).toBe(0);
      expect(patches.every((patch) => sim.isSweepCached(patch))).toBe(true);
      // the panel asks for exactly these solves
      expect(headPatches().length).toBe(HEADS.length * 3);
      expect(strokePatches('weight')).toHaveLength(WEIGHTS.length);
      const { panel } = open('fr', sim);
      panel.tick(1 / 60);
      const q = panel as unknown as { sweepHead: { queue: unknown[] }; sweepStroke: { queue: unknown[] } };
      expect(q.sweepHead.queue.length + q.sweepStroke.queue.length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a frame short: a tick with every curve to compute stays within a few budgets of work', () => {
    const sim = new RamSim('valve-1');
    sim.set({ fall: 8.5, driveLength: 23 }); // settings nobody has solved yet
    const { panel } = open('fr', sim);
    const t0 = performance.now();
    panel.tick(1 / 60);
    const first = performance.now() - t0;
    // one slice of 4 ms, plus the trace of the stroke (one whole solve, a few ms) and some rounding: far less than the
    // 40 sweeps (≈ 300 ms) that used to run before the first frame was released
    expect(first).toBeLessThan(120);
  });
});

describe('pumpQueues (the time budget of a frame)', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, spend: (ms: number) => (t += ms) };
  };

  it('runs the jobs of the first non-empty queue first, and stops when the budget is spent', () => {
    const c = clock();
    const log: string[] = [];
    const job =
      (name: string, cost: number): CurveJob =>
      () => {
        log.push(name);
        c.spend(cost);
        return true;
      };
    const a = [job('a1', 1), job('a2', 1)];
    const b = [job('b1', 1)];
    const done = pumpQueues([a, b], 4, c.now);
    expect(log).toEqual(['a1', 'a2', 'b1']);
    expect(done).toBe(3);
    const slow = [job('s1', 3), job('s2', 3)];
    log.length = 0;
    pumpQueues([slow], 4, c.now);
    expect(log).toEqual(['s1', 's2']); // the second starts at 3 ms < 4 ms, then the budget is gone
    const many = [job('m1', 5), job('m2', 5)];
    log.length = 0;
    pumpQueues([many], 4, c.now);
    expect(log).toEqual(['m1']); // always one, then over budget: stop
    expect(many).toHaveLength(1);
  });

  it('keeps an unfinished job at the head of its queue and gives it the time that is left', () => {
    const c = clock();
    const budgets: number[] = [];
    let slices = 0;
    const q: CurveJob[] = [
      (budget) => {
        budgets.push(budget);
        c.spend(budget);
        return ++slices >= 3;
      },
    ];
    pumpQueues([q], SWEEP_BUDGET_MS, c.now);
    expect(q).toHaveLength(1);
    expect(budgets).toEqual([SWEEP_BUDGET_MS]);
    pumpQueues([q], SWEEP_BUDGET_MS, c.now);
    pumpQueues([q], SWEEP_BUDGET_MS, c.now);
    expect(q).toHaveLength(0);
  });

  it('does nothing and costs nothing when every queue is empty', () => {
    expect(pumpQueues([[], []], 4)).toBe(0);
  });
});

describe('the part-test lines', () => {
  it('are shown under the buttons of a sheet (partActions), in both languages', async () => {
    vi.stubGlobal('window', { devicePixelRatio: 1, setTimeout });
    const { partActions } = await import('../part-actions');
    for (const lang of ['fr', 'en'] as const) {
      setLang(lang);
      const sim = new RamSim('valve-1');
      const ctx = { sim } as unknown as AppContext<RamSim>;
      for (const [id, key] of [
        ['air-chamber', 'hintAirChamber'],
        ['snifter', 'hintSnifter'],
        ['waste-valve', 'hintWasteValve'],
        ['drive-gate-valve', 'hintDriveGate'],
        ['tank-drain', 'hintTankDrain'],
        ['stroke-nut', 'hintStrokeNut'],
      ] as const) {
        const items = partActions(ctx, { id } as never) as unknown as FakeElement[];
        expect(items.length, id).toBeGreaterThanOrEqual(2);
        const hint = items[items.length - 1];
        expect(hint.tagName, id).toBe('p');
        expect(hint.classList.contains('hint'), id).toBe(true);
        expect(hint.textContent, `${id} ${lang}`).toBe(str(key, lang));
        expect(
          items.slice(0, -1).every((b) => b.tagName === 'button'),
          id,
        ).toBe(true);
      }
      // a part with no test has no line
      expect(partActions(ctx, { id: 'spring' } as never)).toHaveLength(0);
    }
    vi.unstubAllGlobals();
    installFakeDom();
  });
});

describe('what the review of 8/12 found in the panel', { timeout: 60000 }, () => {
  const plain = (text: string): string => text.replace(/[  ]/g, ' ');
  const busy = (f: Fixture) => (f.panel as unknown as { tuning: unknown }).tuning !== null;
  const run = (f: Fixture): void => {
    for (let n = 0; busy(f) && n < 5000; n++) f.panel.tick(1 / 60);
    f.panel.tick(1, true);
  };
  const at = (patch: Parameters<RamSim['set']>[0] = {}): Fixture => {
    const sim = new RamSim('valve-1');
    sim.set(patch);
    sim.solve();
    sim.set({});
    return open('en', sim);
  };
  const press = (f: Fixture, label: string) => button(f.root, str(label, 'en')).click();
  const text = (f: Fixture) => plain(f.root.textContent);
  const has = (f: Fixture, key: string) => text(f).includes(plain(str(key, 'en')));

  it('at 125 m the answer of 6 L is not contradicted', () => {
    const f = at({ deliveryHead: 125 });
    press(f, 'tuneAction');
    run(f);
    expect(text(f)).toContain('6 L a day at 125 m');
    expect(has(f, 'statusNoDelivery')).toBe(false);
  });

  it('once the search has found nothing, the status no longer sends back to the button', () => {
    const f = at({ deliveryHead: 140 });
    expect(has(f, 'statusNoDeliveryTry')).toBe(true);
    press(f, 'tuneAction');
    run(f);
    expect(has(f, 'statusNoDelivery')).toBe(true);
    expect(has(f, 'statusNoDeliveryTry')).toBe(false);
  });

  it.each([
    ['a scenario', 'scenarioHeavyWeight', { stroke: 2.2, counterweight: 720 }],
    ['a preset', 'presetValve1', { stroke: 2.2, counterweight: 360 }],
  ])('%s chosen during the search keeps its own setting', (_, chip, setting) => {
    const f = at({ deliveryHead: 107 });
    press(f, 'tuneAction');
    f.panel.tick(1 / 60);
    const label = plain(str(chip, 'en'));
    buttons(f.root)
      .find((b) => plain(b.textContent) === label)!
      .click();
    run(f);
    expect(f.sim.params).toMatchObject(setting);
  });

  it('a weight moved during the search keeps the visitor’s weight', () => {
    const f = at({ deliveryHead: 108 });
    press(f, 'tuneAction');
    f.panel.tick(1 / 60);
    f.sim.set({ counterweight: 500 });
    run(f);
    expect(f.sim.params.counterweight).toBe(500);
  });

  it('drops the caption of a scenario after tuning, but not the one that asks for it', () => {
    for (const [id, kept] of [
      ['plastic-pipe', false],
      ['water-logged', false],
      ['high-lift', true],
    ] as const) {
      const f = at();
      const label = plain(str(SCENARIO_KEYS[id], 'en'));
      buttons(f.root)
        .find((b) => plain(b.textContent) === label)!
        .click();
      press(f, 'tuneAction');
      run(f);
      expect(has(f, SCENARIO_CAPTION_KEYS[id]), id).toBe(kept);
    }
  });

  it('writes no daily figure for a ram that does not deliver it', () => {
    const f = at();
    press(f, 'tuneAction');
    run(f);
    expect(text(f)).toContain('786 L a day');
    f.sim.setDriveGate(false);
    f.panel.tick(1, true);
    expect(text(f)).not.toContain('786 L a day');
    expect(text(f)).toContain('The ram is stopped');
  });

  it('on the video’s site, sets the model’s figure beside the real 500 L', () => {
    const f = at();
    press(f, 'tuneAction');
    run(f);
    // the real figure is said once, under the button; the answer only says why the model gives more
    expect(text(f).split('500 L a day there')).toHaveLength(2);
    expect(text(f)).toContain('That is more than the real ram');
    expect(text(f).split('never tried on that ram')).toHaveLength(2);
    const shortPipe = at({ driveLength: 8 });
    press(shortPipe, 'tuneAction');
    run(shortPipe);
    expect(text(shortPipe)).not.toContain('That is more than the real ram');
    const higher = at({ deliveryHead: 86 });
    press(higher, 'tuneAction');
    run(higher);
    expect(text(higher)).not.toContain('That is more than the real ram');
    expect(has(higher, 'tuneHint')).toBe(true);
  });

  it('says what the simulation could not take from the calculator, and still shows its ram', () => {
    const f = at();
    (f.panel as unknown as { size: { source: number } }).size.source = 60;
    press(f, 'sizeApply');
    f.panel.tick(1, true);
    expect(f.sim.params.sourceFlow).toBe(40);
    expect(text(f)).toContain('Values used: Spring flow = 40.0 L/min');
    expect(text(f)).toContain(plain(str('sizeDeliveryLive', 'en')));
  });
});
