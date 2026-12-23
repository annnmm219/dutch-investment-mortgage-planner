(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.Stage91Quality=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
'use strict';

const VERSION='R6.6-stage9.1-quality';
const MORTGAGE_TYPE_KEY='dimp.stage91.main-mortgage-type.v1';
const PLANNER_STATE_KEY='dutch-investment-mortgage-planner:r6';

function spreadsheetSafe(value){
  if(value===null||value===undefined)return'';
  if(typeof value==='number'||typeof value==='boolean')return String(value);
  const text=String(value);
  return /^[\s\t\r\n]*[=+\-@]/.test(text)?`'${text}`:text;
}
function csvEscape(value){
  const text=spreadsheetSafe(value);
  return /[",\n\r]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;
}
function rowsToCsv(rows=[]){return rows.map(row=>Array.from(row||[],csvEscape).join(',')).join('\r\n');}
// Preserve sub-cent precision so sums can be rounded once, as in the planner.
function csvAmount(n){return Number.isFinite(n)?Number(n.toFixed(8)):null;}
function mortgageRows(report){
  if(!report?.selected?.rows?.length||!(report.selected.initialBalance>0))return [];
  const {selected,withhold,gate,tax,type,setup}=report;
  const rows=[['Month','Method','Opening loan EUR','Gross scheduled EUR','Scheduled principal EUR','Interest EUR','Extra principal EUR','Closing loan EUR','Box 1 treatment','Allocated tax benefit EUR','Net scheduled EUR','Unused extra EUR','Nominal annual rate %','Total bank payment EUR']];
  let opening=selected.initialBalance;
  for(const r of selected.rows){
    const bucket=selected.annualTaxBuckets?.[r.year];
    const withheld=withhold||bucket?.withheld;
    const status=withheld?'Unavailable':gate.nonMain?'Non-main home':!tax.enabled?'Excluded':bucket?.box1Trace?'Automatic 2026':'Manual rate';
    const annualRate=setup.fixedRateMonths!=null&&r.monthIndex>=setup.fixedRateMonths?setup.resetRatePct:setup.ratePct;
    rows.push([`${r.year}-${String(r.month).padStart(2,'0')}`,type,csvAmount(opening),csvAmount(r.gross),csvAmount(r.principal),
      csvAmount(r.interest),csvAmount(r.extra),csvAmount(r.balance),status,withheld?null:csvAmount(r.taxReturn),withheld?null:csvAmount(r.net),
      csvAmount(r.unusedExtra),opening>0?annualRate:null,csvAmount(r.gross+r.extra)]);
    opening=r.balance;
  }
  return rows;
}
function box3Rows(plan){
  if(!plan?.available||!plan.yearBuckets?.length)return [];
  const rows=[['Year','Rules','Method','1 Jan investments EUR','1 Jan savings EUR','1 Jan debt EUR','Portfolio before tax EUR','Settled Box 3 EUR','Unsettled estimate EUR','Paid from savings EUR','Paid from investments EUR','Paid externally EUR','Portfolio after settlement EUR','Closing savings EUR','Closing debt EUR']];
  for(const b of plan.yearBuckets){
    rows.push([b.year,b.regime==='current'?'2026 rules':'Box 3 excluded',b.method,csvAmount(b.jan1Portfolio),csvAmount(b.jan1Savings),
      csvAmount(b.jan1Debt),csvAmount(b.endBeforeTax),csvAmount(b.box3Tax),csvAmount(b.unsettledTax),
      csvAmount(b.taxPaidFromSavings),csvAmount(b.taxPaidFromPortfolio),csvAmount(b.externalTax),
      csvAmount(b.endAfterTax),csvAmount(b.endSavings),csvAmount(b.endDebt)]);
  }
  return rows;
}
function normalizeMortgageType(value){return value==='linear'?'linear':value==='annuity'?'annuity':null;}
function manualRateActive(treatment){return treatment==='manual';}
function mortgageAuthority(explicitStage91,visibleSelection,legacyPlanner){
  return normalizeMortgageType(explicitStage91)||normalizeMortgageType(visibleSelection)||normalizeMortgageType(legacyPlanner);
}
function authoritativeImportedMortgageType(sourceMode,mode,persisted,resolvedType){
  if(sourceMode!=='imported'||mode==='buy-rent'||mode==='downpayment')return normalizeMortgageType(resolvedType);
  return normalizeMortgageType(persisted)||normalizeMortgageType(resolvedType);
}
function readPersistedMortgageType(){
  try{return normalizeMortgageType(localStorage.getItem(MORTGAGE_TYPE_KEY));}catch(_error){return null;}
}
function readLegacyPlannerMortgageType(){
  try{const planner=JSON.parse(localStorage.getItem(PLANNER_STATE_KEY)||'null');return normalizeMortgageType(planner?.meta?.mortgageType);}catch(_error){return null;}
}
function visibleMortgageType(){
  if(typeof document==='undefined')return null;
  return normalizeMortgageType(document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType);
}
function readMortgageAuthority(){return mortgageAuthority(readPersistedMortgageType(),visibleMortgageType(),readLegacyPlannerMortgageType());}

function patchOutputIntegrity(){
  const OI=root?.OutputIntegrity;
  if(!OI||OI.__stage91CsvSafe)return;
  OI.csvEscape=csvEscape;
  OI.outputCsv=function(model,extraRows=[]){
    const rows=Array.isArray(model)?model:model?.exportRows;
    if(!Array.isArray(rows))throw new TypeError('outputCsv requires an output model or export rows');
    return rowsToCsv([['Section','Assumption','Value'],...rows,...extraRows]);
  };
  Object.defineProperty(OI,'__stage91CsvSafe',{value:true,enumerable:false});
}

function installScenarioSourceAuthority(){
  const SC=root?.ScenarioCore;if(!SC||SC.__stage91MortgageSourceAuthority)return;
  const original=SC.resolveScenarioInputSource.bind(SC);
  SC.resolveScenarioInputSource=function(args={}){
    const resolved=original(args),type=authoritativeImportedMortgageType(args.sourceMode,resolved.mode,readMortgageAuthority(),resolved.mortgageType);
    if(!resolved.importedClosing&&type&&args.sourceMode==='imported'&&resolved.mode!=='buy-rent'&&resolved.mode!=='downpayment')resolved.mortgageType=type;
    return resolved;
  };
  Object.defineProperty(SC,'__stage91MortgageSourceAuthority',{value:true,enumerable:false});
}

function installMortgageTypePersistence(){
  if(typeof document==='undefined')return;
  const cards=Array.from(document.querySelectorAll('.compare-card[data-mort-type]'));
  document.documentElement.dataset.stage91MortgageCardsAtBoot=String(cards.length);
  document.documentElement.dataset.stage91MortgagePersistence='delegated';
  let syncing=false;
  const activeType=()=>visibleMortgageType();
  const read=()=>readPersistedMortgageType();
  const write=type=>{const normalized=normalizeMortgageType(type);if(!normalized)return null;try{localStorage.setItem(MORTGAGE_TYPE_KEY,normalized);}catch(_error){}return normalized;};
  const desired=()=>mortgageAuthority(read(),activeType(),readLegacyPlannerMortgageType());
  const restore=()=>{
    const saved=desired();if(!saved)return null;
    const explicit=read(),active=activeType();
    if(!explicit&&active)return active;
    if(active===saved)return saved;
    const target=document.querySelector(`.compare-card[data-mort-type="${saved}"]`);
    if(target&&!syncing){syncing=true;try{target.click();}finally{syncing=false;}}
    return saved;
  };
  const imported=()=>document.querySelector('input[name="scenarioDataSource"]:checked')?.value==='imported';
  const enforceImported=()=>{
    if(!imported()||document.getElementById('scenarioPurchaseSnapshot')?.value)return null;
    const type=restore()||readMortgageAuthority();if(!type)return null;
    const field=document.getElementById('scenarioMortgageMethodFresh');
    if(field&&field.value!==type){field.value=type;field.dispatchEvent(new Event('change',{bubbles:true}));}
    return type;
  };
  document.addEventListener('click',event=>{
    const card=event.target?.closest?.('.compare-card[data-mort-type]');
    if(!card||syncing)return;
    write(card.dataset.mortType);
    queueMicrotask(restore);
  },true);
  document.getElementById('plannerReset')?.addEventListener('click',()=>{try{localStorage.removeItem(MORTGAGE_TYPE_KEY);}catch(_error){}},{capture:true});
  const refresh=document.getElementById('scenarioRefreshImport'),source=document.getElementById('scenarioSourceImported'),comparison=document.getElementById('comparisonType');
  refresh?.addEventListener('click',restore,{capture:true});
  refresh?.addEventListener('click',()=>queueMicrotask(enforceImported));
  source?.addEventListener('click',restore,{capture:true});
  source?.addEventListener('change',()=>queueMicrotask(enforceImported));
  comparison?.addEventListener('input',()=>queueMicrotask(enforceImported));
  comparison?.addEventListener('change',()=>queueMicrotask(enforceImported));
  document.querySelectorAll('input[name="scenarioDataSource"]').forEach(el=>el.addEventListener('change',event=>{if(event.target?.value==='imported'){restore();queueMicrotask(enforceImported);}},{capture:true}));
  const observer=new MutationObserver(()=>{if(!syncing&&read()&&activeType()!==read())queueMicrotask(restore);});
  cards.forEach(card=>observer.observe(card,{attributes:true,attributeFilter:['class','aria-pressed']}));
  restore();queueMicrotask(enforceImported);
}

function installScenarioConditionalControls(){
  if(typeof document==='undefined')return;
  const treatment=document.getElementById('scenarioTaxTreatmentFresh'),manual=document.getElementById('scenarioManualDeductionFresh');
  if(!treatment||!manual)return;
  const field=manual.closest('.field');
  const sync=()=>{manual.disabled=false;field?.classList.toggle('hidden',!manualRateActive(treatment.value));};
  treatment.addEventListener('input',sync);treatment.addEventListener('change',sync);
  document.querySelectorAll('input[name="scenarioDataSource"]').forEach(el=>el.addEventListener('change',()=>queueMicrotask(sync)));
  document.getElementById('scenarioRefreshImport')?.addEventListener('click',()=>queueMicrotask(sync));
  sync();
}

function bootBrowser(){
  if(typeof document==='undefined')return;
  patchOutputIntegrity();
  installScenarioSourceAuthority();
  installMortgageTypePersistence();
  installScenarioConditionalControls();
  const $=id=>document.getElementById(id);
  const style=document.createElement('style');
  style.id='stage91QualityStyle';
  style.textContent=`:root{--muted:#66665f}@media(prefers-color-scheme:dark){:root{--muted:#b8b8b1}}.compare-card[data-mort-type] *{pointer-events:none}.stage91-chart-table{margin-top:12px}.stage91-chart-table table{min-width:620px}.stage91-chart-table tbody td{font-variant-numeric:tabular-nums}.stage91-chart-table .table-wrap{max-height:360px}`;
  document.head.appendChild(style);

  function labelFor(el){
    if(el?.id){const label=document.querySelector(`label[for="${CSS.escape(el.id)}"]`);if(label)return String(label.textContent||el.id).trim();}
    if(el?.dataset?.field)return`Phase ${Number(el.dataset.i||0)+1} · ${el.dataset.field}`;
    return el?.id||el?.name||'Control';
  }
  function exportRows(){
    const rows=[['Model','Version',root.MODEL_META?.version||'R6.6'],['Model','Rule year',root.MODEL_META?.ruleYear||2026],['Model','Generated',new Date().toISOString()]],seen=new Set();
    document.querySelectorAll('input,select').forEach(el=>{
      if(el.type==='hidden'||el.disabled||el.hasAttribute('data-inactive-historical-snapshot'))return;
      const key=el.id||`${el.dataset?.i||''}:${el.dataset?.field||''}:${el.name||''}`;
      if(!key||seen.has(key))return;seen.add(key);
      const value=(el.type==='checkbox'||el.type==='radio')?(el.checked?'Yes':'No'):(el.selectedOptions?.[0]?.textContent||el.value);
      rows.push([el.closest('.panel')?.id?.replace('tab-','')||'Planner',labelFor(el),value]);
    });
    const plan=root.__DIMP_CANONICAL_RESULT;
    if(plan?.available&&!plan.ignored&&plan.yearBuckets?.length){
      const first=plan.yearBuckets[0];
      const opening=plan.assumptions.startMonth===1||$('assumePlanStartAsJan1')?.checked;
      rows.push(['Investment','1 January balance source',opening?'Plan-start balances':'Historical balances'],
        ['Investment','1 January investments used (EUR)',csvAmount(first.jan1Portfolio)],
        ['Investment','1 January savings used (EUR)',csvAmount(first.jan1Savings)],
        ['Investment','1 January debt used (EUR)',csvAmount(first.jan1Debt)],
        ['Investment','Box 3 settled through',root.OutputIntegrity.settlementPeriod(plan)]);
    }
    const gate=root.PurchaseCosts?.getBox1Gate?.();
    if(gate?.blocked||gate?.nonMain)rows.push(['Mortgage','Box 1 treatment',gate.blocked?gate.reason:'Non-main home. No mortgage relief or eigenwoningforfait.']);
    if($('mortgageMode')?.value==='purchase'){
      const p=root.PurchaseCosts?.getSummary();
      if(p){
        rows.push(['Mortgage','Occupancy',p.occupancy]);
        if(p.nhgPending)rows.push(['Mortgage','Closing cash basis','Excludes pending NHG fee']);
        for(const [label,key] of [['Transfer tax','transferTax'],['Required loan','requiredLoan'],['Cash required at 100% LTV','totalCashRequired'],['Total cash shortfall','totalCashShortfall'],
          ['Down payment','downPayment'],['Cash needed at closing','cashNeeded'],['Remaining savings','remainingSavings'],
          ['Deductible financing costs','deductibleFinancingCosts'],['Annual ground rent','groundLeaseAnnual'],['NHG fee','nhgFee']]){
          rows.push(['Mortgage',label,p.valid&&Number.isFinite(p[key])?p[key].toFixed(2):'']);
        }
      }
    }
    for(const [id,title] of [['purchaseMonthlyCheck','Monthly budget check'],['creditResult2026','2026 general tax credit sensitivity'],['purchasePartnerResult','2026 partner allocation sensitivity']]){
      const el=$(id);
      if(el?.textContent.trim()&&!el.closest('[hidden],.hidden')&&!(id!=='creditResult2026'&&$('mortgageMode').value!=='purchase')){
        rows.push(['Mortgage',title,el.textContent.trim()]);
      }
    }
    rows.push(...(root.Stage91Remediation?.contributionRows?.()||[]));
    const purchaseAssumptions=$('scenarioPurchaseAssumptions')?.textContent.trim();
    if(purchaseAssumptions)rows.push(['Scenarios','Purchase assumptions',purchaseAssumptions]);
    const importedProfile=$('scenarioImportedHomeProfile')?.value;
    if($('scenarioSourceImported')?.checked&&importedProfile&&!root.ScenarioCore.isPurchaseMode($('comparisonType').value)){
      const closing=root.__DIMP_ACTIVE_SCENARIO_CONFIG?.importedClosing;
      const linked=Boolean($('scenarioPurchaseSnapshot')?.value);
      const profile=linked&&!closing?'Unavailable':closing?.rules.propertyUse==='non-main'?'non-main':importedProfile;
      rows.push(['Scenarios','Imported mortgage profile',profile]);
      if(closing)rows.push(['Scenarios','NHG fee at closing',csvAmount(closing.fee)],
        ['Scenarios','Total cash required at closing',csvAmount(closing.ledger.totalBuyerCash)],
        ['Scenarios','Savings after closing',csvAmount(closing.ledger.remainingSavings)]);
    }
    const canonical=root.OutputIntegrity?.canonicalExportRows?.({plan:root.__DIMP_CANONICAL_RESULT,comparison:root.__DIMP_CANONICAL_COMPARISON,nextEuro:root.__DIMP_CANONICAL_NEXT_EURO})||[];
    canonical.forEach(row=>rows.push(row));
    return rows;
  }
  function downloadCsv(name,rows){
    const csv='\uFEFF'+rowsToCsv(rows),blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=`${name}-${root.MODEL_META?.version||'R6.6'}-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  document.addEventListener('click',event=>{
    const button=event.target?.closest?.('#exportAssumptionsCsv');if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();
    downloadCsv('dutch-investment-mortgage-plan',exportRows());
  },true);

  function addTableExport(bodyId,id,label,filename,getRows){
    const wrap=$(bodyId)?.closest('.table-wrap');if(!wrap||$(id))return;
    const button=document.createElement('button');
    button.id=id;button.type='button';button.className='table-export';button.textContent=label;
    const status=document.createElement('p');status.className='table-export-status';status.setAttribute('role','status');
    wrap.before(button,status);
    button.addEventListener('click',()=>{
      const rows=getRows();
      if(!rows.length){
        status.textContent='Export unavailable. '+(bodyId==='scheduleBody'?'Check the loan and complete the required inputs.':'Complete the plan and resolve the Box 3 warnings.');
        return;
      }
      downloadCsv(filename,rows);
      status.textContent=`CSV prepared with ${rows.length-1} ${bodyId==='scheduleBody'?'monthly':'annual'} rows.`;
    });
    const clear=()=>{if(status.textContent)status.textContent='';};
    document.addEventListener('input',clear);
    document.addEventListener('change',clear);
  }
  addTableExport('scheduleBody','exportMortgageCsv','Export full term by month (CSV)','dutch-investment-mortgage-plan-mortgage',()=>mortgageRows(root.PlannerState?.fullMortgageReport?.()));
  addTableExport('box3YearBody','exportBox3Csv','Export Box 3 by year (CSV)','dutch-investment-mortgage-plan-box3',()=>box3Rows(root.__DIMP_CANONICAL_RESULT));

  function ensureChartTable(){
    const canvas=$('mainChart'),wrap=canvas?.closest('.chart-wrap');if(!canvas||!wrap||$('stage91ChartTable'))return;
    const details=document.createElement('details');details.id='stage91ChartTable';details.className='inner-fold stage91-chart-table';
    details.innerHTML='<summary>Table alternative for investment and mortgage chart</summary><div class="inner-fold-body"><p class="subsection-copy">The same modeled timeline shown in the chart, available as text.</p><div class="table-wrap"><table><thead><tr><th>Date</th><th>Investment portfolio</th><th>Mortgage balance</th><th>Total invested</th></tr></thead><tbody id="stage91ChartTableBody"></tbody></table></div></div>';
    wrap.insertAdjacentElement('afterend',details);canvas.setAttribute('aria-describedby','stage91ChartTable');
  }
  function money(value){const n=Number(value);return Number.isFinite(n)?Math.round(n).toLocaleString('en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0}):'—';}
  function renderChartTable(){
    ensureChartTable();const body=$('stage91ChartTableBody');if(!body)return;body.innerHTML='';const series=root.__DIMP_CANONICAL_RESULT?.series||[];
    if(!series.length){const tr=document.createElement('tr');tr.innerHTML='<td colspan="4">Timeline unavailable until the plan inputs are valid.</td>';body.appendChild(tr);return;}
    const frag=document.createDocumentFragment();series.forEach(row=>{const tr=document.createElement('tr'),date=Number.isFinite(Number(row.year))?`${String(row.month||'').padStart(2,'0')}/${row.year}`:'—';tr.innerHTML=`<td>${date}</td><td>${money(row.portfolio)}</td><td>${money(row.mortgage)}</td><td>${money(row.invested)}</td>`;frag.appendChild(tr);});body.appendChild(frag);
  }
  let queued=false;function queue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;renderChartTable();});}
  ensureChartTable();renderChartTable();document.addEventListener('input',queue);document.addEventListener('change',queue);window.addEventListener('load',queue,{once:true});
  const tableNames={
    scheduleBody:'Mortgage payment schedule',box3YearBody:'Annual Box 3 amounts',box1BridgeBody:'Annual Box 1 calculation',
    stage91ChartTableBody:'Investment and mortgage timeline',scenarioBreakdownBodyNew:'Strategy comparison',
    scenarioFundingBodyNew:'Purchase funding',sensitivityBodyNew:'Investment return sensitivity',nextEuroQuickBody:'Extra payment comparisons'
  };
  for(const [id,title] of Object.entries(tableNames)){
    const wrap=$(id)?.closest('.table-wrap');if(!wrap)continue;
    wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',title);
    const hint=document.createElement('p');hint.className='table-pan-hint';
    hint.textContent='Scroll sideways for more columns.';wrap.before(hint);
  }
}

if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootBrowser,{once:true});else bootBrowser();}else patchOutputIntegrity();
return{VERSION,MORTGAGE_TYPE_KEY,PLANNER_STATE_KEY,spreadsheetSafe,csvEscape,rowsToCsv,normalizeMortgageType,manualRateActive,mortgageAuthority,authoritativeImportedMortgageType,readPersistedMortgageType,readLegacyPlannerMortgageType,visibleMortgageType,readMortgageAuthority,patchOutputIntegrity,installScenarioSourceAuthority,installMortgageTypePersistence,installScenarioConditionalControls,bootBrowser};
});
