/*
 * FrontMapper -> TeamStats hand-off, receiving side (protocol version 1).
 * Drop this into map-creator.js and call it once on load. See docs/teamstats-handoff.md.
 *
 *   listenForFrontMapper({
 *     onMap: async (map) => {
 *       // map.imagePng: ArrayBuffer (OpenFront image.png), map.info: OpenFront info.json object,
 *       // map.name, map.folder, map.manifest, map.credits (Markdown), map.previewPng: ArrayBuffer
 *       await openOpenFrontMap(new Blob([map.imagePng], { type: "image/png" }), map.info, map.name);
 *     },
 *   });
 */
function listenForFrontMapper({
  onMap,
  allowedOrigins = ["https://h4ck3rpr0g4m3r.github.io"],
}) {
  const opener = window.opener;
  // Only when FrontMapper opened this tab.
  if (!opener || new URLSearchParams(location.search).get("from") !== "frontmapper") return;

  let done = false;
  window.addEventListener("message", async (e) => {
    // Only FrontMapper's own site, and only the tab that opened us.
    if (done || e.source !== opener || !allowedOrigins.includes(e.origin)) return;
    const msg = e.data;
    if (!msg || msg.type !== "frontmapper:map") return;
    const reply = (m) => opener.postMessage(m, e.origin);
    if (msg.version !== 1) return reply({ type: "frontmapper:error", message: "Unsupported FrontMapper version " + msg.version + "." });
    const map = msg.map;
    if (!map || !(map.imagePng instanceof ArrayBuffer) || typeof map.info !== "object") {
      return reply({ type: "frontmapper:error", message: "The map data is incomplete." });
    }
    done = true;
    // Confirm first: FrontMapper waits for this, loading a big map can take a while.
    reply({ type: "frontmapper:received", version: 1 });
    try { await onMap(map); }
    catch (err) { console.error("FrontMapper map failed to open", err); }
  });

  // The opener's origin can't be read from here; this message carries no data.
  opener.postMessage({ type: "frontmapper:ready", version: 1 }, "*");
}
