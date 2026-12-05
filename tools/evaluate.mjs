import fs from "node:fs";
import assert from "node:assert/strict";
import { investigate, shortlist, visibleSensors } from "../model.js";

const dataURL = (name) => new URL("../data/" + name + ".json", import.meta.url);
const load = (name) => JSON.parse(fs.readFileSync(dataURL(name)));
const net = load("network"),
  days = load("evaluation"),
  visible = visibleSensors(net);
const budgets = [250, 500, 1000, 2000, 4000];
const methods = ["baseline", "rank"];
const report = Object.fromEntries(
  budgets.map((budget) => [
    budget,
    Object.fromEntries(
      methods.map((method) => [
        method,
        { before: 0, after: 0, gained: 0, lost: 0 },
      ]),
    ),
  ]),
);
const result = { days: days.length, active: 0, alerts: 0 };
function hit(prediction, method, budget, answers) {
  const list = shortlist(net, prediction[method], budget);
  assert.ok(list.length <= budget);
  return list.pipes.some((pipe) => answers.includes(pipe[0]));
}
for (const frame of days) {
  const pred = investigate(net, frame, visible);
  if (pred.rank.length) result.alerts++;
  const blind = structuredClone(frame);
  delete blind.answer;
  net.sensors.forEach((_, i) => {
    if (!visible.includes(i)) blind.pressure[i] = null;
  });
  assert.deepEqual(investigate(net, blind, visible), pred);
  if (!frame.answer.length) continue;
  result.active++;
  const after =
    pred.next === null
      ? pred
      : investigate(net, frame, [...visible, pred.next]);
  for (const budget of budgets) {
    for (const method of methods) {
      const stats = report[budget][method];
      const firstHit = hit(pred, method, budget, frame.answer);
      const secondHit = hit(after, method, budget, frame.answer);
      stats.before += Number(firstHit);
      stats.after += Number(secondHit);
      stats.gained += Number(!firstHit && secondHit);
      stats.lost += Number(firstHit && !secondHit);
    }
  }
}
for (const row of Object.values(report))
  for (const s of Object.values(row)) {
    assert.equal(s.before + s.gained - s.lost, s.after);
  }
assert.equal(
  investigate(net, { pressure: [], expected: [] }, visible).rank.length,
  0,
);
Object.assign(result, {
  baseline: report[2000].baseline.before,
  multi: report[2000].rank.before,
  extra: report[2000].rank.after,
  budgets: report,
});
fs.writeFileSync(dataURL("results"), JSON.stringify(result));
console.log(JSON.stringify(result, null, 2));
