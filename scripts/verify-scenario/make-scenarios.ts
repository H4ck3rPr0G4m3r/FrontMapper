/**
 * scenario.json files for the OpenFront import check, built by the real export from the
 * generator fixture maps, with nations on a grid so some land in water, void or on islands
 * the generator deletes, plus flags, data credits and names OpenFront maps can't have as typed.
 */
import { MAPS } from '../verify-generator/make-fixtures';
import type { SourceId } from '../../src/core/credits';
import type { Nation } from '../../src/core/nations';
import { buildScenario } from '../../src/core/scenario';

export interface ScenarioFixture {
  file: string;
  bytes: Uint8Array;
  /** Nations FrontMapper exported without a spawn. */
  unplaced: number;
  nations: number;
}

const FLAGS = ['fi', 'jp', 'br', '', 'za'];
const NAMES = ['FM Blobs: Über-Map ★', 'FM Lakes', 'FM Void Lakes', 'FM Island Touching Void', 'Карта Шум'];
const SOURCES: SourceId[][] = [['osm', 'terrain-tiles', 'geoboundaries', 'geonames', 'natural-earth'], [], ['osm'], [], ['geonames']];

export function buildScenarioFixtures(): ScenarioFixture[] {
  return MAPS.map(([, make], k) => {
    const grid = make();
    const nations: Nation[] = [];
    for (let y = 1; y < 8; y++)
      for (let x = 1; x < 8; x++) {
        const i = nations.length;
        nations.push({ id: `n${k}-${i}`, name: i === 3 ? '' : `Nation ${i} ${'ÅÉ'[i % 2]}`, x: Math.floor((x * grid.width) / 8), y: Math.floor((y * grid.height) / 8), flag: FLAGS[i % FLAGS.length], source: 'custom' });
      }
    nations.push({ id: `n${k}-off`, name: 'Off the map', x: grid.width + 5, y: 0, flag: '', source: 'custom' });
    const r = buildScenario({ grid, meta: { name: NAMES[k], categories: [], description: 'Fixture for the OpenFront import check.' }, nations, sources: SOURCES[k] });
    return { file: `fixture-${k}.scenario.json`, bytes: r.bytes, unplaced: r.unplaced.length, nations: nations.length };
  });
}
