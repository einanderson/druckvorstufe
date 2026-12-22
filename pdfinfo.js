"use strict";
/*
 * Reads page boxes from a PDF without libraries: page count, TrimBox/BleedBox/MediaBox (with inheritance), /Rotate.
 * Handles plain objects and compressed object streams (/ObjStm, FlateDecode via DecompressionStream) and incremental
 * updates (later definitions win). Does not render or decrypt anything.
 *
 * Result: { pages: [{ w, h, bleed: { top, bottom, left, right }, hasTrim, hasBleed, rotate, media: { w, h } }], encrypted }
 * w/h = trim size in mm as displayed (after /Rotate); bleed = BleedBox beyond the TrimBox per displayed edge, in mm.
 */
const PdfInfo = (() => {
  const MM = 25.4 / 72;
  const latin1 = new TextDecoder("latin1");   // one char per byte, so string offsets equal byte offsets

  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("Browser zu alt (keine Entpackfunktion).");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Stream data of an object whose body starts at bodyStart; null if it has no stream. */
  function streamData(bytes, s, dictEnd) {
    let i = dictEnd + "stream".length;
    if (s[i] === "\r") i++;
    if (s[i] === "\n") i++;
    const end = s.indexOf("endstream", i);
    if (end < 0) return null;
    let e = end;
    if (s[e - 1] === "\n") e--;
    if (s[e - 1] === "\r") e--;
    return bytes.subarray(i, e);
  }

  async function collectObjects(bytes, s) {
    const found = [];   // { pos, num, body }
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    const streams = [];
    while ((m = re.exec(s))) {
      const start = m.index + m[0].length;
      const endobj = s.indexOf("endobj", start);
      const streamKw = s.indexOf("stream", start);
      const hasStream = streamKw >= 0 && (endobj < 0 || streamKw < endobj);
      const end = hasStream ? streamKw : (endobj < 0 ? s.length : endobj);
      const body = s.slice(start, end);
      found.push({ pos: m.index, num: +m[1], body });
      if (hasStream && /\/Type\s*\/ObjStm\b/.test(body)) streams.push({ pos: m.index, body, data: streamData(bytes, s, streamKw) });
      re.lastIndex = hasStream ? Math.max(start, (s.indexOf("endstream", streamKw) + 1) || start) : Math.max(start, endobj);
    }
    for (const st of streams) {
      if (!st.data) continue;
      let data = st.data;
      if (/\/Filter\s*\/FlateDecode\b|\/Filter\s*\[\s*\/FlateDecode\s*\]/.test(st.body)) {
        try { data = await inflate(data); } catch (e) { continue; }   // encrypted or broken
      } else if (/\/Filter/.test(st.body)) continue;
      const t = latin1.decode(data);
      const n = +(/\/N\s+(\d+)/.exec(st.body) || [])[1], first = +(/\/First\s+(\d+)/.exec(st.body) || [])[1];
      if (!(n > 0) || !(first >= 0)) continue;
      const head = t.slice(0, first).trim().split(/\s+/).map(Number);
      for (let k = 0; k < n; k++) {
        const num = head[2 * k], off = head[2 * k + 1], next = k + 1 < n ? head[2 * k + 3] : t.length - first;
        found.push({ pos: st.pos + 0.5, num, body: t.slice(first + off, first + next) });
      }
    }
    found.sort((a, b) => a.pos - b.pos);
    const objs = new Map();
    for (const o of found) objs.set(o.num, o.body);   // later definitions win
    return objs;
  }

  const refRe = /^\s*(\d+)\s+\d+\s+R/;
  function resolve(objs, v, depth = 0) {
    const m = v && refRe.exec(v);
    if (!m || depth > 8) return v;
    return resolve(objs, objs.get(+m[1]) || "", depth + 1);
  }
  /** Raw value of /Key in a dictionary text (array, reference, number or name), or null. */
  function getKey(dict, key) {
    const m = new RegExp("/" + key + "\\s*(\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R|-?[\\d.]+|/[^\\s/<>\\[\\]()]+)").exec(dict);
    return m ? m[1] : null;
  }
  function rect(objs, dict, key) {
    const v = resolve(objs, getKey(dict, key));
    const m = v && /\[([^\]]*)\]/.exec(v);
    if (!m) return null;
    const n = m[1].trim().split(/\s+/).map(x => Number(resolve(objs, x)));
    if (n.length !== 4 || n.some(x => !Number.isFinite(x))) return null;
    return { x1: Math.min(n[0], n[2]), y1: Math.min(n[1], n[3]), x2: Math.max(n[0], n[2]), y2: Math.max(n[1], n[3]) };
  }
  const isPage = d => /\/Type\s*\/Page(?![A-Za-z])/.test(d);
  const isPages = d => /\/Type\s*\/Pages(?![A-Za-z])/.test(d);

  /** Page dictionaries in document order with inherited MediaBox/CropBox/Rotate. */
  function pageList(objs) {
    const out = [];
    const catalog = [...objs.values()].find(d => /\/Type\s*\/Catalog\b/.test(d));
    const rootRef = catalog && getKey(catalog, "Pages");
    const seen = new Set();
    const walk = (num, inh, depth) => {
      if (seen.has(num) || depth > 50) return;
      seen.add(num);
      const d = objs.get(num);
      if (!d) return;
      const here = {
        media: rect(objs, d, "MediaBox") || inh.media, crop: rect(objs, d, "CropBox") || inh.crop,
        rotate: getKey(d, "Rotate") !== null ? Number(resolve(objs, getKey(d, "Rotate"))) : inh.rotate,
      };
      if (isPages(d)) {
        const kids = resolve(objs, getKey(d, "Kids"));
        const list = kids && /\[([^\]]*)\]/.exec(kids);
        if (list) for (const k of list[1].matchAll(/(\d+)\s+\d+\s+R/g)) walk(+k[1], here, depth + 1);
      } else if (isPage(d)) out.push({ d, ...here });
    };
    const rm = rootRef && refRe.exec(rootRef);
    if (rm) walk(+rm[1], { media: null, crop: null, rotate: 0 }, 0);
    if (!out.length)   // fall back: every page object in number order
      [...objs.entries()].sort((a, b) => a[0] - b[0]).forEach(([, d]) => { if (isPage(d)) out.push({ d, media: rect(objs, d, "MediaBox"), crop: rect(objs, d, "CropBox"), rotate: 0 }); });
    return out;
  }

  function pageInfo(objs, pg) {
    const media = pg.media;
    if (!media) return null;
    const crop = pg.crop || media;
    const trimRaw = rect(objs, pg.d, "TrimBox"), bleedRaw = rect(objs, pg.d, "BleedBox");
    const trim = trimRaw || crop, bleed = bleedRaw || crop;
    // bleed per unrotated edge (pt)
    let top = bleed.y2 - trim.y2, bottom = trim.y1 - bleed.y1, left = trim.x1 - bleed.x1, right = bleed.x2 - trim.x2;
    let w = trim.x2 - trim.x1, h = trim.y2 - trim.y1, mw = media.x2 - media.x1, mh = media.y2 - media.y1;
    const rot = ((Math.round((pg.rotate || 0) / 90) % 4) + 4) % 4;   // quarter turns clockwise when displayed
    for (let k = 0; k < rot; k++) {                                   // turning clockwise: left edge becomes the top
      [top, right, bottom, left] = [left, top, right, bottom];
      [w, h] = [h, w]; [mw, mh] = [mh, mw];
    }
    const r = x => Math.round(x * MM * 100) / 100;
    return {
      w: r(w), h: r(h), media: { w: r(mw), h: r(mh) }, rotate: rot * 90, hasTrim: !!trimRaw, hasBleed: !!bleedRaw,
      bleed: { top: r(top), bottom: r(bottom), left: r(left), right: r(right) },
    };
  }

  async function read(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const s = latin1.decode(bytes);
    if (s.slice(0, 1024).indexOf("%PDF") < 0) throw new Error("keine PDF-Datei");
    const objs = await collectObjects(bytes, s);
    const encrypted = /\/Encrypt\s/.test(s.slice(-4096)) || [...objs.values()].some(d => /\/Type\s*\/XRef\b/.test(d) && /\/Encrypt\s/.test(d));
    const pages = pageList(objs).map(pg => pageInfo(objs, pg)).filter(Boolean);
    if (!pages.length) throw new Error(encrypted ? "PDF ist verschlüsselt – Seitenrahmen nicht lesbar" : "keine Seiten gefunden");
    return { pages, encrypted };
  }

  return { read };
})();
