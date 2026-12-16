import { describe, it, expect } from 'vitest';
import { LAND, VOID, createGrid } from '../../src/core/grid';
import { buildScenario, scenarioProblems, SC_IMPASSABLE } from '../../src/core/scenario';
import type { Nation } from '../../src/core/nations';

/** 120x104 sea with a 60x40 island (mag 12), a void block, and a 1-cell island the generator deletes. */
function map() {
  const g = createGrid(120, 104);
  for (let y = 20; y < 60; y++) for (let x = 20; x < 80; x++) { g.terrain[y * 120 + x] = LAND; g.mag[y * 120 + x] = 12; }
  for (let y = 30; y < 34; y++) for (let x = 30; x < 34; x++) { g.terrain[y * 120 + x] = VOID; g.mag[y * 120 + x] = 0; }
  g.terrain[5 * 120 + 5] = LAND; // removed on export
  g.mag[40 * 120 + 50] = 30;
  return g;
}

const nation = (id: string, name: string, x: number, y: number, flag = ''): Nation => ({ id, name, x, y, flag, source: 'custom' });

function parse(bytes: Uint8Array) {
  return JSON.parse(new TextDecoder().decode(bytes));
}

describe('buildScenario', () => {
  it('writes a format 2 scenario document OpenFront imports', () => {
    const r = buildScenario({
      grid: map(),
      meta: { name: 'Kökar Sea!', categories: [], description: 'A small sea.' },
      nations: [nation('a', 'Jurmo', 25, 25, 'fi'), nation('b', 'Lonely', 5, 5), nation('c', '', 200, 200), nation('d', 'Wall', 31, 31)],
      sources: ['osm', 'geonames'],
    });
    const doc = parse(r.bytes);
    expect(doc.format).toBe(2);
    expect(doc.meta.name).toBe('Kokar Sea'); // a name OpenFront maps can have
    expect(doc.meta.name).toMatch(/^[a-zA-Z0-9\s().-]{1,29}$/);
    expect(doc.meta.description).toBe('A small sea.\n\nMap data: © OpenStreetMap contributors (ODbL); cities from GeoNames (CC BY 4.0).');
    expect(doc.terrain).toMatchObject({ width: 120, height: 104 });
    expect(doc.nations).toEqual([]);
    expect(doc.ownership).toEqual([0, 120 * 104]);
    expect(doc.structures).toEqual([]);
    expect(doc.config).toEqual({ difficulty: 'Medium', donateGold: false, donateTroops: false, infiniteGold: false, infiniteTroops: false, instantBuild: false });

    const tiles = Uint8Array.from(atob(doc.terrain.tiles), (c) => c.charCodeAt(0));
    expect(tiles.length).toBe(120 * 104);
    expect(tiles[0]).toBe(0); // water
    expect(tiles[25 * 120 + 25]).toBe(0x80 | 12);
    expect(tiles[40 * 120 + 50]).toBe(0x80 | 30);
    expect(tiles[31 * 120 + 31]).toBe(SC_IMPASSABLE);
    expect(tiles[5 * 120 + 5]).toBe(0); // the generator deletes 1-cell islands, so the custom map does too
    for (const b of tiles) expect(b === 0 || (b >= 0x80 && b <= 0x9f)).toBe(true);

    expect(doc.mapNations).toHaveLength(4);
    expect(doc.mapNations[0]).toMatchObject({ name: 'Jurmo', flag: 'fi', spawn: 25 * 120 + 25 });
    for (const n of doc.mapNations) expect(n.id).toMatch(/^[A-Za-z0-9]{8,10}$/);
    expect(new Set(doc.mapNations.map((n: { id: string }) => n.id)).size).toBe(4);
    // Not land after export: deleted island, off the map, impassable. Exported without a spawn, never on bad terrain.
    expect(doc.mapNations.slice(1).map((n: { spawn: number | null }) => n.spawn)).toEqual([null, null, null]);
    expect(doc.mapNations[2]).toMatchObject({ name: 'Nation 3', flag: null });
    expect(r.unplaced).toEqual(['Lonely', 'Nation 3', 'Wall']);
  });

  it('gives a nation the same id on every export', () => {
    const input = { grid: map(), meta: { name: 'Same', categories: [] }, nations: [nation('stable-uuid', 'A', 25, 25)], sources: [] };
    expect(parse(buildScenario(input).bytes).mapNations[0].id).toBe(parse(buildScenario(input).bytes).mapNations[0].id);
  });

  it('crops to multiples of 4 as the generator does', () => {
    const g = createGrid(103, 106);
    const doc = parse(buildScenario({ grid: g, meta: { name: 'Odd', categories: [] }, nations: [], sources: [] }).bytes);
    expect(doc.terrain).toMatchObject({ width: 100, height: 104 });
    expect(atob(doc.terrain.tiles).length).toBe(100 * 104);
  });

  it('keeps the description within 1000 characters, credits first to survive', () => {
    const doc = parse(buildScenario({ grid: map(), meta: { name: 'Long', categories: [], description: 'x'.repeat(2000) }, nations: [], sources: ['osm'] }).bytes);
    expect(doc.meta.description.length).toBeLessThanOrEqual(1000);
    expect(doc.meta.description).toMatch(/OpenStreetMap contributors \(ODbL\)\.$/);
  });

  it('refuses maps OpenFront cannot host', () => {
    expect(() => buildScenario({ grid: createGrid(5004, 200), meta: { name: 'Big', categories: [] }, nations: [], sources: [] })).toThrow(/at most 5000/);
  });
});

describe('scenarioProblems', () => {
  it('names each limit', () => {
    expect(scenarioProblems(1000, 500, 10, 'Fine')).toEqual([]);
    expect(scenarioProblems(10000, 5000, 10, 'X')[0]).toMatch(/at most 5000 px a side, and this one is 10000 × 5000/);
    expect(scenarioProblems(96, 500, 10, 'X')[0]).toMatch(/at least 100/);
    expect(scenarioProblems(1000, 500, 401, 'X')[0]).toMatch(/up to 400 nations/);
    expect(scenarioProblems(1000, 500, 0, '  ')[0]).toMatch(/name/);
    expect(scenarioProblems(5003, 5003, 0, 'X')).toEqual([]); // cropped to 5000
  });
});
