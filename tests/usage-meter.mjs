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
assert.deepEqual(m.total(), { turns: 1, in_text: 0, in_audio: 40, out_text: 0, out_audio: 6 }, "no types at all: counted as audio");
// a real last turn of gemini-3.1-flash-live-preview, with a tool call
m = usageMeter(); m.add({ usageMetadata: { promptTokenCount: 10013, responseTokenCount: 423, promptTokensDetails: [{ modality: "TEXT", tokenCount: 5653 }, { modality: "AUDIO", tokenCount: 2878 }], responseTokensDetails: [{ modality: "AUDIO", tokenCount: 315 }] }, serverContent: done });
assert.deepEqual(m.total(), { turns: 1, in_text: 7135, in_audio: 2878, out_text: 108, out_audio: 315 }, "the tokens Gemini leaves without a type are text");
console.log("usage-meter: all checks passed");
