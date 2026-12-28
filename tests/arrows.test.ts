import { describe, expect, it } from 'vitest';
import { downhill } from '../web/src/live/arrows.ts';

// ground that falls 5 m for every 100 m east; z is minus north
const slope = (x: number) => 100 - x * 0.05;
const east = [0, 0, 100, 0, 200, 0], west = [200, 0, 100, 0, 0, 0];

describe('one-way arrows', () => {
  it('points along a tagged trail that descends', () => expect(downhill([east], slope)).toEqual([east]));
  it('draws none when the tagged direction climbs: a climb, or a line drawn backwards', () => expect(downhill([west], slope)).toEqual([]));
  it('draws none on a loop that comes back to its height', () => expect(downhill([[0, 0, 200, 0, 200, 100, 0, 100, 0, 0]], slope)).toEqual([]));
  it('turns each line of a listed trail to its lower end', () => expect(downhill([west, east], slope, true)).toEqual([east, east]));
  it('leaves out a listed line too flat to tell', () => expect(downhill([[0, 0, 0, 100]], slope, true)).toEqual([]));
});
