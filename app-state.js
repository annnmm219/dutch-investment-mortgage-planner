(function(root,factory){
  const Policy2026=typeof module==='object'&&module.exports?require('./policy-2026.js'):root.Policy2026;
  const api=factory(Policy2026);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PlannerState=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Policy2026){
'use strict';
if(!Policy2026)throw new Error('Policy2026 must load before app-state.js');
const RULING_CAP=Policy2026.VALUES.thirtyPercentRuling.maxTaxFreeAllowance;

const STORAGE_KEY='dutch-investment-mortgage-planner:r6';
const PLANNER_STORAGE_KEY_PATTERN=/^(?:dimp|dutch-investment-mortgage-planner)/;
// File previews and sandboxed frames may throw before even returning Storage.
function browserStorage(){
  try{return window.localStorage||null;}catch{return null;}
}
function clearPlannerStorage(storage){
  if(!storage||typeof storage.key!=='function'||typeof storage.removeItem!=='function')return [];
  const keys=[];
  const length=Number(storage.length)||0;
  for(let i=0;i<length;i++){
    const key=storage.key(i);
    if(key&&PLANNER_STORAGE_KEY_PATTERN.test(key))keys.push(key);
  }
  keys.forEach(key=>{try{storage.removeItem(key);}catch{}});
  return keys;
}
const STATE_KIND='dimp.planner-state.v2';
const SCHEMA_VERSION=2;

const historyFields=new Set(['singleStarterUsed','purchaseBuyerAUsed','purchaseBuyerBUsed','scenarioStarterUnusedNew']);
function restoredHistory(id,entry,explicit){
  if(!historyFields.has(id)||!entry)return entry;
  let answer=entry.value;
  if(entry.kind==='checked'){
    const used=id==='scenarioStarterUnusedNew'?!answer:answer;
    answer=used?'yes':'no';
  }
  // Old saves copied the initial No whether or not a buyer ever visited the form.
  return {kind:'value',value:answer==='no'&&!explicit?'':String(answer??'')};
}
function controlKey(el){
  if(!el)return null;
  if(el.id)return`id:${el.id}`;
  const i=el.dataset?.i,field=el.dataset?.field;
  if(i!==undefined&&field)return`phase:${i}:${field}`;
  return null;
}
function isPersistable(el){
  if(!el||(el.disabled&&!historyFields.has(el.id)))return false;
  const tag=String(el.tagName||'').toLowerCase();
  if(tag!=='input'&&tag!=='select')return false;
  if(tag==='input'&&String(el.type||'').toLowerCase()==='hidden')return false;
  return Boolean(controlKey(el));
}
function appraisalMeta(meta){
  const mode=meta?.purchaseAppraisalMode;
  const result=mode==='auto'||mode==='manual'?{purchaseAppraisalMode:mode}:{};
  const state=meta?.wozState;
  if(typeof state?.existing==='string'&&(state.purchase===null||typeof state.purchase==='string')){
    result.wozState={existing:state.existing,purchase:state.purchase};
  }
  return result;
}
function captureControls(controls,meta={}){
  const values={};
  Array.from(controls||[]).forEach(el=>{
    if(!isPersistable(el))return;
    const key=controlKey(el),type=String(el.type||'').toLowerCase();
    values[key]=(type==='checkbox'||type==='radio')?{kind:'checked',value:Boolean(el.checked)}:{kind:'value',value:String(el.value??'')};
  });
  return{kind:STATE_KIND,schema:SCHEMA_VERSION,explicitStarterHistory:true,savedAt:new Date().toISOString(),controls:values,meta:{...appraisalMeta(meta),activeTab:['investment','mortgage','scenarios'].includes(meta.activeTab)?meta.activeTab:null,mortgageType:meta.mortgageType==='linear'?'linear':meta.mortgageType==='annuity'?'annuity':null}};
}
function validControlKey(key){return/^id:[A-Za-z][A-Za-z0-9_-]*$/.test(key)||/^phase:\d+:[A-Za-z][A-Za-z0-9_-]*$/.test(key)}
function normalizeControls(raw){
  const controls={};
  Object.entries(raw&&typeof raw==='object'?raw:{}).forEach(([key,entry])=>{
    if(!validControlKey(key)||!entry||typeof entry!=='object')return;
    if(entry.kind==='checked'&&typeof entry.value==='boolean')controls[key]={kind:'checked',value:entry.value};
    if(entry.kind==='value'&&(typeof entry.value==='string'||typeof entry.value==='number')&&String(entry.value).length<=500)controls[key]={kind:'value',value:String(entry.value)};
  });
  return controls;
}
function migrateV1(value){
  if(value?.schema!==1||!value.controls||typeof value.controls!=='object')return null;
  const controls=normalizeControls(value.controls);
  if(!controls['id:grossAnnualIncome']&&controls['id:grossIncome'])controls['id:grossAnnualIncome']={...controls['id:grossIncome']};
  return{kind:STATE_KIND,schema:SCHEMA_VERSION,savedAt:typeof value.savedAt==='string'?value.savedAt:null,controls,meta:value.meta,migratedFrom:1};
}
function normalizePayload(raw){
  let value=raw;
  if(typeof raw==='string'){try{value=JSON.parse(raw)}catch{return null;}}
  if(!value||typeof value!=='object')return null;
  if(value.schema===1)value=migrateV1(value);
  if(!value||value.schema!==SCHEMA_VERSION||value.kind!==STATE_KIND||!value.controls||typeof value.controls!=='object')return null;
  const activeTab=['investment','mortgage','scenarios'].includes(value.meta?.activeTab)?value.meta.activeTab:null;
  const controls=normalizeControls(value.controls);
  for(const id of historyFields){
    const key='id:'+id;
    if(controls[key])controls[key]=restoredHistory(id,controls[key],value.explicitStarterHistory===true);
  }
  return{kind:STATE_KIND,schema:SCHEMA_VERSION,explicitStarterHistory:true,savedAt:typeof value.savedAt==='string'?value.savedAt:null,controls,meta:{...appraisalMeta(value.meta),activeTab,mortgageType:value.meta?.mortgageType==='linear'?'linear':value.meta?.mortgageType==='annuity'?'annuity':null},migratedFrom:value.migratedFrom===1?1:null};
}
function applyEntry(el,entry){
  if(!el||!entry||typeof entry!=='object')return false;
  if(entry.kind==='checked'){
    // Previous versions stored a checked box for an exemption already used.
    if(['purchaseBuyerAUsed','purchaseBuyerBUsed'].includes(el.id))el.value=entry.value?'yes':'no';
    else el.checked=Boolean(entry.value);
    return true;
  }
  if(entry.kind==='value'){el.value=String(entry.value??'');return true;}
  return false;
}
function normalizeDecimalString(value){return String(value??'').trim().replace(/,/g,'.')}

// Only EUR fields use thousands groups. Rates such as 3.875 and 3,875 retain all digits.
const MONEY_FIELDS=new Set([
  'mortBalance','grossAnnualIncome','housePrice','ownSavings','wozValue','purchaseAppraisedValue','purchaseDownPayment','purchaseNhgFee',
  'purchaseGroundLease','purchaseGroundRentNotary','purchaseTransferTax','purchaseNotaryTransfer',
  'purchaseNotaryMortgage','purchaseValuation','purchaseMortgageAdvice','purchaseInspection',
  'purchaseBankGuarantee','purchaseAgentFee','purchaseOtherCosts','startPortfolio','box3Savings',
  'box3Debt','box3DebtMonthlyRepayment','currentAllowance','currentDebtThreshold','firstJan1Portfolio',
  'firstJan1Savings','firstJan1Debt','nextEuroAmount',
  ...['StartPortfolio','StartSavings','StartDebt','MortgageBalance','Income','Woz','CurrentAllowance',
    'DebtThreshold','FirstJan1Portfolio','FirstJan1Savings','FirstJan1Debt','DebtRepayment',
    'CommonMonthlyInvestment'].map(name=>'scenario'+name+'Fresh'),
  ...['BuyPrice','BuyCosts','DownPayment','Rent','DpPrice','DpCosts','DownA','DownB',
    'PurchaseAppraisedValue','ManualTransferTax','JointTransferTax','ExtraMonthly','HomeValue',
    'SellRent','MonthlyBudget','Vve','Maintenance','OwnerTaxes','Insurance','GroundLease',
    'GroundRentNotary','OwnerTotal','DeductibleFinancingCosts','NhgNonEnergyCostStack',
    'PropertyRentalIncome','PropertyPrivateUseWoz','QualifyingEnergySpend','BuyWoz','DpWoz'
  ].map(name=>'scenario'+name+'New')
]);
function normalizeEntry(el){
  if(el?.dataset?.flexNumber!=='1')return;
  const raw=el.value;
  if(!/[,\.\s]/.test(raw))return;
  const money=MONEY_FIELDS.has(el.id)||['monthlyInvest','mortgageExtra','annualBonus'].includes(el.dataset.field);
  let value=raw;
  if(money){
    // Support Dutch and English grouping, including pasted amounts with non-breaking spaces.
    const groups=raw.trim().replace(/[\u00a0\u202f]/g,' ').match(/^([+-]?[1-9]\d*)([., ])\d{3}(?:\2\d{3})*(?:([.,])\d{1,2})?$/);
    if(groups&&groups[2]!==groups[3])value=groups[0].split(groups[2]).join('');
  }
  value=value.replace(/,/g,'.');
  // Invalid phase drafts must remain exactly as typed until corrected.
  if(el.dataset.field&&(raw.trim().startsWith('-')||!Number.isFinite(Number(value))))return;
  if(raw===value)return;
  const caret=el.selectionStart;
  el.value=value;
  if(caret!==null)el.setSelectionRange(Math.max(0,caret+value.length-raw.length),Math.max(0,caret+value.length-raw.length));
}
function parseFlexibleNumber(value){const s=normalizeDecimalString(value);if(!s||s==='-'||s==='.'||s==='-.')return NaN;const n=Number(s);return Number.isFinite(n)?n:NaN}
function clampFlexibleValue(value,min,max){let n=parseFlexibleNumber(value);if(!Number.isFinite(n))return null;if(Number.isFinite(min))n=Math.max(min,n);if(Number.isFinite(max))n=Math.min(max,n);return n}
const RULING_2027_LINE='30% ruling: we can only convert your pay for 2026. Enter your taxable pay from your payslip. The Dutch payroll tables published on 10 Dec 2026 list 2027 thresholds of €53,887 and €40,961, or €49,262 and €37,446 under transitional rules. The lower figure in each pair is for qualifying graduates under 30. Your start date can affect both the rate and the threshold. Some figures may still change.';
const RULING_LATER_YEARS_LINE='After 2026, this plan keeps your taxable pay the same each year. It does not show your ruling ending or changing to 27%.';
function estimateTaxableIncome2026({grossIncome=0,use30Ruling=false,under30WithMasters=false,rulingRate=.30,maxTaxFree=RULING_CAP,startYear=2026}={}){
  const gross=Math.max(0,Number(grossIncome)||0);
  if(use30Ruling&&Number(startYear)>=2027)return{available:false,taxable:null,line:RULING_2027_LINE};
  if(!use30Ruling)return gross;
  const ruling=Policy2026.VALUES.thirtyPercentRuling;
  const floor=under30WithMasters?ruling.taxableSalaryThresholdUnder30Masters:ruling.taxableSalaryThreshold;
  // 2026 only. If gross is at or below the applicable threshold, apply no reduction.
  if(gross<=floor)return gross;
  const taxFree=Math.min(gross*Math.max(0,Number(rulingRate)||0),Math.max(0,Number(maxTaxFree)||0));
  const taxable=gross-taxFree;
  // If a full 30% would bring taxable salary to or below the threshold, cap the reduction so taxable salary stays just above it: taxable = threshold + EUR 1.
  if(taxable<=floor)return floor+1;
  return Math.max(0,taxable);
}
function rulingPayState({startYear=2026,use30Ruling=false,grossIncome=0,under30WithMasters=false,taxablePay=null,confirmed=false,saved=false}={}){
  const year=Math.round(Number(startYear)||2026);
  const ruling=use30Ruling===true||saved===true;
  const entered=taxablePay==null||taxablePay===''?null:Number(taxablePay);
  if(ruling&&year>=2027){
    if(confirmed===true&&Number.isFinite(entered))return{available:true,taxable:entered,line:RULING_LATER_YEARS_LINE,inputLabel:'Taxable yearly pay',showLater:true};
    return{available:false,taxable:null,line:RULING_2027_LINE,inputLabel:'Taxable yearly pay',showLater:true};
  }
  const taxable=estimateTaxableIncome2026({grossIncome,use30Ruling:ruling&&year<2027,under30WithMasters,startYear:year});
  return{available:true,taxable,line:'',inputLabel:'Annual income before tax (Box 1, €)',showLater:Boolean(ruling)};
}
function rulingResultGate({startYear=2026,use30Ruling=false,storedTaxable=null,confirmed=false}={}){
  const year=Math.round(Number(startYear)||2026);
  if(use30Ruling&&year>=2027&&confirmed!==true)return{available:false,taxable:null,figure:'unavailable'};
  return{available:true,taxable:storedTaxable,figure:null};
}
function manualDeductionPercent(rawManual){
  const parsed=parseFlexibleNumber(rawManual);
  return Number.isFinite(parsed)?parsed:Policy2026.VALUES.box1.ownHomeDeductionMaxRate*100;
}
function monthlyEquivalentExtra(amount,frequency='monthly'){
  const value=Math.max(0,Number(amount)||0);
  return frequency==='yearly'?value/12:value;
}
function mortgageReportingMonths({mode='investment',startYear=2026,startMonth=1,investmentMonths=120,mortgageTermMonths=360,specificYear=2035}={}){
  const term=Math.max(1,Math.round(Number(mortgageTermMonths)||1));
  const invest=Math.max(1,Math.round(Number(investmentMonths)||1));
  if(mode==='mortgage')return term;
  if(mode==='year'){
    const sy=Number(startYear)||2026,sm=Math.min(12,Math.max(1,Number(startMonth)||1)),ey=Math.max(sy,Math.round(Number(specificYear)||sy));
    const throughDecember=(ey-sy)*12+(13-sm);
    return Math.min(term,Math.max(1,throughDecember));
  }
  return Math.min(term,invest);
}

function bootBrowser(){
  if(typeof window==='undefined'||typeof document==='undefined')return;
  const storage=browserStorage(),FC=window.FinanceCore;
  let restoring=false,storageWorks=Boolean(storage),syncingIncome=false,convertingPhase=false;
  const $=id=>document.getElementById(id);
  const fmt=v=>'€'+Math.round(Number(v)||0).toLocaleString('nl-NL');
  const fmtSigned=v=>(Number(v)<0?'−':'+')+fmt(Math.abs(Number(v)||0));
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  function safeGet(){if(!storageWorks)return null;try{return storage.getItem(STORAGE_KEY)}catch{storageWorks=false;return null}}
  function safeSet(value){if(!storageWorks)return false;try{storage.setItem(STORAGE_KEY,value);return true}catch{storageWorks=false;return false}}
  function safeRemove(){if(!storageWorks)return;try{clearPlannerStorage(storage);}catch{storageWorks=false;}}
  const phaseFields=window.PlannerPhaseFields||[];
  function controls(){
    return [...document.querySelectorAll('input,select'),...phaseFields.filter(field=>!field.isConnected)].filter(isPersistable);
  }
  function meta(){return{wozState:window.PurchaseCosts?.getWozState(),purchaseAppraisalMode:window.PurchaseCosts?.getAppraisalMode(),activeTab:document.querySelector('.panel.active')?.id.slice(4)||null,mortgageType:document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType||null}}
  function dispatch(el){el?.dispatchEvent(new Event('input',{bubbles:true}));el?.dispatchEvent(new Event('change',{bubbles:true}))}

  const style=document.createElement('style');
  style.textContent=`.planner-storage-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:var(--surface);border:.5px solid var(--border);border-radius:var(--radius);padding:10px 13px;margin:-5px 0 14px;font-size:11px;color:var(--muted)}.planner-storage-actions{display:flex;align-items:center;gap:9px}.planner-reset{border:.5px solid var(--border2);border-radius:var(--small);background:var(--alt);color:var(--secondary);font:inherit;font-size:11px;padding:7px 10px;cursor:pointer}.planner-reset:hover{color:var(--text)}.r6-methodology{margin-bottom:10px}.field-disabled{opacity:.55}.field-disabled input{cursor:not-allowed}.ux-period{margin-bottom:12px}.ux-period:empty{display:none}.ux-household-fold{margin-top:12px}.ux-position-note{margin:0 0 12px}.ux-flex-number{width:100%;min-height:40px;border:.5px solid var(--border2);border-radius:var(--small);background:var(--surface);color:var(--text);padding:8px 10px;font:inherit;font-size:13px;outline:none}.ux-income-toggle{margin-top:8px}.ux-income-used{margin-top:7px}.ux-horizon-grid{margin-top:12px}.ux-phase-frequency-hidden{display:none!important}@media(min-width:1001px){#phaseList .phase-fields{grid-template-columns:repeat(5,minmax(0,1fr))!important}}`;
  document.head.appendChild(style);

  const header=document.querySelector('header');
  if(header&&!$('plannerStorageBar')){
    const bar=document.createElement('div');bar.id='plannerStorageBar';bar.className='planner-storage-bar';
    bar.innerHTML=`<span class="planner-storage-actions"><span id="plannerSaveStatus">Not saved yet</span><span class="header-status-sep" aria-hidden="true">·</span><button type="button" class="planner-reset" id="plannerReset">Reset examples</button></span>`;
    header.insertAdjacentElement('afterend',bar);
  }
  const modelDetails=Array.from(document.querySelectorAll('details.fold')).find(d=>/Model status and sources/i.test(d.querySelector('summary')?.textContent||''));
  const modelBody=modelDetails?.querySelector('.fold-body');
  if(modelBody&&!$('r6Methodology')){
    const privacy=document.createElement('div');privacy.id='r6DataHandling';privacy.className='callout r6-methodology';
    privacy.innerHTML=`<strong>Data handling.</strong> There is no account and no planner server. Your inputs are stored only in this browser's localStorage so they survive a refresh, and they are never uploaded. "Clear saved plan" deletes everything this planner saved in this browser and starts a plan with zero balances. You can also clear site data in your browser. All code, including the chart library, is served from this site. No third-party requests, analytics or tracking cookies. Opening the downloaded file locally needs no web host. If you open a preview link, the preview service may log your IP address and page requests. On GitHub Pages, GitHub records your IP address for security. See the GitHub Privacy Statement at <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement</a>`;
    modelBody.appendChild(privacy);
  }

  const status=$('plannerSaveStatus');
  function setStatus(text){
    if(!status)return;
    if(!storageWorks){
      if(status.dataset.saveState==='unavailable')return;
      status.dataset.saveState='unavailable';
      const privacy=$('r6DataHandling');
      if(privacy)privacy.textContent='Automatic saving is unavailable in this browser. Closing or reloading this page discards unsaved inputs. Exported files contain personal financial data. Store them privately.';
      status.removeAttribute('aria-labelledby');
      status.setAttribute('role','status');
      status.textContent='Unsaved changes clear on reload.';
      document.dispatchEvent(new Event('dimp-save-status'));
      return;
    }
    status.textContent=text;
  }
  let persistReady=document.readyState==='complete';
  function save(){if(restoring||!persistReady)return;const payload=captureControls(controls(),meta());if(safeSet(JSON.stringify(payload))){const t=new Date();setStatus(`Saved locally ${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}`);document.dispatchEvent(new Event('dimp-save-status'));}else setStatus('Local save unavailable')}
  if(!persistReady)window.addEventListener('load',()=>{persistReady=true;},{once:true});
  function byKey(key){return key.startsWith('id:')?$(key.slice(3)):phaseFields.find(field=>controlKey(field)===key)}

  function prepareRound2Controls(){
    const calcIncome=$('grossIncome'),field=calcIncome?.closest('.field');
    if(calcIncome&&field&&!$('grossAnnualIncome')){
      const label=field.querySelector('label[for="grossIncome"]');if(label){label.htmlFor='grossAnnualIncome';label.textContent='Gross annual employment income';}
      const visible=document.createElement('input');visible.id='grossAnnualIncome';visible.type='number';visible.min='0';visible.step='1000';visible.value=calcIncome.value||'0';
      calcIncome.classList.add('hidden');field.insertBefore(visible,calcIncome);
      const toggle=document.createElement('div');toggle.className='toggle ux-income-toggle';toggle.innerHTML='<input id="use30Ruling" type="checkbox"><label for="use30Ruling">I use the 30% ruling / expat scheme</label>';field.appendChild(toggle);
      const masters=document.createElement('div');masters.className='toggle ux-income-toggle';masters.innerHTML=`<input id="under30Masters" type="checkbox"><label for="under30Masters">Under 30 with a Dutch or equivalent foreign master’s</label>`;field.appendChild(masters);
      const used=document.createElement('p');used.id='taxableIncomeUsed';used.className='inline ux-income-used';field.appendChild(used);
      const help=document.createElement('p');help.id='grossIncomeHelp';help.className='inline';help.textContent=Policy2026.THIRTY_PERCENT_RULING_NOTICE;field.appendChild(help);
    }
    const comparison=$('linearCompare')?.closest('.compare-grid');
    if(comparison&&!$('mortgageReportHorizon')){
      const wrap=document.createElement('div');wrap.className='grid2 ux-horizon-grid';wrap.id='mortgageHorizonControls';
      const startYear=parseFlexibleNumber($('startYear')?.value)||2026;
      wrap.innerHTML=`<div class="field"><label for="mortgageReportHorizon">How far ahead do you want to see your mortgage results?</label><select id="mortgageReportHorizon"><option value="investment" selected>End of investment plan</option><option value="mortgage">End of mortgage term</option><option value="year">A specific year</option></select></div><div class="field hidden" id="mortgageReportYearField"><label for="mortgageReportYear">Report through year</label><input id="mortgageReportYear" type="number" min="2026" max="2100" step="1" value="${startYear+10}"><p class="inline">Through December or the end of the mortgage, whichever comes first.</p></div>`;
      comparison.before(wrap);
    }
  }

  // One editable opening balance. A Scenario gets an explicit copy, never a live link.
  const cashIds=['box3Savings','ownSavings'];
  window.PlannerCash={
    conflict:false,
    planContext(config){
      if($('mortgageMode').value!=='purchase')return config;
      const p=window.PurchaseCosts?.getSummary();
      if(!p?.valid)return config;
      const after={...config,box3Savings:p.remainingSavings};
      // Closing cash leaves after the opening snapshot. Explicit mid-year
      // history is authoritative when the plan starts later in the year.
      if(Number(config.startMonth)===1){
        after.openingAssessment=true;
        after.firstJan1Portfolio=config.startPortfolio;
        after.firstJan1Savings=p.savings;
        after.firstJan1Debt=config.box3Debt;
      }
      return after;
    }
  };
  function mirrorSavings(el){
    if(restoring||!cashIds.includes(el.id))return;
    const peer=$(cashIds.find(id=>id!==el.id));
    peer.value=el.value;
    window.PlannerCash.conflict=false;
    $('resolveSavings')?.remove();
    if(el.id==='box3Savings')window.PurchaseCosts?.sync();
  }
  function restoreSavings(values){
    const investment=values['id:box3Savings']?.value;
    const purchase=values['id:ownSavings']?.value;
    if(investment==null||purchase==null||investment===purchase){
      const amount=investment??purchase??'0';
      for(const id of cashIds)$(id).value=amount;
      return;
    }
    // Preserve both old drafts until the user resolves them. A zero is a value.
    window.PlannerCash.conflict=true;
    const warning=document.createElement('div');
    warning.id='resolveSavings';warning.className='callout warn';warning.setAttribute('role','alert');
    warning.textContent='This saved plan has two savings amounts. Choose one opening balance for both tabs or type a new amount.';
    for(const [name,value] of [['Investment',investment],['Mortgage',purchase]]){
      if(!value.trim()||!Number.isFinite(Number(value))||Number(value)<0)continue;
      const button=document.createElement('button');
      button.type='button';button.textContent=name+' '+Number(value).toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
      button.addEventListener('click',()=>{$('box3Savings').value=value;dispatch($('box3Savings'));});
      warning.appendChild(button);
    }
    $('planStart').after(warning);
  }
  function showPlanContext(){
    const buying=$('mortgageMode').value==='purchase';
    const p=window.PurchaseCosts?.getSummary();
    const context=$('planContext');
    const balance=Number($('mortBalance').value);
    let note='Enter your own amounts. Rates and purchase fees are editable examples.';
    if($('tab-scenarios').classList.contains('active')){
      const result=window.__DIMP_CANONICAL_COMPARISON;
      const ledger=result?.sourcesAndUses?.A||window.__DIMP_ACTIVE_SCENARIO_CONFIG?.importedClosing?.ledger;
      if(result?.sourcesAndUses?.B)note='Check the cash needed for each down payment in the funding table.';
      else if(ledger?.fundingShortfall>0)note='Closing cash is short by '+window.OutputIntegrity.formatClosingCash(ledger.fundingShortfall)+'.';
      else if(result?.valid&&Number.isFinite(ledger?.remainingSavings))
        note=window.OutputIntegrity.formatClosingCash(ledger.totalBuyerCash)+' needed at closing. '+window.OutputIntegrity.formatClosingCash(ledger.remainingSavings)+' left after closing.';
      else note='Scenarios use a separate copy of your inputs. Refresh the import to include changes to your plan.';
    }else if(buying&&p?.valid){
      note='Investment and Mortgage share '+window.OutputIntegrity.formatClosingCash(p.savings)+' before closing. ';
      const cash=window.OutputIntegrity.formatClosingCash;
      if(p.totalCashShortfall==null)note+='Enter an appraisal to check the total cash needed at closing.';
      else if(p.totalCashShortfall>0)note+='Total cash shortfall at closing is '+cash(p.totalCashShortfall)+'. The projection assumes the purchase is funded.';
      else if(p.cashGap>0)note+='Covering the valuation gap would use '+cash(p.cashGap)+' of the '+cash(p.remainingSavings)+' set aside. The projection uses your planned down payment.';
      else note+=cash(p.remainingSavings)+' remains in savings after closing.';
      if(p.nhgPending)note='Closing cash excludes the pending NHG fee. Check the full amount in Buy vs Rent.';
      if(p.nonMain||p.occupancy==='mixed')note+=' Use Scenarios for second-home tax. The main projection excludes the property and its loan from Box 3.';
    }else if(buying)note='Complete the details under Buy a home to update your combined plan.';
    else if(balance>0)note='The plan includes an existing mortgage of '+fmt(balance)+'. Enter zero under Manage a mortgage for investments only.';
    if(context.textContent!==note)context.textContent=note;
  }
  $('decisionEngine')?.addEventListener('scenario-result-updated',showPlanContext);
  // The two mortgage goals share a panel. Store its name and the loan mode
  // separately so previously saved plans still reopen in the right place.
  const goalButtons=Array.from($('planStart').querySelectorAll('[data-goal]'));
  function showGoal(button){
    const panel=$(button.getAttribute('aria-controls'));
    for(const tab of goalButtons){
      const selected=tab===button;
      tab.classList.toggle('active',selected);
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
    }
    document.querySelectorAll('.panel').forEach(el=>el.classList.toggle('active',el===panel));
    panel.setAttribute('aria-labelledby',button.id);
    showPlanContext();
  }
  function mortgageGoal(){
    return $('mortgageMode').value==='purchase'?$('planner-tab-purchase'):$('planner-tab-mortgage');
  }
  goalButtons.forEach((button,index)=>{
    button.addEventListener('click',()=>{
      showGoal(button);
      if(button.getAttribute('aria-controls')==='tab-mortgage'&&button!==mortgageGoal()){
        $('mortgageMode').value=button.dataset.goal;
        dispatch($('mortgageMode'));
      }
    });
    button.addEventListener('keydown',event=>{
      const count=goalButtons.length;
      const next={ArrowLeft:(index-1+count)%count,ArrowRight:(index+1)%count,Home:0,End:count-1}[event.key];
      if(!Number.isInteger(next))return;
      event.preventDefault();
      goalButtons[next].focus();
      goalButtons[next].click();
    });
  });
  $('mortgageMode').addEventListener('change',()=>{
    if($('tab-mortgage').classList.contains('active'))showGoal(mortgageGoal());
  });

  function restore(){
    const payload=normalizePayload(safeGet());
    if(!payload){setStatus(storageWorks?'Not saved yet':'Local save unavailable');return;}
    if(!payload.controls['id:grossAnnualIncome']&&payload.controls['id:grossIncome'])payload.controls['id:grossAnnualIncome']={...payload.controls['id:grossIncome']};
    // An older save may already contain a scaled-down number. Its original text is unrecoverable.
    if(!payload.meta.purchaseAppraisalMode&&$('plannerStorageBar')){
      const notice=document.createElement('p');
      notice.className='callout warn';
      notice.textContent='Please review the amounts in this older plan. Earlier versions could misread thousands separators. Check your mortgage and contributions before using the results.';
      $('plannerStorageBar').insertAdjacentElement('afterend',notice);
    }
    restoring=true;
    try{
      const purchase=window.PurchaseCosts;
      restoreSavings(payload.controls);
      const idKeys=Object.keys(payload.controls).filter(k=>k.startsWith('id:')&&!(purchase&&(k==='id:purchaseAppraisedValue'||k==='id:wozValue')));
      const priority=['id:phaseCount','id:startMonth','id:startYear','id:grossAnnualIncome','id:use30Ruling','id:under30Masters','id:mortgageReportHorizon','id:mortgageReportYear'];
      const ordered=[...priority.filter(k=>idKeys.includes(k)),...idKeys.filter(k=>!priority.includes(k))];
      ordered.forEach(key=>{const el=byKey(key);if(el&&applyEntry(el,payload.controls[key]))dispatch(el)});
      purchase?.restoreWoz(payload.meta.wozState,payload.controls['id:wozValue']?.value);
      purchase?.restoreAppraisal(payload.meta.purchaseAppraisalMode,payload.controls['id:purchaseAppraisedValue']?.value);
      // Detached phase controls also retain their drafts when the count is reduced.
      const fieldOrder=['years','mortgageFreq','monthlyInvest','mortgageExtra','annualBonus','bonusDest'];
      const phaseKeys=Object.keys(payload.controls).filter(k=>k.startsWith('phase:')).sort((a,b)=>{const ma=/^phase:(\d+):(.+)$/.exec(a),mb=/^phase:(\d+):(.+)$/.exec(b);const di=Number(ma?.[1]||0)-Number(mb?.[1]||0);if(di)return di;return fieldOrder.indexOf(ma?.[2])-fieldOrder.indexOf(mb?.[2]);});
      phaseKeys.forEach(key=>{const el=byKey(key);if(el&&applyEntry(el,payload.controls[key]))dispatch(el)});
      if(payload.meta.mortgageType)document.querySelector(`.compare-card[data-mort-type="${payload.meta.mortgageType}"]`)?.click();
      if(payload.meta.activeTab){
        const button=payload.meta.activeTab==='mortgage'?mortgageGoal():$('planner-tab-'+payload.meta.activeTab);
        showGoal(button);
      }
      if(payload.migratedFrom===1){const migrated={...payload,migratedFrom:undefined};safeSet(JSON.stringify(migrated));setStatus('Restored and upgraded local save');}
      else if(payload.savedAt){const d=new Date(payload.savedAt);setStatus(Number.isNaN(d.getTime())?'Saved locally':`Restored local save · ${d.toLocaleDateString('nl-NL')}`)}else setStatus('Restored local save');
    }finally{restoring=false;}
  }

  function prepareNumberInput(el){if(!el||el.dataset.flexNumber==='1'||String(el.type).toLowerCase()!=='number')return;el.dataset.flexNumber='1';el.dataset.flexMin=el.getAttribute('min')??'';el.dataset.flexMax=el.getAttribute('max')??'';el.type='text';el.inputMode='decimal';el.classList.add('ux-flex-number')}
  function prepareAllNumberInputs(root=document){if(root.matches?.('input[type="number"]'))prepareNumberInput(root);root.querySelectorAll?.('input[type="number"]').forEach(prepareNumberInput)}

  function simplifyHousehold(){
    const context=$('box3HouseholdContext');if(!context||context.dataset.uxSimplified==='1')return;context.dataset.uxSimplified='1';
    const title=context.querySelector('.subsection-title'),copy=context.querySelector('.subsection-copy');if(title)title.textContent='Savings and optional other debt';if(copy)copy.textContent='Do not enter your home mortgage here.';
    const savingsLabel=context.querySelector('label[for="box3Savings"]');if(savingsLabel)savingsLabel.textContent='How much do you have in savings at the start? (€)';
    const savingsHelp=$('box3Savings')?.closest('.field')?.querySelector('.inline');if(savingsHelp)savingsHelp.textContent='Enter the cash balance at the start of your plan, including savings you intend to keep.';
    const grid=context.querySelector('.advanced-grid');if(grid){grid.classList.remove('grid3');grid.classList.add('grid2');}
    const debtFields=['box3Debt','box3DebtInterest','box3DebtMonthlyRepayment','box3DebtRepaymentSource','box3DebtFallbackDestination'].map(id=>$(id)?.closest('.field')).filter(Boolean);
    if(debtFields.length&&grid){const details=document.createElement('details');details.className='inner-fold ux-household-fold';details.innerHTML='<summary>Optional: other Box 3 debt</summary><div class="inner-fold-body"><p class="subsection-copy">Most people only need Savings / cash at start and Savings interest. Open the optional debt section only if you have a debt that actually belongs in Box 3; do not enter your normal owner-occupied home mortgage there. Use this only for debt that belongs in Box 3. Your normal owner-occupied mortgage belongs in the Mortgage tab, not here.</p><div class="grid2" data-ux-debt-grid></div></div>';grid.insertAdjacentElement('afterend',details);const target=details.querySelector('[data-ux-debt-grid]');debtFields.forEach(f=>target.appendChild(f));}
    const summary=context.querySelector('.summary'),keep=$('householdSavingsEnd')?.closest('.summary-item');
    if(summary&&keep){const more=Array.from(summary.children).filter(x=>x!==keep);if(more.length){const details=document.createElement('details');details.className='inner-fold ux-household-fold';details.innerHTML='<summary>More balance-sheet results</summary><div class="inner-fold-body"><div class="summary" data-ux-more-balances></div></div>';summary.insertAdjacentElement('afterend',details);const target=details.querySelector('[data-ux-more-balances]');more.forEach(x=>target.appendChild(x));const net=$('householdNetEnd')?.closest('.summary-item')?.querySelector('.k');if(net)net.textContent='Investments + savings − other debt';const ext=$('householdExternalTax')?.closest('.summary-item')?.querySelector('.k');if(ext)ext.textContent='Box 3 paid outside modeled accounts';}}
  }

  function simplifyPhasesToMonthly(){
    if(convertingPhase)return;
    const freqs=Array.from(document.querySelectorAll('#phaseList [data-field="mortgageFreq"]'));
    const yearly=freqs.find(el=>el.value==='yearly');
    if(yearly){
      convertingPhase=true;
      const i=yearly.dataset.i,extra=document.querySelector(`#phaseList [data-i="${i}"][data-field="mortgageExtra"]`);
      if(extra&&window.InputIntegrity.validateControl(extra).valid){extra.value=String(monthlyEquivalentExtra(parseFlexibleNumber(extra.value),'yearly'));dispatch(extra);}
      yearly.value='monthly';dispatch(yearly);convertingPhase=false;return;
    }
    document.querySelectorAll('#phaseList [data-field="monthlyInvest"]').forEach(el=>{const lab=el.closest('div')?.querySelector('.mini');if(lab)lab.textContent='Monthly investment';});
    document.querySelectorAll('#phaseList [data-field="mortgageExtra"]').forEach(el=>{const lab=el.closest('div')?.querySelector('.mini');if(lab)lab.textContent='Monthly extra mortgage repayment';});
    freqs.forEach(el=>{el.value='monthly';el.closest('div')?.classList.add('ux-phase-frequency-hidden');});
    const foot=$('phaseList')?.nextElementSibling;if(foot?.classList.contains('foot'))foot.innerHTML='<strong>Monthly extra mortgage repayment</strong> = recurring overpayment from normal monthly cash flow. <strong>Annual bonus / lump sum</strong> = one separate payment per year that can be invested, paid to the mortgage, or split.';
  }

  function syncIncome(){
    if(syncingIncome)return;
    const visible=$('grossAnnualIncome'),use=$('use30Ruling'),calc=$('grossIncome'),used=$('taxableIncomeUsed');if(!visible||!use||!calc)return;
    const startYear=Math.round(parseFlexibleNumber($('startYear')?.value)||2026);
    if(!use.checked)delete use.dataset.rulingRequested;
    if(use.checked)use.dataset.rulingRequested='1';
    const rulingWanted=use.checked===true;
    const later=rulingWanted&&startYear>=2027;
    const visibleConfirmed=visible.dataset.userTaxable==='1'&&String(visible.value).trim()!=='';
    const confirmed=later?visibleConfirmed:(calc.dataset.userTaxable==='1'&&String(calc.value).trim()!=='');
    const state=rulingPayState({startYear,use30Ruling:rulingWanted,grossIncome:Math.max(0,parseFlexibleNumber(visible.value)||0),under30WithMasters:$('under30Masters')?.checked===true,taxablePay:confirmed?(later?visible.value:calc.value):null,confirmed});
    const incomeLabel=document.querySelector('label[for="grossAnnualIncome"]');if(incomeLabel)incomeLabel.textContent=state.inputLabel;
    let laterNote=$('rulingLaterYearsNote');if(!laterNote&&used){laterNote=document.createElement('p');laterNote.id='rulingLaterYearsNote';laterNote.className='inline';used.insertAdjacentElement('afterend',laterNote);}if(laterNote)laterNote.textContent=state.showLater?RULING_LATER_YEARS_LINE:'';
    if(!state.available){
      if(used){
        used.textContent=state.line+' ';
        const link=document.createElement('a');
        link.href='https://download.belastingdienst.nl/belastingdienst/docs/bijlage-nieuwsbrief-loonheffingen-2027-lh2091b71fd.pdf#page=13';
        link.textContent='Belastingdienst payroll tables, page 13 (PDF)';
        link.target='_blank';link.rel='noopener noreferrer';used.appendChild(link);
      }
      calc.dataset.rulingUnavailable='1';return;
    }
    delete calc.dataset.rulingUnavailable;
    const taxable=state.taxable;
    if(used)used.innerHTML=rulingWanted&&startYear<2027?`Estimated taxable Box 1 employment income used for HRA: <strong>${fmt(taxable)}</strong>.`:`Taxable Box 1 employment income used for HRA: <strong>${fmt(taxable)}</strong>.`;
    const current=parseFlexibleNumber(calc.value);
    if(!Number.isFinite(current)||Math.abs(current-taxable)>.005){syncingIncome=true;calc.value=String(taxable);dispatch(calc);syncingIncome=false;}
  }
  function explainIncomeAndDeduction(){
    syncIncome();
    const mode=$('deductionMode'),manual=$('manualDeduction');if(!mode||!manual)return;
    const auto=mode.value==='auto';
    if(auto&&FC){const income=parseFlexibleNumber($('grossIncome')?.value)||0;manual.value=String(FC.appliedOwnHomeDeductionRate({mode:'auto',grossIncome:income})*100);}
    manual.disabled=auto;manual.closest('.field')?.classList.toggle('field-disabled',auto);
    const label=document.querySelector('label[for="manualDeduction"]');if(label)label.textContent=auto?'Calculated deduction rate %':'Manual deduction rate %';
    let help=$('manualDeductionHelp');if(!help&&manual.closest('.field')){help=document.createElement('p');help.id='manualDeductionHelp';help.className='inline';manual.closest('.field').appendChild(help);}if(help)help.textContent=auto?'Calculated from the estimated taxable income above. Switch Deduction rate to Manual to edit it.':'Enter the planning deduction rate you want to use.';
  }

  function investmentPlanMonths(){return Math.max(1,Array.from(document.querySelectorAll('#phaseList [data-field="years"]')).reduce((s,el)=>s+Math.max(0,parseFlexibleNumber(el.value)||0)*12,0))}
  function mortgageSetup(){
    const purchase=$('mortgageMode')?.value==='purchase';
    if(purchase)return{balance:window.PurchaseCosts.getSummary().requiredLoan,ratePct:parseFlexibleNumber($('purchaseRate').value),years:parseFlexibleNumber($('purchaseYears').value)};
    return{balance:Math.max(0,parseFlexibleNumber($('mortBalance')?.value)||0),ratePct:parseFlexibleNumber($('mortRate').value),years:Math.max(1,parseFlexibleNumber($('mortYears')?.value)||25)};
  }
  function phaseExtraSeries(months,startYear,startMonth){
    const count=Math.max(1,Math.round(parseFlexibleNumber($('phaseCount')?.value)||1)),bonusMonth=Math.max(1,Math.min(12,Math.round(parseFlexibleNumber($('bonusMonth')?.value)||12)));
    const phaseData=[];
    for(let i=0;i<count;i++){
      const years=Math.max(0,parseFlexibleNumber(document.querySelector(`#phaseList [data-i="${i}"][data-field="years"]`)?.value)||0),extra=Math.max(0,parseFlexibleNumber(document.querySelector(`#phaseList [data-i="${i}"][data-field="mortgageExtra"]`)?.value)||0),annual=Math.max(0,parseFlexibleNumber(document.querySelector(`#phaseList [data-i="${i}"][data-field="annualBonus"]`)?.value)||0),dest=document.querySelector(`#phaseList [data-i="${i}"][data-field="bonusDest"]`)?.value||'invest';
      phaseData.push({months:Math.round(years*12),extra,annual,dest});
    }
    const out=Array(months).fill(0);let pIndex=0,pUsed=0,year=startYear,month=startMonth;
    for(let i=0;i<months;i++){
      while(pIndex<phaseData.length&&pUsed>=phaseData[pIndex].months){pIndex++;pUsed=0;}
      if(pIndex<phaseData.length){const p=phaseData[pIndex];let x=p.extra;if(month===bonusMonth){if(p.dest==='mortgage')x+=p.annual;else if(p.dest==='split')x+=p.annual/2;}out[i]=x;pUsed++;}
      month++;if(month===13){month=1;year++;}
    }
    return out;
  }
  function scheduleDate(startYear,startMonth,index){const d=new Date(Date.UTC(startYear,startMonth-1+index,1));return{year:d.getUTCFullYear(),month:d.getUTCMonth()+1,label:`${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`}}
  function mortgageReport(fullTerm=false){
    if(!FC)return null;
    const rate=$($('mortgageMode')?.value==='purchase'?'purchaseRate':'mortRate');
    if(!window.InputIntegrity.validateControl(rate).valid)return null;
    const setup={...mortgageSetup(),...window.InputIntegrity.mortgageRateChange()},startYear=Math.round(parseFlexibleNumber($('startYear')?.value)||2026),startMonth=Math.max(1,Math.min(12,Math.round(parseFlexibleNumber($('startMonth')?.value)||1))),investmentMonths=Math.round(investmentPlanMonths()),termMonths=Math.max(1,Math.round(setup.years*12)),mode=$('mortgageReportHorizon')?.value||'investment',specificYear=Math.round(parseFlexibleNumber($('mortgageReportYear')?.value)||startYear);
    const months=fullTerm?termMonths:mortgageReportingMonths({mode,startYear,startMonth,investmentMonths,mortgageTermMonths:termMonths,specificYear});
    const gate=window.PurchaseCosts.getBox1Gate();
    const rulingBlocked=!gate.nonMain&&$('grossIncome')?.dataset.rulingUnavailable==='1';
    const additional=window.PurchaseCosts.getDeductibleCosts(startYear,startMonth,months);
    const extra=phaseExtraSeries(months,startYear,startMonth),deductionRate=FC.appliedOwnHomeDeductionRate({mode:$('deductionMode')?.value||'auto',manualRatePct:manualDeductionPercent($('manualDeduction')?.value),grossIncome:rulingBlocked?0:parseFlexibleNumber($('grossIncome')?.value)||0}),noBox1=gate.nonMain||gate.blocked||rulingBlocked,tax={additionalDeductibleOwnHomeCosts:additional,enabled:noBox1?false:$('mortTaxEnabled')?.checked!==false,deductionRate:noBox1?0:deductionRate,wozValue:noBox1?0:Math.max(0,parseFlexibleNumber($('wozValue')?.value)||0),box1Withheld:false};
    const type=document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType==='linear'?'linear':'annuity';
    return{gate,withhold:gate.blocked||rulingBlocked,setup,startYear,startMonth,months,mode,specificYear,extra,tax,type,selected:FC.mortgageSchedule({...setup,annualRatePct:setup.ratePct,termYears:setup.years,type,months,extraMonthly:extra,startYear,startMonth,tax}),linear:FC.mortgageSchedule({...setup,annualRatePct:setup.ratePct,termYears:setup.years,type:'linear',months,extraMonthly:extra,startYear,startMonth,tax}),annuity:FC.mortgageSchedule({...setup,annualRatePct:setup.ratePct,termYears:setup.years,type:'annuity',months,extraMonthly:extra,startYear,startMonth,tax})};
  }
  // Rebuild on demand with the same method, tax profile and extra repayments as the on-screen report.
  window.PlannerState.fullMortgageReport=()=>{
    if(window.__DIMP_CANONICAL_RESULT?.status==='invalid-input'||!$('scheduleBody')?.rows.length)return null;
    return mortgageReport(true);
  };
  function renderMortgageSchedule(rows,withhold){
    const tax=v=>withhold?'Unavailable':fmtSigned(v),net=v=>withhold?'Unavailable':fmt(v);
    const body=$('scheduleBody');if(!body)return;body.innerHTML='';
    if($('scheduleView')?.value==='yearly'){
      const years={};rows.forEach(r=>{if(!years[r.year])years[r.year]={balance:0,gross:0,principal:0,interest:0,taxReturn:0,net:0,extra:0};const a=years[r.year];a.balance=r.balance;a.gross+=r.gross;a.principal+=r.principal;a.interest+=r.interest;a.taxReturn+=r.taxReturn;a.net+=r.net;a.extra+=r.extra;});Object.entries(years).forEach(([yr,r])=>{const tr=document.createElement('tr');tr.innerHTML=`<td>${yr}</td><td>${fmt(r.balance)}</td><td>${fmt(r.gross)}</td><td>${fmt(r.principal)}</td><td>${fmt(r.interest)}</td><td>${tax(r.taxReturn)}</td><td>${net(r.net)}</td><td>${fmt(r.extra)}</td>`;body.appendChild(tr)});
    }else rows.forEach(r=>{const tr=document.createElement('tr');tr.innerHTML=`<td>${MONTHS[r.month-1]} ${r.year}</td><td>${fmt(r.balance)}</td><td>${fmt(r.gross)}</td><td>${fmt(r.principal)}</td><td>${fmt(r.interest)}</td><td>${tax(r.taxReturn)}</td><td>${net(r.net)}</td><td>${fmt(r.extra)}</td>`;body.appendChild(tr)});
  }
  function renderMortgageCompare(result,endLabel){
    const termMonths=Math.round(result.setup.years*12);
    function interestPeriod(schedule){
      const months=schedule.payoffMonthIndex==null?result.months:schedule.payoffMonthIndex+1;
      const years=Math.floor(months/12),remaining=months%12;
      const monthCount=n=>n+(n===1?' month':' months');
      const duration=months===12?'1 year':months<24?monthCount(months):
        years+' years'+(remaining?' and '+monthCount(remaining):'');
      if(schedule.payoffMonthIndex!=null&&months<termMonths)return 'until payoff in '+duration;
      const period=months===1?'month':months===12?'year':duration;
      return (months===termMonths?'over the full ':'over the first ')+period;
    }
    function card(el,x,label,type){if(!el)return;const active=result.type===type;el.className='compare-card selectable'+(active?' active':'');el.setAttribute('aria-pressed',active?'true':'false');el.innerHTML=`<h3>${label}</h3><p class="inline">${type==="linear"?"You repay the same amount of debt each month. Payments usually fall over time.":"At a fixed rate your regular payment stays level. Over time, more goes towards the debt and less towards interest."}</p><p class="tag ${active?'selected-tag':''}">${active?'Used in combined plan & schedule':'Click to use this method'}</p><div class="metric"><span>First monthly payment before tax relief</span><strong>${fmt(x.firstScheduled)}</strong></div><div class="metric"><span>Total regular mortgage payments ${interestPeriod(x)}</span><strong>${fmt(x.totalScheduledPaid)}</strong></div><div class="metric"><span>Interest before tax relief ${interestPeriod(x)}</span><strong>${fmt(x.totalInterest)}</strong></div><div class="metric"><span>Estimated mortgage tax relief ${interestPeriod(x)}</span><strong>${result.withhold||x.box1TaxAvailable===false?'Unavailable':!result.tax.enabled?'Excluded':fmtSigned(x.totalTaxBenefit)}</strong></div><div class="metric"><span>Extra repayments ${interestPeriod(x)}</span><strong>${fmt(x.totalExtra)}</strong></div><div class="metric"><span>Mortgage still owed in ${endLabel}</span><strong>${fmt(x.balance)}</strong></div>`;}
    card($('linearCompare'),result.linear,'Linear mortgage','linear');card($('annuityCompare'),result.annuity,'Annuity mortgage','annuity');
  }
  function showPurchaseBudget(report){
    const line=$('purchaseMonthlyCheck');
    if(!line)return;
    const owner=$('purchaseOwnerMonthly'),budget=$('purchaseComfortMonthly');
    line.hidden=$('mortgageMode').value!=='purchase'||(!owner.value&&!budget.value);
    line.textContent='';
    if(line.hidden)return;
    const p=window.PurchaseCosts.getSummary(),first=report?.selected.rows[0];
    const valid=p?.valid&&first&&window.InputIntegrity.validateIds([owner.id,budget.id]).valid;
    line.classList.toggle('warn',!valid);
    if(!valid){line.textContent='Monthly budget check unavailable. Review the purchase and payment inputs.';return;}
    const money=n=>'€'+n.toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2});
    const costs=Number(owner.value)+p.groundLeaseAnnual/12;
    const gross=first.gross+first.extra+costs;
    const difference=budget.value?gross-Number(budget.value):null;
    const pressure=difference===null?'':Math.abs(difference)<0.005?' (on budget)':
      ' ('+money(Math.abs(difference))+(difference>0?' over':' under')+' budget)';
    line.classList.toggle('warn',difference>=0.005);
    const net=report.withhold?'Tax estimate unavailable.':!report.tax.enabled?'With tax relief off, net equals gross.':
      'Estimated net '+money(first.net+first.extra+costs)+'. Tax refunds can arrive later.';
    const fees=p.deductibleFinancingCosts+p.nhgFee;
    const once=!report.withhold&&report.tax.enabled&&p.deductionsEligible&&$('purchaseDeductFees').checked&&p.requiredLoan>0&&fees>0;
    line.textContent='First month before tax '+money(gross)+pressure+'. '+net+
      (once?' The first year includes a one-time financing cost deduction based on '+money(fees)+' before applying the qualifying share. Review these amounts in the purchase cost breakdown.':'')+
      (first.extra>0?' Includes '+money(first.extra)+' extra repayment.':'')+
      (!owner.value?' Other owner costs excluded.':'')+(p.groundLeaseAnnual>0?' Includes one month of ground rent.':'');
  }
  function updateMortgageReporting(){
    $('mortgageReportYearField')?.classList.toggle('hidden',$('mortgageReportHorizon')?.value!=='year');
    // The main renderer already cleared dependent cards and the schedule on invalid input.
    // Never repopulate them via the reporting horizon using a fallback zero rate.
    if(window.__DIMP_CANONICAL_RESULT?.status==='invalid-input'){showPurchaseBudget(null);return;}
    const r=mortgageReport();
    if(r)r.withhold=r.withhold||r.selected.box1TaxAvailable===false;
    showPurchaseBudget(r);
    if(!r)return;
    const start=scheduleDate(r.startYear,r.startMonth,0),end=scheduleDate(r.startYear,r.startMonth,r.months-1),period=`${start.label} – ${end.label}`;
    let box=$('mortgageSummaryPeriod');if(!box&&$('mortgageHorizonControls')){box=document.createElement('div');box.id='mortgageSummaryPeriod';box.className='callout ux-period';$('mortgageHorizonControls').insertAdjacentElement('afterend',box);}
    if(box)box.innerHTML=`<strong>Report period · ${period}</strong><br><span>Investment phases and Scenario comparison horizons stay independent.</span>`;
    const fixed=r.setup.fixedRateMonths;
    if(box&&fixed){
      const rows=r.selected.rows.length>fixed?r.selected.rows:mortgageReport(true).selected.rows;
      const changed=scheduleDate(r.startYear,r.startMonth,fixed),before=rows[fixed-1],after=rows[fixed];
      const message=!after?'The change falls beyond this report.':!before.balance?'This loan is already paid off by then.':
        `On ${fmt(before.balance)} outstanding, the scheduled gross payment changes from ${fmt(before.gross)} to ${fmt(after.gross)} per month, before any extra repayment.`;
      const line=document.createElement('p');
      line.textContent=`Assumed rate from ${changed.label} is ${r.setup.resetRatePct}%. ${fixed>=r.months?'The change falls beyond this report. ':''}${message}${after&&before?.balance?' From month '+(fixed+1)+', the monthly change is '+fmtSigned(after.gross-before.gross)+'.':''}`;
      box.appendChild(line);
    }
    $('mGrossInterest').textContent=fmt(r.selected.totalInterest);$('mTaxBenefit').textContent=r.withhold?'unavailable':r.gate.nonMain||!r.tax.enabled?'€0':fmtSigned(r.selected.totalTaxBenefit);$('mNetInterest').textContent=r.withhold?'unavailable':fmt(r.selected.totalInterest-(r.gate.nonMain?0:r.selected.totalTaxBenefit));
    let nonMainLine=$('mortgageNonMainRelief');if(!nonMainLine&&$('mTaxBenefit')){nonMainLine=document.createElement('p');nonMainLine.id='mortgageNonMainRelief';nonMainLine.className='inline';$('mTaxBenefit').closest('.summary-item')?.appendChild(nonMainLine);}if(nonMainLine)nonMainLine.textContent=r.gate.blocked?r.gate.reason:r.gate.nonMain?'Mortgage-interest deduction: €0. This is not your main home, so there is no deduction in Box 1. The home and this mortgage count in Box 3 (wealth tax) instead.':'';
    const withheld=r.selected?.annualTaxBuckets&&Object.values(r.selected.annualTaxBuckets).some(bucket=>bucket.withheld);
    let credit=$('box1CreditDisclosure');if(!credit&&$('mTaxBenefit')){credit=document.createElement('p');credit.id='box1CreditDisclosure';credit.className='inline';$('mTaxBenefit').closest('.summary')?.insertAdjacentElement('afterend',credit);}if(credit)credit.textContent=!r.tax.enabled&&!r.withhold&&!r.gate.nonMain?'Mortgage tax relief is excluded from this comparison.':withheld?'Your income after the mortgage deduction is low, so tax credits may cancel much of the tax benefit. We can\'t estimate this reliably. Enter your own deduction rate, or check with a tax adviser.':($('deductionMode')?.value!=='manual'&&!r.withhold&&!r.gate.nonMain?'Tax credits (heffingskortingen) are not included. With an income between about €30,000 and €78,000, your real tax benefit is usually higher than shown: about 6.4% of your deductions more. Example: €10,000 of deductions can give about €640 more.':'');if(withheld&&$('mTaxBenefit'))$('mTaxBenefit').textContent='unavailable';
    const gross=$('mGrossInterest')?.closest('.summary-item'),tax=$('mTaxBenefit')?.closest('.summary-item'),net=$('mNetInterest')?.closest('.summary-item'),pay=$('mPayoff')?.closest('.summary-item');
    if(gross?.querySelector('.s'))gross.querySelector('.s').textContent=period;if(tax?.querySelector('.s'))tax.querySelector('.s').textContent=r.tax.enabled?`${period} · annual HRA/EWF/Hillen`:'Mortgage tax relief is excluded from this comparison.';if(net?.querySelector('.s'))net.querySelector('.s').textContent=period;
    if(!(r.setup.balance>0)){
      if(pay?.querySelector('.k'))pay.querySelector('.k').textContent='Mortgage payoff';
      $('mPayoff').textContent='Enter loan details';
      $('mPayoffSub').textContent='Enter the mortgage balance and remaining term to estimate payoff.';
      if(credit)credit.textContent='';
    }else if(r.selected.payoffMonthIndex!=null){const p=scheduleDate(r.startYear,r.startMonth,r.selected.payoffMonthIndex);if(pay?.querySelector('.k'))pay.querySelector('.k').textContent='Mortgage payoff';$('mPayoff').textContent=p.label;$('mPayoffSub').textContent='including selected extra repayments';}
    else{if(pay?.querySelector('.k'))pay.querySelector('.k').textContent=`Mortgage status at ${end.label}`;$('mPayoff').textContent='Not yet';$('mPayoffSub').textContent='remaining '+fmt(r.selected.balance);}
    renderMortgageSchedule(r.selected.rows,r.withhold);renderMortgageCompare(r,end.label);
  }

  const BOX1_CREDIT_LINE='Tax credits (heffingskortingen) are not included. With an income between about €30,000 and €78,000, your real tax benefit is usually higher than shown: about 6.4% of your deductions more. Example: €10,000 of deductions can give about €640 more.';
  function placeCreditDisclosure(){
    const verdict=$('scenarioVerdictNew');
    if(verdict&&!$('scenarioBox1CreditDisclosure')){const line=document.createElement('p');line.id='scenarioBox1CreditDisclosure';line.className='inline';verdict.insertAdjacentElement('afterend',line);}
    const scenarioLine=$('scenarioBox1CreditDisclosure');
    if(scenarioLine){const treatment=$('scenarioTaxTreatmentFresh')?.value||'auto';const nonMain=$('scenarioPropertyUseNew')?.value==='non-main';const hide=nonMain||treatment==='manual'||treatment==='none';scenarioLine.textContent=hide?'':BOX1_CREDIT_LINE;scenarioLine.classList.toggle('hidden',hide);}
    const next=$('nextEuroBreakEven');
    if(next&&!$('nextEuroBox1CreditDisclosure')){const line=document.createElement('p');line.id='nextEuroBox1CreditDisclosure';line.className='inline';next.closest('.summary-item')?.appendChild(line);}
    const nextLine=$('nextEuroBox1CreditDisclosure');
    if(nextLine){
      const result=window.__DIMP_CANONICAL_NEXT_EURO;
      nextLine.textContent=!result?.valid?'':result.mortgageTaxEnabled===false?window.OutputIntegrity.BOX1_EXCLUDED:BOX1_CREDIT_LINE;
    }
  }
  function reframeNextEuro(){const card=$('nextEuroCard'),engine=$('decisionEngine'),mode=$('comparisonType')?.value;if(!card||!engine)return;const result=$('scenarioVerdictNew')?.closest('.card');if(result&&card.previousElementSibling!==result)result.insertAdjacentElement('afterend',card);card.classList.toggle('hidden',mode!=='mortgage-invest');const label=card.querySelector('.section-label'),note=card.querySelector('.section-note');if(label)label.textContent='Extra cash: invest or repay?';if(note)note.textContent='If you have money left each month, this compares putting the same amount into investments versus making an extra mortgage repayment. The break-even return is the annual investment return needed for both choices to end with the same modeled wealth.';[['nextEuroAmount','Extra money available each month'],['nextEuroYears','Compare for, years'],['nextEuroReturn','Expected investment return %']].forEach(([id,text])=>{const l=document.querySelector(`label[for="${id}"]`);if(l)l.textContent=text;});const items=card.querySelectorAll('.summary-item .k');if(items[0])items[0].textContent='Investment return needed to tie';if(items[1])items[1].textContent='Ends higher in this model at your return';if(items[2])items[2].textContent='Difference after selected period';}
  function scenarioAssumptions(){const mode=$('comparisonType')?.value;if(!mode)return;const relevance={'scenarioMortgageMethodNew':['buy-rent','downpayment','mortgage-invest','sell-rent'],'scenarioUpfrontCashTreatmentNew':['buy-rent','downpayment'],'scenarioHomeGrowthNew':['buy-rent','downpayment','sell-rent'],'scenarioRentGrowthNew':['buy-rent','sell-rent'],'scenarioSellingCostNew':['buy-rent','downpayment','sell-rent'],'scenarioVveNew':['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'],'scenarioMaintenanceNew':['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'],'scenarioOwnerTaxesNew':['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'],'scenarioInsuranceNew':['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'],'scenarioGroundLeaseNew':['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent']};Object.entries(relevance).forEach(([id,modes])=>$(id)?.closest('.field')?.classList.toggle('hidden',!modes.includes(mode)));const shared=$('scenarioMonthlyBudgetNew')?.closest('.card'),head=shared?.querySelector('.section-head .section-note');if(head){head.textContent='';head.classList.add('r65-copy-hidden');}const builder=document.querySelector('#decisionEngine .scenario-builder .section-note');if(builder){builder.textContent='';builder.classList.add('r65-copy-hidden');}}
  function reframeComparableWealth(){const mode=$('comparisonType')?.value,resultA=$('strategyAResultNew'),resultB=$('strategyBResultNew');if(!resultA||!resultB)return;if(mode==='linear-annuity'||mode==='mortgage-invest'){[resultA,resultB].forEach(card=>{const lab=card.querySelector('.strategy-label-new');if(lab)lab.textContent='Net position excluding the home*';});const resultCard=resultA.closest('.card'),sectionNote=resultCard?.querySelector('.section-head .section-note');if(sectionNote)sectionNote.textContent='For this decision, the home is the same on both sides and is excluded. Net position = investments + savings − Box 3 debt − remaining mortgage.';let expl=$('uxPositionExplanation');if(!expl&&$('scenarioVerdictNew')){expl=document.createElement('div');expl.id='uxPositionExplanation';expl.className='callout ux-position-note';$('scenarioVerdictNew').insertAdjacentElement('afterend',expl);}if(expl){expl.classList.remove('hidden');expl.innerHTML=mode==='linear-annuity'?'<strong>Why can Annuity show higher modeled wealth with a larger mortgage balance?</strong><br><span>An annuity mortgage usually has a lower monthly payment early on. The model invests that payment difference. Under the entered assumptions, a larger investment portfolio can outweigh the extra mortgage debt.</span>':'<strong>How this comparison works:</strong><br><span>The same extra monthly amount either reduces mortgage principal or is invested. Modeled wealth is investments + savings − other debt − remaining mortgage, with the common home value excluded.</span>';}}else{const expl=$('uxPositionExplanation');if(expl)expl.classList.add('hidden');}}

  let uxRefreshing=false;
  function refreshUx(){
    showPlanContext();
    if(uxRefreshing)return;
    uxRefreshing=true;
    try{simplifyHousehold();simplifyPhasesToMonthly();explainIncomeAndDeduction();scenarioAssumptions();reframeNextEuro();reframeComparableWealth();updateMortgageReporting();placeCreditDisclosure();}
    finally{uxRefreshing=false;}
  }

  prepareRound2Controls();prepareAllNumberInputs();phaseFields.forEach(prepareNumberInput);
  $('grossAnnualIncome')?.addEventListener('input',()=>{
    if(syncingIncome)return;
    const year=Math.round(parseFlexibleNumber($('startYear')?.value)||2026);
    if($('use30Ruling')?.checked&&year>=2027)$('grossAnnualIncome').dataset.userTaxable='1';
  });
  const numberObserver=new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)prepareAllNumberInputs(n)})));numberObserver.observe(document.body,{childList:true,subtree:true});
  // Normalize before phase, purchase, scenario and storage handlers read the field.
  for(const type of ['input','change'])document.addEventListener(type,e=>{normalizeEntry(e.target);mirrorSavings(e.target);},true);
  document.addEventListener('input',e=>{if(isPersistable(e.target))save();refreshUx();});
  document.addEventListener('change',e=>{if(isPersistable(e.target))save();refreshUx();});
  document.addEventListener('blur',e=>{
    const el=e.target;
    if(el?.dataset?.flexNumber!=='1')return;
    if(!window.InputIntegrity.validateControl(el).valid)return;
    const min=parseFlexibleNumber(el.dataset.flexMin),max=parseFlexibleNumber(el.dataset.flexMax),n=clampFlexibleValue(el.value,min,max);
    if(n!==null&&String(n)!==el.value){el.value=String(n);el.dispatchEvent(new Event('input',{bubbles:true}));}
    refreshUx();
  },true);
  document.querySelectorAll('.tab[data-tab],.compare-card[data-mort-type]').forEach(el=>el.addEventListener('click',()=>{if(!restoring)save();refreshUx()}));
  $('plannerReset')?.addEventListener('click',()=>{if(window.confirm('Clear saved plan? This deletes everything this planner saved in this browser and starts a plan with zero balances.')){safeRemove();window.location.reload();}});

  restore();refreshUx();
  if($('scenarioSourceFresh')&&$('phaseList')?.childElementCount)$('plannerStartup')?.remove();
  const uxTargetIds=['phaseList','strategyAResultNew','strategyBResultNew','scenarioVerdictNew'];
  let uxObserver=null,uxObserverQueued=false;
  function observeUxTargets(){
    if(!uxObserver)return;
    uxTargetIds.forEach(id=>{const el=$(id);if(el)uxObserver.observe(el,{childList:true,subtree:true});});
  }
  function refreshUxFromMutation(){
    if(uxObserverQueued)return;
    uxObserverQueued=true;
    const run=()=>{
      uxObserverQueued=false;
      uxObserver.disconnect();
      try{refreshUx();}
      finally{observeUxTargets();}
    };
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else setTimeout(run,0);
  }
  uxObserver=new MutationObserver(refreshUxFromMutation);
  observeUxTargets();
}

return{STORAGE_KEY,PLANNER_STORAGE_KEY_PATTERN,browserStorage,clearPlannerStorage,STATE_KIND,SCHEMA_VERSION,controlKey,isPersistable,captureControls,validControlKey,normalizeControls,restoredHistory,migrateV1,normalizePayload,applyEntry,normalizeDecimalString,parseFlexibleNumber,clampFlexibleValue,estimateTaxableIncome2026,rulingPayState,rulingResultGate,manualDeductionPercent,RULING_2027_LINE,RULING_LATER_YEARS_LINE,monthlyEquivalentExtra,mortgageReportingMonths,bootBrowser};
});

if(typeof window!=='undefined'&&window.document)window.PlannerState.bootBrowser();
