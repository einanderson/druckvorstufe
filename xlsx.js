"use strict";
/*
 * Minimal .xlsx reader without libraries: returns the cell values of the first worksheet as rows of strings/numbers.
 * ZIP via the browser's DecompressionStream ("deflate-raw"), XML via DOMParser. No formulas are evaluated
 * (Excel stores the last computed value, which is what we read), no dates/number formats, no ZIP64.
 */
const Xlsx = (() => {
  const td = new TextDecoder();

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("Dieser Browser kann keine .xlsx entpacken (zu alt).");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** ZIP central directory: name → { method, csize, local }. */
  function zipEntries(buf) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--)
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("Keine gültige .xlsx-Datei (kein ZIP).");
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("ZIP-Verzeichnis der .xlsx ist beschädigt.");
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      entries[td.decode(buf.subarray(p + 46, p + 46 + nlen))] =
        { method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), local: dv.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    return { entries, dv };
  }

  async function entryText(buf, zip, name) {
    const e = zip.entries[name];
    if (!e) return null;
    const start = e.local + 30 + zip.dv.getUint16(e.local + 26, true) + zip.dv.getUint16(e.local + 28, true);
    const data = buf.subarray(start, start + e.csize);
    if (e.method === 0) return td.decode(data);
    if (e.method === 8) return td.decode(await inflateRaw(data));
    throw new Error(`Packverfahren ${e.method} in der .xlsx wird nicht unterstützt.`);
  }

  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const all = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
  const text = node => all(node, "t").map(t => t.textContent).join("");

  /** Column index from a cell reference like "AB12" (A = 0). */
  function colIndex(ref) {
    let n = 0;
    for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); }
    return n - 1;
  }

  async function read(arrayBuffer) {
    const buf = new Uint8Array(arrayBuffer);
    if (buf[0] === 0xD0 && buf[1] === 0xCF) throw new Error("Altes Excel-Format (.xls) – bitte in Excel als .xlsx speichern.");
    const zip = zipEntries(buf);
    const wbText = await entryText(buf, zip, "xl/workbook.xml");
    if (!wbText) throw new Error("Keine Excel-Arbeitsmappe (xl/workbook.xml fehlt).");
    // first worksheet in workbook order → its file via the workbook relationships
    let target = "worksheets/sheet1.xml";
    const sheet = all(xml(wbText), "sheet")[0];
    const relsText = await entryText(buf, zip, "xl/_rels/workbook.xml.rels");
    if (sheet && relsText) {
      const rid = [...sheet.attributes].find(a => a.localName === "id" && a.prefix)?.value;
      const rel = all(xml(relsText), "Relationship").find(r => r.getAttribute("Id") === rid);
      if (rel) target = rel.getAttribute("Target");
    }
    const sheetPath = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    const sheetText = await entryText(buf, zip, sheetPath);
    if (!sheetText) throw new Error("Erstes Tabellenblatt nicht gefunden.");
    const ssText = await entryText(buf, zip, "xl/sharedStrings.xml");
    const shared = ssText ? all(xml(ssText), "si").map(text) : [];

    const rows = [];
    for (const row of all(xml(sheetText), "row")) {
      const r = (+row.getAttribute("r") || rows.length + 1) - 1;
      const out = [];
      let next = 0;
      for (const c of all(row, "c")) {
        const ref = c.getAttribute("r");
        const ci = ref ? colIndex(ref) : next;
        next = ci + 1;
        const t = c.getAttribute("t"), v = all(c, "v")[0];
        let val = "";
        if (t === "s") val = v ? shared[+v.textContent] ?? "" : "";
        else if (t === "inlineStr") val = text(c);
        else if (t === "str" || t === "e") val = v ? v.textContent : "";
        else if (t === "b") val = v && v.textContent === "1" ? "WAHR" : "FALSCH";
        else if (v) { const n = Number(v.textContent); val = Number.isFinite(n) ? n : v.textContent; }
        out[ci] = val;
      }
      rows[r] = Array.from(out, x => x ?? "");
    }
    return Array.from(rows, x => x ?? []);
  }

  return { read, colIndex };
})();
