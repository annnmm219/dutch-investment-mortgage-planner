(function(root){
'use strict';
const Policy2026=root?.Policy2026;
const FinanceCore=root?.FinanceCore;
const Box1=root?.Box1OwnHome2026;
const ScenarioCore=root?.ScenarioCore;
if(!Policy2026)throw new Error('Policy2026 must load before box1-2026-ui.js');
if(!FinanceCore)throw new Error('FinanceCore must load before box1-2026-ui.js');
if(!Box1)throw new Error('Box1OwnHome2026 must load before box1-2026-ui.js');
if(!ScenarioCore)throw new Error('ScenarioCore must load before box1-2026-ui.js');

const POLICY=Policy2026.VALUES;
Box1.decorateScenarioCore(ScenarioCore);

const finite=value=>Number.isFinite(Number(value));
const number=value=>finite(value)?Number(value):0;
const clamp=(value,min,max)=>Math.min(max,Math.max(min,number(value)));
const $=id=>document.getElementById(id);

function readNumber(id,fallback=0){
  const raw=String($(id)?.value??'').trim().replace(/\s+/g,'').replace(/,/g,'.');
  const value=Number(raw);
  return Number.isFinite(value)?value:fallback;
}

function investmentMonths(){
  const count=Math.max(1,Math.round(readNumber('phaseCount',1)));
  let months=0;
  for(let index=0;index<count;index++){
    const input=document.querySelector(`#phaseList [data-i="${index}"][data-field="years"]`);
    const years=Number(String(input?.value??'').replace(',','.'));
    months+=Math.max(0,Math.round((Number.isFinite(years)?years:0)*12));
  }
  return months;
}

function mortgageSetup(){
  if($('mortgageMode')?.value==='purchase'){
    return{
      balance:root.PurchaseCosts.getSummary().requiredLoan,
      ratePct:Math.max(0,readNumber('purchaseRate',0)),
      years:Math.max(1,readNumber('purchaseYears',30))
    };
  }
  return{
    balance:Math.max(0,readNumber('mortBalance',0)),
    ratePct:Math.max(0,readNumber('mortRate',0)),
    years:Math.max(1,readNumber('mortYears',25))
  };
}

function reportingMonths(startYear,startMonth,termMonths){
  const mode=$('mortgageReportHorizon')?.value||'investment';
  if(mode==='mortgage')return termMonths;
  if(mode==='year'){
    const year=Math.max(startYear,Math.round(readNumber('mortgageReportYear',startYear)));
    return Math.min(termMonths,Math.max(1,(year-startYear)*12+(13-startMonth)));
  }
  return Math.min(termMonths,Math.max(1,investmentMonths()));
}

function mortgageExtraSeries(months,startMonth){
  const count=Math.max(1,Math.round(readNumber('phaseCount',1)));
  const bonusMonth=clamp(Math.round(readNumber('bonusMonth',12)),1,12);
  const phases=[];
  for(let index=0;index<count;index++){
    const field=name=>document.querySelector(`#phaseList [data-i="${index}"][data-field="${name}"]`);
    const years=Number(String(field('years')?.value??'').replace(',','.'));
    const extra=Number(String(field('mortgageExtra')?.value??'').replace(',','.'));
    const annual=Number(String(field('annualBonus')?.value??'').replace(',','.'));
    phases.push({
      months:Math.max(0,Math.round((Number.isFinite(years)?years:0)*12)),
      extra:Math.max(0,Number.isFinite(extra)?extra:0),
      annual:Math.max(0,Number.isFinite(annual)?annual:0),
      destination:field('bonusDest')?.value||'invest'
    });
  }
  const output=Array(months).fill(0);
  let phaseIndex=0,phaseMonth=0,month=startMonth;
  for(let index=0;index<months;index++){
    while(phaseIndex<phases.length&&phaseMonth>=phases[phaseIndex].months){phaseIndex++;phaseMonth=0;}
    if(phaseIndex<phases.length){
      const phase=phases[phaseIndex];
      let amount=phase.extra;
      if(month===bonusMonth){
        if(phase.destination==='mortgage')amount+=phase.annual;
        else if(phase.destination==='split')amount+=phase.annual/2;
      }
      output[index]=amount;
      phaseMonth++;
    }
    month++;if(month===13)month=1;
  }
  return output;
}

function selectedMortgageType(){
  return document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType==='linear'?'linear':'annuity';
}

function mortgageAuditResult(forPartners=false){
  const setup=mortgageSetup();
  const startYear=Math.round(readNumber('startYear',POLICY.taxYear));
  const startMonth=clamp(Math.round(readNumber('startMonth',1)),1,12);
  const termMonths=Math.max(1,Math.round(setup.years*12));
  const months=forPartners?13-startMonth:reportingMonths(startYear,startMonth,termMonths);
  const defaultHraYears=Math.min(setup.years,POLICY.ownHome.maximumQualifyingMortgageMonths/12);
  const tax={
    additionalDeductibleOwnHomeCosts:root.PurchaseCosts.getDeductibleCosts(startYear,startMonth,months,undefined,forPartners),
    enabled:$('grossIncome')?.dataset.rulingUnavailable==='1'?false:$('mortTaxEnabled')?.checked!==false,
    calculationMode:'box1-2026',
    box1IncomeBeforeOwnHome:$('grossIncome')?.dataset.rulingUnavailable==='1'?0:Math.max(0,readNumber('grossIncome',0)),
    box1Profile:Box1.PROFILE,
    wozValue:Math.max(0,readNumber('wozValue',0)),
    hraRemainingMonths:Math.max(0,Math.round(readNumber('hraRemainingYears',defaultHraYears)*12+clamp(readNumber('hraRemainingMonths',0),0,11))),
    qualifyingInterestFraction:clamp(readNumber('qualifyingBox1DebtPct',100)/100,0,1)
  };
  if($('hillenOverrideEnabled')?.checked){
    tax.hillenRelief=clamp(readNumber('hillenOverridePct',POLICY.hillen.relief2026*100)/100,0,1);
  }
  return FinanceCore.mortgageSchedule({
    ...window.InputIntegrity.mortgageRateChange(),
    balance:setup.balance,
    annualRatePct:setup.ratePct,
    termYears:setup.years,
    type:selectedMortgageType(),
    months,
    extraMonthly:mortgageExtraSeries(months,startMonth),
    startYear,
    startMonth,
    tax
  });
}

function addCreditPanel(card){
  if(!card||$('creditProfile2026'))return;
  const panel=document.createElement('section');
  panel.id='creditEstimate2026';
  panel.innerHTML=`
    <div class="field">
      <label for="creditProfile2026">2026 general tax credit (algemene heffingskorting)</label>
      <select id="creditProfile2026" aria-describedby="creditConditions2026">
        <option value="off">Skip this estimate</option>
        <option value="single-owner">I meet the conditions and own this home</option>
        <option value="single-renter">I meet the conditions and have no own home</option>
      </select>
      <p class="inline" id="creditConditions2026">For one employee below AOW age, resident and insured in the Netherlands all year, with no fiscal partner, other Box 1 income, personal deductions or special tax credits.</p>
    </div>
    <div id="creditInputs2026" class="hidden">
      <div class="field">
        <label for="creditBox2Income2026">Taxable Box 2 income in 2026 (whole euros)</label>
        <input id="creditBox2Income2026" type="text" inputmode="numeric" maxlength="20" placeholder="Enter 0 if none">
      </div>
      <p id="creditResult2026" class="callout" role="status"></p>
      <p class="inline">This separate estimate uses employment income from Mortgage and taxable Box 3 income from Investment. Check that the balances at 1 January and the full year’s returns are yours. It leaves the base forecasts, comparisons and exports unchanged. The credit is based on your combined income from Box 1, 2 and 3. Other credits, such as the employment credit (arbeidskorting), are excluded. <a href="${Policy2026.SOURCES.generalCreditPreAow.sourceUrl}" target="_blank" rel="noopener noreferrer">Belastingdienst 2026 table</a></p>
    </div>`;
  card.appendChild(panel);
}

function renderCreditPanel(){
  const profile=$('creditProfile2026')?.value;
  const result=$('creditResult2026');
  if(!result)return;
  const noRelief=!$('mortTaxEnabled').checked;
  const hasLoan=$('mortgageMode').value==='purchase'?root.PurchaseCosts.getSummary().requiredLoan>0:readNumber('mortBalance')>0;
  const excluded=hasLoan&&noRelief;
  $('creditEstimate2026').classList.toggle('hidden',excluded);
  const active=!excluded&&(profile==='single-owner'||profile==='single-renter');
  $('creditInputs2026').classList.toggle('hidden',!active);
  result.replaceChildren();
  if(!active)return;
  const unavailable=reason=>{result.classList.add('warn');result.textContent='2026 credit estimate unavailable. '+reason;};
  const plan=root.__DIMP_CANONICAL_RESULT;
  if(!plan?.available)return unavailable('Complete the Investment and Mortgage inputs first.');
  if(plan.assumptions.startYear!==2026||plan.assumptions.startMonth!==1||plan.assumptions.box3Mode!=='current'){
    return unavailable('Start the plan in January 2026 and select current Box 3 rules.');
  }
  const purchase=$('mortgageMode').value==='purchase';
  const gate=root.PurchaseCosts.getBox1Gate();
  if(gate.blocked)return unavailable(gate.reason);
  if(gate.nonMain||$('taxPartners').value!=='1'||(purchase&&$('purchaseBuyingWith').value!=='alone')){
    return unavailable('Joint purchases, partner allocations and second homes need separate personal tax details.');
  }
  if($('grossIncome').dataset.rulingUnavailable==='1'||$('deductionMode').value!=='auto'||$('hillenOverrideEnabled')?.checked){
    return unavailable('Use the automatic 2026 profile without overrides and enter your employment income.');
  }
  if(profile==='single-owner'){
    if(!$('mortTaxEnabled').checked||!(readNumber('wozValue')>0))return unavailable('Enable the own-home tax effect and enter your WOZ value.');
    const date=purchase&&$('purchaseNotaryTransferDate')?.value;
    if(date&&date!=='2026-01-01')return unavailable('Only full-year home ownership is supported.');
  }else if(purchase||readNumber('mortBalance')!==0||$('mortTaxEnabled').checked){
    return unavailable('For no own home, set the existing mortgage balance to zero and switch off the own-home tax effect.');
  }
  const law=POLICY.box3;
  const assumptions={currentTaxRate:law.taxRate*100,currentAllowance:law.allowancePerPerson,currentNotional:law.investmentDeemedRate*100,
    currentSavingsNotional:law.savingsDeemedRate*100,currentDebtNotional:law.debtDeemedRate*100,currentDebtThreshold:law.debtThresholdPerPerson};
  if(Object.entries(assumptions).some(([id,value])=>Math.abs(readNumber(id)-value)>1e-8)){
    return unavailable('Restore the standard 2026 Box 3 rates, allowance and debt threshold.');
  }
  const field=$('creditBox2Income2026'),raw=field.value.trim();
  const box2Income=/^(?:\d+|[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*)$/.test(raw)?Number(raw.replace(/[., ]/g,'')):NaN;
  const valid=Number.isSafeInteger(box2Income);
  field.setAttribute('aria-invalid',String(!valid));
  if(!valid)return unavailable('Enter Box 2 income in whole euros, including 0 if none. Losses need a separate calculation.');
  const yearBucket=plan.yearBuckets.find(bucket=>bucket.year===2026);
  const employmentIncome=readNumber('grossIncome');
  const figures=Box1.personalTaxEffects2026({profile,taxPartners:1,box2Income,yearBucket,employmentIncome});
  if(!figures.available)return unavailable(figures.reason);
  result.classList.remove('warn');
  const euro=value=>value.toLocaleString('en-GB',{style:'currency',currency:'EUR'});
  const line=(text,bold=false)=>{
    const el=document.createElement(bold?'strong':'span');
    el.textContent=text;
    result.append(el,document.createElement('br'));
  };
  line(`Taxable pay ${euro(employmentIncome)} · Taxable Box 3 income ${euro(yearBucket.box3TaxableIncome)}`);
  if(profile==='single-owner'){
    line(`General credit before and after the home · ${euro(figures.creditBeforeHome)} to ${euro(figures.creditAfterHome)}`);
    line(`Annual own-home tax benefit including the credit change · ${euro(figures.homeBenefitAfterCredit)}`,true);
  }else line(`General tax credit · ${euro(figures.creditAfterHome)}`);
  line(`Box 3 tax ${euro(yearBucket.box3Tax)} plus lost credit ${euro(figures.box3CreditLoss)} · ${euro(figures.box3BurdenAfterCredit)}`);
  if(profile==='single-owner'){
    line(`Net 2026 tax benefit from the home and Box 3 combined · ${euro(figures.combinedBenefit)}`,true);
    line('A negative benefit means more tax. Each separate estimate holds the other box fixed. The combined figure counts the change in credit once.');
  }
}

function ensureInterface(){
  const mode=$('deductionMode');
  const modeLabel=document.querySelector('label[for="deductionMode"]');
  const manualLabel=document.querySelector('label[for="manualDeduction"]');
  const taxToggle=document.querySelector('label[for="mortTaxEnabled"]');
  if(modeLabel)modeLabel.textContent='Box 1 calculation';
  if(manualLabel)manualLabel.textContent='Manual tax-effect rate %';
  if(taxToggle)taxToggle.innerHTML='Include own-home tax effect <button type="button" class="info-button" id="ownHomeTaxInfo" aria-expanded="false" aria-controls="ownHomeTaxPanel" aria-label="More about the own-home tax effect">ⓘ</button><span id="ownHomeTaxPanel" class="info-panel" role="region" aria-labelledby="ownHomeTaxInfo">Mortgage-interest deduction minus the eigenwoningforfait, including the Wet Hillen deduction, for 2026 Box 1.</span>';
  if(mode){
    const automatic=mode.querySelector('option[value="auto"]');
    const manual=mode.querySelector('option[value="manual"]');
    if(automatic)automatic.textContent='2026 non-AOW employment profile';
    if(manual)manual.textContent='Manual percentage override';
  }

  const visibleIncomeLabel=document.querySelector('label[for="grossAnnualIncome"]');
  if(visibleIncomeLabel)visibleIncomeLabel.textContent='Gross annual employment income';
  const grossHelp=$('grossIncomeHelp');
  if(grossHelp)grossHelp.textContent=Policy2026.THIRTY_PERCENT_RULING_NOTICE;

  const woz=$('wozImpact');
  if(woz&&!$('box1ScopeNotice')){
    const notice=document.createElement('div');
    notice.id='box1ScopeNotice';
    notice.className='callout';
    notice.innerHTML='Tax estimate: employees below AOW age, simple cases only. <button type="button" class="info-button" id="box1ScopeInfo" aria-expanded="false" aria-controls="box1ScopePanel" aria-label="More about the Box 1 tax scope">ⓘ</button><span id="box1ScopePanel" class="info-panel" role="region" aria-labelledby="box1ScopeInfo">Bounded automatic Box 1 scope: Use the automatic profile only for a taxpayer below AOW age with ordinary employment income. It compares 2026 Box 1 tax before and after eigenwoningforfait, qualifying own-home costs, Hillen and the high-income rate adjustment. Tax credits, Box 1 losses, other rate-adjusted deductions, complex fiscal-partner allocation and mixed transitional debt are excluded. Projection years after 2026 keep the 2026 brackets and EWF rules as a scenario assumption; the existing Hillen schedule still changes by calendar year.</span>';
    woz.insertAdjacentElement('afterend',notice);
  }

  const card=$('mTaxBenefit')?.closest('.card');
  addCreditPanel(card);
  if(card&&!$('box1AnnualBridge')){
    const details=document.createElement('details');
    details.id='box1AnnualBridge';
    details.className='inner-fold';
    details.innerHTML='<summary>How your mortgage tax relief is calculated each year</summary><div class="inner-fold-body"><p class="subsection-copy">Automatic mode keeps qualifying own-home costs, eigenwoningforfait, Hillen and the high-income adjustment separate. Positive amounts in the last column reduce modeled tax; negative amounts increase it.</p><div id="box1BridgeStatus" class="callout"></div><div class="table-wrap"><table><thead><tr><th>Year</th><th>Income before home</th><th>Qualifying costs</th><th>Taxable amount for owning your home (EWF)</th><th>Tax reduction for little or no mortgage debt (Hillen)</th><th>Tax before home</th><th>Table tax after</th><th>High-income adjustment</th><th>Benefit (+) / cost (−)</th></tr></thead><tbody id="box1BridgeBody"></tbody></table></div></div>';
    card.appendChild(details);
  }
}

function rewriteResultLabels(){
  const setLabel=(valueId,text)=>{
    const label=$(valueId)?.closest('.summary-item,.stat')?.querySelector('.k,.stat-label');
    if(label)label.textContent=text;
  };
  setLabel('mTaxBenefit','Estimated Box 1 effect');
  setLabel('mNetInterest','Interest after Box 1 effect');
  document.querySelectorAll('.compare-card .metric span').forEach(element=>{
    if(element.textContent.trim()==='Estimated tax benefit')element.textContent='Estimated Box 1 effect';
  });
  document.querySelectorAll('#scenarioBreakdownBodyNew td:first-child').forEach(element=>{
    if(element.textContent.trim()==='Mortgage tax benefit')element.textContent='Mortgage Box 1 effect';
  });
  $('scheduleBody')?.closest('table')?.querySelectorAll('thead th').forEach(element=>{
    if(/allocated tax benefit/i.test(element.textContent||''))element.textContent='Allocated Box 1 effect';
  });

  if($('deductionMode')?.value==='auto'){
    if($('deductionDisplay'))$('deductionDisplay').textContent='2026 progressive';
    if($('deductionWhy'))$('deductionWhy').textContent=`Before-and-after Box 1 tax; qualifying own-home deductions in the top bracket are adjusted to a maximum ${(POLICY.box1.ownHomeDeductionMaxRate*100).toLocaleString('en-GB',{maximumFractionDigits:3})}% rate effect.`;
  }
}

function renderPartnerAllocation(){
  const result=$('purchasePartnerResult'),body=$('purchasePartnerRows'),schedule=$('purchasePartnerSchedule');
  if(!result)return;
  body.replaceChildren();
  result.replaceChildren();
  schedule.classList.add('hidden');
  result.classList.remove('warn');
  const p=root.PurchaseCosts.getSummary();
  if($('mortgageMode').value!=='purchase'||!p.fiscalPartners)return;
  const unavailable=message=>{
    result.classList.add('warn');
    result.textContent='2026 allocation unavailable. '+message;
  };
  const pay=$('purchasePartnerIncome').value.trim().replace(/[\u00a0\u202f]/g,' ');
  const share=$('purchaseAllocationPct').value.trim().replace(',','.');
  if(!pay&&!share){
    result.textContent='Enter the second income and a percentage to see the individual and combined tax effects.';
    return;
  }
  if(!p.valid||root.__DIMP_CANONICAL_RESULT?.status==='invalid-input')return unavailable('Complete the mortgage and purchase inputs.');
  if(!p.deductionsEligible||readNumber('startYear')!==2026)return unavailable('Both the plan and the purchase must start in 2026.');
  const month=readNumber('startMonth'),date=$('purchaseNotaryTransferDate').value;
  if(date&&date!==`2026-${String(month).padStart(2,'0')}-01`)return unavailable('This estimate assumes the transfer takes place on the first day of the plan.');
  if(!$('mortTaxEnabled').checked||$('deductionMode').value!=='auto'||$('hillenOverrideEnabled')?.checked||$('grossIncome').dataset.rulingUnavailable==='1'){
    return unavailable('Enable automatic own-home tax with the standard Hillen settings and confirmed taxable income.');
  }
  if(!p.requiredLoan||readNumber('purchaseYears')>30||readNumber('wozValue')<=0){
    return unavailable('Enter a positive WOZ and an annuity or linear loan of up to 30 years.');
  }
  if(['purchaseBuyerAAge','purchaseBuyerBAge'].some(id=>readNumber(id)>=67))return unavailable('Both buyers must be below AOW age throughout 2026.');
  if(!/^\d+$/.test(pay)&&!/^\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(pay))return unavailable('Enter your partner’s income in whole euros.');
  const incomes=[readNumber('grossIncome'),Number(pay.replace(/[., ]/g,''))];
  if(!Number.isSafeInteger(incomes[1])||incomes.some(income=>income<=POLICY.box1.generalCreditPreAow.phaseOutStart)){
    return unavailable('Both incomes before home items must exceed €29,736 for this estimate.');
  }
  if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(share)||Number(share)>100)return unavailable('Enter a share from 0 to 100%, with up to two decimals.');
  const shares=[Number(share)/100,1-Number(share)/100];
  // Calculate EWF on the whole property's WOZ first. Applying separate WOZ bands
  // to each share would change the joint EWF for properties crossing a band.
  const mortgage=mortgageAuditResult(true);
  const bucket=mortgage.annualTaxBuckets?.[2026],home=bucket?.box1Trace;
  if(!home||bucket.ownershipMonths!==13-month)return unavailable('A complete 2026 repayment schedule is required.');
  const people=shares.map((fraction,i)=>Box1.ownHomeBox1Tax2026({
    box1IncomeBeforeOwnHome:incomes[i],
    ewfIncome:home.ewfIncome*fraction,
    deductibleOwnHomeCosts:home.deductibleOwnHomeCosts*fraction
  }));
  if(people.some(person=>!person.available))return unavailable('The split leaves at least one income too low to estimate the benefit reliably before tax credits.');
  const amount=new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR'}).format;
  const pct=f=>f.toLocaleString('en-GB',{style:'percent',maximumFractionDigits:2});
  const line=(text,strong=false)=>{
    const node=document.createElement(strong?'strong':'p');
    node.textContent=text;
    result.appendChild(node);
  };
  const combined=people[0].taxBenefit+people[1].taxBenefit;
  line(`Combined 2026 Box 1 ${combined<0?'cost':'relief'} ${amount(Math.abs(combined))}`,true);
  line(`Shared home for ${bucket.ownershipMonths} months. Qualifying interest ${amount(bucket.deductibleInterest)}, other qualifying costs ${amount(home.deductibleOwnHomeCosts-bucket.deductibleInterest)}, EWF ${amount(home.ewfIncome)}.`);
  people.forEach((person,i)=>{
    line(`${i?'Partner':'You'} (${pct(shares[i])}) · ${person.taxBenefit<0?'cost':'relief'} ${amount(Math.abs(person.taxBenefit))}. Hillen deduction ${amount(person.hillenDeduction)} and high-income adjustment ${amount(person.highIncomeAdjustment)}.`);
  });
  for(const row of mortgage.rows){
    const tr=body.insertRow();
    tr.insertCell().textContent=`2026-${String(row.month).padStart(2,'0')}`;
    for(const key of ['gross','principal','interest','extra','balance'])tr.insertCell().textContent=amount(row[key]);
  }
  schedule.classList.remove('hidden');
}

function renderBridge(){
  ensureInterface();
  renderCreditPanel();
  renderPartnerAllocation();
  rewriteResultLabels();
  const status=$('box1BridgeStatus');
  const body=$('box1BridgeBody');
  if(!status||!body)return;
  body.innerHTML='';

  const gate=root.PurchaseCosts.getBox1Gate();
  const invalid=root.__DIMP_CANONICAL_RESULT?.status==='invalid-input';
  if(gate.blocked||gate.nonMain||invalid){
    const message=invalid?'Unavailable. Complete the required inputs to calculate Box 1.':gate.reason||'The home is outside Box 1. No mortgage-interest relief or eigenwoningforfait applies here.';
    status.textContent=message;
    $('deductionDisplay').textContent=!invalid&&gate.nonMain?'€0':'Unavailable';
    $('deductionWhy').textContent=message;
    $('wozImpact').textContent=gate.nonMain?'No Box 1 eigenwoningforfait is included for this home.':'Box 1 property estimate unavailable.';
    return;
  }

  if($('deductionMode')?.value==='manual'){
    status.innerHTML='<strong>Manual override selected.</strong><br><span>The legacy one-rate estimate is preserved as an explicit manual assumption, so no progressive before-and-after Box 1 bridge is shown.</span>';
    return;
  }
  if($('mortTaxEnabled')?.checked===false){
    status.innerHTML='<strong>Box 1 own-home effect is switched off.</strong><br><span>Mortgage payments remain gross and no modeled tax effect is allocated.</span>';
    return;
  }
  if($('mortgageMode').value==='existing'&&!(readNumber('mortBalance')>0)){
    const message='Enter the mortgage balance and remaining term to estimate mortgage tax relief.';
    status.textContent=message;
    $('deductionWhy').textContent=message;
    return;
  }
  if($('grossIncome')?.dataset.rulingUnavailable==='1'){
    status.innerHTML='<strong>unavailable</strong>';
    return;
  }

  try{
    const result=mortgageAuditResult();
    const buckets=Object.values(result?.annualTaxBuckets||{}).sort((a,b)=>a.year-b.year);
    const withheld=buckets.find(bucket=>bucket.withheld);
    if(withheld){
      status.textContent=withheld.message;
      $('deductionDisplay').textContent='Unavailable';
      $('deductionWhy').textContent=withheld.message;
      return;
    }
    if(!buckets.length){
      status.innerHTML='<strong>No modeled owner-occupied months.</strong><br><span>The selected reporting period has no annual own-home tax bridge.</span>';
      return;
    }
    const total=buckets.reduce((sum,bucket)=>sum+number(bucket.taxBenefit),0);
    const fmt=value=>window.OutputIntegrity.formatMoney(number(value));
    const fmtSigned=value=>(number(value)<0?'−':'+')+fmt(Math.abs(number(value)));
    status.innerHTML=`<strong>Automatic 2026 Box 1 profile applied.</strong><br><span>${buckets.length} annual calculation${buckets.length===1?'':'s'} reconcile to ${fmtSigned(total)}. Tax credits and unsupported personal circumstances remain outside this estimate.</span>`;
    buckets.forEach(bucket=>{
      const trace=bucket.box1Trace||{};
      const row=document.createElement('tr');
      row.innerHTML=`<td>${bucket.year}</td><td>${fmt(trace.incomeBeforeOwnHome)}</td><td>${fmt(trace.deductibleOwnHomeCosts)}</td><td>${fmt(trace.ewfIncome)}</td><td>${fmt(trace.hillenDeduction)}</td><td>${fmt(trace.taxBeforeOwnHome)}</td><td>${fmt(trace.tableTaxAfterOwnHome)}</td><td>${fmt(trace.highIncomeAdjustment)}</td><td>${fmtSigned(trace.taxBenefit)}</td>`;
      body.appendChild(row);
    });
  }catch(error){
    status.innerHTML=`<strong>Automatic Box 1 estimate unavailable.</strong><br><span>${String(error?.message||error)} Use the manual override only with a rate you can justify for your own tax position.</span>`;
  }
}

let scheduled=false;
function schedule(){
  if(scheduled)return;
  scheduled=true;
  const run=()=>{scheduled=false;renderBridge();};
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else setTimeout(run,0);
}

document.addEventListener('input',schedule);
document.addEventListener('change',schedule);
document.addEventListener('click',schedule);
ensureInterface();
rewriteResultLabels();
$('scenarioReturnNew')?.dispatchEvent(new Event('input',{bubbles:true}));
schedule();
window.addEventListener('load',()=>{
  Box1.decorateScenarioCore(root.ScenarioCore);
  schedule();
},{once:true});

})(typeof globalThis!=='undefined'?globalThis:this);
