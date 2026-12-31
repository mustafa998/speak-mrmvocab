// The Gemini token meter of a call, without network:  node tests/usage-meter.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
const src = fs.readFileSync(new URL("../nella-gemini.js", import.meta.url), "utf8").replace(/^import .*$/m, "").replace(/window\.NellaGemini = .*$/m, "");
const usageMeter = new Function(src + "\nreturn usageMeter;")();
const U = (inT, inA, outA, extra) => ({ promptTokenCount: inT + inA, promptTokensDetails: [{ modality: "TEXT", tokenCount: inT }, { modality: "AUDIO", tokenCount: inA }], responseTokenCount: outA, responseTokensDetails: [{ modality: "AUDIO", tokenCount: outA }], ...extra });
const done = { turnComplete: true };
let m = usageMeter();
m.add({ usageMetadata: U(100, 10, 5) }); m.add({ usageMetadata: U(100, 10, 50), serverContent: done });
assert.deepEqual(m.total(), { turns: 1, in_text: 100, in_audio: 10, out_text: 0, out_audio: 50 }, "inside a turn the latest count wins");
m.add({ usageMetadata: U(200, 20, 30, { thoughtsTokenCount: 7 }) }); m.add({ serverContent: done });
assert.deepEqual(m.total(), { turns: 2, in_text: 300, in_audio: 30, out_text: 7, out_audio: 80 }, "turns are added, thinking is text output");
m = usageMeter(); for (let i = 0; i < 3; i++) { m.add({ serverContent: done }); m.add({ usageMetadata: U(1, 1, 1) }); }
assert.equal(m.total().turns, 3, "counts that arrive after the end of a turn are kept");
m = usageMeter(); m.add({ usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 6 }, serverContent: done });
assert.deepEqual(m.total(), { turns: 1, in_text: 0, in_audio: 40, out_text: 0, out_audio: 6 }, "counts without a type are audio");
console.log("usage-meter: all checks passed");
