/**
 * Runs inside the OpenFrontIO checkout (copied to its root by run.mjs): reads each scenario.json
 * in the folder given with OpenFront's own parser, as its editor's Import a scenario file does,
 * and checks the name is one a published map can have. Prints one JSON line per file.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ScenarioDocumentSchema } from './src/client/scenario/ScenarioDocument';
import { MapManifestSchema } from './packages/engine-api/src/game/MapManifest';

const dir = process.argv[2];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const out: Record<string, unknown> = { file };
  try {
    const raw = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    const parsed = ScenarioDocumentSchema.safeParse(raw);
    out.parsed = parsed.success;
    if (!parsed.success) out.error = parsed.error.message.slice(0, 600);
    else {
      const doc = parsed.data;
      out.name = doc.meta.name;
      out.size = `${doc.width} × ${doc.height}`;
      out.nations = doc.mapNations.length;
      out.withoutSpawn = doc.mapNations.filter((n) => n.spawn === null).length;
      out.mapName = MapManifestSchema.shape.name.safeParse(doc.meta.name).success;
    }
  } catch (e) {
    out.parsed = false;
    out.error = e instanceof Error ? e.message : String(e);
  }
  console.log(JSON.stringify(out));
}
