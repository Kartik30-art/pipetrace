import fs from 'node:fs';
import assert from 'node:assert/strict';
import {investigate,shortlist,visibleSensors} from '../model.js';
const load = name => JSON.parse(fs.readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const net=load('network'), days=load('evaluation'), visible=visibleSensors(net);
const result={days:days.length,active:0,baseline:0,multi:0,extra:0,alerts:0};
for(const f of days){
  const pred=investigate(net,f,visible);
  if(pred.rank.length) result.alerts++;
  const hidden=structuredClone(f);
  hidden.answer=['irrelevant'];
  net.sensors.forEach((_,i)=>{if(!visible.includes(i))hidden.pressure[i]=null});
  const blind=investigate(net,hidden,visible);
  assert.deepEqual(blind,pred);
  if(!f.answer.length)continue;
  result.active++;
  const after=pred.next===null?pred:investigate(net,f,[...visible,pred.next]);
  for(const [name,rank] of [['baseline',pred.baseline],['multi',pred.rank],['extra',after.rank]]){
    const list=shortlist(net,rank);
    assert.ok(list.length<=2000);
    if(list.pipes.some(p=>f.answer.includes(p[0])))result[name]++;
  }
}
assert.equal(investigate(net,{pressure:[],expected:[]},visible).rank.length,0);
fs.writeFileSync(new URL('../data/results.json',import.meta.url),JSON.stringify(result));
console.log(result);
