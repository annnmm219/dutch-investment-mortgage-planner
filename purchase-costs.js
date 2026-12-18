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
  ['purchaseValuation','Valuation report',800,''],
  ['purchaseMortgageAdvice','Mortgage advice / broker',2500,''],
  ['purchaseInspection','Technical inspection',500,''],
  ['purchaseBankGuarantee','Bank guarantee',350,''],
  ['purchaseAgentFee','Purchase agent / makelaar',0,'Optional.'],
  ['purchaseOtherCosts','Other costs / buffer',2050,'']
];
const fmt=v=>'€'+Math.round(v||0).toLocaleString('nl-NL');
const pct=v=>(Number(v)||0).toLocaleString('nl-NL',{maximumFractionDigits:2})+'%';
let appraisalMode='auto';
let summary=null;

totalInput.type='hidden';
field.querySelector('label')?.removeAttribute('for');
field.querySelector('.inline')?.remove();

const display=document.createElement('div');
display.className='callout';
display.innerHTML='<strong id="purchaseCostsDisplay">€15.000</strong><br><span id="purchaseCostsHelp">Calculated from the 2026 rule settings and editable cost breakdown.</span>';
field.appendChild(display);

const details=document.createElement('details');
details.className='inner-fold';
details.id='purchaseCostDetails';
details.innerHTML=`
  <summary>Edit estimated purchase costs and 2026 rules</summary>
  <div class="inner-fold-body">
    <p class="subsection-copy">All savings left after costs go towards the price. Use Scenarios to reserve cash, check NHG or include eligible financing costs and periodic ground rent in the Box 1 estimate.</p>
    <p class="subsection-copy">For 2027, only one confirmed change is included on this tab, the €615,000 starter exemption limit for notary transfers from 1 Jan 2027. For a residential share that is not a main home, supply a notary-confirmed tax amount after 2026. Other figures keep their 2026 values. The Hillen deduction follows its planned yearly reduction.</p>
    <div class="grid3 advanced-grid" id="purchaseRuleGrid">
      <div class="field"><label for="purchaseTransferTaxMode">Transfer-tax treatment</label><select id="purchaseTransferTaxMode"><option value="main" selected>Main residence · 2%</option><option value="starter">Starter exemption · 0% if eligible</option><option value="other-home">Residential property, not main residence · 8%</option><option value="other-real-estate">Other real estate · 10.4%</option><option value="manual">Manual amount</option></select><p class="inline">Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €555,000.</p></div>
      <div class="field hidden" id="purchaseStarterAgeField"><label for="purchaseStarterAge">Your age on the notary transfer date</label><input id="purchaseStarterAge" type="number" min="0" max="120" step="1" value="" data-optional="true"><p class="inline" id="purchaseStarterAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p></div>
      <div class="field"><label for="purchaseAppraisedValue">Estimated market / appraised value</label><input id="purchaseAppraisedValue" type="number" min="0" step="1000" value="350000" data-optional="true"><p class="inline">Defaults to the purchase price until edited. Clear the field if the appraisal is unknown.</p></div>
      <div class="field"><label for="purchaseNhgMode">NHG</label><select id="purchaseNhgMode"><option value="none" selected>No NHG</option><option value="standard">Standard NHG · 2026 limit €470,000</option><option value="energy">NHG with qualifying energy measures · up to €498,200</option></select><p class="inline">Only Scenarios checks NHG and includes any applicable fee.</p></div>
      <div class="field"><label for="purchaseGroundLease">Yearly ground rent (canon), €</label><input id="purchaseGroundLease" type="number" min="0" step="50" value="0"></div>
      <div class="field"><label for="purchaseGroundRentBoughtOff">Ground rent bought off?</label><select id="purchaseGroundRentBoughtOff"><option value="no" selected>no</option><option value="yes">yes</option></select></div>
      <div class="field"><label for="purchaseGroundRentPerpetual">Perpetual and not tied to anyone's lifetime?</label><select id="purchaseGroundRentPerpetual"><option value="dont-know" selected>don't know</option><option value="yes">yes</option><option value="no">no</option></select></div>
      <div class="field"><label for="purchaseGroundRentNotary">Capitalised ground rent from your notary, €</label><input id="purchaseGroundRentNotary" type="number" min="0" step="100" value="" data-optional="true"></div>
      <div class="field"><label for="purchaseNotaryTransferDate">Expected notary transfer date (levering)</label><input id="purchaseNotaryTransferDate" type="date"></div>
      <div class="field"><label for="purchaseBuyingWith">Buying alone or with someone?</label><select id="purchaseBuyingWith"><option value="alone" selected>Buying alone</option><option value="one">With one other person</option><option value="three">Three or more buyers</option></select><p class="inline">Buying with someone else? Each buyer is checked on their own. The starter exemption only covers the part of the home that a starter buys. The price limit is for the whole home, not for each part.</p></div>
      <div id="purchaseJointBuyers" class="grid3 hidden" aria-label="Details for each buyer">
        <div class="field" id="purchaseJointTaxProfileField">
          <label for="purchaseJointTaxProfile">Are you fiscal partners allocating the full own-home result to the income entered here?</label>
          <select id="purchaseJointTaxProfile">
            <option value="unknown" selected>Unsure · show gross payments</option>
            <option value="single-allocation">Yes · one full allocation</option>
            <option value="separate">No · separate or split tax treatment</option>
          </select>
          <p class="inline">Check the qualifying share of the loan in the mortgage-interest settings. Ownership shares only determine the transfer tax here.</p>
        </div>
        <div class="field"><label for="purchaseBuyerAShare">Your share of the home (%)</label><input id="purchaseBuyerAShare" type="number" min="0" max="100" step="1" value=""><p class="inline" id="purchaseBuyerAShareHelp">Your co-buyer's share is the rest: —%.</p><p class="inline" id="purchaseBuyerAShareError"></p></div>
        <div class="field"><label for="purchaseBuyerBShareReadout">Co-buyer's share of the home (%)</label><input id="purchaseBuyerBShareReadout" type="text" readonly value=""></div>
        <div class="field"><label for="purchaseBuyerAAge">Your age on the notary transfer date</label><input id="purchaseBuyerAAge" type="number" min="0" max="120" step="1" value="" aria-describedby="purchaseBuyerAAgeHelp"><p class="inline" id="purchaseBuyerAAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p><p class="inline" id="purchaseBuyerAAgeError"></p></div>
        <div class="toggle"><input id="purchaseBuyerAMain" type="checkbox" checked><label for="purchaseBuyerAMain">You will live in the home as your main residence</label></div>
        <div class="toggle"><input id="purchaseBuyerAUsed" type="checkbox" aria-describedby="purchaseBuyerAUsedHelp"><label for="purchaseBuyerAUsed">You have used the starter exemption before</label><p class="inline" id="purchaseBuyerAUsedHelp">Each person can use the starter exemption only once.</p></div>
        <div class="field"><label for="purchaseBuyerBAge">Co-buyer's age on the notary transfer date</label><input id="purchaseBuyerBAge" type="number" min="0" max="120" step="1" value="" aria-describedby="purchaseBuyerBAgeHelp"><p class="inline" id="purchaseBuyerBAgeHelp">The starter exemption is for buyers aged 18 to 34 on the notary transfer date.</p><p class="inline" id="purchaseBuyerBAgeError"></p></div>
        <div class="toggle"><input id="purchaseBuyerBMain" type="checkbox" checked><label for="purchaseBuyerBMain">Your co-buyer will live in the home as their main residence</label></div>
        <div class="toggle"><input id="purchaseBuyerBUsed" type="checkbox" aria-describedby="purchaseBuyerBUsedHelp"><label for="purchaseBuyerBUsed">Your co-buyer has used the starter exemption before</label><p class="inline" id="purchaseBuyerBUsedHelp">Each person can use the starter exemption only once.</p></div>
      </div>
      <div class="toggle"><input id="purchaseStarterMainResidence" type="checkbox" checked><label for="purchaseStarterMainResidence">I will use the property as my main residence</label><p class="inline">Choose "Main residence · 2%" if you will live in the home as your main home, including if you will move in within 3 years. Choose "Residential property, not main residence · 8%" for a second home, holiday home or a home you rent out.</p></div>
    </div>
    <div class="grid3 advanced-grid" id="purchaseCostGrid"></div>
    <div class="callout"><strong>Total estimated purchase costs: <span id="purchaseCostsBreakdownTotal">—</span></strong><br><span>All non-tax fee amounts are illustrative and editable.</span></div>
    <div class="callout" id="purchaseRuleStatus"></div>
  </div>`;
grid.insertAdjacentElement('afterend',details);

const costGrid=document.getElementById('purchaseCostGrid');
const autoRows=[
  ['purchaseTransferTax','Transfer tax',7000,'Calculated from the selected 2026 transfer-tax treatment.'],
  ['purchaseNhgFee','NHG fee',0,'Excluded from the Mortgage estimate. Use Scenarios to check this fee.']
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
  else if(requested&&purchase)reason=summary.box1Reason;
  return{blocked:Boolean(reason),reason,nonMain};
}

function baseCosts(){return editableItems.reduce((sum,[id])=>sum+Math.max(0,Number(document.getElementById(id)?.value)||0),0)}

function sync(){
  const price=Math.max(0,Number(housePrice?.value)||0);
  const savings=Math.max(0,Number(ownSavings?.value)||0);
  if(appraisalMode==='auto')appraisal.value=String(price);
  const appraisalValue=Number(appraisal.value);
  const marketValue=Number.isFinite(appraisalValue)&&appraisalValue>0?appraisalValue:null;
  const appraisalSource=marketValue===null?'unknown':appraisalMode;
  const planYear=Number(document.getElementById('startYear')?.value);
  const transferDate=document.getElementById('purchaseNotaryTransferDate')?.value||'';
  const acquisitionYear=transferDate?Number(transferDate.slice(0,4)):(Number.isFinite(planYear)?planYear:undefined);
  const notaryCanon=document.getElementById('purchaseGroundRentNotary')?.value;
  const buying=document.getElementById('purchaseBuyingWith')?.value||'alone';
  const nonMainMode=['other-home','other-real-estate'].includes(transferMode.value);
  residence.disabled=buying!=='alone'||nonMainMode;
  if(nonMainMode)residence.checked=false;
  for(const buyer of [mainA,mainB]){
    buyer.disabled=nonMainMode;
    if(nonMainMode)buyer.checked=false;
  }
  const occupancy=nonMainMode?'non-main':buying==='three'?'unknown':
    buying==='alone'?(residence.checked?'main':'non-main'):
    mainA.checked!==mainB.checked?'mixed':mainA.checked?'main':'non-main';
  const nonMain=occupancy==='non-main';
  const jointMain=buying==='one'&&occupancy==='main';
  document.getElementById('purchaseJointTaxProfileField').classList.toggle('hidden',!jointMain);
  const box1Reason=occupancy==='mixed'?'Box 1 unavailable. Only one buyer will live here. The qualifying debt and personal tax allocation cannot be inferred from ownership shares.':
    occupancy==='unknown'?'Box 1 unavailable for three or more buyers.':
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
    buyers:[{share:shareA,age:ageA,usedBefore:document.getElementById('purchaseBuyerAUsed')?.checked===true,mainHome:mainA.checked},{share:Number.isFinite(shareA)?100-shareA:NaN,age:ageB,usedBefore:document.getElementById('purchaseBuyerBUsed')?.checked===true,mainHome:mainB.checked}]
  });
  const transferFieldLabel=document.querySelector('label[for="purchaseTransferTax"]');
  const manual=transferMode.value==='manual'||buying==='three';
  const joint=buying==='one'&&!manual&&transferMode.value!=='other-real-estate';
  const jointText=joint?tab.line:'';
  if(transferFieldLabel)transferFieldLabel.textContent=manual?'Transfer tax from your notary, €':'Transfer tax';
  if(manual&&transferInput.disabled)transferInput.value='';
  transferInput.disabled=!manual;
  const transferAmount=manual?Number(transferInput.value):joint?tab.amount:result.transferTax.amount;
  const nonMainShare=!manual&&transferMode.value!=='other-real-estate'&&['non-main','mixed'].includes(occupancy);
  const proposal=nonMainShare?PR.residentialNonMainProposalNote({mainHome:false,notaryTransferDate:transferDate,acquisitionYear}):'';
  const invalidAmount=el=>!el.value.trim()||!Number.isFinite(Number(el.value))||Number(el.value)<0;
  const reason=!(price>0&&Number.isFinite(price))?'Enter a purchase price above zero.':
    invalidAmount(ownSavings)?'Enter the available savings, including zero if appropriate.':
    editableItems.some(([id])=>invalidAmount(document.getElementById(id)))?'Complete each purchase cost, using zero where appropriate.':
    buying==='one'&&(!Number.isFinite(shareA)||shareA<0||shareA>100)?PR.JOINT_SHARE_RANGE:
    buying==='one'&&[ageA,ageB].some(age=>!age.trim()||!Number.isInteger(Number(age))||age<0||age>120)?'Enter each buyer’s age in whole years from 0 to 120.':
    joint&&!tab.automatic?tab.line:
    result.transferTax.withheld?PR.STARTER_AGE_BLANK:
    manual&&invalidAmount(transferInput)?'Transfer tax: enter the amount from your notary.':
    proposal?'Transfer tax and funding totals are unavailable for a non-main share after 2026. Enter a manual tax amount confirmed by your notary.':'';
  const valid=!reason;
  if(!manual)transferInput.value=valid?String(Math.round(transferAmount*100)/100):'';
  const totalCosts=valid?Math.round((result.baseCosts+transferAmount+result.nhgFee)*100)/100:null;
  const savingsAfterCosts=valid?Math.max(0,savings-totalCosts):null;
  const requiredLoan=valid?Math.max(0,price-savingsAfterCosts):null;
  const ltv=!valid||marketValue===null?null:PR.ltv2026({mortgageAmount:requiredLoan,appraisedValue:marketValue});
  const totalCashRequired=ltv?totalCosts+Math.max(0,price-marketValue):null;
  summary={valid,reason,occupancy,nonMain,box1Reason,box1Blocked:Boolean(box1Reason),transferTax:valid?transferAmount:null,
    price,savings,costs:totalCosts,savingsAfterCosts,shortfall:valid?Math.max(0,totalCosts-savings):null,requiredLoan,
    appraisal:marketValue,ltv:ltv?.percentage??null,ltvResult:ltv,cashGap:ltv?.cashGap??null,appraisalSource,
    totalCashRequired,totalCashShortfall:ltv?Math.max(0,totalCashRequired-savings):null};
  nhgInput.value=valid?String(Math.round(result.nhgFee*100)/100):'';
  totalInput.value=valid?String(totalCosts):'';
  document.getElementById('purchaseCostsDisplay').textContent=valid?fmt(totalCosts):'Unavailable';
  document.getElementById('purchaseCostsBreakdownTotal').textContent=valid?fmt(totalCosts):'Unavailable';
  const transferNotice=reason||(result.transferTax.residenceAdjusted?result.transferTax.warning:'');
  document.getElementById('purchaseCostsHelp').textContent=transferNotice||'Calculated from the 2026 rule settings and editable cost breakdown.';
  display.classList.toggle('warn',Boolean(transferNotice));

  const status=document.getElementById('purchaseRuleStatus');
  const starterYear=result.transferTax.acquisitionYear||PR.starterAcquisitionYear(acquisitionYear);
  const starterLimit=result.transferTax.starterLimit||PR.starterLimitForAcquisitionYear(acquisitionYear);
  const starterHelp=document.querySelector('label[for="purchaseTransferTaxMode"]')?.parentElement?.querySelector('.inline');
  if(starterHelp){
    starterHelp.textContent=starterYear===2026
      ?'Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €555,000.'
      :`Starter exemption assumes you are 18–34, will use the home as your main residence, have not used the exemption before, and the full home value is ≤ €${starterLimit.toLocaleString('en-US')} in ${starterYear}.`;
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
  if(result.nhg.enabled)nhgText='NHG is not checked on this tab, so no NHG fee is included. For the NHG check, use "Scenario purchase rules and tax assumptions" on the Scenarios tab.';
  status.classList.toggle('warn',!ltv||Boolean(ltv.warning||result.transferTax.warning||proposal||jointText));
  const labelLine=manual?'Manual transfer tax entered.<br>':transferLabel?`${transferLabel}<br>`:'';
  const erfpachtLine=starterLine?'':(result.transferTax.erfpachtNote?`${result.transferTax.erfpachtNote}<br>`:'');
  if(!valid)status.textContent=[reason,proposal].filter(Boolean).join(' ');
  else status.innerHTML=`<strong>2026 purchase-rule check</strong><br>${labelLine}${erfpachtLine}${jointText?`${jointText}<br>`:''}${ltvText}<br>${nhgText}<br><span>This is a planning screen, not an affordability or lender-acceptance decision. NHG also depends on the actual valuation, loan purpose and full NHG conditions.</span>`;
  totalInput.dispatchEvent(new Event('input',{bubbles:true}));
}

costGrid.addEventListener('input',sync);
costGrid.addEventListener('change',sync);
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
['startYear','purchaseGroundLease','purchaseGroundRentBoughtOff','purchaseGroundRentPerpetual','purchaseGroundRentNotary','purchaseNotaryTransferDate','purchaseBuyingWith','purchaseStarterMainResidence','purchaseStarterAge','purchaseBuyerAShare','purchaseBuyerAAge','purchaseBuyerAMain','purchaseBuyerAUsed','purchaseBuyerBAge','purchaseBuyerBMain','purchaseBuyerBUsed'].forEach(id=>{
  const el=document.getElementById(id);
  el?.addEventListener('input',sync);
  el?.addEventListener('change',sync);
});
window.PurchaseCosts={
  getBox1Gate,
  getSummary:()=>summary,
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
