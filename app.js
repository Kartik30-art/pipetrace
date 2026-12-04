import {investigate,shortlist,visibleSensors} from './model.js';
const $=id=>document.getElementById(id);
async function read(name){
  const response=await fetch('data/'+name+'.json');
  if(!response.ok)throw Error('Unable to load '+name);
  return response.json();
}
async function start(){
  const [net,cases,metrics]=await Promise.all(['network','cases','results'].map(read));
  const visible=visibleSensors(net);
  let measured=false,revealed=false,timer=null;
  cases.forEach((c,i)=>$('cases').add(new Option(c.frames[0].time.slice(0,10),i)));
  $('cases').value='11';
  $('metrics').textContent='At least one active pipe found within budget: nearest sensor '+metrics.baseline+
    ', multiple sensors '+metrics.multi+', after one extra reading '+metrics.extra+' out of '+metrics.active+' active snapshots.';
  function render(){
    const c=cases[Number($('cases').value)],t=Number($('time').value),f=c.frames[t];
    const first=investigate(net,f,visible);
    const extra=first.next;
    const current=measured && extra!==null?investigate(net,f,[...visible,extra]):first;
    const list=shortlist(net,current.rank),before=shortlist(net,first.rank);
    $('clock').textContent=f.time;
    $('summary').textContent=list.pipes.length?Math.round(list.length)+' m · '+list.pipes.length+' pipes':'Insufficient evidence';
    $('ids').textContent=list.pipes.map(p=>p[0]).join(', ') || 'No shortlist';
    const i=current.strongest;
    $('evidence').textContent=i===undefined?'No alert at this threshold.':'Largest standardized drop: '+net.sensors[i]+', '+f.pressure[i].toFixed(2)+' m pressure head versus '+f.expected[i].toFixed(2)+' m expected.';
    $('measure').disabled=measured||extra===null;
    $('advice').textContent=extra===null?'No additional measurement recommended.':measured?
      net.sensors[extra]+': '+f.pressure[extra]+' m. Search length '+Math.round(before.length)+' → '+Math.round(list.length)+' m under the fixed budget.':
      'Check '+net.sensors[extra]+'. The leading candidate pipes disagree most about the pressure drop here.';
    const active=revealed?c.answers[t]:[];
    const hits=pipes=>pipes.filter(p=>active.includes(p[0])).length;
    $('answer').textContent=revealed?'Recorded: '+(active.join(', ')||'none')+'. Shortlisted before: '+hits(before.pipes)+'/'+active.length+'. Current: '+hits(list.pipes)+'/'+active.length+'.':'Recorded locations hidden.';
    $('flows').textContent=net.flowNames.map((n,i)=>n+'  '+f.flow[i]+' m³/h').join('   ·   ');
    draw(net,list.pipes,active,visible,measured?extra:null);
  }
  function stop(){clearInterval(timer);timer=null;$('play').textContent='Play replay'}
  function reset(){measured=false;revealed=false;render()}
  function step(){if(+$('time').value>=12){stop();return} $('time').value=+$('time').value+1;reset()}
  $('play').onclick=()=>{if(timer){stop();return} if(+$('time').value===12){$('time').value=0;reset()} timer=setInterval(step,1000);$('play').textContent='Pause'};
  $('cases').onchange=()=>{stop();$('time').value=0;reset()};
  $('step').onclick=()=>{stop();step()};$('time').oninput=()=>{stop();reset()};
  $('measure').onclick=()=>{stop();measured=true;render()};
  $('reveal').onclick=()=>{stop();revealed=true;render()};
  new ResizeObserver(render).observe($('map'));render();
}
function draw(n,list,active,visible,extra){
  const canvas=$('map'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=devicePixelRatio;
  canvas.width=w*dpr;canvas.height=h*dpr;
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const points=Object.values(n.xy),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),top=Math.max(...ys),dx=Math.max(...xs)-left,dy=top-Math.min(...ys);
  const scale=Math.min((w-24)/dx,(h-24)/dy);
  function point(id){const [x,y]=n.xy[id];return [(w-dx*scale)/2+(x-left)*scale,(h-dy*scale)/2+(top-y)*scale]}
  function lines(pipes,color,width){ctx.beginPath();for(const [,a,b] of pipes){ctx.moveTo(...point(a));ctx.lineTo(...point(b))}ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
  lines(n.pipes,'#a5b9ac',1);lines(list,'#ae5214',3);
  lines(n.pipes.filter(p=>active.includes(p[0])),'#bd2847',4);
  for(const i of visible){ctx.beginPath();ctx.arc(...point(n.sensors[i]),2.6,0,2*Math.PI);ctx.fillStyle='#17634e';ctx.fill()}
  if(extra!==null){const [x,y]=point(n.sensors[extra]);ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle='#6140ac';ctx.fillRect(-4,-4,8,8);ctx.restore()}
}
start().catch(e=>{$('metrics').textContent=e.message+'. Launch with py -m http.server 8000 from the project folder.'});
