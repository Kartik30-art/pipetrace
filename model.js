// A spatial heuristic: fit a positive pressure deficit decaying with network distance.
// Scores are relative errors. They are not probabilities or a hydraulic simulation.
export function visibleSensors(network) {
  return network.sensors.map((_, i) => i).filter(i => i % 4 !== 0);
}
export function investigate(network, frame, indices) {
  const used = indices.filter(i => Number.isFinite(frame.pressure[i]) && Number.isFinite(frame.expected[i]));
  const drops = used.map(i => (frame.expected[i] - frame.pressure[i]) / network.scale[i]);
  const strongest = used[drops.indexOf(Math.max(...drops))];
  if (used.length < 3 || Math.max(...drops) < 2) return {rank: [], baseline: [], next: null};
  const rank = network.pipes.map((pipe, index) => {
    const weights = used.map(i => Math.exp(-network.distances[index][i] / 500));
    const dot = weights.reduce((s,w,k) => s + w*drops[k],0);
    const amplitude = Math.min(15,Math.max(0,dot/(weights.reduce((s,w)=>s+w*w,0)+0.001)));
    const error = weights.reduce((s,w,k)=>s+(drops[k]-amplitude*w)**2,0);
    return {index, error, amplitude};
  }).sort((a,b)=>a.error-b.error);
  const baseline = rank.slice().sort((a,b)=>network.distances[a.index][strongest]-network.distances[b.index][strongest] || a.index-b.index);
  let next = null, spread = 0;
  for (let i=0;i<network.sensors.length;i++) {
    if (indices.includes(i)) continue;
    const forecasts = rank.slice(0,30).map(p=>p.amplitude*Math.exp(-network.distances[p.index][i]/500));
    const range = Math.max(...forecasts)-Math.min(...forecasts);
    if (range > spread) {spread=range; next=i;}
  }
  return {rank, baseline, next, strongest};
}
export function shortlist(network,rank,budget=2000) {
  const pipes=[];
  let length=0;
  for (const row of rank) {
    const pipe=network.pipes[row.index];
    if (length+pipe[3]>budget) continue;
    length+=pipe[3]; pipes.push(pipe);
  }
  return {pipes,length};
}
