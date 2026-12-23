(()=>{
'use strict';

const FC=window.FinanceCore;
if(!FC)throw new Error('FinanceCore must load before app.js');
const OI=window.OutputIntegrity;
if(!OI)throw new Error('OutputIntegrity must load before app.js');
const II=window.InputIntegrity;
if(!II)throw new Error('InputIntegrity must load before app.js');
II.installRateChange('mort');
II.installRateChange('purchase');
const POLICY=window.Policy2026&&window.Policy2026.VALUES;
if(!POLICY)throw new Error('Policy2026 must load before app.js');
const $=id=>document.getElementById(id);
const clamp=FC.clamp;
const num=(id,d=0)=>{const el=$(id);if(!el)return d;const v=Number(el.value);return Number.isFinite(v)?v:d};

if(!window.LogicIntegrityUI){
  const read=(id,d=0)=>{const n=Number($(id)?.value);return Number.isFinite(n)?n:d};
  const mortgageTaxContext=()=>({
    hraRemainingMonths:Math.max(0,Math.round(Math.max(0,read('hraRemainingYears',30))*12+Math.max(0,Math.min(11,read('hraRemainingMonths',0))))),
    qualifyingInterestFraction:Math.max(0,Math.min(1,read('qualifyingBox1DebtPct',100)/100))
  });
  function injectLogicControls(){
    const phaseList=$('phaseList');
    if(phaseList&&!$('unusedMortgageDestination')){
      const row=document.createElement('div');row.className='grid2 advanced-grid';row.id='mortgageFallbackControls';
      row.innerHTML='<div class="field"><label for="unusedMortgageDestination">When the mortgage is repaid, redirect planned extra repayments to</label><select id="unusedMortgageDestination"><option value="invest" selected>Investments</option><option value="savings">Savings / cash</option><option value="consume">Stop allocating / spending</option></select><p class="inline">Also applies when a bonus or monthly extra repayment is larger than the remaining mortgage. The unused amount is never discarded.</p></div>';
      phaseList.insertAdjacentElement('afterend',row);
    }
    const woz=$('wozImpact');
    if(woz&&!$('hraRemainingYears')){
      const d=document.createElement('details');d.className='inner-fold';d.id='hraEligibilityDetails';
      d.innerHTML='<summary>Mortgage-interest deduction eligibility</summary><div class="inner-fold-body"><p class="subsection-copy">EWF continues while the home is owner-occupied, even after the mortgage is repaid. Mortgage interest is deductible only during the remaining eligible period and only for the qualifying Box 1 share.</p><div class="grid3 advanced-grid"><div class="field"><label for="hraRemainingYears">How many years of mortgage tax relief do you have left?</label><input id="hraRemainingYears" type="number" min="0" max="30" step="1" value="25"><p class="inline">Enter years, from 0 to 30. If you have used 5 of 30 eligible years, enter 25.</p></div><div class="field"><label for="hraRemainingMonths">Additional months</label><input id="hraRemainingMonths" type="number" min="0" max="11" step="1" value="0"></div><div class="field"><label for="qualifyingBox1DebtPct">What percentage of your mortgage qualifies for tax relief?</label><input id="qualifyingBox1DebtPct" type="number" min="0" max="100" step="1" value="100"><p class="inline">If €240,000 of a €300,000 mortgage qualifies, enter 80. Enter 100 only if the whole loan qualifies.</p></div></div><div class="callout"><strong>Hillen changes over time.</strong><br><span>The model uses 71.867% relief in 2026, reduces it by 4.8 percentage points each year, and applies no Hillen relief from 2041.</span></div></div>';
      woz.insertAdjacentElement('afterend',d);
    }
    const regime=$('regimeExplanation');
    if(regime&&!$('box3CalendarPolicy')){
      const n=document.createElement('div');n.id='box3CalendarPolicy';n.className='callout';n.innerHTML='<strong>Calendar-year policy:</strong> for a plan starting after January, the first-year actual-return rebuttal is not used because the planner does not know the earlier months. A plan ending before December shows the last year as an unsettled estimate rather than charging it as a completed tax year.';regime.insertAdjacentElement('afterend',n);
    }
    const mode=$('mortgageMode'),existing=$('mortYears'),purchase=$('purchaseYears'),hraYears=$('hraRemainingYears');let touched=false,syncing=false;
    const sync=()=>{if(touched||!hraYears)return;const term=mode?.value==='purchase'?read('purchaseYears',30):read('mortYears',25);syncing=true;hraYears.value=String(Math.max(0,Math.min(30,Math.round(term))));syncing=false;};
    hraYears?.addEventListener('input',()=>{if(!syncing)touched=true});hraYears?.addEventListener('change',()=>{if(!syncing)touched=true});[mode,existing,purchase].forEach(el=>{el?.addEventListener('input',sync);el?.addEventListener('change',sync)});sync();
  }
  window.LogicIntegrityUI={mortgageTaxContext,inject:injectLogicControls};
  injectLogicControls();
  const rawMortgageSchedule=FC.mortgageSchedule.bind(FC);
  FC.mortgageSchedule=function(config={}){const tax={...(config.tax||{})};if(tax.hraRemainingMonths==null)Object.assign(tax,mortgageTaxContext());return rawMortgageSchedule({...config,tax});};
}

const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const COLORS=['#2a78d6','#1baf7a','#a576d4','#d48a54','#5c8eaa','#b16b86'];
const DEFAULT=Array.from({length:6},()=>({
  years:5,monthlyInvest:0,mortgageExtra:0,mortgageFreq:'monthly',annualBonus:0,bonusDest:'invest'
}));
let chart,mortTypeState='annuity';
function fmt(v){return OI.formatMoney(Number(v)||0)}
function fmtSigned(v){return (v<0?'−':'+')+fmt(Math.abs(v))}
function pct(v){return (Number(v)||0).toLocaleString('en-GB',{maximumFractionDigits:2})+'%'}
function initMonths(){['startMonth','bonusMonth'].forEach(id=>{const el=$(id);MONTHS.forEach((m,i)=>{const o=document.createElement('option');o.value=i+1;o.textContent=m;el.appendChild(o)})});$('startMonth').value='1';$('bonusMonth').value='12'}
function updatePhasePeriods(){
  // Keep the focused input and the other phases' drafts intact while dates change.
  let cursor=new Date(Date.UTC(num('startYear',2026),num('startMonth',1)-1,1));
  $('phaseList').querySelectorAll('.phase-period').forEach((label,i)=>{
    const years=Number(phases[i].years.value);
    if(!cursor||!Number.isFinite(years)||years<1||years>30){label.textContent='Check duration';cursor=null;return;}
    const end=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+Math.round(years*12)-1,1));
    label.textContent=`${MONTHS[cursor.getUTCMonth()].slice(0,3)} ${cursor.getUTCFullYear()} – ${MONTHS[end.getUTCMonth()].slice(0,3)} ${end.getUTCFullYear()}`;
    cursor=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,1));
  });
}
// Keep the controls themselves as the draft. Removing and restoring a phase
// must never turn rejected text into a numeric zero or inject it into HTML.
const phaseCards=DEFAULT.map((defaults,i)=>{
  const card=document.createElement('div');
  card.className='phase-card';
  card.innerHTML=`<div class="phase-head"><p class="phase-title"><span class="dot" style="background:${COLORS[i]}"></span>Phase ${i+1}</p><p class="phase-period"></p></div><div class="phase-fields"><div><label class="mini">Duration, years</label><input data-i="${i}" data-field="years" type="number" min="1" max="30" step="1"></div><div><label class="mini">Monthly investment</label><input data-i="${i}" data-field="monthlyInvest" type="number" min="0" step="50"></div><div><label class="mini">Monthly extra mortgage repayment</label><input data-i="${i}" data-field="mortgageExtra" type="number" min="0" step="50"></div><div><label class="mini">Frequency</label><select data-i="${i}" data-field="mortgageFreq"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div><div><label class="mini">Annual bonus / lump sum</label><input data-i="${i}" data-field="annualBonus" type="number" min="0" step="100"></div><div><label class="mini">Bonus allocation</label><select data-i="${i}" data-field="bonusDest"><option value="invest">Invest 100%</option><option value="mortgage">Mortgage 100%</option><option value="split">Split 50 / 50</option></select></div></div>`;
  card.querySelectorAll('[data-field]').forEach(control=>{
    control.value=defaults[control.dataset.field];
    const label=control.parentElement.querySelector('label');
    control.setAttribute('aria-label',`Phase ${i+1}, ${label.textContent}`);
  });
  return card;
});
const phases=phaseCards.map(card=>Object.fromEntries(
  Array.from(card.querySelectorAll('[data-field]'),control=>[control.dataset.field,control])
));
// Include inactive drafts in local saves while keeping them outside calculation and export.
window.PlannerPhaseFields=phases.flatMap(fields=>Object.values(fields));
function renderPhases(){
  const count=clamp(num('phaseCount',1),1,phaseCards.length),root=$('phaseList');
  while(root.children.length>count)root.lastElementChild.remove();
  while(root.children.length<count)root.appendChild(phaseCards[root.children.length]);
  $('addPeriod').disabled=count>=phaseCards.length;
  updatePhasePeriods();
}
$('addPeriod').addEventListener('click',()=>{
  const count=$('phaseCount');
  if(count.selectedIndex>=count.options.length-1)return;
  count.selectedIndex++;
  count.dispatchEvent(new Event('change',{bubbles:true}));
  $('phaseList').lastElementChild.querySelector('[data-field="years"]')?.focus();
});
function plan(){
  return phases.slice(0,$('phaseList').children.length).map(p=>({
    years:Number(p.years.value),monthlyInvest:Number(p.monthlyInvest.value),
    mortgageExtra:Number(p.mortgageExtra.value),mortgageFreq:p.mortgageFreq.value,
    annualBonus:Number(p.annualBonus.value),bonusDest:p.bonusDest.value
  }));
}
function rulingFigureBlocked(){return $('grossIncome')?.dataset.rulingUnavailable==='1';}
function deductionRate(){if(rulingFigureBlocked())return 0;return FC.appliedOwnHomeDeductionRate({mode:$('deductionMode').value,manualRatePct:num('manualDeduction',POLICY.box1.ownHomeDeductionMaxRate*100),grossIncome:num('grossIncome',0)})}
function hraContext(){return window.LogicIntegrityUI.mortgageTaxContext()}
function purchaseValues(){
  // The editor publishes the final financing once its controls are initialized.
  return window.PurchaseCosts?.getSummary();
}
function inputs(retOverride,mortTypeOverride){const mortgageMode=$('mortgageMode').value==='purchase'?'purchase':'existing',pv=purchaseValues(),hra=hraContext(),gate=window.PurchaseCosts?.getBox1Gate(),noBox1=gate?.nonMain||gate?.blocked;return{box1Blocked:gate?.blocked,box1Reason:gate?.reason,p:plan(),startMonth:clamp(num('startMonth',1),1,12),startYear:clamp(num('startYear',2026),2020,2100),startPortfolio:Math.max(0,num('startPortfolio',0)),annualReturn:retOverride??num('annualReturn',5),bonusMonth:clamp(num('bonusMonth',12),1,12),mortgageMode,mortBalance:mortgageMode==='purchase'?pv.requiredLoan:Math.max(0,num('mortBalance',0)),mortRate:mortgageMode==='purchase'?clamp(num('purchaseRate',0),0,20):clamp(num('mortRate',0),0,20),mortYears:mortgageMode==='purchase'?clamp(num('purchaseYears',30),1,40):clamp(num('mortYears',1),1,40),mortType:mortTypeOverride||mortTypeState,mortTaxEnabled:rulingFigureBlocked()||noBox1?false:$('mortTaxEnabled').checked,deductRate:rulingFigureBlocked()||noBox1?0:deductionRate(),wozValue:noBox1?0:Math.max(0,num('wozValue',0)),hraRemainingMonths:hra.hraRemainingMonths,qualifyingInterestFraction:hra.qualifyingInterestFraction,unusedMortgageDestination:['invest','savings','consume'].includes($('unusedMortgageDestination')?.value)?$('unusedMortgageDestination').value:'invest',box3Mode:$('box3Mode').value,taxPartners:clamp(num('taxPartners',1),1,2),box3PaySource:$('box3PaySource').value,currentTaxRate:clamp(num('currentTaxRate',POLICY.box3.taxRate*100),0,100)/100,currentAllowance:Math.max(0,num('currentAllowance',POLICY.box3.allowancePerPerson)),currentNotional:clamp(num('currentNotional',POLICY.box3.investmentDeemedRate*100),0,30)/100,firstJan1Portfolio:Math.max(0,num('firstJan1Portfolio',0))}}
function simulate(retOverride,forceNoBox3=false,mortTypeOverride=null,canonicalScope=null){const I=inputs(retOverride,mortTypeOverride);if(forceNoBox3)I.box3Mode='none';const result=FC.simulatePlan({additionalDeductibleOwnHomeCosts:window.PurchaseCosts?.getDeductibleCosts(I.startYear,I.startMonth,I.p.reduce((n,p)=>n+Math.round(p.years*12),0),I.qualifyingInterestFraction),...II.mortgageRateChange(),phases:I.p,startMonth:I.startMonth,startYear:I.startYear,startPortfolio:I.startPortfolio,annualReturnPct:I.annualReturn,...(canonicalScope==='main'?window.Box3Household.investmentAssumptions():{}),bonusMonth:I.bonusMonth,mortBalance:I.mortBalance,mortRatePct:I.mortRate,mortYears:I.mortYears,mortType:I.mortType,mortTaxEnabled:I.mortTaxEnabled,deductRate:I.deductRate,wozValue:I.wozValue,hraRemainingMonths:I.hraRemainingMonths,qualifyingInterestFraction:I.qualifyingInterestFraction,unusedMortgageDestination:I.unusedMortgageDestination,box3Mode:I.box3Mode,taxPartners:I.taxPartners,box3PaySource:I.box3PaySource,currentTaxRate:I.currentTaxRate,currentAllowance:I.currentAllowance,currentNotional:I.currentNotional,firstJan1Portfolio:I.firstJan1Portfolio,canonicalOutput:Boolean(canonicalScope),canonicalOutputScope:canonicalScope});return{...I,...result,box1Blocked:I.box1Blocked||result.box1TaxAvailable===false}}
function updateStats(s){const model=OI.outputModel(s.canonicalResult),r=s.canonicalResult.results;$('sPortfolio').textContent=model.headlineValue;$('sPortfolioSub').textContent=model.headlineSub;$('sInvested').textContent=OI.formatOptionalMoney(r.totalInvested);$('sInvestedSub').textContent='including starting portfolio';$('sMortgage').textContent=OI.formatOptionalMoney(r.mortgageRemaining);$('sMortgageSub').textContent=fmt(s.initialMort-(r.mortgageRemaining||0))+' principal repaid'}
function updatePurchaseSummary(){
  const pv=purchaseValues();
  if(!pv)return;
  const known=pv.appraisal>0,assumed=pv.appraisalSource==='auto';
  const amount=value=>!pv.valid?'Unavailable':value==null?'Unknown':OI.formatClosingCash(value);
  $('purchaseSavingsAfterCosts').textContent=amount(pv.savingsAfterCosts);
  $('purchaseRemainingSavings').textContent=amount(pv.remainingSavings);
  $('purchaseDownPaymentApplied').textContent=pv.valid?`With ${amount(pv.downPayment)} down${pv.nhgPending?", before NHG":""}${pv.cashGap>0?', before covering the valuation gap':''}`:'';
  $('purchaseLoan').textContent=amount(pv.requiredLoan);
  $('purchaseLtv').textContent=!pv.valid?'Unavailable':known?pct(pv.ltv):'Unknown';
  const shortfall=$('purchaseShortfall');
  shortfall.textContent=amount(pv.totalCashShortfall);
  shortfall.closest('.summary-item').style.display=pv.valid&&known&&pv.totalCashShortfall>0?'block':'none';
  const extraForValue=pv.totalCashShortfall-pv.shortfall;
  $('purchaseShortfallDetail').textContent=!pv.valid||!known||!pv.totalCashShortfall?''
    :extraForValue>0&&pv.shortfall>0?`${amount(pv.shortfall)} for the planned down payment and fees plus ${amount(extraForValue)} to cover the valuation gap.`
    :extraForValue>0?'Additional cash needed to cover the valuation gap.':'For the planned down payment and fees.';
  let gap=$('purchaseCashGap');
  if(!gap){
    const item=document.createElement('div');item.className='summary-item';
    item.innerHTML='<p class="k" id="purchaseCashGapLabel"></p><p class="v" id="purchaseCashGap"></p><p class="s" id="purchaseCashGapNote"></p>';
    $('purchaseLtv').closest('.summary-item').insertAdjacentElement('afterend',item);
    gap=$('purchaseCashGap');
  }
  const ltvLabel=$('purchaseLtv').closest('.summary-item').querySelector('.k');
  if(ltvLabel)ltvLabel.textContent=assumed?'Estimated loan-to-value at purchase price':'Loan-to-value (mortgage ÷ appraised value)';
  $('purchaseCashGapLabel').textContent=assumed?'Mortgage above assumed value':'Mortgage above appraised value';
  gap.textContent=amount(pv.cashGap);
  gap.setAttribute('aria-label',`${$('purchaseCashGapLabel').textContent}: ${gap.textContent}`);
  $('purchaseCashGapNote').textContent=!pv.valid?pv.reason:!known?'Enter an appraisal to check the funding gap.'
    :assumed?'This estimate uses the purchase price until you enter an appraisal.'
    :pv.cashGap>0?`The mortgage is ${amount(pv.cashGap)} more than the appraised value of ${fmt(pv.appraisal)}. A mortgage is generally limited to 100% of the home's value, so this part would normally have to be paid from your own money. Exceptions exist, for example for energy-saving measures. The repayment figures still use the full mortgage you entered.`:'The mortgage is not more than the appraised value.';
  let funding=$('purchaseTotalCash');
  if(!funding){
    funding=document.createElement('p');funding.id='purchaseTotalCash';
    gap.closest('.summary').insertAdjacentElement('afterend',funding);
  }
  funding.className='callout'+(!pv.valid||!known||pv.totalCashShortfall>0?' warn':'');
  funding.textContent=!pv.valid?'Cash required is unavailable until the purchase details are complete.':
    !known?`The planned down payment and costs require ${amount(pv.cashNeeded)}. Enter an appraisal to check for any further gap.`:
    `${pv.totalCashShortfall>0?'You need '+amount(pv.totalCashShortfall)+' more.':'Your available cash covers this purchase.'} ${pv.price>pv.appraisal?'The price exceeds the valuation by '+amount(pv.price-pv.appraisal)+'. ':''}Buying costs are ${amount(pv.costs)}. Your down payment and costs require ${amount(pv.cashNeeded)}. At 100% of ${assumed?'the assumed value':'the appraisal'}, the minimum cash needed is ${amount(pv.minimumCashRequired)}. You have ${amount(pv.savings)} available.`;
  let ltvHelp=$('purchaseLtvHelp');
  if(!ltvHelp){
    ltvHelp=document.createElement('p');ltvHelp.id='purchaseLtvHelp';ltvHelp.className='inline';
    $('purchaseLtv').insertAdjacentElement('afterend',ltvHelp);$('purchaseLtv').setAttribute('aria-describedby','purchaseLtvHelp');
  }
  ltvHelp.textContent="Loan-to-value (LTV) is the mortgage divided by the home's market value, as set by a valuer (taxateur). A mortgage is generally limited to 100% of that value. A lender will assess your application separately.";
}
function updateMortgageMode(){const purchase=$('mortgageMode').value==='purchase';
  $('mortgagePlanHeading').textContent=purchase?'Home purchase plan':'Existing mortgage plan';
  $('existingMortgageFields').classList.toggle('hidden',purchase);$('purchaseMortgageFields').classList.toggle('hidden',!purchase);updatePurchaseSummary()}
function planEndDate(s){const start=new Date(Date.UTC(s.startYear,s.startMonth-1,1));return new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+Math.max(0,s.horizonMonths-1),1))}
function regimeShortLabel(b){const base=b?.regime==='current'?'2026 rules':'No Box 3';return b?.settled===false?base+' · unsettled':base}
function updateBox3YearTable(canonical){const body=$('box3YearBody');if(!body)return;body.innerHTML='';if(!canonical.available){const tr=document.createElement('tr');tr.innerHTML=`<td colspan="5">Year-by-year Box 3 results are unavailable. ${canonical.reason}</td>`;body.appendChild(tr);return;}canonical.yearBuckets.forEach(b=>{const tr=document.createElement('tr'),tax=b.settled===false?`~${fmt(b.unsettledTax||0)}`:fmt(b.box3Tax);tr.innerHTML=`<td>${b.year}</td><td>${regimeShortLabel(b)}</td><td>${fmt(b.endBeforeTax)}</td><td>${tax}</td><td>${fmt(b.endAfterTax ?? b.endBeforeTax)}</td>`;body.appendChild(tr)})}
function updateMortgage(s){$('deductionDisplay').textContent=(s.deductRate*100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';$('deductionWhy').textContent=$('deductionMode').value==='manual'?'Manual planning rate.':(num('grossIncome',0)>POLICY.box1.preAowBrackets[1].upper?'2026 maximum deduction-rate proxy.':num('grossIncome',0)>POLICY.box1.preAowBrackets[0].upper?'2026 second-bracket proxy.':'2026 first-bracket proxy.');const ewf=FC.ewf2026(s.wozValue);if($('wozImpact'))$('wozImpact').innerHTML=s.wozValue>0?`<strong>WOZ effect:</strong> ${fmt(s.wozValue)} gives an estimated 2026 eigenwoningforfait of <strong>${fmt(ewf)}/year</strong>. EWF continues for modeled owner-occupied months even after the mortgage is repaid. The Hillen relief percentage declines by calendar year.`:'<strong>WOZ effect:</strong> Enter a WOZ value to include eigenwoningforfait in the mortgage-interest tax estimate.';$('mGrossInterest').textContent=fmt(s.grossInterest);$('mTaxBenefit').textContent=s.box1Blocked||rulingFigureBlocked()?'unavailable':fmtSigned(s.mortTax);$('mNetInterest').textContent=s.box1Blocked||rulingFigureBlocked()?'unavailable':fmt(s.netInterest);$('mPayoff').textContent=s.payoffDate?MONTHS[s.payoffDate.month-1].slice(0,3)+' '+s.payoffDate.year:'Not yet';$('mPayoffSub').textContent=s.payoffDate?'planned mortgage amounts after payoff follow your selected redirect rule':'remaining '+fmt(s.mort);updatePurchaseSummary()}
function updateMortgageCompare(s){const linear=simulate(s.annualReturn,false,'linear'),annuity=simulate(s.annualReturn,false,'annuity');function card(el,x,label,type){const active=mortTypeState===type;el.className='compare-card selectable'+(active?' active':'');el.setAttribute('aria-pressed',active?'true':'false');el.innerHTML=`<h3>${label}</h3><p class="tag ${active?'selected-tag':''}">${active?'Used in combined plan & schedule':'Click to use this method'}</p><div class="metric"><span>First monthly payment before tax relief</span><strong>${fmt(x.firstScheduled)}</strong></div><div class="metric"><span>Total regular mortgage payments</span><strong>${fmt(x.grossScheduledTotal)}</strong></div><div class="metric"><span>Gross interest</span><strong>${fmt(x.grossInterest)}</strong></div><div class="metric"><span>Estimated mortgage tax relief</span><strong>${x.box1Blocked||rulingFigureBlocked()?'unavailable':fmtSigned(x.mortTax)}</strong></div><div class="metric"><span>Extra repayments applied</span><strong>${fmt(x.extraPaid)}</strong></div><div class="metric"><span>Redirected after payoff / overpayment</span><strong>${fmt(x.unusedMortgageCash)}</strong></div><div class="metric"><span>End balance</span><strong>${fmt(x.mort)}</strong></div>`}card($('linearCompare'),linear,'Linear mortgage','linear');card($('annuityCompare'),annuity,'Annuity mortgage','annuity')}
function regimeCopy(mode){
  if(mode==='none')return 'Ignores Box 3 entirely. Use this to see the portfolio before any modeled Dutch investment tax.';
  if(mode==='current')return 'Applies the editable 2026 current-rules parameters to every year in the plan. Complete calendar years may use the actual-return rebuttal; an incomplete first year uses the deemed method and an incomplete final year remains unsettled.';
  return FC.BOX3_UNAVAILABLE_REASON;
}
function updateBox3(s){const model=OI.outputModel(s.canonicalResult),end=planEndDate(s),endLabel=`${MONTHS[end.getUTCMonth()].slice(0,3)} ${end.getUTCFullYear()}`,settled=OI.settlementPeriod(s.canonicalResult);$('regimeExplanation').textContent=regimeCopy(s.box3Mode);$('taxSummaryPeriod').textContent=`End of plan: ${endLabel}`+(model.available&&!s.canonicalResult.ignored?` · Box 3 settled through ${settled}`:'');$('bBeforeTaxLabel').textContent=`${model.beforeTaxLabel} · ${endLabel}`;$('sBox3Label').textContent=model.available&&!s.canonicalResult.ignored&&s.canonicalResult.yearBuckets.some(b=>b.settled)?`Estimated Box 3 tax paid from ${MONTHS[s.startMonth-1]} ${s.startYear} through ${settled}`:'Estimated Box 3 tax paid';$('bAfterTaxLabel').textContent=`${model.afterTaxLabel} · ${endLabel}`;$('bBeforeTax').textContent=model.beforeTaxValue;$('bBeforeTaxSub').textContent=model.beforeTaxSub;$('sBox3').textContent=model.taxValue;$('sBox3Sub').textContent=model.taxSub;$('bAfterTax').textContent=model.afterTaxValue;$('bAfterTaxSub').textContent=model.afterTaxSub;updateBox3YearTable(s.canonicalResult)}
function updateScenarios(parentReport=null){
  const years=plan().reduce((sum,phase)=>sum+phase.years,0);
  $('exampleReturns').textContent='Example returns for your original investment plan · '+years+(Number(years)===1?' year':' years');
  const ids=['scenarioRate1','scenarioRate2','scenarioRate3'],names=['Example 1','Example 2','Example 3'],report=parentReport?.valid===false?parentReport:II.validateIds(ids),root=$('scenarioCards');root.innerHTML='';if(!report.valid){ids.forEach((id,i)=>{const d=document.createElement('div');d.className='scenario';d.setAttribute('role','group');d.setAttribute('aria-label',names[i]);d.innerHTML=`<p class="lab">${names[i]}</p><p class="val">Unavailable</p><p class="sub">Complete the required inputs.</p>`;root.appendChild(d)});return;}const rates=ids.map(id=>num(id)),colors=['#9a9a96','#2a78d6','#1baf7a'];rates.forEach((r,i)=>{const s=simulate(r,false,null,'card'),model=OI.scenarioCardModel(s.canonicalResult),rate=pct(r),d=document.createElement('div');d.className='scenario';d.style.borderTopColor=colors[i];d.setAttribute('role','group');d.setAttribute('aria-label',`${names[i]} return, ${rate}`);d.innerHTML=`<p class="lab">${names[i]} · ${rate}</p><p class="val">${model.value}</p><p class="sub">${model.sub}</p>`;root.appendChild(d)})}
function updateSchedule(s){const body=$('scheduleBody'),net=v=>s.box1Blocked?'Unavailable':fmt(v),tax=v=>s.box1Blocked?'Unavailable':fmtSigned(v);body.innerHTML='';if($('scheduleView').value==='monthly')s.schedule.forEach(r=>{const tr=document.createElement('tr');tr.innerHTML=`<td>${MONTHS[r.month-1].slice(0,3)} ${r.year}</td><td>${fmt(r.balance)}</td><td>${fmt(r.gross)}</td><td>${fmt(r.principal)}</td><td>${fmt(r.interest)}</td><td>${tax(r.taxReturn)}</td><td>${net(r.net)}</td><td>${fmt(r.extra)}</td>`;body.appendChild(tr)});else{const y={};s.schedule.forEach(r=>{if(!y[r.year])y[r.year]={balance:0,gross:0,principal:0,interest:0,taxReturn:0,net:0,extra:0};const a=y[r.year];a.balance=r.balance;a.gross+=r.gross;a.principal+=r.principal;a.interest+=r.interest;a.taxReturn+=r.taxReturn;a.net+=r.net;a.extra+=r.extra});Object.entries(y).forEach(([yr,r])=>{const tr=document.createElement('tr');tr.innerHTML=`<td>${yr}</td><td>${fmt(r.balance)}</td><td>${fmt(r.gross)}</td><td>${fmt(r.principal)}</td><td>${fmt(r.interest)}</td><td>${tax(r.taxReturn)}</td><td>${net(r.net)}</td><td>${fmt(r.extra)}</td>`;body.appendChild(tr)})}}
function updateChart(s){const model=OI.outputModel(s.canonicalResult),series=model.chartSeries,labels=series.map(x=>MONTHS[x.month-1].slice(0,3)+' '+x.year),p=series.map(x=>Math.round(x.portfolio)),m=series.map(x=>Math.round(x.mortgage)),i=series.map(x=>Math.round(x.invested));if(typeof Chart==='undefined')return;const ctx=$('mainChart').getContext('2d');if(!chart){const dark=matchMedia('(prefers-color-scheme: dark)').matches;chart=new Chart(ctx,{type:'line',data:{labels,datasets:[{label:model.chartLabel,data:p,borderColor:'#2a78d6',backgroundColor:'rgba(42,120,214,.07)',fill:true,pointRadius:0,borderWidth:2,tension:.25},{label:'Mortgage',data:m,borderColor:'#1baf7a',pointRadius:0,borderWidth:2,tension:.2},{label:'Invested',data:i,borderColor:'#9a9a96',borderDash:[6,4],pointRadius:0,borderWidth:1.5,tension:.2}]},options:{locale:'en-GB',responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.dataset.label+': '+fmt(c.raw)}}},scales:{x:{ticks:{autoSkip:true,maxTicksLimit:12,maxRotation:0,color:dark?'#74746f':'#8b8b86'},grid:{display:false}},y:{ticks:{callback:v=>v>=1e6?'€'+(v/1e6).toFixed(1)+'M':v>=1000?'€'+Math.round(v/1000)+'k':'€'+v,color:dark?'#74746f':'#8b8b86'},grid:{color:dark?'rgba(255,255,255,.07)':'rgba(0,0,0,.06)'}}}}})}else{chart.data.labels=labels;chart.data.datasets[0].label=model.chartLabel;chart.data.datasets[0].data=p;chart.data.datasets[1].data=m;chart.data.datasets[2].data=i;chart.update('none')}}
function validate(s){const a=[];if(s.mortBalance>0&&s.mortTaxEnabled&&s.wozValue===0)a.push('WOZ is €0, so eigenwoningforfait is not included.');if(s.mortgageMode==='purchase'&&purchaseValues().shortfall>0)a.push('Savings do not cover the planned down payment and purchase costs. Resolve the cash shortfall before relying on this purchase estimate.');if(s.box1Blocked)a.push(s.box1Reason);if(s.box3Mode==='current'&&s.startMonth>1)a.push('The first partial calendar year uses the deemed Box 3 method only; the actual-return rebuttal is not compared without full-year data.');if(s.box3Mode==='current'&&planEndDate(s).getUTCMonth()!==11)a.push('The final partial calendar year is shown as an unsettled Box 3 estimate and is not charged as a completed year.');if(Math.abs(s.cashConservationDifference)>0.01)a.push('Internal warning: planned mortgage allocations do not reconcile.');const el=$('validation');el.textContent=a.join(' ');el.classList.toggle('show',a.length>0)}
function renderMainUnavailable(report){
  const reason=II.summary(report),canonical=OI.unavailablePlanResult(reason,{box3Mode:$('box3Mode')?.value,box3PaySource:$('box3PaySource')?.value});
  window.__DIMP_CANONICAL_RESULT=canonical;
  $('regimeExplanation').textContent=regimeCopy($('box3Mode').value);
  ['sPortfolio','sInvested','sMortgage','bBeforeTax','sBox3','bAfterTax','mGrossInterest','mTaxBenefit','mNetInterest','mPayoff','householdSavingsEnd','householdDebtEnd','householdNetEnd','householdExternalTax','householdExternalFutureValue'].forEach(id=>{if($(id))$(id).textContent='Unavailable'});
  ['sPortfolioSub','sMortgageSub','sBox3Sub','mPayoffSub','mortgageSummaryPeriod','mortgageNonMainRelief','box1CreditDisclosure'].forEach(id=>{if($(id))$(id).textContent=''});
  ['scheduleBody','box3YearBody'].forEach(id=>{if($(id))$(id).innerHTML=''});
  ['linearCompare','annuityCompare'].forEach(id=>{if($(id))$(id).innerHTML='<h3>Unavailable</h3><p class="tag">Complete the required inputs.</p>'});
  const canvas=$('mainChart'),existing=window.Chart?.getChart?.(canvas)||window.Chart?.getChart?.('mainChart');if(existing?.data?.datasets){existing.data.datasets.forEach(dataset=>{dataset.data=[]});existing.update?.('none');}
  const el=$('validation');el.textContent=reason;el.classList.add('show');
  updateScenarios(report);
}
function update(){
  updateMortgageMode();
  const purchase=$('mortgageMode').value==='purchase',pv=purchaseValues();
  if(purchase&&!pv)return;
  window.Box3Household.syncInvestmentControls(plan());
  const report=II.validateRoots(['#tab-investment','#tab-mortgage']);
  // Only personal tax estimates depend on pay and WOZ. The Box 1 gate
  // handles these fields separately so gross payments remain available.
  report.errors=report.errors.filter(error=>!['grossAnnualIncome','grossIncome','wozValue'].includes(error.id));
  report.valid=report.errors.length===0;
  const year=report.values.shockYear;
  if(year!=null&&!Number.isInteger(year)){
    const field=$('shockYear');
    field.setAttribute('aria-invalid','true');
    field.classList.add('input-invalid');
    report.valid=false;
    report.errors.push({control:field,id:field.id,message:'Choose a whole plan year or enter 0 to use the same return every year.'});
  }
  if(window.PlannerCash?.conflict){
    report.valid=false;
    report.errors.unshift({message:'Choose the opening savings for this saved plan.'});
  }
  if(purchase&&(!pv.valid||pv.scheduleConflict)){
    report.valid=false;
    report.errors.unshift({message:pv.reason||pv.scheduleConflict});
  }
  if(!report.valid){renderMainUnavailable(report);return;}
  const s=simulate(undefined,false,null,'main');
  updateStats(s);updateMortgage(s);updateMortgageCompare(s);updateBox3(s);updateScenarios();updateSchedule(s);updateChart(s);validate(s);
}
function editPhase(e){
  if(e.target.dataset.field==='years')updatePhasePeriods();
  update();
}
function editInput(e){
  if(e.target.id==='phaseCount')renderPhases();
  if(e.target.id==='startMonth'||e.target.id==='startYear')updatePhasePeriods();
  update();
}
for(const event of ['input','change']){
  $('phaseList').addEventListener(event,editPhase);
  document.querySelectorAll('input,select').forEach(el=>{if(!el.closest('#phaseList'))el.addEventListener(event,editInput)});
}
document.querySelectorAll('.compare-card[data-mort-type]').forEach(card=>card.addEventListener('click',()=>{mortTypeState=card.dataset.mortType==='linear'?'linear':'annuity';update()}));
initMonths();renderPhases();update();
})();
