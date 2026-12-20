(function(root,factory){
  const FC=typeof module==='object'&&module.exports?require('./finance-core.js'):root.FinanceCore;
  const PR=typeof module==='object'&&module.exports?require('./purchase-rules.js'):root.PurchaseRules;
  const SC=typeof module==='object'&&module.exports?require('./scenario-engine.js'):root.ScenarioCore;
  const NE=typeof module==='object'&&module.exports?require('./next-euro.js'):root.NextEuroCore;
  const Policy2026=typeof module==='object'&&module.exports?require('./policy-2026.js'):root.Policy2026;
  const OI=typeof module==='object'&&module.exports?require('./output-integrity.js'):root.OutputIntegrity;
  const api=factory(FC,PR,SC,NE,Policy2026,root,OI);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.Stage91Remediation=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(FC,PR,SC,NE,Policy2026,root,OI){
'use strict';
if(!FC||!PR||!SC||!Policy2026)throw new Error('Stage 9.1 requires FinanceCore, PurchaseRules, ScenarioCore and Policy2026');
const BOX3=Policy2026.VALUES.box3;

const VERSION='R6.6-stage9.1';
const SNAPSHOT_KEY='dimp.stage91.scenario-state.v1';
const TOL=.005;
const nonNegative=v=>Math.max(0,Number(v)||0);
const finite=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const clone=v=>JSON.parse(JSON.stringify(v||{}));
const isPurchase=mode=>mode==='buy-rent'||mode==='downpayment';
const isNonMain=rules=>['other-home','other-real-estate'].includes(rules?.transferTaxMode)||rules?.starterMainResidence===false;
const strategyNames=mode=>mode==='buy-rent'?['Buy home','Rent + invest']:mode==='downpayment'?['Down payment A','Down payment B']:mode==='mortgage-invest'?['Repay mortgage','Invest instead']:mode==='linear-annuity'?['Linear mortgage','Annuity mortgage']:['Keep home','Sell now + rent/invest'];

function invalidScenario(reason,mode=''){
  const [a,b]=strategyNames(mode);
  const blank=name=>({name,net:0,invest:0,savings:0,box3Debt:0,financial:0,mortgage:0,interest:0,mortTax:0,rent:0,owner:0,purchase:0,box3:0,unsettledBox3:0,externalTax:0,externalDebtRepayment:0,box3DebtInterest:0,short:0,label:'Final comparable wealth'});
  return{valid:false,reason:String(reason),A:blank(a),B:blank(b),note:String(reason),cashA:[],cashB:[],budgetSeries:[],peakRequirement:0,firstRequirement:0};
}

function enhancedNhgRequirement({purchasePrice=0,appraisedValue=0,mortgageAmount=0}={}){
  const standard=PR.RULES_2026.nhgLimit;
  const values=[nonNegative(purchasePrice),nonNegative(appraisedValue)].filter(x=>x>0);
  const referenceValue=values.length?Math.min(...values):0;
  return Math.max(0,nonNegative(mortgageAmount)-standard,referenceValue-standard);
}

function nhg2026({purchasePrice=0,appraisedValue=0,mortgageAmount=0,mode='none',qualifyingEnergyExpenditure=0}={}){
  const purchase=nonNegative(purchasePrice),appraisal=nonNegative(appraisedValue)||purchase,loan=nonNegative(mortgageAmount),energySpend=nonNegative(qualifyingEnergyExpenditure);
  const values=[purchase,appraisal].filter(x=>x>0),referenceValue=values.length?Math.min(...values):0;
  if(mode==='none')return{enabled:false,eligible:false,energy:false,limit:0,fee:0,referenceValue,qualifyingEnergyExpenditure:energySpend,requiredEnergyExpenditure:0,eligibleByEnergySpend:true,warning:''};
  const energy=mode==='energy';
  const limit=energy?PR.RULES_2026.nhgEnergyLimit:PR.RULES_2026.nhgLimit;
  const eligibleByValue=referenceValue>0&&referenceValue<=limit+TOL;
  const eligibleByLoan=loan<=limit+TOL;
  const requiredEnergyExpenditure=energy?enhancedNhgRequirement({purchasePrice:purchase,appraisedValue:appraisal,mortgageAmount:loan}):0;
  const eligibleByEnergySpend=!energy||energySpend+TOL>=requiredEnergyExpenditure;
  const eligible=eligibleByValue&&eligibleByLoan&&eligibleByEnergySpend;
  let warning='';
  if(!eligibleByValue)warning=`The lower of purchase price and appraised value exceeds the ${energy?'energy-enhanced ':''}2026 NHG planning limit of €${limit.toLocaleString('en-GB')}.`;
  else if(!eligibleByLoan)warning=`The mortgage exceeds the ${energy?'energy-enhanced ':''}2026 NHG planning limit of €${limit.toLocaleString('en-GB')}.`;
  else if(!eligibleByEnergySpend)warning=`Enhanced NHG requires at least €${Math.ceil(requiredEnergyExpenditure).toLocaleString('en-GB')} of qualifying energy expenditure for these inputs; only €${Math.round(energySpend).toLocaleString('en-GB')} is entered.`;
  return{enabled:true,eligible,energy,limit,fee:eligible?loan*PR.RULES_2026.nhgFeeRate:0,feeRate:PR.RULES_2026.nhgFeeRate,referenceValue,eligibleByValue,eligibleByLoan,qualifyingEnergyExpenditure:energySpend,requiredEnergyExpenditure,eligibleByEnergySpend,warning};
}

function calculateScenarioPurchase2026(input={}){
  const price=nonNegative(input.housePrice),cash=nonNegative(input.availableSavings),appraisal=nonNegative(input.appraisedValue)||price,down=nonNegative(input.downPayment),base=nonNegative(input.baseCosts);
  const energySpend=input.nhgMode==='energy'?nonNegative(input.qualifyingEnergyExpenditure):0;
  const errors=[];
  if(price<=0)errors.push({code:'property-price-required',message:'Enter a property price greater than zero.'});
  if(down>price+TOL)errors.push({code:'buyer-cash-exceeds-price',message:`Buyer cash toward the purchase price exceeds the property price by ${(down-price).toFixed(2)}.`});
  const appraisalGap=Math.max(0,price-appraisal);
  if(down+TOL<appraisalGap)errors.push({code:'appraisal-gap-unfunded',message:`The purchase price is €${Math.round(appraisalGap).toLocaleString('en-GB')} above the appraised value. Fund at least that appraisal gap explicitly with buyer cash.`});

  const transferTaxBase=Math.max(price,appraisal);
  const requested=['main','starter','other-home','other-real-estate','manual'].includes(input.transferTaxMode)?input.transferTaxMode:'main';
  let effective=requested,starterEligibility=null;
  if(requested==='starter'){
    starterEligibility=PR.starterEligibility2026({buyerAge:input.buyerAge,mainResidence:input.starterMainResidence!==false,exemptionUnused:input.starterExemptionUnused!==false,propertyValue:transferTaxBase,acquisitionYear:input.acquisitionYear});
    if(!starterEligibility.eligible)effective=starterEligibility.residenceEligible?'main':'other-home';
  }
  const transferTax=PR.transferTax2026({propertyValue:transferTaxBase,mode:effective,manualAmount:input.manualTransferTax,acquisitionYear:input.acquisitionYear});
  transferTax.requestedMode=requested;transferTax.effectiveMode=effective;transferTax.starterEligibility=starterEligibility;
  if(requested==='starter'&&!starterEligibility?.eligible)transferTax.warning=`Starter exemption not applied: ${starterEligibility.reasons.join('; ')}. ${effective==='other-home'?'The 8% residential non-main-residence rate is used.':'The 2% main-residence rate is used.'}`;

  const baseMortgage=Math.max(0,price-Math.min(price,down));
  const mortgageProceeds=baseMortgage+energySpend;
  const supportedEnergyAboveAppraisal=input.nhgMode==='energy'?Math.min(energySpend,appraisal*.06):0;
  const supportedLtvLoan=appraisal+supportedEnergyAboveAppraisal;
  if(mortgageProceeds>supportedLtvLoan+TOL)errors.push({code:'mortgage-above-supported-ltv',message:`The planned mortgage is €${Math.round(mortgageProceeds-supportedLtvLoan).toLocaleString('en-GB')} above the supported appraisal-based financing limit. Increase buyer cash or reduce the mortgage.`});

  const nhg=nhg2026({purchasePrice:price,appraisedValue:appraisal,mortgageAmount:mortgageProceeds,mode:input.nhgMode,qualifyingEnergyExpenditure:energySpend});
  if(nhg.enabled&&!nhg.eligible)errors.push({code:'nhg-ineligible',message:nhg.warning||'The selected NHG route is not eligible for these scenario inputs.'});
  const nhgFee=nhg.fee;
  const {totalCosts,totalBuyerCash,fundingShortfall,remainingSavings}=PR.closingCash({
    availableSavings:cash,baseCosts:base,transferTax:transferTax.amount,nhgFee,downPayment:down
  });
  const buyerCashForCosts=totalCosts,totalUses=price+energySpend+totalCosts;
  const totalSources=mortgageProceeds+totalBuyerCash,identityDifference=totalSources-totalUses;
  if(fundingShortfall>TOL)errors.push({code:'purchase-cash-shortfall',message:`You need ${OI.formatClosingCash(fundingShortfall)} more in starting savings to complete the purchase.`});
  if(Math.abs(identityDifference)>TOL)errors.push({code:'sources-uses-mismatch',message:`Purchase sources and uses differ by ${Math.abs(identityDifference).toFixed(2)}.`});
  const ltv=PR.ltv2026({mortgageAmount:mortgageProceeds,appraisedValue:appraisal});
  ltv.supportedEnergyAboveAppraisal=supportedEnergyAboveAppraisal;ltv.supportedLoanLimit=supportedLtvLoan;ltv.overSupportedLimit=mortgageProceeds>supportedLtvLoan+TOL;
  const warnings=[transferTax.warning,nhg.warning,ltv.overStandardLimit&&!ltv.overSupportedLimit?'Mortgage exceeds 100% of appraisal only through the entered qualifying energy-finance allowance.':ltv.warning].filter(Boolean);
  return{source:'scenario-local-2026-rules-stage9.1',valid:errors.length===0,propertyPrice:price,appraisedValue:appraisal,availableSavings:cash,baseCosts:base,transferTaxBase,transferTax,nhg,nhgFee,qualifyingEnergyExpenditure:energySpend,transactionCosts:totalCosts,totalCosts,buyerCashTowardPrice:down,buyerCashForCosts,totalBuyerCash,mortgageProceeds,totalUses,totalSources,identityDifference,remainingSavings,fundingShortfall,shortfall:fundingShortfall,funded:fundingShortfall<=TOL,appraisalGap,minimumBuyerCashForAppraisalGap:appraisalGap,ltv,warnings,errors};
}

function simulateInvestmentFlowsStage91(args={},property={}){
  const mode=args.box3Mode??args.box3?.mode??'none',blocked=FC.box3PolicyBlock(mode);
  if(blocked)return blocked;
  const flows=Array.isArray(args.flows)?args.flows:[];
  const monthlyReturn=FC.effectiveAnnualPctToMonthly(args.annualReturnPct),monthlySavingsRate=FC.effectiveAnnualPctToMonthly(args.savingsReturnPct),monthlyDebtRate=FC.nominalAnnualPctToMonthly(args.debtInterestPct);
  let portfolio=nonNegative(args.initialPortfolio),savings=nonNegative(args.box3Savings),debt=nonNegative(args.box3Debt);
  let totalTax=0,currentTax=0,unsettledTaxEstimate=0,externalTax=0,taxPaidFromSavings=0,taxPaidFromPortfolio=0,lossCarry=0;
  let externalDebtRepayment=0,totalDebtRepaid=0,totalDebtInterest=0,cashShortfall=0;
  let plannedBox3DebtRepayment=0,unusedBox3DebtRepayment=0,box3DebtFallbackInvested=0,box3DebtFallbackSaved=0,box3DebtFallbackConsumed=0,box3DebtRepaymentShortfall=0,externalBox3DebtFallback=0;
  let year=finite(args.startYear,2026),month=FC.clamp(finite(args.startMonth,1),1,12),yearStartPortfolio=portfolio,yearStartSavings=savings,yearStartDebt=debt;
  let marketGain=0,savingsIncome=0,debtInterest=0;
  let propertyValue=nonNegative(property.startValue),propertyGain=0,propertyDebtInterest=0,propertyYearStartValue=propertyValue,propertyYearStartDebt=nonNegative(property.startDebt);
  const propertyGrowth=FC.effectiveAnnualPctToMonthly(property.growthPct||0),propertyDebtRows=Array.isArray(property.debtRows)?property.debtRows:[];
  const yearBuckets={},series=[],monthlySavingsFlows=Array.isArray(args.savingsFlows)?args.savingsFlows:[],monthlyDebtRepayments=Array.isArray(args.debtRepayments)?args.debtRepayments:[],externalCashFlows=Array.from({length:flows.length},()=>0);
  const paySource=args.paySource||'portfolio',debtRepaymentSource=args.debtRepaymentSource==='savings'?'savings':'external',fallback=['invest','savings','consume'].includes(args.box3DebtFallbackDestination)?args.box3DebtFallbackDestination:'invest';
  for(let i=0;i<flows.length;i++){
    const growth=portfolio*monthlyReturn;portfolio+=growth;marketGain+=growth;portfolio+=nonNegative(flows[i]);
    const saveInterest=savings*monthlySavingsRate;savings+=saveInterest;savingsIncome+=saveInterest;
    const interestOnDebt=debt*monthlyDebtRate;debtInterest+=interestOnDebt;totalDebtInterest+=interestOnDebt;externalCashFlows[i]+=interestOnDebt;
    const propGrowth=propertyValue*propertyGrowth;propertyValue+=propGrowth;propertyGain+=propGrowth;
    const propInterest=nonNegative(propertyDebtRows[i]?.interest);propertyDebtInterest+=propInterest;
    const savingFlow=finite(monthlySavingsFlows[i],0);if(savingFlow>=0)savings+=savingFlow;else{const req=-savingFlow,used=Math.min(savings,req),shortfall=req-used;savings-=used;cashShortfall+=shortfall;externalCashFlows[i]+=shortfall;}
    const requested=monthlyDebtRepayments.length?nonNegative(monthlyDebtRepayments[i]):nonNegative(args.box3DebtMonthlyRepayment);plannedBox3DebtRepayment+=requested;
    const available=debtRepaymentSource==='savings'?Math.min(requested,savings):requested,repay=Math.min(debt,available);
    if(repay>0){if(debtRepaymentSource==='savings')savings-=repay;else{externalDebtRepayment+=repay;externalCashFlows[i]+=repay;}debt-=repay;totalDebtRepaid+=repay;}
    const budgetShortfall=Math.max(0,requested-available),unused=Math.max(0,available-repay);box3DebtRepaymentShortfall+=budgetShortfall;unusedBox3DebtRepayment+=unused;
    if(unused>0){if(fallback==='savings'){if(debtRepaymentSource!=='savings'){savings+=unused;externalBox3DebtFallback+=unused;externalCashFlows[i]+=unused;}box3DebtFallbackSaved+=unused;}else if(fallback==='consume'){if(debtRepaymentSource==='savings')savings-=unused;box3DebtFallbackConsumed+=unused;}else{if(debtRepaymentSource==='savings')savings-=unused;else{externalBox3DebtFallback+=unused;externalCashFlows[i]+=unused;}portfolio+=unused;box3DebtFallbackInvested+=unused;}}
    const nextMonth=month===12?1:month+1,nextYear=month===12?year+1:year,endYear=nextYear!==year,finalMonth=i===flows.length-1;
    if(endYear||finalMonth){
      const regime=FC.regimeForYear({mode});
      const {useOpeningSnapshot,allowActualRebuttal}=FC.box3YearTiming(year,args,endYear);
      const jan1Portfolio=useOpeningSnapshot?nonNegative(args.firstJan1Portfolio):nonNegative(yearStartPortfolio),jan1Savings=useOpeningSnapshot&&args.firstJan1Savings!=null?nonNegative(args.firstJan1Savings):nonNegative(yearStartSavings),jan1Debt=useOpeningSnapshot&&args.firstJan1Debt!=null?nonNegative(args.firstJan1Debt):nonNegative(yearStartDebt);
      // A purchase at plan start follows the snapshot. Its cash is already
      // in that snapshot, so the new property and loan enter next January.
      const jan1Property=useOpeningSnapshot?0:nonNegative(propertyYearStartValue),jan1PropertyDebt=useOpeningSnapshot?0:nonNegative(propertyYearStartDebt);
      const common={regime,jan1Portfolio:jan1Portfolio+jan1Property,jan1Savings,jan1Debt:jan1Debt+jan1PropertyDebt,marketGain:marketGain+propertyGain,savingsIncome,debtInterest:debtInterest+propertyDebtInterest,lossCarry,taxPartners:finite(args.taxPartners,1),currentTaxRate:finite(args.currentTaxRate,BOX3.taxRate),currentAllowance:nonNegative(args.currentAllowance??BOX3.allowancePerPerson),currentNotional:finite(args.currentNotional,BOX3.investmentDeemedRate),currentSavingsNotional:finite(args.currentSavingsNotional,BOX3.savingsDeemedRate),currentDebtNotional:finite(args.currentDebtNotional,BOX3.debtDeemedRate),currentDebtThreshold:nonNegative(args.currentDebtThreshold??BOX3.debtThresholdPerPerson)};
      const canSettle=endYear;
      const taxResult=FC.box3TaxForYear({...common,allowActualRebuttal});
      const beforePortfolio=portfolio,beforeSavings=savings,beforeDebt=debt;
      let paid={portfolio,savings,fromPortfolio:0,fromSavings:0,external:0};
      if(canSettle){lossCarry=taxResult.lossCarry;totalTax+=taxResult.tax;if(regime==='current')currentTax+=taxResult.tax;paid=FC.payTaxFromSource({tax:taxResult.tax,paySource,portfolio,savings});portfolio=paid.portfolio;savings=paid.savings;externalTax+=paid.external;externalCashFlows[i]+=paid.external;taxPaidFromSavings+=paid.fromSavings;taxPaidFromPortfolio+=paid.fromPortfolio;}else unsettledTaxEstimate+=taxResult.tax;
      yearBuckets[year]={year,regime,settled:canSettle,jan1Portfolio,jan1Savings,jan1Debt,box3OtherPropertyValue:jan1Property,box3PropertyDebt:jan1PropertyDebt,propertyGain,propertyDebtInterest,marketGain,savingsIncome,debtInterest,endPortfolioBeforeTax:beforePortfolio,endSavingsBeforeTax:beforeSavings,endDebt:beforeDebt,endBeforeTax:beforePortfolio,box3Tax:canSettle?taxResult.tax:0,unsettledTax:canSettle?0:taxResult.tax,endAfterTax:portfolio,endPortfolio:portfolio,endSavings:savings,method:canSettle?taxResult.method:`unsettled estimate · ${taxResult.method}`,notionalTax:taxResult.notionalTax,actualTax:taxResult.actualTax,propertyRentalIncome:nonNegative(taxResult.propertyRentalIncome),propertyOwnUseAddition:nonNegative(taxResult.propertyOwnUseAddition),propertyDirectReturn:nonNegative(taxResult.propertyDirectReturn),taxPaidFromSavings:paid.fromSavings,taxPaidFromPortfolio:paid.fromPortfolio,externalTax:paid.external};
      series.push({year,month,portfolio,savings,box3Debt:debt,netFinancialAssets:portfolio+savings-debt,box3Tax:totalTax,unsettledTaxEstimate});
      yearStartPortfolio=portfolio;yearStartSavings=savings;yearStartDebt=debt;propertyYearStartValue=propertyValue;propertyYearStartDebt=nonNegative(propertyDebtRows[i]?.balance);marketGain=0;savingsIncome=0;debtInterest=0;propertyGain=0;propertyDebtInterest=0;
    }
    year=nextYear;month=nextMonth;
  }
  const netFinancialAssets=portfolio+savings-debt,box3DebtCashConservationDifference=plannedBox3DebtRepayment-totalDebtRepaid-box3DebtFallbackInvested-box3DebtFallbackSaved-box3DebtFallbackConsumed-box3DebtRepaymentShortfall,externalCashFlowFutureValue=FC.terminalValueOfDatedCashFlows(externalCashFlows,args.annualReturnPct),householdComparableWealth=netFinancialAssets-externalCashFlowFutureValue-unsettledTaxEstimate;
  return{portfolio,savings,box3Debt:debt,netFinancialAssets,totalTax,currentTax,futureTax:0,unsettledTaxEstimate,externalTax,taxPaidFromSavings,taxPaidFromPortfolio,comparableWealth:householdComparableWealth,householdComparableWealth,externalDebtRepayment,totalDebtRepaid,totalDebtInterest,cashShortfall,externalCashFlows,externalCashFlowFutureValue,lossCarry,yearBuckets,series,plannedBox3DebtRepayment,unusedBox3DebtRepayment,box3DebtFallbackInvested,box3DebtFallbackSaved,box3DebtFallbackConsumed,box3DebtRepaymentShortfall,externalBox3DebtFallback,box3DebtCashConservationDifference,box3DebtFallbackDestination:fallback,nonMainPropertyBox3:propertyValue>0||nonNegative(property.startValue)>0};
}

function findAllBreakEvenReturns(baseConfig={},options={}){
  if(!NE||typeof NE.evaluate!=='function')return{valid:false,reason:'next-euro-unavailable',crossings:[],leaderRanges:[]};
  const amount=nonNegative(options.amount??options.extraMonthly??baseConfig.mortgageInvest?.extraMonthly),years=Math.max(1,finite(options.years,baseConfig.horizonYears??10));
  if(nonNegative(baseConfig.mortgage?.balance)<=0)return{valid:false,reason:'no-mortgage',crossings:[],leaderRanges:[]};
  if(amount<=0)return{valid:false,reason:'no-extra',crossings:[],leaderRanges:[]};
  let min=finite(options.minRate??options.minReturnPct,-10),max=finite(options.maxRate??options.maxReturnPct,20);if(max<min)[min,max]=[max,min];
  const defaultScanStep=(typeof document!=='undefined'&&root.__DIMP_STAGE91_TESTING)?2:.1;
  const scanStep=Math.max(.01,Math.abs(finite(options.scanStep,defaultScanStep))),rateTolerance=Math.max(.000001,Math.abs(finite(options.tolerance??options.rateTolerance,.0001))),wealthTolerance=Math.max(.01,Math.abs(finite(options.wealthTolerance,1)));
  const at=r=>typeof options.evaluate==='function'?options.evaluate(r):NE.evaluate(baseConfig,{extraMonthly:amount,years,returnPct:r});
  const points=[];for(let r=min;r<max-1e-12;r=Math.min(max,r+scanStep)){const x=at(r);if(!Number.isFinite(x.difference))return{valid:false,reason:'invalid-scenario',crossings:[],leaderRanges:[]};points.push({r,x,d:x.difference});if(r===max)break;}if(!points.length||points.at(-1).r<max-1e-9){const x=at(max);if(!Number.isFinite(x.difference))return{valid:false,reason:'invalid-scenario',crossings:[],leaderRanges:[]};points.push({r:max,x,d:x.difference});}
  const crossings=[];
  function addCross(low,high,rate,outcome){if(crossings.some(c=>Math.abs(c.rate-rate)<=Math.max(rateTolerance,1e-6)))return;crossings.push({low,high,rate,outcome});}
  for(let i=0;i<points.length;i++){
    const p=points[i];if(Math.abs(p.d)<=wealthTolerance)addCross(p.r,p.r,p.r,p.x);
    if(i===0)continue;const q=points[i-1];if(Math.abs(q.d)<=wealthTolerance||Math.abs(p.d)<=wealthTolerance||Math.sign(q.d)===Math.sign(p.d))continue;
    let low=q.r,high=p.r,a=q.x,b=p.x;for(let k=0;k<80&&high-low>rateTolerance;k++){const mid=(low+high)/2,m=at(mid);if(!Number.isFinite(m.difference))break;if(Math.abs(m.difference)<=wealthTolerance){low=high=mid;a=b=m;break;}if(Math.sign(m.difference)===Math.sign(a.difference)){low=mid;a=m}else{high=mid;b=m}}
    const rate=(low+high)/2;addCross(q.r,p.r,rate,at(rate));
  }
  crossings.sort((a,b)=>a.rate-b.rate);
  const bounds=[min,...crossings.map(c=>c.rate),max],leaderRanges=[];
  for(let i=0;i<bounds.length-1;i++){const from=bounds[i],to=bounds[i+1],probe=from===to?from:(from+to)/2,x=at(probe),leader=Math.abs(x.difference)<=wealthTolerance?'tie':x.difference>0?'invest':'repay';leaderRanges.push({from,to,leader});}
  return{valid:true,amount,years,range:[min,max],crossings,breakEvens:crossings.map(c=>c.rate),breakEven:crossings[0]?.rate??null,outcome:crossings[0]?.outcome??null,leaderRanges,multiple:crossings.length>1,leader:crossings.length?null:leaderRanges[0]?.leader,low:points[0]?.x,high:points.at(-1)?.x,scanStep};
}

function validSchedule(schedule){
  return Number.isInteger(schedule?.bonusMonth)&&schedule.bonusMonth>=1&&schedule.bonusMonth<=12
    &&Array.isArray(schedule.phases)&&schedule.phases.length>0&&schedule.phases.length<=6
    &&schedule.phases.every(p=>Number.isInteger(p?.months)&&p.months>=12&&p.months<=360
      &&Number.isFinite(p.monthlyInvest)&&p.monthlyInvest>=0&&Number.isFinite(p.annualBonus)&&p.annualBonus>=0
      &&['invest','split','mortgage'].includes(p.bonusDest));
}
function investedBonus(phase){
  return phase.bonusDest==='mortgage'?0:phase.bonusDest==='split'?phase.annualBonus/2:phase.annualBonus;
}
// Month one is the Scenario start. A bonus keeps its calendar month even when
// the comparison starts mid-year. Mortgage-directed amounts are separate.
function scheduledContributions(schedule,startMonth,months){
  const amounts=Array(months).fill(0);
  let i=0;
  for(const phase of schedule.phases){
    const end=Math.min(months,i+phase.months);
    for(;i<end;i++){
      const month=(startMonth-1+i)%12+1;
      amounts[i]=phase.monthlyInvest+(month===schedule.bonusMonth?investedBonus(phase):0);
    }
  }
  return amounts;
}
let importedSchedule=null;
function contributionRows(){
  if(typeof document==='undefined'||!document.getElementById('scenarioSourceImported')?.checked)return[];
  const field=document.getElementById('scenarioCommonMonthlyInvestmentFresh');
  if(!field)return[];
  const row=(name,value)=>['Scenarios',name,value];
  const rows=[row('Investment return','Uses the scenario rate each year. Separate fund fees, inflation and return shocks from Investment are excluded.')];
  if(!root.InputIntegrity.validateControl(field).valid)return[...rows,row('Investment contributions','Unavailable')];
  if(!importedSchedule||field.value.trim())return[...rows,row('Investment contributions','Fixed monthly amount for both strategies, no additional bonuses')];
  rows.push(row('Investment contributions','Imported investments for both strategies. Deposits stop after the last phase. Mortgage payments are separate.'),
    row('Calendar month of annual bonus',importedSchedule.bonusMonth));
  importedSchedule.phases.forEach((phase,i)=>{
    const name='Phase '+(i+1);
    rows.push(row(name+' duration in months',phase.months),row(name+' monthly investment',phase.monthlyInvest),
      row(name+' annual bonus invested',investedBonus(phase)));
  });
  return rows;
}
let activeScenario=null;
function installCorePatches(){
  if(SC.__stage91Patched)return;
  const originalRun=SC.runScenario.bind(SC),originalResolve=SC.resolveScenarioInputSource.bind(SC),originalSim=FC.simulateInvestmentFlows.bind(FC),originalMortgage=FC.mortgageSchedule.bind(FC);
  const originalCalcPurchase=PR.calculateScenarioPurchase2026?.bind(PR);
  PR.nhg2026=nhg2026;
  PR.calculateScenarioPurchase2026=function(input={}){const merged={...input};if(activeScenario&&merged.qualifyingEnergyExpenditure==null)merged.qualifyingEnergyExpenditure=activeScenario.config.purchaseRules?.qualifyingEnergyExpenditure;return calculateScenarioPurchase2026(merged);};

  SC.resolveScenarioInputSource=function(args={}){
    const resolved=originalResolve(args);
    delete resolved.commonMonthlyInvestment;
    delete resolved.commonInvestmentSchedule;
    const rawSource=args.sourceMode==='imported'?(args.plannerData||{}):(args.freshData||{});
    if(typeof document!=='undefined'){
      const $=id=>document.getElementById(id),n=id=>{const el=$(id);return el&&el.value!==''&&Number.isFinite(Number(el.value))?Number(el.value):null;};
      const fallback=$('scenarioDebtFallbackFresh')?.value;
      const common=$('scenarioCommonMonthlyInvestmentFresh');
      if(args.sourceMode==='imported'&&importedSchedule&&common?.value.trim()===''){
        resolved.commonInvestmentSchedule=clone(importedSchedule);
      }else resolved.commonMonthlyInvestment=nonNegative(n('scenarioCommonMonthlyInvestmentFresh'));
      const fallbackValid=['invest','savings','consume'].includes(fallback);
      resolved.box3={...(resolved.box3||{}),debtFallbackDestination:fallbackValid?fallback:null};
      if(resolved.box3.mode!=='current'){
        resolved.box3.firstJan1Portfolio=null;
        resolved.box3.firstJan1Savings=null;
        resolved.box3.firstJan1Debt=null;
      }else if(resolved.startMonth===1&&!isPurchase(resolved.mode)&&!resolved.importedClosing){
        resolved.box3.firstJan1Portfolio=resolved.startPortfolio;
        resolved.box3.firstJan1Savings=resolved.box3.savings;
        resolved.box3.firstJan1Debt=resolved.box3.debt;
      }
      // Only a positive repayment budget can generate money to redirect.
      resolved.stage91MissingDebtFallback=resolved.box3.debtMonthlyRepayment>0&&!fallbackValid;
      resolved.purchaseRules={...(resolved.purchaseRules||{}),qualifyingEnergyExpenditure:nonNegative(n('scenarioQualifyingEnergySpendNew')),hraRemainingMonths:n('scenarioPurchaseHraYearsNew')==null?null:Math.round(nonNegative(n('scenarioPurchaseHraYearsNew'))*12),qualifyingInterestFraction:n('scenarioPurchaseQualifyingDebtPctNew')==null?null:FC.clamp(n('scenarioPurchaseQualifyingDebtPctNew')/100,0,1)};
      if(isPurchase(resolved.mode)&&($('scenarioPropertyUseNew')?.value==='non-main'||resolved.tax?.enabled===false)){
        resolved.purchaseRules.hraRemainingMonths=0;
        resolved.purchaseRules.qualifyingInterestFraction=0;
      }
    }else{
      if(args.sourceMode==='imported'&&rawSource.commonInvestmentSchedule!=null){
        resolved.commonInvestmentSchedule=clone(rawSource.commonInvestmentSchedule);
      }else resolved.commonMonthlyInvestment=nonNegative(rawSource.commonMonthlyInvestment);
      const rawFallback=rawSource.box3?.debtFallbackDestination??rawSource.box3?.box3DebtFallbackDestination??resolved.box3?.debtFallbackDestination;
      resolved.box3={...(resolved.box3||{}),debtFallbackDestination:['invest','savings','consume'].includes(rawFallback)?rawFallback:'invest'};
    }
    return resolved;
  };

  FC.mortgageSchedule=function(args={}){
    if(!activeScenario||!isPurchase(activeScenario.config.mode))return originalMortgage(args);
    const rules=activeScenario.config.purchaseRules||{},tax={...(args.tax||{})};
    if(isNonMain(rules)){tax.enabled=false;tax.hraRemainingMonths=0;tax.qualifyingInterestFraction=0;tax.wozValue=0;}
    else{if(rules.hraRemainingMonths!=null)tax.hraRemainingMonths=Math.max(0,Math.round(Number(rules.hraRemainingMonths)||0));if(rules.qualifyingInterestFraction!=null)tax.qualifyingInterestFraction=FC.clamp(Number(rules.qualifyingInterestFraction)||0,0,1);}
    return originalMortgage({...args,tax});
  };

  function propertyContext(config,callIndex,flowsLength){
    if(!isPurchase(config.mode)||!isNonMain(config.purchaseRules))return null;
    if(config.mode==='buy-rent'&&callIndex!==0)return null;
    const d=config.mode==='buy-rent'?config.buyRent:config.downpayment,down=config.mode==='buy-rent'?d?.downPayment:(callIndex===0?d?.downA:d?.downB);
    const funding=calculateScenarioPurchase2026({housePrice:d?.price,downPayment:down,availableSavings:config.box3?.savings,baseCosts:d?.purchaseCosts,transferTaxMode:config.purchaseRules?.transferTaxMode,manualTransferTax:config.purchaseRules?.manualTransferTax,appraisedValue:config.purchaseRules?.appraisedValue,nhgMode:config.purchaseRules?.nhgMode,buyerAge:config.purchaseRules?.buyerAge,starterMainResidence:config.purchaseRules?.starterMainResidence,starterExemptionUnused:config.purchaseRules?.starterExemptionUnused,qualifyingEnergyExpenditure:config.purchaseRules?.qualifyingEnergyExpenditure,acquisitionYear:config.startYear});
    if(!funding.valid)return null;
    const debt=originalMortgage({balance:funding.mortgageProceeds,annualRatePct:d?.mortgageRatePct,fixedRateMonths:d?.fixedRateMonths,resetRatePct:d?.resetRatePct,termYears:d?.mortgageYears,type:d?.mortgageType,months:flowsLength,startYear:config.startYear,startMonth:config.startMonth,tax:{enabled:false,hraRemainingMonths:0,qualifyingInterestFraction:0,wozValue:0}});
    return{startValue:nonNegative(d?.wozValue||d?.price),growthPct:finite(config.homeGrowthPct,0),startDebt:funding.mortgageProceeds,debtRows:debt.rows};
  }

  FC.simulateInvestmentFlows=function(args={}){
    if(!activeScenario)return originalSim(args);
    const {config}=activeScenario,base=Array.isArray(args.flows)?args.flows:[],idx=activeScenario.investmentCall++;
    const common=nonNegative(config.commonMonthlyInvestment);
    const deposits=config.commonInvestmentSchedule?scheduledContributions(config.commonInvestmentSchedule,args.startMonth,base.length):null;
    const flows=base.map((v,i)=>nonNegative(v)+(deposits?deposits[i]:common));
    const property=propertyContext(activeScenario.config,idx,flows.length)||{};
    const result=simulateInvestmentFlowsStage91({...args,flows},property);
    activeScenario.ledgers.push(clone(result));
    return result;
  };

  SC.runScenario=function(config={}){
    const c=clone(config),rules=c.purchaseRules||{};
    if(c.commonInvestmentSchedule!=null&&!validSchedule(c.commonInvestmentSchedule))return invalidScenario('Refresh the imported investment phases or enter a fixed monthly contribution.',c.mode);
    if(c.stage91MissingDebtFallback)return invalidScenario('Choose where the Box 3 debt repayment budget goes after the debt is repaid.',c.mode);
    if(isPurchase(c.mode)&&c.tax?.enabled!==false&&!isNonMain(rules)){
      if(rules.hraRemainingMonths==null||!Number.isFinite(Number(rules.hraRemainingMonths)))return invalidScenario('Comparison unavailable: enter the remaining mortgage-interest deduction years for the planned purchase.',c.mode);
      if(rules.qualifyingInterestFraction==null||!Number.isFinite(Number(rules.qualifyingInterestFraction)))return invalidScenario('Comparison unavailable: enter the percentage of the planned mortgage debt that qualifies for Box 1 mortgage-interest deduction.',c.mode);
    }
    const prev=activeScenario;activeScenario={config:c,investmentCall:0,ledgers:[]};
    try{const result=originalRun(c);return{...result,stage91Ledgers:activeScenario.ledgers};}finally{activeScenario=prev;}
  };
  Object.defineProperty(SC,'__stage91Patched',{value:true,enumerable:false});
  SC.__stage91OriginalCalculateScenarioPurchase2026=originalCalcPurchase;
}

function installNextEuroPatches(){
  if(!NE||NE.__stage91Patched)return;
  NE.findAllBreakEvenReturns=findAllBreakEvenReturns;
  NE.findBreakEvenReturn=function(baseConfig={},options={}){return findAllBreakEvenReturns(baseConfig,options);};
  NE.findBreakEven=function(baseConfig={},options={}){const r=findAllBreakEvenReturns(baseConfig,{...options,amount:options.extraMonthly??options.amount});if(!r.valid)return{status:'invalid',reason:r.reason,extraMonthly:nonNegative(options.extraMonthly??options.amount)};if(!r.crossings.length)return{status:'none',extraMonthly:r.amount,range:r.range,leader:r.leader,leaderRanges:r.leaderRanges,low:r.low,high:r.high};return{status:r.crossings.length>1?'multiple':'found',extraMonthly:r.amount,breakEvenReturnPct:r.crossings[0].rate,breakEvenReturnsPct:r.breakEvens,crossings:r.crossings,leaderRanges:r.leaderRanges,range:r.range};};
  function applyNextEuroTreatments(baseConfig={},options={}){const domHra=typeof document!=='undefined'?document.getElementById('nextEuroHraTreatment')?.value:'';const domBox=typeof document!=='undefined'?document.getElementById('nextEuroBox3Treatment')?.value:'';const hra=options.hraTreatment||domHra||'planner',box3Mode=options.box3Treatment||domBox||'planner',cfg=clone(baseConfig);cfg.tax={...(cfg.tax||{})};cfg.box3={...(cfg.box3||{})};if(hra==='on')cfg.tax.enabled=true;else if(hra==='off')cfg.tax.enabled=false;if(box3Mode==='current')cfg.box3.mode='current';else if(box3Mode==='none')cfg.box3.mode='none';return cfg;}
  NE.applyNextEuroTreatments=applyNextEuroTreatments;
  NE.analyseNextEuro=function(baseConfig={},options={}){const adjusted=applyNextEuroTreatments(baseConfig,options);const amount=nonNegative(options.amount??options.extraMonthly??adjusted.mortgageInvest?.extraMonthly??500),years=Math.max(1,finite(options.years,adjusted.horizonYears??10)),assumedReturnPct=finite(options.assumedReturnPct??options.selectedReturnPct,adjusted.investmentReturnPct??5),quickAmounts=Array.isArray(options.quickAmounts??options.amounts)?(options.quickAmounts??options.amounts):[250,500,1000],main=findAllBreakEvenReturns(adjusted,{...options,amount,years}),selected=NE.evaluate(adjusted,{extraMonthly:amount,years,returnPct:assumedReturnPct}),quick=quickAmounts.map(x=>{const a=nonNegative(x),be=a===amount?main:findAllBreakEvenReturns(adjusted,{...options,amount:a,years}),current=a===amount?selected:NE.evaluate(adjusted,{extraMonthly:a,years,returnPct:assumedReturnPct});return{amount:a,breakEven:be.breakEven,breakEvens:be.breakEvens,crossings:be.crossings,leaderRanges:be.leaderRanges,valid:be.valid,difference:current.difference,winner:current.leader==='invest'?'Invest':current.leader==='repay'?'Repay':current.leader==='tie'?'Tie':'Unavailable',current,crossover:be.valid?(be.crossings.length?{status:be.crossings.length>1?'multiple':'found',breakEvenReturnPct:be.breakEven,breakEvenReturnsPct:be.breakEvens}:{status:'none',leader:be.leader}):{status:'invalid'}};});return{main,amount,extraMonthly:amount,years,assumedReturnPct,selectedReturnPct:assumedReturnPct,difference:selected.difference,winner:selected.leader==='invest'?'Invest':selected.leader==='repay'?'Repay':selected.leader==='tie'?'Tie':'Unavailable',selected,quick,adjustedConfig:adjusted,leaderRanges:main.leaderRanges};};
  NE.analyze=function(baseConfig={},options={}){const r=NE.analyseNextEuro(baseConfig,options);return{extraMonthly:r.extraMonthly,selectedReturnPct:r.selectedReturnPct,selected:r.selected,breakEven:NE.findBreakEven(baseConfig,{...options,extraMonthly:r.extraMonthly,years:r.years}),quick:r.quick};};
  Object.defineProperty(NE,'__stage91Patched',{value:true,enumerable:false});
}

function browserBoot(){
  if(typeof document==='undefined')return;
  const $=id=>document.getElementById(id),engine=$('decisionEngine');if(!engine)return;
  let restoring=false,sourceChanging=false;
  const css=document.createElement('style');css.textContent=`.stage91-grid{margin-top:12px}.stage91-source{font-size:10px;color:var(--secondary)}.stage91-live{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}#decisionEngine .section-note,#decisionEngine .inline,#decisionEngine .foot{color:var(--secondary)}.stage91-warning{margin-top:12px}`;document.head.appendChild(css);

  const rules=$('scenarioPurchaseRulesNew')?.querySelector('.inner-fold-body');
  if(rules&&!$('scenarioPurchaseEligibilityStage91')){const block=document.createElement('div');block.id='scenarioPurchaseEligibilityStage91';block.className='grid3 advanced-grid stage91-grid';block.innerHTML=`<div class="field"><label for="scenarioPurchaseQualifyingDebtPctNew">What percentage of this mortgage qualifies for tax relief?</label><input id="scenarioPurchaseQualifyingDebtPctNew" type="number" min="0" max="100" step="1" placeholder="Enter 0–100"><p class="inline">Enter 80 if €240,000 of €300,000 qualifies. Enter 100 only if the whole mortgage qualifies.</p><p class="stage91-source scenario-source-tag" data-source-for="scenarioPurchaseQualifyingDebtPctNew"></p></div><div class="field"><label for="scenarioPurchaseHraYearsNew">How many years of mortgage tax relief do you have left?</label><input id="scenarioPurchaseHraYearsNew" type="number" min="0" max="30" step="0.5" placeholder="Enter 0–30"><p class="inline">Enter 25 if you have used 5 of 30 eligible years. Include earlier years when refinancing.</p><p class="stage91-source scenario-source-tag" data-source-for="scenarioPurchaseHraYearsNew"></p></div><div class="field"><label for="scenarioQualifyingEnergySpendNew">How much are you borrowing for eligible energy improvements? (€)</label><input id="scenarioQualifyingEnergySpendNew" type="number" min="0" step="500" value="0"><p class="inline">Required for the enhanced NHG route. Every amount above the standard NHG ceiling must be supported by qualifying energy expenditure.</p><p class="stage91-source scenario-source-tag" data-source-for="scenarioQualifyingEnergySpendNew"></p></div>`;rules.prepend(block);}

  const starting=$('scenarioStartingDataCard');
  if(starting&&!$('scenarioEconomicInputsStage91')){
    const block=document.createElement('div');
    block.id='scenarioEconomicInputsStage91';
    block.className='grid2 advanced-grid stage91-grid';
    block.innerHTML=`<div class="field">
      <div id="scenarioInvestmentPhases" class="inline hidden"></div>
      <label for="scenarioCommonMonthlyInvestmentFresh">Monthly investment in both options (€)</label>
      <input id="scenarioCommonMonthlyInvestmentFresh" type="text" inputmode="decimal" class="ux-flex-number" data-flex-number="1" data-flex-min="0" placeholder="Enter amount" aria-describedby="scenarioInvestmentHelp" required>
      <p class="inline" id="scenarioInvestmentHelp"></p>
      <p class="stage91-source scenario-source-tag" data-source-for="scenarioCommonMonthlyInvestmentFresh">Choose a Scenario source</p>
    </div>
    <div class="field"><label for="scenarioDebtFallbackFresh">Where should the monthly payment go once your Box 3 debt is repaid?</label><select id="scenarioDebtFallbackFresh" aria-describedby="scenarioDebtFallbackHelp"><option value="">No monthly repayment</option><option value="invest">Investments</option><option value="savings">Savings / cash</option><option value="consume">Stop allocating / spending</option></select><p class="inline" id="scenarioDebtFallbackHelp"></p><p class="stage91-source scenario-source-tag" data-source-for="scenarioDebtFallbackFresh">Choose a Scenario source</p></div>`;
    // Keep the shared deposit independent of the optional tax settings.
    $('scenarioDebtRepaymentSourceFresh').closest('.field').after(block.lastElementChild);
    block.className='stage91-grid shared-investment';
    block.classList.toggle('hidden',!document.querySelector('input[name="scenarioDataSource"]:checked'));
    $('scenarioMonthlyBudgetNew').closest('.card').querySelector('.section-head').after(block);
    block.insertAdjacentHTML('beforeend','<p id="monthlySplit" class="inline" aria-live="polite"></p>');
  }

  if(!$('stage91Box3Estimate')){const note=document.createElement('div');note.id='stage91Box3Estimate';note.className='callout warn stage91-warning';note.innerHTML='<strong>Box 3 estimate.</strong> The model applies the published 2026 parameters but does not reproduce every statutory intermediate rounding step. Small euro-level differences from an official assessment are possible.';const target=$('scenarioTaxNoteNew');target?.insertAdjacentElement('afterend',note);}
  function addSettlementNote(targetId,modeId){
    const target=$(targetId),mode=$(modeId);
    if(!target||!mode||$(modeId+'Settlement'))return;
    const note=document.createElement('p');
    note.id=modeId+'Settlement';
    note.className='inline';
    note.textContent='We assume provisional Box 3 tax is paid in December, before the next 1 January snapshot.';
    target.insertAdjacentElement('afterend',note);
  }
  function syncSettlementNotes(){
    for(const id of ['box3Mode','scenarioBox3ModeFresh']){
      $(id+'Settlement')?.classList.toggle('hidden',$(id)?.value!=='current');
    }
  }
  addSettlementNote('investmentResultDisclaimer','box3Mode');
  addSettlementNote('scenarioVerdictNew','scenarioBox3ModeFresh');
  $('box3Mode')?.addEventListener('change',syncSettlementNotes);
  if(!$('stage91ScopeWarning')){const note=document.createElement('div');note.id='stage91ScopeWarning';note.className='callout warn stage91-warning';note.innerHTML='Tax estimate: employees below AOW age, simple cases only. <button type="button" class="info-button" id="stage91ScopeInfo" aria-expanded="false" aria-controls="stage91ScopePanel" aria-label="More about the Box 1 tax scope">ⓘ</button><span id="stage91ScopePanel" class="info-panel" role="region" aria-labelledby="stage91ScopeInfo">Automatic Box 1 calculations cover the pre-AOW standard employment-income profile used by this planner. AOW-age rates, complex fiscal-partner allocations, transitional own-home debt, foreign tax positions and other specialist profiles require professional calculation.</span>';engine.prepend(note);}
  if(!$('stage91Live')){const live=document.createElement('div');live.id='stage91Live';live.className='stage91-live';live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');engine.appendChild(live);}

  const common=$('scenarioCommonMonthlyInvestmentFresh');
  function readInvestmentSchedule(){
    if(!root.InputIntegrity.validateRoots(['#phaseList']).valid)return null;
    const phases=Array.from(document.querySelectorAll('#phaseList .phase-card'),card=>{
      const read=name=>card.querySelector(`[data-field="${name}"]`).value;
      return{months:Math.round(Number(read('years'))*12),monthlyInvest:Number(read('monthlyInvest')),
        annualBonus:Number(read('annualBonus')),bonusDest:read('bonusDest')};
    });
    const schedule={bonusMonth:Number($('bonusMonth').value),phases};
    return validSchedule(schedule)?schedule:null;
  }
  function setTag(id,text){const t=document.querySelector(`[data-source-for="${id}"]`);if(t)t.textContent=text==='Entered here'?'':text==='Imported snapshot'?'Copied from your plan':text;}
  function depositSummary(schedule){
    const month=Number($('scenarioStartMonthFresh').value),year=Number($('scenarioStartYearFresh').value);
    const years=Number($('scenarioHorizonNew').value);
    if(!Number.isInteger(years)||years<1||years>40||!Number.isInteger(year)||year<2020||year>2100||!month)return '';
    const flows=scheduledContributions(schedule,month,years*12);
    const count=flows.filter(value=>value>0).length;
    if(!count)return 'No investment deposits during this comparison. ';
    const last=month-1+flows.findLastIndex(value=>value>0);
    const end=$('bonusMonth').options[last%12].textContent+' '+(year+Math.floor(last/12));
    return count===1?`One deposit in ${end}. `:`${count} deposits through ${end}. `;
  }
  function overrideSummary(){
    const months=Number($('scenarioHorizonNew').value)*12,start=Number($('scenarioStartMonthFresh').value);
    if(!Number.isInteger(months)||months<1||months>480||!Number.isInteger(start)||start<1||start>12)return '';
    const bonuses={...importedSchedule,phases:importedSchedule.phases.map(p=>({...p,monthlyInvest:0}))};
    const total=scheduledContributions(bonuses,start,months).reduce((a,b)=>a+b,0);
    const planned=scheduledContributions(importedSchedule,start,months).reduce((sum,value)=>sum+value,0);
    const difference=Number(common.value)*months-planned;
    const change=Math.abs(difference)<.005?'Total deposits stay the same':`Total deposits ${difference>0?'rise':'fall'} by ${OI.formatClosingCash(Math.abs(difference))}`;
    return ` Your fixed monthly amount replaces the imported schedule for the whole comparison, leaving out ${OI.formatClosingCash(total)} in planned bonuses. ${change} over ${months/12} years. Clear this amount to restore your imported investment periods and bonuses.`;
  }
  function showContributions(){
    const display=$('scenarioInvestmentPhases'),help=$('scenarioInvestmentHelp');
    const fixed=Boolean(common.value.trim());
    const useSchedule=importedSchedule&&!fixed;
    display.replaceChildren();
    display.classList.toggle('hidden',!useSchedule);
    common.required=!importedSchedule;
    common.dataset.optional=String(Boolean(importedSchedule));
    common.placeholder=importedSchedule?'Leave blank to use phases':'Enter amount';
    common.labels[0].textContent=importedSchedule?'Use a fixed monthly investment in both options instead (€, optional)':'Monthly investment in both options (€)';
    if(useSchedule){
      const title=document.createElement('strong');
      title.textContent='Investment deposits in both strategies';
      display.append(title);
      const month=$('bonusMonth').options[importedSchedule.bonusMonth-1].textContent;
      let start=1;
      for(const phase of importedSchedule.phases){
        const line=document.createElement('div'),end=start+phase.months-1,bonus=investedBonus(phase);
        line.textContent=`Months ${start}–${end} · ${OI.formatClosingCash(phase.monthlyInvest)}/month`+(bonus?` + ${OI.formatClosingCash(bonus)} each ${month}`:'');
        display.append(line);
        start=end+1;
      }
      help.textContent=depositSummary(importedSchedule)+'Deposits stop after the last phase. Enter a fixed amount to invest every month for the whole comparison without bonuses. Mortgage overpayments are separate.';
      setTag(common.id,'Copied from your plan');
    }else{
      const missingSchedule=fixed&&!importedSchedule&&$('scenarioSourceImported').checked;
      help.textContent='Enter what you invest each month in both options, excluding bonuses and any extra money you are comparing. Enter 0 if you invest nothing regularly.'
        +(importedSchedule?overrideSummary():'')
        +(missingSchedule?' The copied figures have no end date for deposits. Check the dates in Investing, then choose “Update from my plan”.':'');
      if(importedSchedule)setTag(common.id,'Fixed amount entered here');
    }
  }
  for(const event of ['input','change']){
    common.addEventListener(event,()=>{
      if(!importedSchedule)setTag(common.id,'Entered here');
      showContributions();
    });
    for(const id of ['scenarioStartMonthFresh','scenarioStartYearFresh','scenarioHorizonNew']){
      $(id).addEventListener(event,showContributions);
    }
  }

  function refreshStage91Imported(){
    const fallback=$('scenarioDebtFallbackFresh');
    // Even a single flat phase has an end date. Only a fixed override spans the full comparison.
    importedSchedule=readInvestmentSchedule();
    common.value='';
    setTag(common.id,importedSchedule?'Copied from your plan':'Correct the phase inputs and refresh, or enter an independent amount.');
    showContributions();
    if(fallback){const v=$('box3DebtFallbackDestination')?.value;fallback.value=['invest','savings','consume'].includes(v)?v:'';setTag(fallback.id,'Copied from your plan');}
    const useOpeningBalances=$('startMonth')?.value==='1'||$('assumePlanStartAsJan1')?.checked;
    const balances=[
      ['firstJan1Portfolio','startPortfolio','scenarioFirstJan1PortfolioFresh'],
      ['firstJan1Savings','box3Savings','scenarioFirstJan1SavingsFresh'],
      ['firstJan1Debt','box3Debt','scenarioFirstJan1DebtFresh']
    ];
    balances.forEach(([historical,opening,to])=>{
      const dest=$(to);
      if(dest)dest.value=$(useOpeningBalances?opening:historical)?.value||'';
    });
  }
  function resetStage91Fresh(){importedSchedule=null;common.value='';showContributions();const fallback=$('scenarioDebtFallbackFresh');if(fallback)fallback.value='';['scenarioPurchaseQualifyingDebtPctNew','scenarioPurchaseHraYearsNew'].forEach(id=>{if($(id))$(id).value='';});if($('scenarioQualifyingEnergySpendNew'))$('scenarioQualifyingEnergySpendNew').value='0';setTag('scenarioCommonMonthlyInvestmentFresh','Entered here');setTag('scenarioDebtFallbackFresh','Entered here');}
  function showMonthlySplit(){
    const line=$('monthlySplit'),extra=$('scenarioExtraMonthlyNew');
    line.textContent='';
    if($('comparisonType').value!=='mortgage-invest'||!extra.value||!common.value.trim())return;
    if(!root.InputIntegrity.validateControl(common).valid||!root.InputIntegrity.validateControl(extra).valid)return;
    const base=Number(common.value),amount=Number(extra.value);
    if(!Number.isFinite(base+amount)||amount<=0)return;
    const money=n=>n.toLocaleString('en-GB',{style:'currency',currency:'EUR',minimumFractionDigits:0});
    const first=document.createElement('span'),second=document.createElement('span');
    first.textContent='Invest more: '+money(base+amount)+' per month in investments.';
    second.textContent='Repay faster: '+money(base)+' in investments and '+money(amount)+' extra towards the mortgage each month.';
    line.replaceChildren('At the start of the comparison',first,second);
  }
  function syncRequirements(){
    showMonthlySplit();
    syncSettlementNotes();
    const fallback=$('scenarioDebtFallbackFresh');
    if(fallback){
      const active=Number($('scenarioDebtRepaymentFresh')?.value)>0;
      fallback.required=active;

      if(active&&!fallback.value&&$('advancedBox3Comparison'))$('advancedBox3Comparison').open=true;
      fallback.options[0].textContent=active?'Choose destination':'No monthly repayment';
      $('scenarioDebtFallbackHelp').textContent=active
        ?'Choose where unused monthly repayments go in Scenarios and Next €.'
        :'Optional. This setting has no effect without a monthly repayment.';
    }
    const purchase=isPurchase($('comparisonType')?.value),e=$('scenarioQualifyingEnergySpendNew'),energy=$('scenarioPurchaseNhgModeNew')?.value==='energy';
    if(e){e.required=purchase&&energy;e.disabled=!purchase||!energy;if(!energy)e.value='0';}}

  function captureControls(){const values={};document.querySelectorAll('#tab-scenarios input,#tab-scenarios select').forEach(el=>{if(!el.id&&el.name!=='scenarioDataSource')return;const key=el.id||`name:${el.name}:${el.value}`;values[key]=(el.type==='checkbox'||el.type==='radio')?{kind:'checked',value:Boolean(el.checked)}:{kind:'value',value:String(el.value??'')};});const provenance={};document.querySelectorAll('.scenario-source-tag[data-source-for]').forEach(t=>provenance[t.dataset.sourceFor]=t.textContent||'');return{version:2,explicitStarterHistory:true,importedSchedule,sourceMode:document.querySelector('input[name="scenarioDataSource"]:checked')?.value||null,values,provenance,activeConfig:root.__DIMP_ACTIVE_SCENARIO_CONFIG?clone(root.__DIMP_ACTIVE_SCENARIO_CONFIG):null,canonical:root.__DIMP_CANONICAL_COMPARISON?clone(root.__DIMP_CANONICAL_COMPARISON):null,savedAt:new Date().toISOString()};}
  function saveSnapshot(){if(restoring||!document.querySelector('input[name="scenarioDataSource"]:checked'))return;try{localStorage.setItem(SNAPSHOT_KEY,JSON.stringify(captureControls()));}catch(_){}}
  function applyValues(payload){
    // Selecting Imported initially copies live values. A saved comparison from
    // before rate changes existed always used a constant rate on that loan.
    engine.querySelectorAll('[data-rate-partner]').forEach(el=>{
      if(!payload.values?.[el.id])el.value='';
    });
    // Retain the payment convention used when older comparisons were saved.
    if(!payload.values?.scenarioPurchaseSnapshot)$('scenarioPurchaseSnapshot').value='';
    // Older comparisons saved these fields independently, including the
    // untouched defaults. Retain a custom comparison if its values differ.
    if(!payload.values?.nextEuroSeparate){
      $('nextEuroSeparate').checked=[['nextEuroAmount','scenarioExtraMonthlyNew'],['nextEuroYears','scenarioHorizonNew'],['nextEuroReturn','scenarioReturnNew']]
        .some(([id,source])=>{
          const value=payload.values?.[id]?.value;
          return value!=null&&value!==$(id).defaultValue&&value!==payload.values?.[source]?.value;
        });
    }
    // A legacy joint import copied a computed transfer-tax amount as a manual amount.
    // If the source buyer's history is unresolved, require a refreshed or re-entered amount.
    if(!payload.explicitStarterHistory&&payload.sourceMode==='imported'&&
       payload.values?.scenarioBuyingWithNew?.value==='one'&&
       ['purchaseBuyerAUsed','purchaseBuyerBUsed'].some(id=>!$(id).disabled&&(!$(id).value||$(id).value==='unknown'))){
      if(payload.values.scenarioJointTransferTaxNew)payload.values.scenarioJointTransferTaxNew.value='';
    }
    const policy=$('scenarioBudgetPolicy');
    if(policy&&!payload.values?.scenarioBudgetPolicy)policy.value=payload.version===1?'variable':'fixed';
    Object.entries(payload?.values||{}).forEach(([key,entry])=>{let el=null;if(key.startsWith('name:')){const [,name,value]=key.split(':');el=document.querySelector(`input[name="${name}"][value="${value}"]`);}else el=$(key);if(!el||!entry)return;if(key==='scenarioStarterUnusedNew')el.value=root.PlannerState.restoredHistory(key,entry,payload.explicitStarterHistory===true).value;else if(entry.kind==='checked')el.checked=Boolean(entry.value);else el.value=String(entry.value??'');});Object.entries(payload?.provenance||{}).forEach(([id,text])=>setTag(id,text));}
  function fireUpdate(){const el=$('scenarioReturnNew')||$('scenarioHorizonNew');el?.dispatchEvent(new Event('change',{bubbles:true}));}
  function restoreSnapshot(){
    let payload;
    try{payload=JSON.parse(localStorage.getItem(SNAPSHOT_KEY)||'null');}catch(_){return false;}
    if(!['imported','fresh'].includes(payload?.sourceMode))return false;
    const radio=document.querySelector(`input[name="scenarioDataSource"][value="${payload.sourceMode}"]`);
    restoring=true;
    try{
      radio.checked=true;
      radio.dispatchEvent(new Event('change',{bubbles:true}));
      common.value='';
      applyValues(payload);
      // A v1 snapshot only saved a flat contribution. Never infer its phases
      // from today's Investment tab, even if the old amount was blank.
      const imported=payload.sourceMode==='imported';
      importedSchedule=imported&&payload.version===2&&validSchedule(payload.importedSchedule)?payload.importedSchedule:null;
      if(imported&&payload.version!==2)setTag(common.id,'This saved comparison uses one fixed amount. Choose “Update from my plan” to copy your investment periods.');
      if(imported&&payload.importedSchedule&&!importedSchedule)setTag(common.id,'Saved investment phases are invalid. Refresh or enter a fixed amount.');
      showContributions();
      syncRequirements();
      fireUpdate();
      const live=$('stage91Live');if(live)live.textContent=`Your saved comparison has been restored with the figures you last used.`;
    }finally{restoring=false;}
    return true;
  }

  document.querySelectorAll('input[name="scenarioDataSource"]').forEach(r=>r.addEventListener('change',()=>{if(restoring)return;sourceChanging=true;try{if(r.checked&&r.value==='imported')refreshStage91Imported();else if(r.checked&&r.value==='fresh')resetStage91Fresh();syncRequirements();fireUpdate();saveSnapshot();}finally{sourceChanging=false;}}));
  $('scenarioRefreshImport')?.addEventListener('click',()=>{if(restoring)return;refreshStage91Imported();syncRequirements();fireUpdate();saveSnapshot();const live=$('stage91Live');if(live)live.textContent='Figures updated from your plan.';});
  function saveAfterEdit(){
    // Restoration dispatches changes before the late property controls mount.
    // Queuing a save then would overwrite their saved values with defaults.
    if(restoring||sourceChanging)return;
    queueMicrotask(()=>{syncRequirements();saveSnapshot();});
  }
  engine.addEventListener('input',saveAfterEdit);
  engine.addEventListener('change',saveAfterEdit);

  syncRequirements();const restored=restoreSnapshot();if(!restored){const selected=document.querySelector('input[name="scenarioDataSource"]:checked');if(selected?.value==='imported')refreshStage91Imported();else if(selected?.value==='fresh')resetStage91Fresh();syncRequirements();fireUpdate();saveSnapshot();}
}

installCorePatches();installNextEuroPatches();
if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',browserBoot,{once:true});else browserBoot();}

return{VERSION,SNAPSHOT_KEY,enhancedNhgRequirement,nhg2026,calculateScenarioPurchase2026,simulateInvestmentFlowsStage91,findAllBreakEvenReturns,invalidScenario,contributionRows,installCorePatches,installNextEuroPatches,browserBoot};
});
