import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VALVE } from './dims';
import { createValveScene } from './valve';

// Film need 9: a lighter valve is seen. The weight is the same bar cut to the length of its mass; the lock nut stays on it.

describe('the counterweight follows its mass', () => {
  const model = createValveScene().model;
  const box = (name: string): THREE.Box3 => {
    model.root.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(model.root.getObjectByName(name)!);
  };
  const height = (b: THREE.Box3): number => b.max.y - b.min.y;

  it('is the bar of the video at 360 g and 140/360 of it at 140 g, its foot on the stroke nut', () => {
    model.setCounterweight(360);
    const full = box('counterweight-body');
    expect(height(full)).toBeCloseTo(VALVE.counterweightLength, 3);
    model.setCounterweight(140);
    const light = box('counterweight-body');
    expect(model.weightLength()).toBeCloseTo((VALVE.counterweightLength * 140) / 360, 6);
    expect(height(light)).toBeCloseTo((VALVE.counterweightLength * 140) / 360, 3);
    // the foot has not moved: it rests on the stroke nut
    expect(light.min.y).toBeCloseTo(full.min.y, 5);
    expect(light.min.y - box('stroke-nut-body').max.y).toBeLessThan(0.001);
  });

  it('keeps the lock nut on the weight at every mass', () => {
    for (const grams of [360, 250, 140, 60]) {
      model.setCounterweight(grams);
      const gap = box('lock-nut-body').min.y - box('counterweight-body').max.y;
      expect(Math.abs(gap), `${grams} g`).toBeLessThan(0.001);
    }
    model.setCounterweight(360);
  });

  it('eases to a new mass when it is given a time step, and draws no weight longer than the rod allows', () => {
    model.setCounterweight(360);
    model.setCounterweight(140, 1 / 30);
    expect(model.weightLength()).toBeLessThan(VALVE.counterweightLength);
    expect(model.weightLength()).toBeGreaterThan((VALVE.counterweightLength * 140) / 360);
    model.setCounterweight(1000);
    expect(model.weightLength()).toBeCloseTo(VALVE.counterweightLength, 6);
  });
});
