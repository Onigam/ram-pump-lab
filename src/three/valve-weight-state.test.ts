import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VALVE } from './dims';
import { createRamScene } from './ram/scene';
import { runningState, view } from './test-utils';
import { createValveScene } from './valve';

// The weight drawn is the one the simulation runs, in both worlds that show the valve (a tuned valve is much lighter).

describe('the weight in 3D is the one of the state', () => {
  for (const [world, create] of [
    ['valve', () => createValveScene()],
    ['ram', () => createRamScene()],
  ] as const) {
    it(`${world}: 140 g is drawn shorter than 360 g, with its label inside it`, () => {
      const scene = create();
      const run = (grams: number) => {
        const state = { ...runningState(), counterweight: grams };
        for (let i = 0; i < 90; i++) scene.update(state, 1 / 30, view());
        scene.scene.updateMatrixWorld(true);
        const body = new THREE.Box3().setFromObject(scene.scene.getObjectByName('counterweight-body')!);
        const label = scene.scene.getObjectByName('anchor-counterweight');
        return { body, label: label?.getWorldPosition(new THREE.Vector3()) };
      };
      const full = run(360);
      const light = run(140);
      const height = (b: THREE.Box3) => b.max.y - b.min.y;
      expect(height(full.body)).toBeCloseTo(VALVE.counterweightLength, 3);
      expect(height(light.body)).toBeCloseTo((VALVE.counterweightLength * 140) / 360, 3);
      expect(light.label!.y).toBeGreaterThan(light.body.min.y);
      expect(light.label!.y).toBeLessThan(light.body.max.y);
    });
  }
});
