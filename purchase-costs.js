(()=>{
'use strict';

function boot(){
const PR=window.PurchaseRules;
if(!PR)throw new Error('PurchaseRules failed to load before purchase-cost initialization');
const totalInput=document.getElementById('purchaseCosts');
if(!totalInput||document.getElementById('purchaseCostDetails'))return;
const field=totalInput.closest('.field');
const grid=field?.closest('.grid3');
if(!field||!grid)return;

const editableItems=[
  ['purchaseNotaryTransfer','Notary · transfer deed',900,''],
  ['purchaseNotaryMortgage','Notary · mortgage deed',900,''],
  ['purchaseValuation','Valuation for the mortgage',800,''],
  ['purchaseMortgageAdvice','Mortgage advice and arrangement',2500,''],
  ['purchaseInspection','Technical inspection',500,''],
  ['purchaseBankGuarantee','Bank guarantee',350,''],
  ['purchaseAgentFee','Purchase agent / makelaar',0,'Optional.'],
  ['purchaseOtherCosts','Other costs / buffer',2050,'']
];
const fmt=v=>window.OutputIntegrity.formatMoney(v||0);
const pct=v=>(Number(v)||0).toLocaleString('en-GB',{maximumFractionDigits:2})+'%';
let appraisalMode='auto';
let summary=null;

totalInput.type='hidden';
field.querySelector('label')?.removeAttribute('for');
field.querySelector('.inline')?.remove();

const display=document.createElement('div');
display.className='callout';
display.innerHTML='<strong id="purchaseCostsDisplay">€15,000</strong><br><span id="purchaseCostsHelp">Based on your purchase details and the costs entered below.</span>';
field.appendChild(display);

const details=document.createElement('details');
details.className='inner-fold';
details.id='purchaseCostDetails';
details.innerHTML=`
  <summary>Edit estimated purchase costs and 2026 rules</summary>
  <div class="inner-fold-body">
    <p class="subsection-copy">Separate mortgage fees from other buying costs. Use Scenarios for an NHG eligibility check. This tab only includes the NHG fee you enter.</p>
    <p class="subsection-copy">For 2027, only one confirmed change is included on this tab, the €615,000 starter exemption limit for notary transfers from 1 Jan 2027. For a residential share that is not a main home, supply a notary-confirmed tax amount after 2026. Other figures keep their 2026 values. The Hillen deduction follows its planned yearly reduction.</p>
    <div class="grid3 advanced-grid" id="purchaseRuleGrid">
      <div class="field"><label for="purchaseTransferTaxMode">Which transfer tax applies to you?</label><select id="purchaseTransferTaxMode"><option value="main" selected>Main residence · 2%</option><option value="starter">Starter exemption · 0% if eligible</option><option value="other-home">Residential property, not main residence · 8%</option><option value="other-real-estate">Other real estate · 10.4%</option><option value="manual">Manual amount</option></select><p class="inline">Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €555,000.</p></div>
      <div class="field hidden" id="purchaseStarterAgeField"><label for="singleStarterUsed">Have you used the first-time buyer transfer tax exemption before?</label><select id="singleStarterUsed"><option value="">Choose an answer</option><option value="no">No</option><option value="yes">Yes</option><option value="unknown">I’m not sure</option></select><label for="purchaseStarterAge">How old will you be when you become the owner?</label><input id="purchaseStarterAge" type="number" min="0" max="120" step="1" value="" data-optional="true"><p class="inline" id="purchaseStarterAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p></div>
      <div class="field"><label for="purchaseAppraisedValue">Property valuation (€)</label><input id="purchaseAppraisedValue" type="number" min="0" step="1000" value="350000" data-optional="true" aria-describedby="purchaseAppraisedValueHint"><p class="inline" id="purchaseAppraisedValueHint">Use the estimated market value from the valuation report. It may differ from the purchase price.</p><p class="inline">Defaults to the purchase price until edited. Clear the field if the appraisal is unknown.</p></div>
      <div class="field"><label for="purchaseNhgMode">National Mortgage Guarantee (NHG)</label><select id="purchaseNhgMode"><option value="none" selected>No NHG</option><option value="standard">Standard NHG · 2026 limit €470,000</option><option value="energy">NHG with qualifying energy measures · up to €498,200</option><option value="unknown">I’m not sure</option></select><p class="inline" id="purchaseNhgFeeHint"></p></div>
      <div class="field"><label for="purchaseGroundLease">Annual land lease payment (erfpacht, €)</label><input id="purchaseGroundLease" type="number" min="0" step="50" value="0"></div>
      <div class="field"><label for="purchaseGroundRentBoughtOff">Has the ground rent been paid in advance?</label><select id="purchaseGroundRentBoughtOff"><option value="no" selected>no</option><option value="yes">yes</option></select></div>
      <div class="field"><label for="purchaseGroundRentPerpetual">Does the lease run forever, regardless of who owns it?</label><select id="purchaseGroundRentPerpetual"><option value="dont-know" selected>don't know</option><option value="yes">yes</option><option value="no">no</option></select></div>
      <div class="field"><label for="purchaseGroundRentNotary">Land lease value calculated by your notary (€)</label><input id="purchaseGroundRentNotary" type="number" min="0" step="100" value="" data-optional="true"></div>
      <div class="field"><label for="purchaseNotaryTransferDate">Expected date of ownership transfer (levering)</label><input id="purchaseNotaryTransferDate" type="date" aria-describedby="purchaseScheduleDateHelp"><p class="inline" id="purchaseScheduleDateHelp"></p></div>
      <div class="field"><label for="purchaseBuyingWith">Buying alone or with someone?</label><select id="purchaseBuyingWith"><option value="alone" selected>Buying alone</option><option value="one">With one other person</option><option value="three">Three or more buyers</option></select><p class="inline">Buying with someone else? Each buyer is checked on their own. The starter exemption only covers the part of the home that a starter buys. The price limit is for the whole home, not for each part.</p></div>
      <div id="purchaseJointBuyers" class="grid3 hidden" aria-label="Details for each buyer">
        <div class="field" id="purchaseJointTaxProfileField">
          <label for="purchaseJointTaxProfile">Are you full-year fiscal partners for the own-home allocation?</label>
          <select id="purchaseJointTaxProfile">
            <option value="unknown" selected>Unsure · show gross payments</option>
            <option value="single-allocation">Yes · allocate all to my income</option>
            <option value="split">Yes · explore a 2026 split only</option>
            <option value="separate">No · separate tax treatment</option>
          </select>
          <p class="inline">Check the qualifying share of the loan in the mortgage-interest settings. Ownership shares only determine the transfer tax here.</p>
        </div>
        <div class="field"><label for="purchaseBuyerAShare">Your share of the home (%)</label><input id="purchaseBuyerAShare" type="number" min="0" max="100" step="1" value=""><p class="inline" id="purchaseBuyerAShareHelp">Your co-buyer's share is the rest: —%.</p><p class="inline" id="purchaseBuyerAShareError"></p></div>
        <div class="field"><label for="purchaseBuyerBShareReadout">Co-buyer's share of the home (%)</label><input id="purchaseBuyerBShareReadout" type="text" readonly value=""></div>
        <div class="field"><label for="purchaseBuyerAAge">How old will you be when you become the owner?</label><input id="purchaseBuyerAAge" type="number" min="0" max="120" step="1" value="" aria-describedby="purchaseBuyerAAgeHelp"><p class="inline" id="purchaseBuyerAAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p><p class="inline" id="purchaseBuyerAAgeError"></p></div>
        <div class="toggle"><input id="purchaseBuyerAMain" type="checkbox" checked><label for="purchaseBuyerAMain">You will live in the home as your main residence</label></div>
        <div class="field"><label for="purchaseBuyerAUsed">Have you used the first-time buyer transfer tax exemption before?</label><select id="purchaseBuyerAUsed" aria-describedby="purchaseBuyerAUsedHelp"><option value="">Choose an answer</option><option value="no">No</option><option value="yes">Yes</option><option value="unknown">I’m not sure</option></select><p class="inline" id="purchaseBuyerAUsedHelp">Each person can use the starter exemption only once. If unsure, check with your notary.</p></div>
        <div class="field"><label for="purchaseBuyerBAge">Co-buyer's age on the notary transfer date</label><input id="purchaseBuyerBAge" type="number" min="0" max="120" step="1" value="" aria-describedby="purchaseBuyerBAgeHelp"><p class="inline" id="purchaseBuyerBAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p><p class="inline" id="purchaseBuyerBAgeError"></p></div>
        <div class="toggle"><input id="purchaseBuyerBMain" type="checkbox" checked><label for="purchaseBuyerBMain">Your co-buyer will live in the home as their main residence</label></div>
        <div class="field"><label for="purchaseBuyerBUsed">Has your co-buyer used the first-time buyer transfer tax exemption before?</label><select id="purchaseBuyerBUsed" aria-describedby="purchaseBuyerBUsedHelp"><option value="">Choose an answer</option><option value="no">No</option><option value="yes">Yes</option><option value="unknown">I’m not sure</option></select><p class="inline" id="purchaseBuyerBUsedHelp">Each person can use the starter exemption only once. If unsure, check with your notary.</p></div>
      </div>
      <div class="toggle"><input id="purchaseStarterMainResidence" type="checkbox" checked><label for="purchaseStarterMainResidence">I will use the property as my main residence</label><p class="inline">Choose "Main residence · 2%" if you will live in the home as your main home, including if you will move in within 3 years. Choose "Residential property, not main residence · 8%" for a second home, holiday home or a home you rent out.</p></div>
    </div>
    <section id="purchasePartnerPanel" class="hidden" aria-labelledby="purchasePartnerHeading">
      <h3 id="purchasePartnerHeading">How do you divide the home-related tax result for 2026?</h3>
      <p class="inline">Compare one split of your joint own-home result. Both buyers must be full-year fiscal partners, Dutch residents below AOW age and employees with one shared main home. The calculation uses your taxable pay from the mortgage settings. Enter your partner’s pay after any expat allowance.</p>
      <div class="grid2">
        <div class="field"><label for="purchasePartnerIncome">Partner’s 2026 taxable Box 1 income before home items, €</label><input id="purchasePartnerIncome" type="text" inputmode="numeric" placeholder="Whole euros" maxlength="20"></div>
        <div class="field"><label for="purchaseAllocationPct">Share of the joint own-home result assigned to you, %</label><input id="purchaseAllocationPct" type="text" inputmode="decimal" placeholder="0 to 100" maxlength="8"></div>
      </div>
      <div id="purchasePartnerResult" class="callout" role="status"></div>
      <details class="inner-fold hidden" id="purchasePartnerSchedule"><summary>2026 mortgage payments and balance</summary><div class="inner-fold-body table-wrap"><table><thead><tr><th>Month</th><th>Gross</th><th>Debt repaid</th><th>Interest</th><th>Extra repayment</th><th>Balance</th></tr></thead><tbody id="purchasePartnerRows"></tbody></table></div></details>
      <p class="inline">This sensitivity leaves the combined plan unchanged. It assumes ordinary employment, no loss carryforward, no transitional debt, no other rate-adjusted deductions and no tax credits. The figures are annual tax differences, independent of refund timing. <a href="https://fiscaaldienstverleners.belastingdienst.nl/uitgelichte-themas/handboek-scheiden/5-eigen-woning/5-1-eigenwoningregeling/5-1-3-belastbare-inkomsten-uit-eigen-woning/" target="_blank" rel="noopener noreferrer">Belastingdienst on fiscal partners and the own-home balance</a>.</p>
    </section>
    <div class="grid3 advanced-grid" id="purchaseCostGrid"></div>
    <div class="toggle"><input id="purchaseDeductFees" type="checkbox" checked><label for="purchaseDeductFees">Include eligible mortgage costs in automatic Box 1 for a 2026 purchase</label></div>
    <p class="inline">The mortgage deed, loan valuation, mortgage advice and any paid NHG fee count once, in proportion to qualifying debt. Put any ineligible amounts in other costs. Periodic ground rent is separate. <a href="https://www.belastingdienst.nl/wps/wcm/connect/nl/koopwoning/content/eigen-woning-aftrekbare-kosten" target="_blank" rel="noopener noreferrer">Check which costs qualify</a>.</p>
    <p class="inline" id="purchaseDeductionSummary"></p>
    <div class="callout"><strong>Total estimated purchase costs: <span id="purchaseCostsBreakdownTotal">—</span></strong><br><span>All non-tax fee amounts are illustrative and editable.</span></div>
    <div class="callout" id="purchaseRuleStatus"></div>
  </div>`;
grid.insertAdjacentElement('afterend',details);

const loanFields=document.getElementById('purchaseRate').closest('.grid2');
loanFields.classList.replace('grid2','grid3');
loanFields.insertAdjacentHTML('afterbegin',`
  <div class="field">
    <label for="purchaseDownPayment">How much of your savings will go towards the house price? (€, optional)</label>
    <input id="purchaseDownPayment" type="number" min="0" step="1000" data-optional="true" placeholder="All savings after costs" aria-describedby="purchaseDownPaymentHelp">
    <p class="inline" id="purchaseDownPaymentHelp">Exclude purchase costs. Leave blank to use all available cash after costs. Enter 0 for no down payment.</p>
  </div>`);
loanFields.insertAdjacentHTML('afterend',`
  <div class="grid2">
    <div class="field"><label for="purchaseOwnerMonthly">Other monthly costs of owning your home (€, optional)</label>
      <input id="purchaseOwnerMonthly" type="number" min="0" step="0.01" data-optional="true" placeholder="VvE, maintenance, taxes and insurance">
      <p class="inline">Exclude the mortgage and any ground rent entered separately. A blank amount excludes other costs.</p>
    </div>
    <div class="field"><label for="purchaseComfortMonthly">How much can you comfortably spend on housing each month? (€, optional)</label>
      <input id="purchaseComfortMonthly" type="number" min="0" step="0.01" data-optional="true" placeholder="Before any tax refund">
    </div>
  </div>
  <p class="callout" id="purchaseMonthlyCheck" role="status" hidden></p>`);
const downInput=document.getElementById('purchaseDownPayment');
document.getElementById('purchaseSavingsAfterCosts').closest('.summary-item').insertAdjacentHTML('afterend',`
  <div class="summary-item"><p class="k">Cash left after closing</p><p class="v" id="purchaseRemainingSavings"></p><p class="s" id="purchaseDownPaymentApplied"></p></div>`);

const costGrid=document.getElementById('purchaseCostGrid');
const autoRows=[
  ['purchaseTransferTax','Transfer tax',7000,'Based on the ownership transfer date and the transfer tax option you selected.'],
  ['purchaseNhgFee','Paid NHG fee, €',0,'Select an NHG option for a main home to enter the actual fee. Leave at zero if none was paid.']
];
autoRows.forEach(([id,label,value,help])=>{
  const wrap=document.createElement('div');
  wrap.className='field';
  wrap.innerHTML=`<label for="${id}">${label}</label><input id="${id}" type="number" min="0" step="50" value="${value}" disabled><p class="inline">${help}</p>`;
  costGrid.appendChild(wrap);
});
editableItems.forEach(([id,label,value,help])=>{
  const wrap=document.createElement('div');
  wrap.className='field';
  wrap.innerHTML=`<label for="${id}">${label}</label><input id="${id}" type="number" min="0" step="50" value="${value}">${help?`<p class="inline">${help}</p>`:''}`;
  costGrid.appendChild(wrap);
});

const housePrice=document.getElementById('housePrice');
const ownSavings=document.getElementById('ownSavings');
const appraisal=document.getElementById('purchaseAppraisedValue');
const transferMode=document.getElementById('purchaseTransferTaxMode');
const nhgMode=document.getElementById('purchaseNhgMode');
const transferInput=document.getElementById('purchaseTransferTax');
const nhgInput=document.getElementById('purchaseNhgFee');
const residence=document.getElementById('purchaseStarterMainResidence');
const mainA=document.getElementById('purchaseBuyerAMain');
const mainB=document.getElementById('purchaseBuyerBMain');
const taxProfile=document.getElementById('purchaseJointTaxProfile');
const deductFees=document.getElementById('purchaseDeductFees');
const mode=document.getElementById('mortgageMode');
const woz=document.getElementById('wozValue');
let existingWoz=woz.value,purchaseWoz=null;
woz.insertAdjacentHTML('afterend','<div id="purchaseWozHelp" class="inline hidden"><span></span> <button type="button" class="hidden">Use price as estimate</button></div>');
const wozHelp=document.getElementById('purchaseWozHelp');
const resetWoz=wozHelp.querySelector('button');
function syncWoz(){
  const purchase=mode.value==='purchase';
  woz.value=purchase?(purchaseWoz??housePrice.value):existingWoz;
  wozHelp.classList.toggle('hidden',!purchase);
  resetWoz.classList.toggle('hidden',purchaseWoz===null);
  wozHelp.querySelector('span').textContent=purchaseWoz===null?'House price is used as a temporary estimate. Enter the official WOZ when known.':'Your purchase WOZ is independent of the house price.';
}
function rememberWoz(event){
  if(mode.value!=='purchase')existingWoz=woz.value;
  else if(event.isTrusted||woz.value!==housePrice.value||purchaseWoz!==null)purchaseWoz=woz.value;
  syncWoz();
}
for(const name of ['input','change']){
  woz.addEventListener(name,rememberWoz,true);
  mode.addEventListener(name,syncWoz,true);
}
resetWoz.addEventListener('click',()=>{
  purchaseWoz=null;
  syncWoz();
  woz.dispatchEvent(new Event('input',{bubbles:true}));
});

// Scenarios has its own cost schedule. Only standalone mortgage runs read this one.
function getDeductibleCosts(year,month,months,share=window.LogicIntegrityUI.mortgageTaxContext().qualifyingInterestFraction,forPartners=false){
  if(mode.value!=='purchase'||!summary?.valid||!summary.deductionsEligible||year!==2026||
     (summary.box1Blocked&&!forPartners)||!document.getElementById('mortTaxEnabled').checked||document.getElementById('deductionMode').value==='manual')return {};
  const costs={};
  if(summary.requiredLoan>0&&deductFees.checked){
    costs[year]=(summary.deductibleFinancingCosts+summary.nhgFee)*Math.max(0,Math.min(1,share));
  }
  for(let i=0;i<months;i++){
    const y=year+Math.floor((month-1+i)/12);
    costs[y]=(costs[y]||0)+summary.groundLeaseAnnual/12;
  }
  return costs;
}

// Keep the financing inputs usable when a personal tax estimate cannot be made.
function getBox1Gate(){
  const purchase=document.getElementById('mortgageMode')?.value==='purchase';
  const requested=document.getElementById('mortTaxEnabled')?.checked===true;
  const nonMain=purchase&&summary?.nonMain===true;
  const term=Number(document.getElementById(purchase?'purchaseYears':'mortYears')?.value);
  const balance=purchase?summary?.requiredLoan:Number(document.getElementById('mortBalance')?.value);
  let reason='';
  if(purchase&&!summary?.valid)reason=summary?.reason||'Complete the purchase details.';
  else if(requested&&!nonMain&&term>30&&balance>0)reason='Box 1 unavailable. A remaining term over 30 years is outside the supported repayment rules. Gross payments are shown. Check your loan history before assuming relief.';
  else if(requested&&purchase&&summary.box1Reason)reason=summary.box1Reason;
  else if(requested&&!nonMain&&(balance>0||purchase||Number(woz.value)>0)){
    const income=document.getElementById('grossAnnualIncome')||document.getElementById('grossIncome');
    const automatic=document.getElementById('deductionMode')?.value!=='manual';
    const positive=field=>Number.isFinite(Number(field?.value))&&Number(field.value)>0;
    if(!positive(woz))reason='Enter a positive WOZ value to estimate the own-home tax effect. Gross payments are shown.';
    else if(automatic&&!positive(income))reason='Enter annual employment income for an automatic Box 1 estimate. Gross payments are shown.';
  }
  return{blocked:Boolean(reason),reason,nonMain};
}

function baseCosts(){return editableItems.reduce((sum,[id])=>sum+Math.max(0,Number(document.getElementById(id)?.value)||0),0)}

function sync(){
  syncWoz();
  const price=Math.max(0,Number(housePrice?.value)||0);
  const savings=Math.max(0,Number(ownSavings?.value)||0);
  if(appraisalMode==='auto')appraisal.value=String(price);
  const appraisalValue=Number(appraisal.value);
  const marketValue=Number.isFinite(appraisalValue)&&appraisalValue>0?appraisalValue:null;
  const appraisalSource=marketValue===null?'unknown':appraisalMode;
  const planYear=Number(document.getElementById('startYear')?.value);
  const transferDate=document.getElementById('purchaseNotaryTransferDate')?.value||'';
  const planMonth=String(document.getElementById('startMonth')?.value||1).padStart(2,'0');
  const scheduleConflict=transferDate&&transferDate.slice(0,7)!==planYear+'-'+planMonth
    ?'The combined plan assumes the mortgage starts in the transfer month. To see the schedule and projected totals, match the plan start month and year under Invest savings to the ownership transfer, or correct the transfer date.':'';
  document.getElementById('purchaseScheduleDateHelp').textContent=scheduleConflict||'The purchase mortgage starts in the transfer month. If you leave this date blank, it starts with the plan.';
  const acquisitionYear=transferDate?Number(transferDate.slice(0,4)):(Number.isFinite(planYear)?planYear:undefined);
  const notaryCanon=document.getElementById('purchaseGroundRentNotary')?.value;
  const buying=document.getElementById('purchaseBuyingWith')?.value||'alone';
  const nonMainMode=['other-home','other-real-estate'].includes(transferMode.value);
  residence.disabled=buying!=='alone'||nonMainMode;
  if(nonMainMode)residence.checked=false;
  for(const buyer of [mainA,mainB]){
    buyer.disabled=nonMainMode;
    if(nonMainMode&&buying==='one')buyer.checked=false;
  }
  const occupancy=nonMainMode?'non-main':buying==='three'?'unknown':
    buying==='alone'?(residence.checked?'main':'non-main'):
    mainA.checked!==mainB.checked?'mixed':mainA.checked?'main':'non-main';
  const nonMain=occupancy==='non-main';
  const jointMain=buying==='one'&&occupancy==='main';
  const fiscalPartners=jointMain&&['single-allocation','split'].includes(taxProfile.value);
  document.getElementById('purchasePartnerPanel').classList.toggle('hidden',!fiscalPartners);
  document.getElementById('purchaseJointTaxProfileField').classList.toggle('hidden',!jointMain);
  const box1Reason=occupancy==='mixed'?'Box 1 unavailable. Only one buyer will live here. The qualifying debt and personal tax allocation cannot be inferred from ownership shares.':
    occupancy==='unknown'?'Box 1 unavailable for three or more buyers.':
    fiscalPartners&&taxProfile.value==='split'?'The combined plan shows gross payments. See the separate 2026 fiscal partner estimate in purchase costs.':
    jointMain&&taxProfile.value!=='single-allocation'?'Box 1 unavailable. This estimate requires both buyers to be fiscal partners allocating the full own-home result to the income shown.':'';
  const inputs={
    housePrice:price,
    ownSavings:savings,
    baseCosts:baseCosts(),
    transferTaxMode:transferMode.value,
    manualTransferTax:Math.max(0,Number(transferInput.value)||0),
    appraisedValue:marketValue??0,
    nhgMode:nhgMode.value,
    acquisitionYear,
    yearlyCanon:document.getElementById('purchaseGroundLease')?.value,
    groundRentBoughtOff:document.getElementById('purchaseGroundRentBoughtOff')?.value==='yes',
    groundRentPerpetual:document.getElementById('purchaseGroundRentPerpetual')?.value||'dont-know',
    notaryCapitalisedCanon:notaryCanon,
    notaryTransferDate:transferDate,
    ...(buying==='alone'?{buyerAge:document.getElementById('purchaseStarterAge')?.value??'',mainResidence:residence.checked}:{})
  };
  const result=PR.calculatePurchase2026(inputs);

  document.getElementById('purchaseJointBuyers')?.classList.toggle('hidden',buying!=='one');
  residence.closest('.toggle')?.classList.toggle('hidden',buying!=='alone');
  document.getElementById('purchaseStarterAgeField')?.classList.toggle('hidden',!(transferMode.value==='starter'&&buying==='alone'&&residence.checked));
  const shareRaw=document.getElementById('purchaseBuyerAShare')?.value;
  const shareA=shareRaw===''||shareRaw==null?NaN:Number(shareRaw);
  const readout=document.getElementById('purchaseBuyerBShareReadout');
  const shareHelp=document.getElementById('purchaseBuyerAShareHelp');
  const shareError=document.getElementById('purchaseBuyerAShareError');
  if(Number.isFinite(shareA)){
    if(readout)readout.value=String(Math.round((100-shareA)*1000)/1000);
    if(shareHelp)shareHelp.textContent=`Your co-buyer's share is the rest: ${100-shareA}%.`;
    if(shareError)shareError.textContent=shareA<0||shareA>100?'Enter a share from 0% to 100%.':'';
  }else{
    if(readout)readout.value='';
    if(shareHelp)shareHelp.textContent='Your co-buyer\'s share is the rest: —%.';
    if(shareError)shareError.textContent=buying==='one'?'Enter a share from 0% to 100%.':'';
  }
  const ageA=document.getElementById('purchaseBuyerAAge')?.value??'';
  const ageB=document.getElementById('purchaseBuyerBAge')?.value??'';
  const ageError=id=>document.getElementById(id);
  if(ageError('purchaseBuyerAAgeError'))ageError('purchaseBuyerAAgeError').textContent=buying==='one'&&String(ageA).trim()===''?'Enter an age to check the starter exemption.':'';
  if(ageError('purchaseBuyerBAgeError'))ageError('purchaseBuyerBAgeError').textContent=buying==='one'&&String(ageB).trim()===''?'Enter an age to check the starter exemption.':'';
  const tab=buying==='alone'?null:PR.mortgageTabTransfer({
    ...inputs,buying,
    buyers:[{share:shareA,age:ageA,usedBefore:document.getElementById('purchaseBuyerAUsed').value==='yes',mainHome:mainA.checked},{share:Number.isFinite(shareA)?100-shareA:NaN,age:ageB,usedBefore:document.getElementById('purchaseBuyerBUsed').value==='yes',mainHome:mainB.checked}]
  });
  const transferFieldLabel=document.querySelector('label[for="purchaseTransferTax"]');
  const manual=transferMode.value==='manual'||buying==='three';
  const joint=buying==='one'&&!manual&&transferMode.value!=='other-real-estate';
  const questions=[
    ['singleStarterUsed',buying==='alone'&&PR.needsStarterHistory(inputs,inputs.buyerAge,residence.checked)],
    ['purchaseBuyerAUsed',joint&&shareA>0&&PR.needsStarterHistory(inputs,ageA,mainA.checked)],
    ['purchaseBuyerBUsed',joint&&shareA<100&&PR.needsStarterHistory(inputs,ageB,mainB.checked)]
  ];
  for(const [id,needed] of questions){
    const select=document.getElementById(id);
    select.disabled=!needed;
    select.hidden=!needed;
    select.labels[0].hidden=!needed;
    select.labels[0].classList.toggle('hidden',!needed);
    if(id!=='singleStarterUsed')select.closest('.field').classList.toggle('hidden',!needed);
    const hint=document.getElementById(id+'Help');
    if(hint)hint.hidden=!needed;
  }
  const missingHistory=questions.some(([id,needed])=>needed&&!['yes','no'].includes(document.getElementById(id).value));
  const jointText=joint?tab.line:'';
  if(transferFieldLabel)transferFieldLabel.textContent=manual?'Transfer tax from your notary, €':'Transfer tax';
  if(manual&&transferInput.disabled)transferInput.value='';
  transferInput.disabled=!manual;
  const transferAmount=manual?Number(transferInput.value):joint?tab.amount:result.transferTax.amount;
  const nonMainShare=!manual&&transferMode.value!=='other-real-estate'&&['non-main','mixed'].includes(occupancy);
  const proposal=nonMainShare?PR.residentialNonMainProposalNote({mainHome:false,notaryTransferDate:transferDate,acquisitionYear}):'';
  const invalidAmount=el=>!el.value.trim()||!Number.isFinite(Number(el.value))||Number(el.value)<0;
  const fixedDown=downInput.value.trim()!=='';
  nhgInput.disabled=['none','unknown'].includes(nhgMode.value)||occupancy!=='main';
  if(nhgInput.disabled&&nhgMode.value!=='unknown')nhgInput.value='0';
  const nhgFee=Number(nhgInput.value);
  document.getElementById('purchaseNhgFeeHint').textContent=(nhgFee>0?`Your cost total includes the ${fmt(nhgFee)} fee you entered. `:'')+'Scenarios can estimate the guarantee fee and check eligibility.';
  const reason=!(price>0&&Number.isFinite(price))?'Enter a purchase price above zero.':
    invalidAmount(ownSavings)?'Enter the available savings, including zero if appropriate.':
    fixedDown&&(invalidAmount(downInput)||Number(downInput.value)>price)?'The down payment must be between zero and the purchase price.':
    nhgMode.value==='unknown'?'Check NHG with your lender or select No NHG to estimate the purchase without it.':
    invalidAmount(nhgInput)?'Enter the paid NHG fee or zero.':
    editableItems.some(([id])=>invalidAmount(document.getElementById(id)))?'Complete each purchase cost, using zero where appropriate.':
    !document.getElementById('singleStarterUsed').disabled&&document.getElementById('singleStarterUsed').value==='yes'?'Confirm eligibility with your notary or choose another transfer tax option.':
    missingHistory?(questions.some(([id,needed])=>needed&&!document.getElementById(id).value)
      ?'Confirm whether each eligible buyer has used the starter exemption before.'
      :'Check the starter exemption with your notary or enter the transfer tax manually.'):

    buying==='one'&&(!Number.isFinite(shareA)||shareA<0||shareA>100)?PR.JOINT_SHARE_RANGE:
    buying==='one'&&[ageA,ageB].some(age=>!age.trim()||!Number.isInteger(Number(age))||age<0||age>120)?'Enter each buyer’s age in whole years from 0 to 120.':
    joint&&!tab.automatic?tab.line:
    result.transferTax.withheld?PR.STARTER_AGE_BLANK:
    manual&&invalidAmount(transferInput)?'Transfer tax: enter the amount from your notary.':
    proposal?'Transfer tax and funding totals are unavailable for a non-main share after 2026. Enter a manual tax amount confirmed by your notary.':'';
  const valid=!reason;
  if(!manual)transferInput.value=valid?String(Math.round(transferAmount*100)/100):'';
  const cents=n=>Math.round(n*100)/100;
  const closing=valid?PR.closingCash({availableSavings:savings,price,baseCosts:result.baseCosts,
    transferTax:transferAmount,nhgFee,downPayment:fixedDown?Number(downInput.value):null}):null;
  const {totalCosts,savingsAfterCosts,downPayment,totalBuyerCash:cashNeeded,remainingSavings}=closing||{
    totalCosts:null,savingsAfterCosts:null,downPayment:null,totalBuyerCash:null,remainingSavings:null
  };
  const requiredLoan=valid?cents(price-downPayment):null;
  const ltv=!valid||marketValue===null?null:PR.ltv2026({mortgageAmount:requiredLoan,appraisedValue:marketValue});
  const minimumCashRequired=ltv?cents(totalCosts+Math.max(0,price-marketValue)):null;
  const totalCashRequired=ltv?Math.max(cashNeeded,minimumCashRequired):null;
  const deductionsEligible=valid&&occupancy==='main'&&(!box1Reason||fiscalPartners)&&acquisitionYear===2026&&planYear===2026;
  const groundLeaseAnnual=inputs.groundRentBoughtOff?0:Math.max(0,Number(inputs.yearlyCanon)||0);
  const deductibleFinancingCosts=deductionsEligible&&requiredLoan>0&&deductFees.checked?
    cents(['purchaseNotaryMortgage','purchaseValuation','purchaseMortgageAdvice'].reduce((sum,id)=>sum+Number(document.getElementById(id).value),0)):0;
  summary={valid,reason,scheduleConflict,occupancy,nonMain,box1Reason,box1Blocked:Boolean(box1Reason),transferTax:valid?transferAmount:null,
    price,savings,costs:totalCosts,baseCosts:result.baseCosts,savingsAfterCosts,shortfall:closing?.fundingShortfall??null,nhgPending:!nhgInput.disabled&&nhgFee===0,requiredLoan,
    downPayment,cashNeeded,remainingSavings,nhgFee,deductibleFinancingCosts,deductionsEligible,groundLeaseAnnual,fiscalPartners,
    appraisal:marketValue,ltv:ltv?.percentage??null,ltvResult:ltv,cashGap:ltv?.cashGap??null,appraisalSource,
    minimumCashRequired,totalCashRequired,totalCashShortfall:ltv?Math.max(0,cents(totalCashRequired-savings)):null};
  const upfront=deductibleFinancingCosts+(requiredLoan>0&&deductFees.checked?nhgFee:0);
  document.getElementById('purchaseDeductionSummary').textContent=deductionsEligible?
    `When automatic Box 1 applies, this includes ${fmt(upfront)} in financing costs before applying the qualifying share, plus ${fmt(groundLeaseAnnual)} a year in ground rent for the months owned. Both are separate from bank payments.`:
    'No automatic purchase-cost deduction for this selection. Check the purchase year and the main-home requirements.';
  totalInput.value=valid?String(totalCosts):'';
  document.getElementById('purchaseCostsDisplay').textContent=valid?fmt(totalCosts):'Unavailable';
  document.getElementById('purchaseCostsBreakdownTotal').textContent=valid?fmt(totalCosts):'Unavailable';
  const transferNotice=reason||(result.transferTax.residenceAdjusted?result.transferTax.warning:'');
  document.getElementById('purchaseCostsHelp').textContent=transferNotice||'Based on your purchase details and the costs entered below.';
  display.classList.toggle('warn',Boolean(transferNotice));

  const status=document.getElementById('purchaseRuleStatus');
  const starterYear=result.transferTax.acquisitionYear||PR.starterAcquisitionYear(acquisitionYear);
  const starterLimit=result.transferTax.starterLimit||PR.starterLimitForAcquisitionYear(acquisitionYear);
  const starterHelp=document.querySelector('label[for="purchaseTransferTaxMode"]')?.parentElement?.querySelector('.inline');
  if(starterHelp){
    starterHelp.textContent=starterYear===2026
      ?'Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €555,000.'
      :`Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €${starterLimit.toLocaleString('en-GB')} in ${starterYear}.`;
  }
  const starterLine=tab?.starterLine||result.transferTax.starterLine;
  let transferLabel=transferNotice||starterLine||'';
  if(nonMainShare){
    const rate=occupancy==='mixed'?'Mixed occupancy. The non-occupying share is taxed at 8%.':'Residential property not used as the main residence: 8%.';
    transferLabel=rate+' '+PR.TRANSFER_2027_NOTE;
  }else if(!joint&&!transferLabel){
    if(transferMode.value==='main')transferLabel='Main-residence transfer tax: 2%.';
    if(transferMode.value==='other-real-estate')transferLabel='Other real estate transfer tax: 10.4%.';
  }
  const ltvText=!ltv?'LTV unavailable. Enter an appraised market value for the valuation check.'
    :appraisalSource==='auto'?`Indicative LTV: <strong>${pct(ltv.percentage)}</strong> using the purchase price as an assumed valuation.`
    :`Estimated LTV: <strong>${pct(ltv.percentage)}</strong> of entered market value${ltv.overStandardLimit?' · above the normal 100% LTV limit.':' · within the normal 100% LTV limit.'}`;
  let nhgText='NHG not selected.';
  if(nhgFee>0)nhgText=`Includes the entered NHG fee of ${fmt(nhgFee)}. Eligibility is not checked on this tab.`;
  else if(result.nhg.enabled)nhgText='NHG is not checked on this tab, so no NHG fee is included. For the NHG check, use "Scenario purchase rules and tax assumptions" on the Scenarios tab.';
  status.classList.toggle('warn',!ltv||Boolean(ltv.warning||result.transferTax.warning||proposal||jointText));
  const labelLine=manual?'Manual transfer tax entered.<br>':transferLabel?`${transferLabel}<br>`:'';
  const erfpachtLine=starterLine?'':(result.transferTax.erfpachtNote?`${result.transferTax.erfpachtNote}<br>`:'');
  if(!valid)status.textContent=[reason,proposal].filter(Boolean).join(' ');
  else status.innerHTML=`<strong>2026 purchase-rule check</strong><br>${labelLine}${erfpachtLine}${jointText?`${jointText}<br>`:''}${ltvText}<br>${nhgText}<br><span>This is a planning screen, not an affordability or lender-acceptance decision. NHG also depends on the actual valuation, loan purpose and full NHG conditions.</span>`;
  totalInput.dispatchEvent(new Event('input',{bubbles:true}));
}

costGrid.addEventListener('input',sync);
costGrid.addEventListener('change',sync);
downInput.addEventListener('input',sync);
downInput.addEventListener('change',sync);
deductFees.addEventListener('change',sync);
transferMode.addEventListener('change',()=>{
  if(transferMode.value!=='manual')residence.checked=['main','starter'].includes(transferMode.value);
  if(mainA.disabled&&residence.checked)mainA.checked=mainB.checked=true;
  sync();
});
taxProfile.addEventListener('change',sync);
nhgMode.addEventListener('change',sync);
function editAppraisal(){appraisalMode='manual';sync();}
appraisal.addEventListener('input',editAppraisal);
appraisal.addEventListener('change',editAppraisal);
housePrice?.addEventListener('input',sync);
housePrice?.addEventListener('change',sync);
ownSavings?.addEventListener('input',sync);
ownSavings?.addEventListener('change',sync);
['singleStarterUsed','startYear','purchaseGroundLease','purchaseGroundRentBoughtOff','purchaseGroundRentPerpetual','purchaseGroundRentNotary','purchaseNotaryTransferDate','purchaseBuyingWith','purchaseStarterMainResidence','purchaseStarterAge','purchaseBuyerAShare','purchaseBuyerAAge','purchaseBuyerAMain','purchaseBuyerAUsed','purchaseBuyerBAge','purchaseBuyerBMain','purchaseBuyerBUsed'].forEach(id=>{
  const el=document.getElementById(id);
  el?.addEventListener('input',sync);
  el?.addEventListener('change',sync);
});
window.PurchaseCosts={
  sync,
  getBox1Gate,
  getDeductibleCosts,
  getSummary:()=>summary,
  getWozState:()=>({existing:existingWoz,purchase:purchaseWoz}),
  restoreWoz(state,oldValue){
    if(state){
      existingWoz=state.existing;
      purchaseWoz=state.purchase;
    }else if(oldValue!=null){
      if(mode.value==='existing')existingWoz=oldValue;
      else if(oldValue!==woz.defaultValue)purchaseWoz=oldValue;
    }
    syncWoz();
  },
  getAppraisalMode:()=>appraisalMode,
  restoreAppraisal(mode,value){
    const price=Number(housePrice?.value);
    const wasAutomatic=value==null||(String(value).trim()!==''&&Number(value)>0&&Number(value)===price);
    appraisalMode=mode==='auto'||mode==='manual'?mode:wasAutomatic?'auto':'manual';
    if(appraisalMode==='manual')appraisal.value=value??'';
    sync();
  }
};
sync();
}

if(!window.PurchaseRules)throw new Error('PurchaseRules must load before purchase-costs.js');
boot();
})();
