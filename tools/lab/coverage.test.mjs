import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { coverage, summarize } from './coverage.mjs';
import { parse } from './options.mjs';

function batch(i,results) {
  const revision={branch:'墨空',head:'6942',cwd:'/game',modified:{}};
  return {command:'test',started:new Date(1000*i).toISOString(),finished:true,revision,endRevision:structuredClone(revision),
    options:{shots:false,bench:false},env:{node:'24'},steps:Object.entries(results).map(([id,status])=>({id,status,target:'dev',ms:10}))};
}

test('同版本重跑按名称去重，未执行项不覆盖已有记录，中断项需重新核验',()=>{
  const a=batch(1,{smoke:'passed',raid:'failed',ink:'pending'});
  const b=batch(2,{smoke:'pending',raid:'passed',ink:'passed'});
  const c=batch(3,{smoke:'passed'});
  assert.equal(summarize([a]).ok,false);
  assert.equal(summarize([a,b]).ok,true);
  delete a.finished;delete a.endRevision;
  const interrupted=summarize([a,b]);
  assert.equal(interrupted.passed,3);
  assert.deepEqual(interrupted.unconfirmed,['smoke']);
  assert.equal(interrupted.ok,false);
  assert.equal(summarize([a,b,c]).ok,true);
  assert.equal(summarize([a,b,c,batch(4,{ink:'failed'})]).ok,false);
});

test('拒绝分支变动、运行中修改、不同选项、不同构建目标和计划外检查',()=>{
  const a=batch(1,{raid:'passed'}),b=batch(2,{raid:'passed'});
  assert.throws(()=>summarize([b,a]),/顺序/);
  for(const patch of [{revision:{...b.revision,head:'b'}},{revision:{...b.revision,modified:{a:1}}},
    {endRevision:{...b.revision,branch:'next'}},{sourceChanged:true},{options:{...b.options,shots:true}},
    {env:{node:'23'}},{command:'scene'},{steps:[{id:'raid',target:'file'}]},{steps:[{id:'bad'}]}])
    assert.throws(()=>summarize([a,{...b,...patch}]));
  assert.throws(()=>parse(['coverage','a']));
});

test('汇总页按原始目录建立相对链接，重跑保留两轮记录',t=>{
  const dir=mkdtempSync(join(tmpdir(),'墨空 汇总-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const inputs=['甲 <1>','乙 #2'].map((folder,i)=>{
    const p=join(dir,folder);
    mkdirSync(p);
    writeFileSync(join(p,'report.json'),JSON.stringify(batch(i+1,i?{raid:'passed'}:{smoke:'passed',raid:'failed'})));
    return p;
  });
  const result=coverage(parse(['coverage',...inputs.reverse()]).inputs,dir);
  const page=readFileSync(result.path,'utf8');
  assert.match(page,/甲 &lt;1&gt;/);
  assert.ok(page.includes(encodeURIComponent('乙 #2')+'/index.html#raid'));
  assert.equal(JSON.parse(readFileSync(join(dirname(result.path),'coverage.json'),'utf8')).passed,2);
});

test('分批独立构建，少一批始终列为未执行，所有批次的并集恰好是原计划',()=>{
  const names = ['test','all'];
  const full=parse(names);
  const parts=[1,2,3,4].map(i=>{
    const {steps,options}=parse([...names,'--part',i+'/4']);
    assert.deepEqual(options.scope,full.steps.map(({id,target})=>({id,target})));
    for (const [n,s] of steps.entries())
      for (const dep of s.needs) assert.ok(steps.slice(0,n).some(item=>item.id===dep));
    return {...batch(i,{}),options,steps:steps.map(s=>({...s,status:'passed'}))};
  });
  const missing=summarize(parts.slice(1));
  assert.equal(missing.ok,false);
  assert.ok(missing.steps.some(s=>s.status==='pending' && s.source==null));
  const done=summarize(parts);
  assert.equal(done.passed,full.steps.length);
  assert.equal(done.ok,true);
  const different={...parts[1],options:parse(['test','e2e','--part','2/4']).options};
  assert.throws(()=>summarize([parts[0],different]),/原始计划/);
  for (const bad of ['0/4','1','2/1','2/100000','-1/3','1.5/3','1/2/3',''])
    assert.throws(()=>parse([...names,'--part='+bad]));
  assert.throws(()=>parse(['changed','--part','1/2']));
});
