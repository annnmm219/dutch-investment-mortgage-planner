(function(root,factory){
  const Policy2026=typeof module==='object'&&module.exports?require('./policy-2026.js'):root.Policy2026;
  const api=factory(Policy2026);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.Box3Household=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Policy2026){
'use strict';
if(!Policy2026)throw new Error('Policy2026 is required by Box3Household');
const POLICY=Policy2026.VALUES;

const ACTUAL_RATE_ASSUMPTIONS=Object.freeze({
  savingsYieldPct:2,
  debtInterestPct:4,
  status:'illustrative user-editable planning assumptions'
});

const DEFAULTS={
  savings:0,
  debt:0,
  savingsReturnPct:ACTUAL_RATE_ASSUMPTIONS.savingsYieldPct,
  debtInterestPct:ACTUAL_RATE_ASSUMPTIONS.debtInterestPct,
  debtMonthlyRepayment:0,
  debtRepaymentSource:'external',
  debtFallbackDestination:'invest',
  currentSavingsNotional:POLICY.box3.savingsDeemedRate,
  currentDebtNotional:POLICY.box3.debtDeemedRate,
  currentDebtThreshold:POLICY.box3.debtThresholdPerPerson,
  firstJan1Savings:null,
  firstJan1Debt:null
};

function nonNegative(v){return Math.max(0,Number(v)||0)}
function optionalNonNegative(v){return v==null||v===''?null:nonNegative(v)}
function fmt(v){return Math.round(Number(v)||0).toLocaleString('en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0})}

function normalizeContext(context={}){
  return{
    box3Savings:nonNegative(context.box3Savings??context.savings??DEFAULTS.savings),
    box3Debt:nonNegative(context.box3Debt??context.debt??DEFAULTS.debt),
    savingsReturnPct:Number(context.savingsReturnPct??DEFAULTS.savingsReturnPct)||0,
    debtInterestPct:Number(context.debtInterestPct??DEFAULTS.debtInterestPct)||0,
    box3DebtMonthlyRepayment:nonNegative(context.box3DebtMonthlyRepayment??context.debtMonthlyRepayment??DEFAULTS.debtMonthlyRepayment),
    debtRepaymentSource:context.debtRepaymentSource==='savings'?'savings':'external',
    box3DebtFallbackDestination:['invest','savings','consume'].includes(context.box3DebtFallbackDestination??context.debtFallbackDestination)?(context.box3DebtFallbackDestination??context.debtFallbackDestination):DEFAULTS.debtFallbackDestination,
    currentSavingsNotional:Number(context.currentSavingsNotional??DEFAULTS.currentSavingsNotional),
    currentDebtNotional:Number(context.currentDebtNotional??DEFAULTS.currentDebtNotional),
    currentDebtThreshold:nonNegative(context.currentDebtThreshold??DEFAULTS.currentDebtThreshold),
    firstJan1Savings:optionalNonNegative(context.firstJan1Savings),
    firstJan1Debt:optionalNonNegative(context.firstJan1Debt)
  };
}

function renderBalanceSummary(result){
  if(typeof document==='undefined'||!result)return;
  const savings=document.getElementById('householdSavingsEnd');
  const debt=document.getElementById('householdDebtEnd');
  const net=document.getElementById('householdNetEnd');
  const external=document.getElementById('householdExternalTax');
  const externalFutureValue=document.getElementById('householdExternalFutureValue');
  const format=result.taxAdjustedComparableAvailable===false?()=> 'Unavailable':fmt;
  if(savings)savings.textContent=format(result.savings);
  if(debt)debt.textContent=format(result.box3Debt);
  if(net)net.textContent=format(result.netFinancialAssets);
  if(external)external.textContent=format(result.externalTax);
  if(externalFutureValue)externalFutureValue.textContent=format(result.externalCashFlowFutureValue);
}

// Use the main plan only. The example return cards also call simulatePlan.
function renderLiquidity(canonical){
  const notice=document.getElementById('householdLiquidity');
  if(!notice)return;
  const parts=[];
  let warning=false;
  if(canonical.available){
    const r=canonical.results;
    const money=value=>value.toLocaleString('en-GB',{style:'currency',currency:'EUR',minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2});
    const usedSavings=r.taxPaidFromSavings>0||r.totalDebtRepaid>r.externalDebtRepayment;
    const savingsGap=r.box3DebtRepaymentShortfall>=.005;
    const taxGap=canonical.assumptions.box3PaySource==='savings'&&r.externalBox3Tax>=.005;
    const depleted=usedSavings&&r.savingsAfterBox3<.005;
    warning=savingsGap||taxGap||depleted;
    if(depleted)parts.push('Projected savings reach zero.');
    else if(savingsGap||taxGap)parts.push('Savings could not cover all planned payments.');
    if(taxGap)parts.push(`${money(r.externalBox3Tax)} of Box 3 tax needs external cash.`);
    if(r.plannedBox3DebtRepayment>0){
      parts.push(`Box 3 debt repayments over the plan · Planned ${money(r.plannedBox3DebtRepayment)} · Paid ${money(r.totalDebtRepaid)} · Unfunded ${money(r.box3DebtRepaymentShortfall)}.`);
      // The budget continues after payoff. A shortfall then affects the
      // chosen destination and does not imply unpaid principal.
      if(r.unusedBox3DebtRepayment>=.005)parts.push(`${money(r.unusedBox3DebtRepayment)} redirected after payoff.`);
      if(savingsGap&&r.box3DebtAfterBox3<.005)parts.push('The debt is paid off. The remaining budget could not be fully redirected.');
    }
  }
  const message=parts.join(' ');
  if(notice.textContent!==message)notice.textContent=message;
  notice.classList.toggle('warn',warning);
  notice.classList.toggle('hidden',!message);
}

function decorateCore(FC,getContext){
  if(!FC||FC.__box3HouseholdDecorated)return FC;
  const read=typeof getContext==='function'?getContext:()=>normalizeContext();
  const originalPlan=FC.simulatePlan.bind(FC);
  const originalFlows=FC.simulateInvestmentFlows.bind(FC);
  function merge(config={}){
    const c=normalizeContext(read());
    return{
      ...config,
      box3Savings:config.box3Savings??c.box3Savings,
      box3Debt:config.box3Debt??c.box3Debt,
      savingsReturnPct:config.savingsReturnPct??c.savingsReturnPct,
      debtInterestPct:config.debtInterestPct??c.debtInterestPct,
      box3DebtMonthlyRepayment:config.box3DebtMonthlyRepayment??c.box3DebtMonthlyRepayment,
      debtRepaymentSource:config.debtRepaymentSource??c.debtRepaymentSource,
      box3DebtFallbackDestination:config.box3DebtFallbackDestination??c.box3DebtFallbackDestination,
      currentSavingsNotional:config.currentSavingsNotional??c.currentSavingsNotional,
      currentDebtNotional:config.currentDebtNotional??c.currentDebtNotional,
      currentDebtThreshold:config.currentDebtThreshold??c.currentDebtThreshold,
      firstJan1Savings:config.firstJan1Savings??c.firstJan1Savings,
      firstJan1Debt:config.firstJan1Debt??c.firstJan1Debt
    };
  }
  FC.simulatePlan=function(config={}){
    const base=merge(config);
    const merged=typeof window!=='undefined'&&window.PlannerCash?window.PlannerCash.planContext(base):base;
    const result=originalPlan(merged);
    if(typeof document==='undefined'||!document.getElementById('box3Mode')||document.getElementById('box3Mode').value===merged.box3Mode)renderBalanceSummary(result);
    return result;
  };
  FC.simulateInvestmentFlows=function(config={}){return originalFlows(merge(config));};
  Object.defineProperty(FC,'__box3HouseholdDecorated',{value:true,enumerable:false});
  return FC;
}

function browserContext(){
  const $=id=>document.getElementById(id);
  const val=(id,d=0)=>{const el=$(id),n=el?Number(el.value):NaN;return Number.isFinite(n)?n:d};
  const optional=id=>{const el=$(id);if(!el||el.value==='')return null;const n=Number(el.value);return Number.isFinite(n)?n:null};
  return normalizeContext({
    box3Savings:val('box3Savings',0),
    box3Debt:val('box3Debt',0),
    savingsReturnPct:val('box3SavingsReturn',DEFAULTS.savingsReturnPct),
    debtInterestPct:val('box3DebtInterest',DEFAULTS.debtInterestPct),
    box3DebtMonthlyRepayment:val('box3DebtMonthlyRepayment',0),
    debtRepaymentSource:$('box3DebtRepaymentSource')?.value||'external',
    box3DebtFallbackDestination:$('box3DebtFallbackDestination')?.value||DEFAULTS.debtFallbackDestination,
    currentSavingsNotional:val('currentSavingsNotional',DEFAULTS.currentSavingsNotional*100)/100,
    currentDebtNotional:val('currentDebtNotional',DEFAULTS.currentDebtNotional*100)/100,
    currentDebtThreshold:val('currentDebtThreshold',DEFAULTS.currentDebtThreshold),
    firstJan1Savings:optional('firstJan1Savings'),
    firstJan1Debt:optional('firstJan1Debt')
  });
}

function configureTaxSource(){
  const select=document.getElementById('box3PaySource');
  if(!select)return;
  if(!select.querySelector('option[value="savings"]')){
    const option=document.createElement('option');
    option.value='savings';
    option.textContent='Savings / cash';
    select.insertBefore(option,select.firstChild);
  }
  const external=select.querySelector('option[value="external"]');
  if(external)external.textContent='External cash flow';
  if(!select.dataset.r3DefaultApplied){
    select.value='savings';
    select.dataset.r3DefaultApplied='1';
  }
}

function configureR4Defaults(){
  const annualReturn=document.getElementById('annualReturn');
  if(annualReturn&&annualReturn.value==='7')annualReturn.value='5';
}

function investmentAssumptions(){
  const value=id=>Number(document.getElementById(id)?.value||0);
  const shockYear=value('shockYear');
  return{investmentFeePct:value('investmentFeePct'),inflationPct:value('inflationPct'),shockYear,shockReturnPct:shockYear?value('shockReturnPct'):null};
}

function syncInvestmentControls(phases){
  const year=document.getElementById('shockYear');
  if(!year)return;
  const months=phases.reduce((sum,phase)=>sum+Math.max(0,Math.round((phase.years||0)*12)),0);
  const maximum=String(Math.floor(months/12));
  if(year.max!==maximum)year.max=year.dataset.flexMax=maximum;
  document.getElementById('shockReturnPct').disabled=!(Number(year.value)>0);
}

function installInvestmentControls(){
  const card=document.getElementById('annualReturn')?.closest('.card');
  if(!card||document.getElementById('investmentAdjustments'))return;
  card.insertAdjacentHTML('beforeend',`
    <details class="inner-fold" id="investmentAdjustments"><summary>Fund fees, inflation and a one-year return change</summary>
      <div class="inner-fold-body">
      <div class="grid2">
        <div class="field"><label for="investmentFeePct">Annual investment fund fees (%)</label><input id="investmentFeePct" type="number" min="0" max="10" step="0.01" value="0" aria-describedby="investmentFeePctHint"><p class="inline" id="investmentFeePctHint">Include only costs reflected in the fund price. Leave out broker fees and avoid counting fees already deducted from your expected return.</p><p class="inline">Leave at 0 if your return already includes fees. The fee reduces fund value each month before deposits.</p></div>
        <div class="field"><label for="inflationPct">Expected yearly inflation (%)</label><input id="inflationPct" type="number" min="0" max="30" step="0.01" value="0"><p class="inline">A positive rate shows the buying power of your final financial assets in euros at the start of the plan. Deposits stay fixed in nominal euros.</p></div>
        <div class="field"><label for="shockYear">Which plan year do you want to stress-test? (0 to skip)</label><input id="shockYear" type="number" min="0" step="1" value="0"><p class="inline">Year 1 covers the first 12 months. Choose any full year in your plan.</p></div>
        <div class="field"><label for="shockReturnPct">Investment return in that year (%)</label><input id="shockReturnPct" type="number" min="-99" max="100" step="0.01" value="-20" disabled><p class="inline">This replaces your usual return for 12 months, spread evenly through that year. Any fund fee still applies.</p></div>
      </div>
      <p class="subsection-copy">These settings apply to the Investment plan and its chart. Scenario comparisons and example returns use their own constant rates.</p>
      </div>
    </details>
    <p id="activeInvestmentAdjustments" class="inline hidden"></p>`);
  document.getElementById('investmentResultDisclaimer')?.insertAdjacentHTML('beforebegin',`
    <div class="summary" id="investmentGains">
      <div class="summary-item"><p class="k">Total invested</p><p class="v" id="investmentTotal"></p><p class="s" id="investmentDeposits"></p></div>
      <div class="summary-item"><p class="k">Investment gain or loss before tax</p><p class="v" id="investmentGainBefore"></p><p class="s">Growth after fees with Box 3 switched off</p></div>
      <div class="summary-item"><p class="k" id="householdGainLabel">Overall gain or loss after tax and contributions</p><p class="v" id="householdGain"></p><p class="s">Includes savings and Box 3 debt. Excludes housing and new money.</p></div>
    </div>
    <p class="callout hidden" id="investmentBuyingPower"></p>
    <details class="inner-fold"><summary>How the household gain is calculated</summary><div class="inner-fold-body"><p class="subsection-copy" id="investmentReconciliation"></p></div></details>`);
}

function injectBrowserUI(){
  if(typeof document==='undefined'||document.getElementById('box3HouseholdContext'))return;
  const box3Mode=document.getElementById('box3Mode');
  const card=box3Mode?.closest('.card');
  const explanation=document.getElementById('regimeExplanation');
  if(!card||!explanation)return;
  configureTaxSource();
  installInvestmentControls();

  const context=document.createElement('div');
  context.id='box3HouseholdContext';
  context.innerHTML=`
    <p class="subsection-title">Household financial balances</p>
    <p class="subsection-copy">Savings and Box 3 debt evolve through the plan. Savings earns the entered effective annual yield, Box 3 debt can be repaid, and the next calendar year's Box 3 calculation uses the resulting Jan 1 balances.</p>
    <div class="grid3 advanced-grid">
      <div class="field"><label for="box3Savings">How much do you have in savings? (€)</label><input id="box3Savings" type="number" min="0" step="100" value="0"><p class="inline">A real balance in the household ledger. Purchase scenarios use this as their starting cash instead of a separate cash pot.</p></div>
      <div class="field"><label for="box3Debt">Other qualifying debts under Box 3 (€)</label><input id="box3Debt" type="number" min="0" step="100" value="0"><p class="inline">Only debt that belongs in Box 3. Keep the owner-occupied home mortgage separate.</p></div>
      <div class="field"><label for="box3SavingsReturn">Expected annual interest on savings (%)</label><input id="box3SavingsReturn" type="number" min="-10" max="30" step="0.01" value="${ACTUAL_RATE_ASSUMPTIONS.savingsYieldPct.toFixed(2)}"><p class="inline">Editable household assumption, not the statutory Box 3 bank-deposit percentage. Savings interest is included in modeled actual return.</p></div>
      <div class="field"><label for="box3DebtInterest">Yearly interest on your Box 3 debts (%)</label><input id="box3DebtInterest" type="number" min="0" max="30" step="0.01" value="${ACTUAL_RATE_ASSUMPTIONS.debtInterestPct.toFixed(2)}"><p class="inline">Your editable contractual assumption, not the statutory Box 3 debt percentage. Interest is recorded as a dated external household outflow.</p></div>
      <div class="field"><label for="box3DebtMonthlyRepayment">Monthly Box 3 debt repayment</label><input id="box3DebtMonthlyRepayment" type="number" min="0" step="50" value="0"><p class="inline">Optional. Reduces the debt balance each month.</p></div>
      <div class="field"><label for="box3DebtRepaymentSource">Debt repayment comes from</label><select id="box3DebtRepaymentSource"><option value="external" selected>External cash flow</option><option value="savings">Savings / cash balance</option></select><p class="inline">Savings-funded repayment reduces cash and debt together. External repayment is tracked separately.</p></div>
      <div class="field"><label for="box3DebtFallbackDestination">Where should the monthly payment go once your Box 3 debt is repaid?</label><select id="box3DebtFallbackDestination"><option value="invest" selected>Investments</option><option value="savings">Savings / cash</option><option value="consume">Stop allocating / spending</option></select><p class="inline">Also applies to the unused portion of the final repayment. The repayment budget is never left without a destination.</p></div>
    </div>
    <div class="summary">
      <div class="summary-item"><p class="k">Ending savings / cash</p><p class="v" id="householdSavingsEnd">—</p></div>
      <div class="summary-item"><p class="k">Ending Box 3 debt</p><p class="v" id="householdDebtEnd">—</p></div>
      <div class="summary-item"><p class="k">Net financial assets</p><p class="v" id="householdNetEnd">—</p><p class="s">portfolio + savings − Box 3 debt; excludes home and Box 1 mortgage</p></div>
      <div class="summary-item"><p class="k">Box 3 paid externally</p><p class="v" id="householdExternalTax">—</p></div>
      <div class="summary-item"><p class="k">External outflows at plan horizon</p><p class="v" id="householdExternalFutureValue">—</p><p class="s">dated tax, Box 3 debt interest and external repayments carried at the selected investment return</p></div>
    </div>
    <div role="status" aria-atomic="true"><p id="householdLiquidity" class="callout hidden"></p></div>
    <div class="callout"><strong>Household balance-sheet behavior:</strong> Box 3 tax paid from savings reduces savings; tax paid from investments reduces the portfolio. External tax, debt interest and repayments are recorded when paid and valued at the plan horizon, so an early outflow is not treated like a final-month outflow. Debt principal still reduces the debt balance and is not classified as an economic expense.</div>`;
  card.insertBefore(context,explanation);

  const currentNotional=document.getElementById('currentNotional');
  const currentGrid=currentNotional?.closest('.grid4');
  if(currentGrid&&!document.getElementById('currentSavingsNotional')){
    const advanced=document.createElement('div');
    advanced.className='grid3 advanced-grid';
    advanced.innerHTML=`
      <div class="field"><label for="currentSavingsNotional">Tax calculation rate for savings (%)</label><input id="currentSavingsNotional" type="number" min="0" max="30" step="0.01" value="${(POLICY.box3.savingsDeemedRate*100).toFixed(2)}"><p class="inline">2026 provisional bank-deposit percentage.</p></div>
      <div class="field"><label for="currentDebtNotional">Tax calculation rate for debts (%)</label><input id="currentDebtNotional" type="number" min="0" max="30" step="0.01" value="${(POLICY.box3.debtDeemedRate*100).toFixed(2)}"><p class="inline">2026 provisional debt percentage.</p></div>
      <div class="field"><label for="currentDebtThreshold">Debt threshold per person before a deduction applies (€)</label><input id="currentDebtThreshold" type="number" min="0" step="100" value="${POLICY.box3.debtThresholdPerPerson}"><p class="inline">€${POLICY.box3.debtThresholdPerPerson.toLocaleString('en-GB')} per person in 2026; €${(POLICY.box3.debtThresholdPerPerson*2).toLocaleString('en-GB')} for two fiscal partners.</p></div>
      <div class="field"><label for="firstJan1Savings">Savings on 1 January of the starting year (€)</label><input id="firstJan1Savings" type="number" min="0" step="100" placeholder="Required for a mid-year Box 3 plan"><p class="inline">Historical 1 January value. Enter 0 explicitly if none.</p></div>
      <div class="field"><label for="firstJan1Debt">Box 3 debt on 1 January of the starting year (€)</label><input id="firstJan1Debt" type="number" min="0" step="100" placeholder="Required for a mid-year Box 3 plan"><p class="inline">Historical 1 January value. Enter 0 explicitly if none.</p></div>`;
    currentGrid.insertAdjacentElement('afterend',advanced);
  }

  const investmentLabel=document.querySelector('label[for="currentNotional"]');
  if(investmentLabel)investmentLabel.textContent='Deemed return on investments / other assets %';
  const foldBody=currentGrid?.closest('.fold-body');
  if(foldBody){
    const currentTitle=foldBody.querySelector('.subsection-title');
    const currentCopy=foldBody.querySelector('.subsection-copy');
    if(currentTitle)currentTitle.textContent='2026 current rules, dynamic mixed-asset estimate';
    if(currentCopy)currentCopy.textContent='Statutory deemed percentages below are tax parameters. They are separate from your expected savings yield and contractual debt interest above. Each complete calendar year compares the deemed method with the modeled actual-return rebuttal.';
  }

  const trigger=()=>{const el=document.getElementById('currentNotional')||document.getElementById('box3Mode');if(el)el.dispatchEvent(new Event('input',{bubbles:true}));};
  context.addEventListener('input',trigger);
  context.addEventListener('change',trigger);
  ['currentSavingsNotional','currentDebtNotional','currentDebtThreshold','firstJan1Savings','firstJan1Debt'].forEach(id=>{
    const el=document.getElementById(id);
    el?.addEventListener('input',trigger);
    el?.addEventListener('change',trigger);
  });
}

function bootBrowser(){
  if(typeof window==='undefined')return;
  if(!window.FinanceCore)throw new Error('FinanceCore must load before box3-household.js');
  configureR4Defaults();
  injectBrowserUI();
  decorateCore(window.FinanceCore,browserContext);
}

return{ACTUAL_RATE_ASSUMPTIONS,DEFAULTS,normalizeContext,decorateCore,browserContext,configureTaxSource,configureR4Defaults,injectBrowserUI,investmentAssumptions,syncInvestmentControls,renderBalanceSummary,renderLiquidity,bootBrowser};
});
if(typeof window!=='undefined')window.Box3Household.bootBrowser();
