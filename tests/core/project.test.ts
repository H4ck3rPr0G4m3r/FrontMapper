import { describe, it, expect } from 'vitest';
import { LAND, createGrid } from '../../src/core/grid';
import { encodeImagePng } from '../../src/core/encode';
import { importOpenFrontMap, openProject, saveProject, type ProjectState } from '../../src/core/project';

describe('project files', () => {
  it('save/open round-trips the grid, metadata and nations', () => {
    const grid = createGrid(40, 20);
    grid.terrain[5] = LAND;
    grid.mag[5] = 9;
    const s: ProjectState = {
      id: 'p1',
      grid,
      meta: { name: 'Java', categories: ['asia'] },
      nations: [{ id: 'n', name: 'Jakarta', x: 5, y: 0, flag: 'id', source: 'city', lonLat: [106.8, -6.2] }],
      camera: { x: 20, y: 10, zoom: 2 },
      accepted: { islands: false, lakes: true },
    };
    const back = openProject(saveProject(s));
    expect(back.accepted).toEqual({ islands: false, lakes: true });
    expect(back.grid.terrain).toEqual(grid.terrain);
    expect(back.grid.mag).toEqual(grid.mag);
    expect(back.meta).toEqual(s.meta);
    expect(back.nations).toEqual(s.nations);
    expect(back.camera).toEqual(s.camera);
    expect(back.id).toBe('p1');
  });

  it('imports an OpenFront map folder', () => {
    const grid = createGrid(41, 22); // generator crops to 40x20
    for (let i = 0; i < 200; i++) grid.terrain[i] = LAND;
    const info = {
      id: 'SoutheastAsia', name: 'SoutheastAsia', translation_key: 'map.southeastasia', display_name: 'Southeast Asia',
      categories: ['asia'], author: 'Tristar', location: { lat: 12, lon: 113 },
      nations: [{ coordinates: [3, 2], name: 'Vietnam', flag: 'vn' }, { name: 'Random spawn' }],
    };
    const s = importOpenFrontMap(encodeImagePng(grid), JSON.stringify(info));
    expect([s.grid.width, s.grid.height]).toEqual([40, 20]);
    expect(s.meta).toMatchObject({ name: 'Southeast Asia', categories: ['asia'], author: 'Tristar', location: { lat: 12, lon: 113 } });
    expect(s.nations).toHaveLength(1);
    expect(s.nations[0]).toMatchObject({ name: 'Vietnam', x: 3, y: 2, flag: 'vn', source: 'custom' });
  });
});

describe('importOpenFrontMap guards', () => {
  const png = () => encodeImagePng(createGrid(16, 16));
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

  it('rejects garbage that is not a PNG', () => {
    expect(() => importOpenFrontMap(new Uint8Array([1, 2, 3, 4, 5]), '{}')).toThrow('image.png is not a PNG image');
  });

  it('rejects info.json that is not JSON or not an object', () => {
    expect(() => importOpenFrontMap(png(), '<html>')).toThrow('info.json is not valid JSON');
    expect(() => importOpenFrontMap(png(), '[1]')).toThrow('info.json is not a map description');
  });

  it('rejects a huge IHDR before decoding', () => {
    const bytes = new Uint8Array(33);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...be32(60000), ...be32(60000)]);
    expect(() => importOpenFrontMap(bytes, '{}')).toThrow(/million/);
  });

  it('drops nations with bad or out-of-range coordinates and counts them', () => {
    const info = JSON.stringify({
      name: 'x',
      nations: [
        { name: 'ok', coordinates: [3, 4] },
        { name: 'far', coordinates: [99, 4] },
        { name: 'neg', coordinates: [-1, 4] },
        { name: 'str', coordinates: ['a', 'b'] },
        { name: 'random' },
      ],
    });
    const report = { droppedNations: 0 };
    const p = importOpenFrontMap(png(), info, report);
    expect(p.nations.map((n) => n.name)).toEqual(['ok']);
    expect(report.droppedNations).toBe(3);
  });
});
