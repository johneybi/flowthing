import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';

const build = capabilities => compileDeviceSpec({device:'실험',capabilities});
const info = (id,role,label,unit,value) => ({id,role,label,unit,value,type:'sensor'});
const level = (id,role,label,unit,value) => ({...info(id,role,label,unit,value),type:'range',min:0,max:100,step:1});

test('a unique sample can precede a limit without linking the two or asserting why an alarm fired',()=>{
  const concentration = info('q','concentration','측정 농도','ppm',35);
  const limit = {...level('t','other','알림 기준','ppm',30),step:5};
  const input = [info('a','alarm','알림','',true),info('h','humidity','습도','%',45),concentration,limit];
  const compiled = build(input);
  const [event,sample,threshold] = compiled.screen.zones[0].tasks;
  assert.deepEqual(event.ids,['a']);
  assert.deepEqual(sample.ids,['q']);
  assert.equal(threshold.placement,'independent-limit');
  assert.equal(threshold.observationId,undefined);
  assert.deepEqual(compiled.mapping.decisions[0].links,[]);
  for (const caps of [[...input,{...concentration,id:'r'}], [...input.slice(0,-1),{...limit,subject:'other'}],
    [...input.slice(0,-1),{...limit,label:'온도 알림 기준'}]]) {
    assert.ok(!build(caps).screen.zones[0].tasks.some(t=>t.placement==='independent-limit'));
  }
});

test('additional switches cannot displace a unique intensity selector under renamed and shuffled inputs',()=>{
  const main = {id:'job',label:'출력 세기',type:'enum',options:['약','강'],value:'강'};
  const controls = ['작동음','잠금','상태 표시등'].map((label,i)=>({label,id:'q'+i,type:'switch',value:true}));
  for (const caps of [[main,...controls],[...controls.toReversed(),{...main,id:'renamed'}]]) {
    const [task] = build(caps).screen.zones[0].tasks;
    assert.equal(task.purposes[0].control,'choices');
    assert.equal(task.priority,'primary');
  }
});

test('a duration follows one matching switch, without assuming ownership from a single word or ambiguous title',()=>{
  const light = level('l','brightness','밝기','%',60);
  const toggle = (id,label) => ({id,label,type:'switch',value:false});
  const interval = {...level('d','timer','청소 알림 간격','분',45),min:15,step:15,max:90};
  const regions = (caps, time=interval) => build([light,...caps,toggle('t','버튼음'),time]).mapping.presentation[0].regions;
  const owner = toggle('m','욕실 청소 알림');
  for(const title of [owner.label,'청소 자동 알림']) {
    const rows = regions([toggle('m',title)]);
    const index = rows.findIndex(r=>r.reason==='related-duration');
    assert.ok(index>0);
    assert.equal(rows[index-1].ids.at(-1),'m');
    assert.deepEqual(rows[index].writableIds,['d']);
  }
  for(const rows of [regions([owner,toggle('b','주방 청소 알림')]),regions([owner],{...interval,subject:'other'}),
    regions([owner,toggle('c','필터 청소 알림')]),regions([toggle('m','청소 알림 차단')]),
    regions([toggle('m','fan reminder')],{...interval,label:'reminder interval'})]) {
    assert.ok(!rows.some(r=>r.reason==='related-duration'));
  }
});
