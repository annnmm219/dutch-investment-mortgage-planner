(function(root,factory){
  const SC=typeof module==='object'&&module.exports?require('./scenario-engine.js'):root.ScenarioCore;
  const OI=typeof module==='object'&&module.exports?require('./output-integrity.js'):root.OutputIntegrity;
  const api=factory(SC,OI);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root){root.NextEuroCore=api;root.NextEuro=api;}
})(typeof globalThis!=='undefined'?globalThis:this,function(SC,OI){
'use strict';
if(!SC)throw new Error('ScenarioCore is required by NextEuroCore');
if(!OI)throw new Error('OutputIntegrity is required by NextEuroCore');

const nonNegative=v=>Math.max(0,Number(v)||0);
const finiteOr=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
const clone=value=>JSON.parse(JSON.stringify(value||{}));

function scenarioConfig(baseConfig,{amount,years,returnPct}){
  const cfg=clone(baseConfig);
  cfg.mode='mortgage-invest';
  cfg.horizonYears=Math.max(1,nonNegative(years)||10);
  delete cfg.months;
  cfg.investmentReturnPct=finiteOr(returnPct,0);
  cfg.mortgageInvest={...(cfg.mortgageInvest||{}),extraMonthly:nonNegative(amount)};
  return cfg;
}

function evaluate(baseConfig={},options={}){
  const extraMonthly=nonNegative(options.extraMonthly??baseConfig.mortgageInvest?.extraMonthly);
  const returnPct=finiteOr(options.returnPct,baseConfig.investmentReturnPct??0);
  const years=Math.max(1,finiteOr(options.years,baseConfig.horizonYears??10));
  const scenario=SC.runScenario(scenarioConfig(baseConfig,{amount:extraMonthly,years,returnPct}));
  const difference=scenario.valid===false?NaN:scenario.B.net-scenario.A.net;
  return{extraMonthly,returnPct,repay:scenario.A,invest:scenario.B,difference,leader:Number.isFinite(difference)?(Math.abs(difference)<1?'tie':difference>0?'invest':'repay'):'unavailable',scenario};
}

function differenceAtRate(baseConfig,{amount,years,returnPct}){
  return evaluate(baseConfig,{extraMonthly:amount,years,returnPct}).difference;
}

function findBreakEvenReturn(baseConfig={},options={}){
  const amount=nonNegative(options.amount??options.extraMonthly??baseConfig.mortgageInvest?.extraMonthly);
  const years=Math.max(1,finiteOr(options.years,baseConfig.horizonYears??10));
  const mortgageBalance=nonNegative(baseConfig.mortgage?.balance);
  if(mortgageBalance<=0)return{valid:false,breakEven:null,reason:'no-mortgage'};
  if(amount<=0)return{valid:false,breakEven:null,reason:'no-extra'};
  let low=finiteOr(options.minRate??options.minReturnPct,-10),high=finiteOr(options.maxRate??options.maxReturnPct,20);
  if(high<low)[low,high]=[high,low];
  const tolerance=Math.max(.000001,Math.abs(finiteOr(options.tolerance??options.rateTolerance,.0001)));
  const at=r=>evaluate(baseConfig,{extraMonthly:amount,years,returnPct:r});
  let a=at(low),b=at(high);
  if(!Number.isFinite(a.difference)||!Number.isFinite(b.difference))return{valid:false,breakEven:null,reason:'invalid-scenario'};
  if(a.difference===0)return{valid:true,breakEven:low,outcome:a,range:[low,high]};
  if(b.difference===0)return{valid:true,breakEven:high,outcome:b,range:[low,high]};
  if(Math.sign(a.difference)===Math.sign(b.difference))return{valid:true,breakEven:null,range:[low,high],leader:a.difference>0?'invest':'repay',low:a,high:b};
  for(let i=0;i<80&&high-low>tolerance;i++){
    const mid=(low+high)/2,m=at(mid);
    if(m.difference===0){low=high=mid;a=b=m;break;}
    if(Math.sign(m.difference)===Math.sign(a.difference)){low=mid;a=m}else{high=mid;b=m}
  }
  const breakEven=(low+high)/2;
  return{valid:true,breakEven,outcome:at(breakEven),range:[finiteOr(options.minRate??options.minReturnPct,-10),finiteOr(options.maxRate??options.maxReturnPct,20)]};
}

function findBreakEven(baseConfig={},options={}){
  const extraMonthly=nonNegative(options.extraMonthly??baseConfig.mortgageInvest?.extraMonthly);
  const r=findBreakEvenReturn(baseConfig,{...options,amount:extraMonthly});
  if(!r.valid)return{status:'invalid',reason:r.reason,extraMonthly};
  if(r.breakEven==null)return{status:'none',extraMonthly,range:r.range,leader:r.leader,low:r.low,high:r.high};
  return{status:'found',extraMonthly,breakEvenReturnPct:r.breakEven,outcome:r.outcome,range:r.range};
}

function analyseNextEuro(baseConfig={},options={}){
  const amount=nonNegative(options.amount??options.extraMonthly??baseConfig.mortgageInvest?.extraMonthly??500);
  const years=Math.max(1,finiteOr(options.years,baseConfig.horizonYears??10));
  const assumedReturnPct=finiteOr(options.assumedReturnPct??options.selectedReturnPct,baseConfig.investmentReturnPct??5);
  const quickAmounts=Array.isArray(options.quickAmounts??options.amounts)?(options.quickAmounts??options.amounts):[250,500,1000];
  const main=findBreakEvenReturn(baseConfig,{...options,amount,years});
  const selected=evaluate(baseConfig,{extraMonthly:amount,years,returnPct:assumedReturnPct});
  const quick=quickAmounts.map(x=>{const a=nonNegative(x),be=findBreakEvenReturn(baseConfig,{...options,amount:a,years}),current=evaluate(baseConfig,{extraMonthly:a,years,returnPct:assumedReturnPct});return{amount:a,breakEven:be.breakEven,valid:be.valid,difference:current.difference,winner:current.leader==='invest'?'Invest':current.leader==='repay'?'Repay':current.leader==='tie'?'Tie':'Unavailable',current,crossover:be.valid?(be.breakEven==null?{status:'none',leader:be.leader}:{status:'found',breakEvenReturnPct:be.breakEven}):{status:'invalid'}};});
  return{main,amount,extraMonthly:amount,years,assumedReturnPct,selectedReturnPct:assumedReturnPct,difference:selected.difference,winner:selected.leader==='invest'?'Invest':selected.leader==='repay'?'Repay':selected.leader==='tie'?'Tie':'Unavailable',selected,quick};
}

function analyze(baseConfig={},options={}){
  const r=analyseNextEuro(baseConfig,options);
  return{extraMonthly:r.extraMonthly,selectedReturnPct:r.selectedReturnPct,selected:r.selected,breakEven:findBreakEven(baseConfig,{...options,extraMonthly:r.extraMonthly,years:r.years}),quick:r.quick};
}

return{scenarioConfig,evaluate,differenceAtRate,findBreakEvenReturn,findBreakEven,analyseNextEuro,analyze};
});

if(typeof window!=='undefined'&&window.document&&window.FinanceCore&&window.ScenarioCore){(()=>{
'use strict';
const NE=window.NextEuroCore,OI=window.OutputIntegrity,II=window.InputIntegrity,$=id=>document.getElementById(id);
if(!OI||!II)throw new Error('OutputIntegrity and InputIntegrity must load before next-euro.js');
const fmt=v=>OI.formatMoney(Number(v)||0);
const pct=v=>(Math.abs(v)<.005?0:Number(v)||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
const panel=$('tab-scenarios'),engine=$('decisionEngine');if(!panel||!engine||$('nextEuroCard'))return;

const card=document.createElement('div');card.className='card';card.id='nextEuroCard';
card.innerHTML=`<div class="section-head"><div><p class="section-label">R5 · Next €</p><p class="section-note">Given one additional monthly amount, what effective annual investment return is required to match extra mortgage repayment after the selected mortgage tax and Box 3 assumptions?</p></div></div><div class="grid3"><div class="field"><label for="nextEuroAmount">Extra amount per month</label><input id="nextEuroAmount" type="number" min="0" step="50" value="500"></div><div class="field"><label for="nextEuroYears">How many years do you want to compare?</label><input id="nextEuroYears" type="number" min="1" max="40" step="1" value="10"></div><div class="field"><label for="nextEuroReturn">Expected annual investment return (%)</label><input id="nextEuroReturn" type="number" min="-30" max="30" step="0.5" value="5"></div></div><div class="summary next-euro-summary"><div class="summary-item accent"><p class="k">Annual return at which both options end equal</p><p class="v" id="nextEuroBreakEven">—</p><p class="s" id="nextEuroBreakEvenSub">—</p></div><div class="summary-item"><p class="k">Ends higher in this model at your return</p><p class="v" id="nextEuroWinner">—</p><p class="s" id="nextEuroWinnerSub">—</p></div><div class="summary-item"><p class="k">Modeled final difference</p><p class="v" id="nextEuroDifference">—</p><p class="s">same amount and horizon</p></div></div><p class="result-disclaimer" id="nextEuroResultDisclaimer">Estimate based on your assumptions and simplified 2026 rules. Not a recommendation or a tax calculation.</p><p class="section-note" id="nextEuroRiskStub">Returns can fall short of this rate; an extra repayment is more certain. <button type="button" class="info-button" id="nextEuroRiskInfo" aria-expanded="false" aria-controls="nextEuroRiskPanel" aria-label="More about the break-even rate">ⓘ</button><span id="nextEuroRiskPanel" class="info-panel" role="region" aria-labelledby="nextEuroRiskInfo">Not a risk-adjusted hurdle. Extra mortgage repayment is comparatively certain. Investment returns can be volatile and may underperform this break-even percentage over the selected period.</span></p><p class="subsection-copy">Quick amounts: €250 / €500 / €1,000 per month</p><div class="table-wrap next-euro-table-wrap"><table class="next-euro-table"><thead><tr><th>Extra per month</th><th>Annual return at which both options end equal</th><th>Which option ends with more money at your expected return?</th><th>Difference</th></tr></thead><tbody id="nextEuroQuickBody"></tbody></table></div>`;
const resultCard=engine.querySelector('.card:nth-of-type(3)');if(resultCard)resultCard.insertAdjacentElement('afterend',card);else engine.appendChild(card);
card.querySelector('.grid3').insertAdjacentHTML('beforebegin',`
  <div class="toggle"><input type="checkbox" id="nextEuroSeparate" aria-describedby="nextEuroLinkNote">
    <label for="nextEuroSeparate">Compare a different amount, period or return</label></div>
  <p class="inline" id="nextEuroLinkNote" role="status"></p>`);
const separate=$('nextEuroSeparate');
const linkedFields={
  nextEuroAmount:'scenarioExtraMonthlyNew',
  nextEuroYears:'scenarioHorizonNew',
  nextEuroReturn:'scenarioReturnNew'
};
function syncComparisonInputs(){
  if(!separate.checked){
    for(const [id,source] of Object.entries(linkedFields))$(id).value=$(source).value;
  }
  const customTax=['nextEuroHraTreatment','nextEuroBox3Treatment'].some(id=>$(id)&&$(id).value!=='planner');
  $('nextEuroLinkNote').textContent=(separate.checked
    ?'This comparison uses separate values. Clear the checkbox to use the main amount, period and return again.'
    :'Amount, period and return follow the main comparison. Editing them here starts a separate comparison.')
    +(customTax?' This panel also uses custom tax settings.':'');
}
const style=document.createElement('style');style.textContent='.next-euro-summary{grid-template-columns:repeat(3,minmax(0,1fr))}.next-euro-table-wrap{margin-top:12px;max-height:280px}.next-euro-table{min-width:620px}.next-euro-risk{margin-top:12px}@media(max-width:800px){.next-euro-summary{grid-template-columns:1fr}}';document.head.appendChild(style);

const rangeReport=document.createElement('div');
rangeReport.id='nextEuroRangeReportStage91';
rangeReport.className='callout';
rangeReport.hidden=true;
card.appendChild(rangeReport);

function choiceLabel(outcome){
  return {invest:'Invest',repay:'Repay mortgage',tie:'Modeled tie'}[outcome]||'Unavailable';
}

function renderRanges(ranges){
  rangeReport.replaceChildren();
  rangeReport.hidden=ranges.length===0;
  if(!ranges.length)return;
  const title=document.createElement('strong');
  title.textContent='Higher modeled wealth across the search range';
  rangeReport.appendChild(title);
  ranges.forEach(({from,to,leader})=>{
    const row=document.createElement('div');
    row.textContent=`${pct(from)} to ${pct(to)} · ${choiceLabel(leader)}`;
    rangeReport.appendChild(row);
  });
}

let lastAnalysisKey=null;
function render(){
  syncComparisonInputs();
  const config=window.__DIMP_ACTIVE_SCENARIO_CONFIG;
  const comparison=window.__DIMP_CANONICAL_COMPARISON;
  const report=II.validateIds(['nextEuroAmount','nextEuroYears','nextEuroReturn']);
  const forceRelief=$('nextEuroHraTreatment')?.value==='on'&&!config?.tax?.enabled;
  const needsTaxInputs=forceRelief&&(
    ['scenarioIncomeFresh','scenarioWozFresh','scenarioHraYearsFresh','scenarioQualifyingDebtFresh'].some(id=>!$(id)?.value.trim())||
    !(config?.tax?.box1IncomeBeforeOwnHome>0&&config.tax.wozValue>0)||
    ['unconfirmed','invalid','mixed','non-main'].includes($('scenarioImportedHomeProfile')?.value));
  let analysis;
  if(!report.valid||!config||!comparison?.valid||needsTaxInputs||comparison.assumptions.comparisonType!=='mortgage-invest'){
    lastAnalysisKey=null;
    const reason=needsTaxInputs?'To include mortgage interest relief, review your tax profile, income, WOZ value, qualifying debt share and remaining relief years in the main comparison.':!report.valid?II.summary(report):!comparison?.valid&&comparison?.reason
      ?comparison.reason:'Complete and review the Scenario inputs first.';
    analysis={main:{valid:false,reason}};
  }else{
    const options={
      amount:report.values.nextEuroAmount,
      years:report.values.nextEuroYears,
      assumedReturnPct:report.values.nextEuroReturn,
      hraTreatment:$('nextEuroHraTreatment')?.value||'planner',
      box3Treatment:$('nextEuroBox3Treatment')?.value||'planner'
    };
    const key=JSON.stringify([config,options]);
    if(key===lastAnalysisKey)return;
    analysis=NE.analyseNextEuro(config,options);
    lastAnalysisKey=key;
  }
  const canonical=OI.canonicalNextEuroResult(analysis);
  const hra=$('nextEuroHraTreatment')?.value;
  canonical.mortgageTaxEnabled=hra==='on'||(hra!=='off'&&Boolean(config?.tax?.enabled));
  const model=OI.nextEuroOutputModel(canonical);
  window.__DIMP_CANONICAL_NEXT_EURO=canonical;
  $('nextEuroBreakEven').textContent=model.breakEvenValue;
  const rate=config?.mortgage?.ratePct;
  const equivalent=analysis.main?.valid&&Number.isFinite(rate)
    ?' At '+rate+'% nominal, the initial loan rate is '+(100*((1+rate/1200)**12-1)).toFixed(3)+'% effective per year before tax.':'';
  $('nextEuroBreakEvenSub').textContent=model.breakEvenSub+equivalent+' Investment returns can fall below zero. Money paid into a mortgage can be hard to access.';
  $('nextEuroWinner').textContent=model.choiceValue;
  $('nextEuroWinnerSub').textContent=model.choiceSub;
  $('nextEuroDifference').textContent=model.differenceValue;
  $('nextEuroQuickBody').replaceChildren(...canonical.quick.map(row=>{
    const tr=document.createElement('tr');
    const crossover=row.breakEvenStatus==='found'?pct(row.breakEvenReturnPct):row.breakEvenStatus==='outside-range'?'Outside tested range':'Unavailable';
    tr.innerHTML=`<td>${fmt(row.amount)}</td><td>${crossover}</td><td>${choiceLabel(row.outcome)}</td><td>${row.valid?fmt(row.absoluteDifference):'Unavailable'}</td>`;
    return tr;
  }));
  renderRanges(canonical.leaderRanges);
}

let renderQueued=false;
function queueRender(){
  if(renderQueued)return;
  renderQueued=true;
  queueMicrotask(()=>{
    renderQueued=false;
    render();
  });
}

function handleEdit(event){
  // Restore and refresh events also touch these controls. Only edits by
  // the user should turn a linked calculation into a separate one.
  const source=linkedFields[event.target.id];
  if(event.isTrusted&&source&&event.target.value!==$(source).value)separate.checked=true;
  queueRender();
}
card.addEventListener('input',handleEdit);
card.addEventListener('change',handleEdit);
engine.addEventListener('scenario-result-updated',queueRender);
queueRender();
})();}
