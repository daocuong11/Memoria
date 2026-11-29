/* Language noise files: shape checks for every file (so a contributed
 * language cannot break triage), registration, and matching behaviour. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const lang = require("../dist/engine/extract/noise-lang/index.js");
const { noiseReason } = require("../dist/engine/extract/noise.js");
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "engine", "extract", "noise-lang");
const KNOWN_IDS = new Set(["agent-narration", "offer-question", "generic-agent", "user-request"]);

test("every language file is valid and registered", () => {
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 2);
  const registered = new Set(lang.LANGUAGE_FILES.map((f) => f.language));
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(path.join(SRC, f), "utf8"));
    const code = f.replace(/\.json$/, "");
    assert.equal(d.language, code, `${f}: "language" must equal the file name`);
    assert.ok(registered.has(code), `${f} was not loaded (is it valid JSON with the right shape?)`);
    assert.ok(typeof d.name === "string" && d.name.length > 1, `${f}: "name" is required`);
    assert.ok(d.script === undefined || (typeof d.script === "string" && d.script.length >= 2), `${f}: "script" must be a string of 2+ characters when present`);
    assert.ok(d.fillers === undefined || (Array.isArray(d.fillers) && d.fillers.every((x) => typeof x === "string")), `${f}: "fillers" must be a list of strings when present`);
    assert.ok(Array.isArray(d.rules) && d.rules.length, `${f}: "rules" must be a non-empty list`);
    for (const r of d.rules) {
      assert.ok(KNOWN_IDS.has(r.id), `${f}: unknown rule id "${r.id}" (use one of ${[...KNOWN_IDS].join(", ")})`);
      assert.ok(r.at === "start" || r.at === "anywhere", `${f}/${r.id}: "at" must be "start" or "anywhere"`);
      assert.ok(Array.isArray(r.phrases) && r.phrases.length, `${f}/${r.id}: "phrases" must be a non-empty list`);
      const seen = new Set();
      for (const p of r.phrases) {
        assert.equal(typeof p, "string", `${f}/${r.id}: phrases are strings`);
        const n = d.script ? lang.normalizePhrase(p).replace(/\s+/g, "") : lang.normalizePhrase(p);
        assert.ok(n.length >= 2, `${f}/${r.id}: phrase "${p}" is too short`);
        assert.ok(n.split(" ").length <= 6, `${f}/${r.id}: phrase "${p}" is longer than 6 words`);
        if (d.script && r.at === "anywhere") assert.ok(n.length >= 6, `${f}/${r.id}: character-mode "anywhere" phrase "${p}" needs 6+ characters (after normalization) so it cannot drop short real statements`);
        assert.ok(!/[\\^$*+?()[\]{}|]/.test(p), `${f}/${r.id}: "${p}" looks like a regex; use plain words`);
        assert.ok(!seen.has(n), `${f}/${r.id}: duplicate phrase "${p}"`);
        seen.add(n);
      }
    }
  }
});

// Match and keep cases live in one file per language,
// tests/fixtures/noise-lang/<code>.json, so language PRs never touch the same
// lines: { "match": { sentence: rule id }, "keep": [sentences], "eval": [...] }.
const CASES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "noise-lang");
const caseFiles = fs.readdirSync(CASES).filter((f) => f.endsWith(".json"));

test("every language has a case file with match and keep cases", () => {
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith(".json"))) {
    assert.ok(caseFiles.includes(f), `add tests/fixtures/noise-lang/${f} with "match" and "keep" cases`);
  }
  for (const f of caseFiles) {
    const d = JSON.parse(fs.readFileSync(path.join(CASES, f), "utf8"));
    assert.ok(fs.existsSync(path.join(SRC, f)), `${f}: no matching src/engine/extract/noise-lang/${f}`);
    assert.ok(d.match && Object.keys(d.match).length >= 1, `${f}: needs at least one "match" case`);
    assert.ok(Array.isArray(d.keep) && d.keep.length >= 1, `${f}: needs at least one "keep" case`);
    for (const id of Object.values(d.match)) assert.ok(KNOWN_IDS.has(id), `${f}: unknown rule id "${id}"`);
  }
});

for (const f of caseFiles) {
  test(`matching: ${f.replace(/\.json$/, "")} cases`, () => {
    const d = JSON.parse(fs.readFileSync(path.join(CASES, f), "utf8"));
    for (const [text, id] of Object.entries(d.match)) assert.equal(noiseReason(text), id, text);
    for (const text of d.keep) assert.equal(noiseReason(text), null, text);
  });
}
