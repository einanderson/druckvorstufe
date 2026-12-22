"use strict";
/*
 * Machine presets shared by the prepress tools (sammelform.html, nutzenrechner.html).
 *
 * - Central presets: maschinen.json next to the tools on the web server, maintained by hand; the same for everybody.
 *   "Als Vorlage kopieren" produces an entry from the current settings to paste into that file.
 * - Personal presets: saved in the browser (localStorage, one key for both tools; same origin on the server).
 *
 * A tool calls Machines.setup({ fields, setValues }) once and Machines.sync() after its values changed.
 * Expected elements: #machine (select), #btn-machine-save, #btn-machine-del, #btn-machine-copy, #machine-info.
 */
const Machines = (() => {
  const FIELDS = ["sheetW", "sheetH", "sheetGrain", "mGripper", "mTail", "mLeft", "mRight",
                  "strip", "stripH", "stripGap", "stripZone", "platePrice", "makeready", "wastePct", "wasteFix", "pressRate"];
  const KEY = "druckvorstufe.maschinen";
  const URL = "maschinen.json";
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let central = [], state = "loading", tool = null;

  /** Keeps well-formed entries only: { name: non-empty string, values: { known field: number or string } }. */
  function clean(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list.flatMap(m => {
      if (!m || typeof m.name !== "string" || !m.name.trim() || !m.values || typeof m.values !== "object") return [];
      const values = Object.fromEntries(Object.entries(m.values)
        .filter(([f, v]) => FIELDS.includes(f) && (typeof v === "number" || typeof v === "string")));
      const name = m.name.trim();
      if (!Object.keys(values).length || seen.has(name)) return [];
      seen.add(name);
      return [{ name, values }];
    });
  }

  function personal() {
    try { return clean(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch (e) { return []; }
  }
  function storePersonal(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  const all = () => [...central.map(m => ({ ...m, central: true })), ...personal()];
  /** The values of a preset this tool knows. */
  const own = m => Object.entries(m.values).filter(([f]) => tool.fields.includes(f));
  const current = () => Object.fromEntries(FIELDS.filter(f => tool.fields.includes(f)).map(f => {
    const v = $(f).value, n = Number(v);
    return [f, $(f).tagName === "SELECT" || v === "" || !Number.isFinite(n) ? v : n];
  }));

  function fill() {
    const list = all();
    const group = (label, items) => items.length ? `<optgroup label="${label}">${items.join("")}</optgroup>` : "";
    const opt = (m, i) => `<option value="${i}">${esc(m.name)}</option>`;
    $("machine").innerHTML = `<option value="">— eigene Einstellung —</option>` +
      group("Zentral (Server)", list.map((m, i) => m.central ? opt(m, i) : "").filter(Boolean)) +
      group("Nur in diesem Browser", list.map((m, i) => m.central ? "" : opt(m, i)).filter(Boolean));
    const info = {
      loading: "Zentrale Vorlagen werden geladen …",
      ok: `${central.length} zentrale ${central.length === 1 ? "Vorlage" : "Vorlagen"} vom Server.`,
      missing: "Keine zentralen Vorlagen (maschinen.json fehlt oder Datei lokal geöffnet).",
      broken: "maschinen.json ist fehlerhaft (kein gültiges JSON) – zentrale Vorlagen ignoriert.",
    }[state];
    $("machine-info").textContent = info;
    sync();
  }

  function sync() {
    if (!tool) return;
    const list = all();
    const i = list.findIndex(m => { const v = own(m); return v.length && v.every(([f, x]) => String($(f).value) === String(x)); });
    $("machine").value = i >= 0 ? String(i) : "";
    $("btn-machine-del").disabled = !(i >= 0 && !list[i].central);
  }

  async function load() {
    try {
      const r = await fetch(URL, { cache: "no-cache" });
      if (!r.ok) { state = "missing"; return; }
      let data;
      try { data = await r.json(); } catch (e) { state = "broken"; return; }
      central = clean(Array.isArray(data) ? data : data && data.maschinen);
      state = "ok";
    } catch (e) {
      state = "missing";   // file:// or no network
    } finally {
      fill();
    }
  }

  function setup(t) {
    tool = t;
    $("machine").addEventListener("change", e => {
      const m = all()[e.target.value];
      if (m) tool.setValues(Object.fromEntries(own(m)));
    });
    $("btn-machine-save").addEventListener("click", () => {
      const name = (prompt("Name der Maschine (nur in diesem Browser gespeichert):", "") || "").trim();
      if (!name) return;
      if (central.some(m => m.name === name)) { alert("So heißt schon eine zentrale Vorlage – bitte anderen Namen wählen."); return; }
      const old = personal().find(m => m.name === name);
      const values = { ...(old ? old.values : {}), ...current() };   // keep fields the other tool saved
      if (!storePersonal([...personal().filter(m => m.name !== name), { name, values }])) { alert("Der Browser erlaubt hier kein Speichern."); return; }
      fill();
    });
    $("btn-machine-del").addEventListener("click", () => {
      const m = all()[$("machine").value];
      if (!m || m.central || !confirm(`Maschine „${m.name}“ aus diesem Browser löschen?`)) return;
      storePersonal(personal().filter(x => x.name !== m.name));
      fill();
    });
    $("btn-machine-copy").addEventListener("click", async () => {
      const sel = all()[$("machine").value];
      const name = (prompt("Name für die zentrale Vorlage:", sel ? sel.name : "") || "").trim();
      if (!name) return;
      const text = JSON.stringify({ name, values: { ...(sel ? sel.values : {}), ...current() } }, null, 2);
      try {
        await navigator.clipboard.writeText(text);   // only in secure contexts (https, localhost)
        alert("Eintrag kopiert. In maschinen.json auf dem Server in die Liste „maschinen“ einfügen.");
      } catch (e) {
        prompt("Eintrag für maschinen.json (Strg+C zum Kopieren):", text.replace(/\s*\n\s*/g, " "));
      }
    });
    fill();
    load();
  }

  return { FIELDS, clean, setup, sync };
})();
