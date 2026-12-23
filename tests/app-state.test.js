'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const State=require('../app-state.js');

function control({tagName='INPUT',id='',type='number',value='',checked=false,disabled=false,dataset={}}={}){
  return{tagName,id,type,value,checked,disabled,dataset};
}

test('R6 state snapshot captures ID controls, checkboxes and phase controls but skips hidden/disabled fields',()=>{
  const controls=[
    control({id:'annualReturn',value:'5'}),
    control({id:'mortTaxEnabled',type:'checkbox',checked:true}),
    control({id:'hiddenOutput',type:'hidden',value:'123'}),
    control({id:'disabledAuto',value:'456',disabled:true}),
    control({id:'',value:'750',dataset:{i:'1',field:'monthlyInvest'}})
  ];
  const x=State.captureControls(controls,{activeTab:'scenarios',mortgageType:'linear'});
  assert.equal(x.schema,State.SCHEMA_VERSION);
  assert.deepEqual(x.controls['id:annualReturn'],{kind:'value',value:'5'});
  assert.deepEqual(x.controls['id:mortTaxEnabled'],{kind:'checked',value:true});
  assert.deepEqual(x.controls['phase:1:monthlyInvest'],{kind:'value',value:'750'});
  assert.equal(x.controls['id:hiddenOutput'],undefined);
  assert.equal(x.controls['id:disabledAuto'],undefined);
  assert.equal(x.meta.activeTab,'scenarios');
  assert.equal(x.meta.mortgageType,'linear');
});

test('R6 payload normalization rejects invalid JSON and the wrong schema',()=>{
  assert.equal(State.normalizePayload('{bad json'),null);
  assert.equal(State.normalizePayload(JSON.stringify({schema:99,controls:{}})),null);
  assert.equal(State.normalizePayload(null),null);
});

test('R6 payload normalization keeps only supported metadata shapes',()=>{
  const x=State.normalizePayload({kind:State.STATE_KIND,schema:State.SCHEMA_VERSION,savedAt:'2026-09-01T00:00:00.000Z',controls:{'id:x':{kind:'value',value:'1'}},meta:{activeTab:'mortgage',mortgageType:'annuity'}});
  assert.equal(x.meta.activeTab,'mortgage');
  assert.equal(x.meta.mortgageType,'annuity');
  assert.equal(x.savedAt,'2026-09-01T00:00:00.000Z');
});

test('Stage 7 migrates schema 1 saves and preserves explicit zero values',()=>{
  const x=State.normalizePayload({schema:1,savedAt:'2026-09-01T00:00:00.000Z',controls:{'id:grossIncome':{kind:'value',value:'0'},'id:mortTaxEnabled':{kind:'checked',value:false}},meta:{activeTab:'scenarios',mortgageType:'linear'}});
  assert.equal(x.schema,2);
  assert.equal(x.kind,State.STATE_KIND);
  assert.equal(x.migratedFrom,1);
  assert.deepEqual(x.controls['id:grossAnnualIncome'],{kind:'value',value:'0'});
  assert.deepEqual(x.controls['id:mortTaxEnabled'],{kind:'checked',value:false});
});

test('Stage 7 drops malformed saved entries instead of replaying them',()=>{
  const x=State.normalizePayload({kind:State.STATE_KIND,schema:2,controls:{'id:valid':{kind:'value',value:'12'},'bad key':{kind:'value',value:'99'},'id:wrong':{kind:'checked',value:'yes'},'id:object':{kind:'value',value:{unsafe:true}}},meta:{activeTab:'unknown',mortgageType:'unknown'}});
  assert.deepEqual(x.controls,{'id:valid':{kind:'value',value:'12'}});
  assert.deepEqual(x.meta,{activeTab:null,mortgageType:null});
});

test('R6 applyEntry restores ordinary values and checkbox state',()=>{
  const amount=control({id:'amount',value:'0'}),check=control({id:'check',type:'checkbox',checked:false});
  assert.equal(State.applyEntry(amount,{kind:'value',value:'500'}),true);
  assert.equal(amount.value,'500');
  assert.equal(State.applyEntry(check,{kind:'checked',value:true}),true);
  assert.equal(check.checked,true);
  assert.equal(State.applyEntry(amount,{kind:'unknown',value:'x'}),false);
});

test('R6 phase controls receive stable storage keys without needing HTML ids',()=>{
  const el=control({id:'',dataset:{i:'2',field:'bonusDest'},value:'split',tagName:'SELECT'});
  assert.equal(State.controlKey(el),'phase:2:bonusDest');
  assert.equal(State.isPersistable(el),true);
});

test('old implicit starter defaults are cleared once, preserving positive history and other savings',()=>{
  const answers=['singleStarterUsed','purchaseBuyerAUsed','purchaseBuyerBUsed','scenarioStarterUnusedNew'];
  const saved=State.captureControls([...answers.map(id=>control({tagName:'SELECT',id,value:'no'})),control({id:'startPortfolio',value:'7000'})]);
  const legacy={...saved,explicitStarterHistory:undefined};
  legacy.controls['id:purchaseBuyerBUsed']={kind:'checked',value:true};
  legacy.controls['id:scenarioStarterUnusedNew']={kind:'checked',value:true};
  const migrated=State.normalizePayload(legacy);
  assert.equal(migrated.controls['id:startPortfolio'].value,'7000');
  assert.equal(migrated.controls['id:purchaseBuyerBUsed'].value,'yes');
  for(const id of ['singleStarterUsed','purchaseBuyerAUsed','scenarioStarterUnusedNew']){
    assert.equal(migrated.controls['id:'+id].value,'');
  }
  assert.equal(State.normalizePayload(saved).controls['id:purchaseBuyerAUsed'].value,'no');
});
