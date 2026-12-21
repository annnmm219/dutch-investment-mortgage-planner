(function(root,factory){
  const FC=typeof module==='object'&&module.exports?require('./finance-core.js'):root.FinanceCore;
  const PR=typeof module==='object'&&module.exports?require('./purchase-rules.js'):root.PurchaseRules;
  const OI=typeof module==='object'&&module.exports?require('./output-integrity.js'):root.OutputIntegrity;
  const Policy2026=typeof module==='object'&&module.exports?require('./policy-2026.js'):root.Policy2026;
  const api=factory(FC,PR,OI,Policy2026);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ScenarioCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(FC,PR,OI,Policy2026){
'use strict';
if(!FC)throw new Error('FinanceCore is required by ScenarioCore');
if(!PR)throw new Error('PurchaseRules is required by ScenarioCore');
if(!OI)throw new Error('OutputIntegrity is required by ScenarioCore');
if(!Policy2026)throw new Error('Policy2026 is required by ScenarioCore');
const POLICY=Policy2026.VALUES;

const nonNegative=v=>Math.max(0,Number(v)||0);
const optionalNonNegative=v=>v==null||v===''?null:nonNegative(v);
const sum=a=>a.reduce((s,x)=>s+(Number(x)||0),0);
const FUNDING_TOLERANCE=.005;
const INPUT_SOURCE_MODES=Object.freeze({IMPORTED:'imported',FRESH:'fresh'});

function isPurchaseMode(mode){return mode==='buy-rent'||mode==='downpayment'}

function rateChange(loan={}){
  if(loan?.fixedRateMonths==null&&loan?.resetRatePct==null)return{};
  return{fixedRateMonths:loan.fixedRateMonths,resetRatePct:loan.resetRatePct};
}

function scenarioInputData(raw={}){
  return{
    startYear:Number(raw.startYear)||2026,
    startMonth:FC.clamp(Number(raw.startMonth)||1,1,12),
    investmentReturnPct:Number(raw.investmentReturnPct)||0,
    startPortfolio:nonNegative(raw.startPortfolio),
    mortgageType:raw.mortgageType==='linear'?'linear':'annuity',
    mortgage:{
      ...rateChange(raw.mortgage),
      balance:nonNegative(raw.mortgage?.balance),
      ratePct:Math.max(0,Number(raw.mortgage?.ratePct)||0),
      years:Math.max(1,Number(raw.mortgage?.years)||30)
    },
    tax:{...(raw.tax||{})},
    box3:{...(raw.box3||{})}
  };
}

function resolveScenarioInputSource({sourceMode,plannerData={},freshData={},scenarioConfig={}}={}){
  if(!Object.values(INPUT_SOURCE_MODES).includes(sourceMode))throw new RangeError('Choose imported or fresh scenario data before calculating.');
  const source=scenarioInputData(sourceMode===INPUT_SOURCE_MODES.IMPORTED?plannerData:freshData);
  const purchase=isPurchaseMode(scenarioConfig.mode);
  return{
    ...scenarioConfig,
    startYear:source.startYear,
    startMonth:source.startMonth,
    investmentReturnPct:scenarioConfig.investmentReturnPct==null?source.investmentReturnPct:scenarioConfig.investmentReturnPct,
    startPortfolio:source.startPortfolio,
    mortgageType:purchase?scenarioConfig.mortgageType:source.mortgageType,
    mortgage:purchase?(scenarioConfig.mortgage||{balance:0,ratePct:0,years:30}):source.mortgage,
    tax:purchase?(scenarioConfig.tax||{}):source.tax,
    box3:source.box3,
    inputSource:sourceMode
  };
}

function purchaseSourcesAndUses({propertyPrice=0,transactionCosts=0,buyerCashTowardPrice=0,availableSavings=0}={}){
  const price=nonNegative(propertyPrice);
  const costs=nonNegative(transactionCosts);
  const cashTowardPrice=nonNegative(buyerCashTowardPrice);
  const savings=nonNegative(availableSavings);
  const mortgageProceeds=Math.max(0,price-cashTowardPrice);
  const buyerCashForCosts=costs;
  const {totalBuyerCash,fundingShortfall:shortfall,remainingSavings}=PR.closingCash({
    availableSavings:savings,baseCosts:costs,downPayment:cashTowardPrice
  });
  const totalUses=price+costs;
  const totalSources=mortgageProceeds+totalBuyerCash;
  const identityDifference=totalSources-totalUses;
  const errors=[];
  if(price<=0)errors.push({code:'property-price-required',message:'Enter a property price greater than zero.'});
  if(cashTowardPrice>price+FUNDING_TOLERANCE)errors.push({code:'buyer-cash-exceeds-price',message:`Buyer cash toward the purchase price exceeds the property price by ${(cashTowardPrice-price).toFixed(2)}.`});
  if(shortfall>FUNDING_TOLERANCE)errors.push({code:'purchase-cash-shortfall',message:`Starting savings are ${shortfall.toFixed(2)} below the buyer cash required for the purchase price contribution and transaction costs.`});
  if(Math.abs(identityDifference)>FUNDING_TOLERANCE)errors.push({code:'sources-uses-mismatch',message:`Purchase sources and uses differ by ${Math.abs(identityDifference).toFixed(2)}.`});
  return{
    valid:errors.length===0,
    propertyPrice:price,
    transactionCosts:costs,
    totalUses,
    mortgageProceeds,
    buyerCashTowardPrice:cashTowardPrice,
    buyerCashForCosts,
    totalBuyerCash,
    totalSources,
    identityDifference,
    availableSavings:savings,
    remainingSavings,
    shortfall,
    errors
  };
}


function scenarioPurchaseFunding(S,d,buyerCashTowardPrice){
  if(!S.purchaseRules.enabled){
    const legacy=purchaseSourcesAndUses({propertyPrice:d.price,transactionCosts:d.purchaseCosts,buyerCashTowardPrice,availableSavings:d.cash});
    return{
      ...legacy,
      source:'legacy-explicit-total',
      appraisedValue:d.wozValue||d.price,
      baseCosts:d.purchaseCosts,
      transferTax:{amount:0,rate:null,mode:'legacy-total',requestedMode:'legacy-total',effectiveMode:'legacy-total',warning:''},
      transferTaxBase:d.price,
      nhg:{enabled:false,eligible:false,fee:0,warning:''},
      nhgFee:0,
      totalCosts:d.purchaseCosts,
      fundingShortfall:legacy.shortfall,
      funded:legacy.shortfall<=FUNDING_TOLERANCE,
      warnings:[]
    };
  }
  return PR.calculateScenarioPurchase2026({
    housePrice:d.price,
    downPayment:buyerCashTowardPrice,
    availableSavings:d.cash,
    baseCosts:d.purchaseCosts,
    transferTaxMode:S.purchaseRules.transferTaxMode,
    manualTransferTax:S.purchaseRules.manualTransferTax,
    appraisedValue:S.purchaseRules.appraisedValue,
    nhgMode:S.purchaseRules.nhgMode,
    buyerAge:S.purchaseRules.buyerAge,
    starterMainResidence:S.purchaseRules.starterMainResidence,
    starterExemptionUnused:S.purchaseRules.starterExemptionUnused,
    acquisitionYear:S.startYear,
    yearlyCanon:S.groundLeaseAnnual,
    groundRentBoughtOff:S.purchaseRules.groundRentBoughtOff===true,
    groundRentPerpetual:S.purchaseRules.groundRentPerpetual,
    notaryCapitalisedCanon:S.purchaseRules.notaryCapitalisedCanon,
    notaryTransferDate:S.purchaseRules.notaryTransferDate,
    propertyUse:S.purchaseRules.propertyUse,
    bindingOfferDate:S.purchaseRules.bindingOfferDate,
    qualifyingEnergyExpenditure:S.purchaseRules.qualifyingEnergyExpenditure,
    nhgNonEnergyCostStack:S.purchaseRules.nhgNonEnergyCostStack,
    purchaseType:S.purchaseRules.purchaseType
  });
}

function purchaseFundingReason(funding,label='Purchase'){
  const error=funding?.errors?.[0];
  if(error?.code==='purchase-cash-shortfall')return `${label}: you need ${OI.formatClosingCash(funding.fundingShortfall)} more in starting savings to complete the purchase.`;
  return `Comparison unavailable: ${label} funding is invalid. ${error?.message||'Review the property price, transaction costs, buyer cash and starting savings.'}`;
}

function allocateRemainingCash(S,amount){
  const remaining=nonNegative(amount);
  return S.upfrontCashTreatment==='savings'
    ?{portfolioAdd:0,startingSavings:remaining}
    :{portfolioAdd:remaining,startingSavings:0};
}

function result(name,v={}){
  return{
    name,
    net:Number(v.net)||0,
    invest:Number(v.invest)||0,
    savings:Number(v.savings)||0,
    box3Debt:Number(v.box3Debt)||0,
    financial:Number(v.financial)||0,
    equity:v.equity,
    mortgage:Number(v.mortgage)||0,
    interest:Number(v.interest)||0,
    mortTax:v.mortTax===null?null:Number(v.mortTax)||0,
    rent:Number(v.rent)||0,
    owner:Number(v.owner)||0,
    vve:Number(v.vve)||0,
    maintenance:Number(v.maintenance)||0,
    ownerTaxes:Number(v.ownerTaxes)||0,
    insurance:Number(v.insurance)||0,
    groundLease:Number(v.groundLease)||0,
    externalCashFlowFutureValue:Number(v.externalCashFlowFutureValue)||0,
    purchase:Number(v.purchase)||0,
    purchasePrice:Number(v.purchasePrice)||0,
    buyerCash:Number(v.buyerCash)||0,
    mortgageProceeds:Number(v.mortgageProceeds)||0,
    fundingDifference:Number(v.fundingDifference)||0,
    selling:Number(v.selling)||0,
    box3:Number(v.box3)||0,
    unsettledBox3:Number(v.unsettledBox3)||0,
    externalTax:Number(v.externalTax)||0,
    externalDebtRepayment:Number(v.externalDebtRepayment)||0,
    box3DebtInterest:Number(v.box3DebtInterest)||0,
    short:Number(v.short)||0,
    label:v.label||'Final comparable wealth',
    box3Years:v.yearBuckets||null
  };
}

function normalize(config={}){
  const months=Math.max(1,Math.round(Number(config.months)||((Number(config.horizonYears)||10)*12)));
  const rawBox3=config.box3||{};
  const box3={
    mode:rawBox3.mode??config.box3Mode??'none',
    taxPartners:FC.clamp(Number(rawBox3.taxPartners)||1,1,2),
    paySource:['savings','portfolio','external'].includes(rawBox3.paySource)?rawBox3.paySource:'savings',
    currentTaxRate:Number(rawBox3.currentTaxRate??POLICY.box3.taxRate),
    currentAllowance:nonNegative(rawBox3.currentAllowance??POLICY.box3.allowancePerPerson),
    currentNotional:Number(rawBox3.currentNotional??POLICY.box3.investmentDeemedRate),
    currentSavingsNotional:Number(rawBox3.currentSavingsNotional??POLICY.box3.savingsDeemedRate),
    currentDebtNotional:Number(rawBox3.currentDebtNotional??POLICY.box3.debtDeemedRate),
    currentDebtThreshold:nonNegative(rawBox3.currentDebtThreshold??POLICY.box3.debtThresholdPerPerson),
    firstJan1Portfolio:optionalNonNegative(rawBox3.firstJan1Portfolio),
    firstJan1Savings:optionalNonNegative(rawBox3.firstJan1Savings),
    firstJan1Debt:optionalNonNegative(rawBox3.firstJan1Debt),
    savings:nonNegative(rawBox3.savings??rawBox3.box3Savings),
    debt:nonNegative(rawBox3.debt??rawBox3.box3Debt),
    savingsReturnPct:Number(rawBox3.savingsReturnPct)||0,
    debtInterestPct:Number(rawBox3.debtInterestPct)||0,
    debtMonthlyRepayment:nonNegative(rawBox3.debtMonthlyRepayment??rawBox3.box3DebtMonthlyRepayment),
    debtRepaymentSource:rawBox3.debtRepaymentSource==='savings'?'savings':'external',
    debtFallbackDestination:['invest','savings','consume'].includes(rawBox3.debtFallbackDestination??rawBox3.box3DebtFallbackDestination)?(rawBox3.debtFallbackDestination??rawBox3.box3DebtFallbackDestination):'invest'
  };
  const rawTax=config.tax||{};
  const tax={
    enabled:rawTax.enabled!==false,
    calculationMode:rawTax.calculationMode||undefined,
    deductionRate:Math.max(0,Number(rawTax.deductionRate)||0),
    wozValue:nonNegative(rawTax.wozValue),
    box1IncomeBeforeOwnHome:rawTax.box1IncomeBeforeOwnHome==null?undefined:nonNegative(rawTax.box1IncomeBeforeOwnHome),
    box1Profile:rawTax.box1Profile,
    hraRemainingMonths:rawTax.hraRemainingMonths==null?null:Math.max(0,Math.round(Number(rawTax.hraRemainingMonths)||0)),
    qualifyingInterestFraction:FC.clamp(Number(rawTax.qualifyingInterestFraction??1)||0,0,1)
  };
  const rawPurchaseRules=config.purchaseRules||{};
  const purchaseRules={
    enabled:rawPurchaseRules.enabled===true,
    transferTaxMode:['main','starter','other-home','other-real-estate','manual'].includes(rawPurchaseRules.transferTaxMode)?rawPurchaseRules.transferTaxMode:'main',
    manualTransferTax:nonNegative(rawPurchaseRules.manualTransferTax),
    appraisedValue:optionalNonNegative(rawPurchaseRules.appraisedValue),
    nhgMode:['none','standard','energy'].includes(rawPurchaseRules.nhgMode)?rawPurchaseRules.nhgMode:'none',
    buyerAge:Number.isFinite(Number(rawPurchaseRules.buyerAge))?Number(rawPurchaseRules.buyerAge):35,
    starterMainResidence:rawPurchaseRules.starterMainResidence!==false,
    starterExemptionUnused:rawPurchaseRules.starterExemptionUnused!==false,
    propertyUse:rawPurchaseRules.propertyUse==='non-main'?'non-main':rawPurchaseRules.propertyUse==='main-residence'?'main-residence':null,
    purchaseType:rawPurchaseRules.purchaseType==='new-build'?'new-build':'existing-home',
    groundRentBoughtOff:rawPurchaseRules.groundRentBoughtOff===true,
    groundRentPerpetual:rawPurchaseRules.groundRentPerpetual||'dont-know',
    notaryCapitalisedCanon:rawPurchaseRules.notaryCapitalisedCanon,
    notaryTransferDate:rawPurchaseRules.notaryTransferDate||'',
    bindingOfferDate:rawPurchaseRules.bindingOfferDate||'',
    qualifyingEnergyExpenditure:nonNegative(rawPurchaseRules.qualifyingEnergyExpenditure),
    nhgNonEnergyCostStack:rawPurchaseRules.nhgNonEnergyCostStack,
    yearlyCanon:rawPurchaseRules.yearlyCanon,
    grossRentalIncomeAnnual:rawPurchaseRules.grossRentalIncomeAnnual,
    privateUseDays:rawPurchaseRules.privateUseDays,
    privateUseWozValue:rawPurchaseRules.privateUseWozValue,
    propertyUsePattern:rawPurchaseRules.propertyUsePattern||null,
    daysLet:rawPurchaseRules.daysLet,
    buildingDays:rawPurchaseRules.buildingDays,
    fixedTermLease:rawPurchaseRules.fixedTermLease===true,
    relatedPartyRent:rawPurchaseRules.relatedPartyRent===true,
    partOfBuilding:rawPurchaseRules.partOfBuilding===true,
    buyingWith:['alone','one','three'].includes(rawPurchaseRules.buyingWith)?rawPurchaseRules.buyingWith:'alone',
    jointManual:rawPurchaseRules.jointManual===true,
    ownedAtJan1:rawPurchaseRules.ownedAtJan1===true,
    ownedAllCalendarYear:rawPurchaseRules.ownedAllCalendarYear,
    boughtDuringYear:rawPurchaseRules.boughtDuringYear===true,
    soldDuringYear:rawPurchaseRules.soldDuringYear===true
  };
  return{
    mode:config.mode||'buy-rent',
    linkedPurchase:Boolean(config.importedClosing?.ledger),
    months,
    investmentReturnPct:Number(config.investmentReturnPct)||0,
    startYear:Number(config.startYear)||2026,
    startMonth:FC.clamp(Number(config.startMonth)||1,1,12),
    startPortfolio:nonNegative(config.startPortfolio),
    purchaseCosts:nonNegative(config.purchaseCosts),
    mortgageType:config.mortgageType==='linear'?'linear':'annuity',
    mortgage:{
      ...rateChange(config.mortgage),
      balance:nonNegative(config.mortgage?.balance),
      ratePct:Math.max(0,Number(config.mortgage?.ratePct)||0),
      years:Math.max(1,Number(config.mortgage?.years)||30)
    },
    tax,
    purchaseRules,
    box3,
    upfrontCashTreatment:config.upfrontCashTreatment==='savings'?'savings':'invest',
    homeGrowthPct:Number(config.homeGrowthPct)||0,
    rentGrowthPct:Number(config.rentGrowthPct)||0,
    sellingCostPct:Math.max(0,Number(config.sellingCostPct)||0),
    vveMonthly:nonNegative(config.vveMonthly),
    maintenanceAnnual:nonNegative(config.maintenanceAnnual),
    ownerTaxesAnnual:nonNegative(config.ownerTaxesAnnual),
    insuranceAnnual:nonNegative(config.insuranceAnnual),
    groundLeaseAnnual:nonNegative(config.groundLeaseAnnual),
    ownerCostMode:config.ownerCostMode?config.ownerCostMode==='itemized'?'itemized':'total':config.ownerCostTotalMonthly==null?'itemized':'total',
    ownerCostTotalMonthly:nonNegative(config.ownerCostTotalMonthly),
    ownerCostGrowthPct:Number(config.ownerCostGrowthPct)||0,
    buyRent:{
      price:nonNegative(config.buyRent?.price),
      cash:config.buyRent?.cash==null?box3.savings:nonNegative(config.buyRent.cash),
      purchaseCosts:nonNegative(config.buyRent?.purchaseCosts),
      downPayment:nonNegative(config.buyRent?.downPayment),
      monthlyRent:nonNegative(config.buyRent?.monthlyRent),
      ...rateChange(config.buyRent),
      mortgageRatePct:Math.max(0,Number(config.buyRent?.mortgageRatePct)||0),
      mortgageYears:Math.max(1,Number(config.buyRent?.mortgageYears)||30),
      mortgageType:config.buyRent?.mortgageType==='linear'?'linear':'annuity',
      wozValue:config.buyRent?.wozValue==null?nonNegative(config.buyRent?.price):nonNegative(config.buyRent.wozValue)
    },
    downpayment:{
      price:nonNegative(config.downpayment?.price),
      cash:config.downpayment?.cash==null?box3.savings:nonNegative(config.downpayment.cash),
      purchaseCosts:nonNegative(config.downpayment?.purchaseCosts),
      downA:nonNegative(config.downpayment?.downA),
      downB:nonNegative(config.downpayment?.downB),
      ...rateChange(config.downpayment),
      mortgageRatePct:Math.max(0,Number(config.downpayment?.mortgageRatePct)||0),
      mortgageYears:Math.max(1,Number(config.downpayment?.mortgageYears)||30),
      mortgageType:config.downpayment?.mortgageType==='linear'?'linear':'annuity',
      wozValue:config.downpayment?.wozValue==null?nonNegative(config.downpayment?.price):nonNegative(config.downpayment.wozValue)
    },
    mortgageInvest:{extraMonthly:nonNegative(config.mortgageInvest?.extraMonthly),budgetPolicy:config.mortgageInvest?.budgetPolicy==='variable'?'variable':'fixed'},
    sellRent:{
      homeValue:nonNegative(config.sellRent?.homeValue),
      monthlyRent:nonNegative(config.sellRent?.monthlyRent),
      wozValue:config.sellRent?.wozValue==null?(tax.wozValue||nonNegative(config.sellRent?.homeValue)):nonNegative(config.sellRent.wozValue)
    }
  };
}

function mortgage(S,balance,ratePct,years,type,extraMonthly=0,taxOverride={}){
  const tax={...S.tax,...taxOverride};
  return FC.mortgageSchedule({
    ...rateChange(S.mode==='buy-rent'?S.buyRent:S.mode==='downpayment'?S.downpayment:S.mortgage),
    balance,
    annualRatePct:ratePct,
    termYears:years,
    type,
    months:S.months,
    extraMonthly,
    startYear:S.startYear,
    startMonth:S.startMonth,
    tax
  });
}

function investment(S,{initialPortfolio=S.startPortfolio,flows=[],startingSavings=S.box3.savings,startingDebt=S.box3.debt,firstJan1Savings=S.box3.firstJan1Savings,firstJan1Debt=S.box3.firstJan1Debt,openingAssessment=S.linkedPurchase,prePortfolio=null,preSavings=null,preDebt=null}={}){
  const jan1Portfolio=openingAssessment?(S.box3.firstJan1Portfolio??nonNegative(prePortfolio??S.startPortfolio)):S.box3.firstJan1Portfolio;
  const jan1Savings=openingAssessment?(S.box3.firstJan1Savings!=null?S.box3.firstJan1Savings:nonNegative(preSavings==null?S.box3.savings:preSavings)):firstJan1Savings;
  const jan1Debt=openingAssessment?(S.box3.firstJan1Debt!=null?S.box3.firstJan1Debt:nonNegative(preDebt==null?S.box3.debt:preDebt)):firstJan1Debt;
  const x=FC.simulateInvestmentFlows({
    initialPortfolio:nonNegative(initialPortfolio),
    openingAssessment:openingAssessment===true,
    flows,
    annualReturnPct:S.investmentReturnPct,
    startYear:S.startYear,
    startMonth:S.startMonth,
    box3Mode:S.box3.mode,
    taxPartners:S.box3.taxPartners,
    paySource:S.box3.paySource,
    currentTaxRate:S.box3.currentTaxRate,
    currentAllowance:S.box3.currentAllowance,
    currentNotional:S.box3.currentNotional,
    currentSavingsNotional:S.box3.currentSavingsNotional,
    currentDebtNotional:S.box3.currentDebtNotional,
    currentDebtThreshold:S.box3.currentDebtThreshold,
    firstJan1Portfolio:jan1Portfolio,
    box3Savings:nonNegative(startingSavings),
    box3Debt:nonNegative(startingDebt),
    firstJan1Savings:jan1Savings,
    firstJan1Debt:jan1Debt,
    savingsReturnPct:S.box3.savingsReturnPct,
    debtInterestPct:S.box3.debtInterestPct,
    box3DebtMonthlyRepayment:S.box3.debtMonthlyRepayment,
    debtRepaymentSource:S.box3.debtRepaymentSource,
    box3DebtFallbackDestination:S.box3.debtFallbackDestination
  });
  return{
    wealth:x.householdComparableWealth,
    portfolio:x.portfolio,
    savings:x.savings,
    debt:x.box3Debt,
    netFinancialAssets:x.netFinancialAssets,
    tax:x.totalTax,
    unsettledTax:x.unsettledTaxEstimate,
    externalTax:x.externalTax,
    externalDebtRepayment:x.externalDebtRepayment,
    debtInterest:x.totalDebtInterest,
    yearBuckets:x.yearBuckets
  };
}

function upfrontAllocation(S,cash,spend){
  const starting=nonNegative(cash),needed=nonNegative(spend);
  const used=Math.min(starting,needed),remaining=Math.max(0,starting-used),short=Math.max(0,needed-starting);
  const allocation=S.upfrontCashTreatment==='savings'
    ?{portfolioAdd:0,startingSavings:remaining}
    :{portfolioAdd:remaining,startingSavings:0};
  return{...allocation,starting,needed,used,remaining,short,valid:short<=.005};
}

function ownerCosts(S){
  const monthlyGrowth=FC.effectiveAnnualPctToMonthly(S.ownerCostGrowthPct);
  const itemized={vve:S.vveMonthly,maintenance:S.maintenanceAnnual/12,ownerTaxes:S.ownerTaxesAnnual/12,insurance:S.insuranceAnnual/12,groundLease:S.groundLeaseAnnual/12};
  const base=S.ownerCostMode==='itemized'?{...itemized,unallocated:0}:{vve:0,maintenance:0,ownerTaxes:0,insurance:0,groundLease:0,unallocated:S.ownerCostTotalMonthly};
  const series=Array.from({length:S.months},(_,monthIndex)=>{
    const factor=Math.pow(1+monthlyGrowth,monthIndex);
    const row=Object.fromEntries(Object.entries(base).map(([key,value])=>[key,value*factor]));
    return{...row,total:Object.values(row).reduce((total,value)=>total+value,0)};
  });
  const totals=series.reduce((all,row)=>{
    for(const key of ['vve','maintenance','ownerTaxes','insurance','groundLease','unallocated','total'])all[key]+=row[key];
    return all;
  },{vve:0,maintenance:0,ownerTaxes:0,insurance:0,groundLease:0,unallocated:0,total:0});
  return{...totals,monthly:series.map(row=>row.total),series};
}

function rentSeries(S,start){
  const monthlyGrowth=FC.effectiveAnnualPctToMonthly(S.rentGrowthPct);
  return Array.from({length:S.months},(_,m)=>nonNegative(start)*Math.pow(1+monthlyGrowth,m));
}
function futureHomeValue(S,price){return nonNegative(price)*Math.pow(1+FC.effectiveAnnualPctToMonthly(S.homeGrowthPct),S.months)}
function finalize(A,B,note,cashA,cashB,meta={}){
  if(A.mortTax===null||B.mortTax===null){
    return invalidComparison('Automatic Box 1 tax is unavailable at the income remaining after own-home deductions. Check income and costs, or exclude mortgage tax for a gross comparison.',[A.name,B.name],[],[],{sourcesAndUses:meta.sourcesAndUses});
  }
  const eq=FC.equalizeCashFlows(cashA,cashB,meta.budgetFloor);
  return{valid:true,A,B,note:note||'',cashA,cashB,budgetSeries:eq.budget,peakRequirement:Math.max(0,...eq.budget),firstRequirement:eq.budget[0]||0,...meta};
}
function invalidComparison(reason,names=['Strategy A','Strategy B'],cashA=[],cashB=[],meta={}){
  const eq=FC.equalizeCashFlows(cashA,cashB);
  return{valid:false,reason,A:result(names[0]),B:result(names[1]),note:reason,cashA,cashB,budgetSeries:eq.budget,peakRequirement:Math.max(0,...eq.budget),firstRequirement:eq.budget[0]||0,...meta};
}

function financialResult(ledger){
  return{
    invest:ledger.portfolio,
    savings:ledger.savings,
    box3Debt:ledger.debt,
    financial:ledger.wealth,
    box3:ledger.tax,
    unsettledBox3:ledger.unsettledTax,
    externalTax:ledger.externalTax,
    externalDebtRepayment:ledger.externalDebtRepayment,
    box3DebtInterest:ledger.debtInterest,
    externalCashFlowFutureValue:ledger.externalCashFlowFutureValue,
    yearBuckets:ledger.yearBuckets
  };
}

function addFlows(a=[],b=[]){
  const length=Math.max(a.length,b.length);
  return Array.from({length},(_,i)=>(Number(a[i])||0)+(Number(b[i])||0));
}

function runScenario(config={}){
  if(!FC.isBox3ModeSupported(config.box3?.mode??config.box3Mode??'none'))return{
    valid:false,status:'box3-not-estimable',taxAdjustedComparableAvailable:false,
    reason:FC.BOX3_UNAVAILABLE_REASON
  };
  const S=normalize(config),owner=ownerCosts(S);
  if(!isPurchaseMode(S.mode)&&S.mortgage.balance>0&&S.mortgage.years>30&&S.tax.enabled){
    return invalidComparison('This remaining term exceeds the 30-year Box 1 model. Select Exclude mortgage tax for a gross comparison.');
  }
  let A,B,note='',cashA=[],cashB=[],sourcesAndUses=null,firstGrossHousing=null,downPaymentGross=null,budgetFloor=0;

  if(S.mode==='buy-rent'){
    const d=S.buyRent,price=d.price;
    const funding=scenarioPurchaseFunding(S,d,d.downPayment);
    sourcesAndUses={A:funding,B:null};
    if(!funding.valid)return invalidComparison(purchaseFundingReason(funding,'Buy-home strategy'),['Buy home','Rent + invest'],[],[],{sourcesAndUses});
    const purchaseTax={wozValue:d.wozValue||price,hraRemainingMonths:Math.min(Math.round(d.mortgageYears*12),360),qualifyingInterestFraction:1};
    const m=mortgage(S,funding.mortgageProceeds,d.mortgageRatePct,d.mortgageYears,d.mortgageType,0,purchaseTax);
    firstGrossHousing=m.firstScheduled+owner.monthly[0];
    cashA=m.rows.map((r,i)=>r.cash+owner.monthly[i]);
    cashB=rentSeries(S,d.monthlyRent);
    const buyerCash=allocateRemainingCash(S,funding.remainingSavings),renterCash=allocateRemainingCash(S,d.cash);
    const eq=FC.equalizeCashFlows(cashA,cashB);
    const ia=investment(S,{initialPortfolio:S.startPortfolio+buyerCash.portfolioAdd,startingSavings:buyerCash.startingSavings,flows:eq.a,openingAssessment:true,prePortfolio:S.startPortfolio,preSavings:d.cash,preDebt:S.box3.debt});
    const ib=investment(S,{initialPortfolio:S.startPortfolio+renterCash.portfolioAdd,startingSavings:renterCash.startingSavings,flows:eq.b,openingAssessment:true,prePortfolio:S.startPortfolio,preSavings:d.cash,preDebt:S.box3.debt});
    const home=futureHomeValue(S,price),selling=home*S.sellingCostPct/100,equity=home-m.balance-selling;
    A=result('Buy home',{net:ia.wealth+equity,...financialResult(ia),equity,mortgage:m.balance,interest:m.totalInterest,mortTax:m.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,purchase:funding.transactionCosts,purchasePrice:price,buyerCash:funding.totalBuyerCash,mortgageProceeds:funding.mortgageProceeds,fundingDifference:funding.identityDifference,selling});
    B=result('Rent + invest',{net:ib.wealth,...financialResult(ib),equity:0,rent:sum(cashB)});
    note='The buy strategy calculates transfer tax, NHG fee and other purchase costs from its own 2026 scenario assumptions. Property price plus purchase costs exactly equals mortgage proceeds plus buyer cash.';
  }else if(S.mode==='downpayment'){
    const d=S.downpayment,price=d.price;
    const amountName=value=>'Down payment of '+OI.formatClosingCash(value);
    const names=[amountName(d.downA),amountName(d.downB)];
    const fundingA=scenarioPurchaseFunding(S,d,d.downA);
    const fundingB=scenarioPurchaseFunding(S,d,d.downB);
    sourcesAndUses={A:fundingA,B:fundingB};
    if(!fundingA.valid||!fundingB.valid){
      const failed=!fundingA.valid?fundingA:fundingB;
      const label=names[!fundingA.valid?0:1];
      return invalidComparison(purchaseFundingReason(failed,label),names,[],[],{sourcesAndUses});
    }
    const purchaseTax={wozValue:d.wozValue||price,hraRemainingMonths:Math.min(Math.round(d.mortgageYears*12),360),qualifyingInterestFraction:1};
    const ma=mortgage(S,fundingA.mortgageProceeds,d.mortgageRatePct,d.mortgageYears,d.mortgageType,0,purchaseTax),mb=mortgage(S,fundingB.mortgageProceeds,d.mortgageRatePct,d.mortgageYears,d.mortgageType,0,purchaseTax);
    cashA=ma.rows.map((r,i)=>r.cash+owner.monthly[i]);cashB=mb.rows.map((r,i)=>r.cash+owner.monthly[i]);
    downPaymentGross=[ma.firstScheduled+owner.monthly[0],mb.firstScheduled+owner.monthly[0]];
    const remainingA=allocateRemainingCash(S,fundingA.remainingSavings),remainingB=allocateRemainingCash(S,fundingB.remainingSavings);
    const eq=FC.equalizeCashFlows(cashA,cashB);
    const ia=investment(S,{initialPortfolio:S.startPortfolio+remainingA.portfolioAdd,startingSavings:remainingA.startingSavings,flows:eq.a,openingAssessment:true,prePortfolio:S.startPortfolio,preSavings:d.cash,preDebt:S.box3.debt});
    const ib=investment(S,{initialPortfolio:S.startPortfolio+remainingB.portfolioAdd,startingSavings:remainingB.startingSavings,flows:eq.b,openingAssessment:true,prePortfolio:S.startPortfolio,preSavings:d.cash,preDebt:S.box3.debt});
    const home=futureHomeValue(S,price),selling=home*S.sellingCostPct/100,equityA=home-ma.balance-selling,equityB=home-mb.balance-selling;
    A=result(names[0],{net:ia.wealth+equityA,...financialResult(ia),equity:equityA,mortgage:ma.balance,interest:ma.totalInterest,mortTax:ma.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,purchase:fundingA.transactionCosts,purchasePrice:price,buyerCash:fundingA.totalBuyerCash,mortgageProceeds:fundingA.mortgageProceeds,fundingDifference:fundingA.identityDifference,selling});
    B=result(names[1],{net:ib.wealth+equityB,...financialResult(ib),equity:equityB,mortgage:mb.balance,interest:mb.totalInterest,mortTax:mb.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,purchase:fundingB.transactionCosts,purchasePrice:price,buyerCash:fundingB.totalBuyerCash,mortgageProceeds:fundingB.mortgageProceeds,fundingDifference:fundingB.identityDifference,selling});
    note='Each down-payment strategy recalculates its complete purchase ledger. NHG fees can differ because the mortgage amount differs, while transfer-tax and other property assumptions remain common.';
  }else if(S.mode==='mortgage-invest'){
    const extra=S.mortgageInvest.extraMonthly,m=S.mortgage;
    const ma=mortgage(S,m.balance,m.ratePct,m.years,S.mortgageType,extra),mb=mortgage(S,m.balance,m.ratePct,m.years,S.mortgageType,0);
    cashA=ma.rows.map((r,i)=>r.net+r.requestedExtra+owner.monthly[i]);cashB=mb.rows.map((r,i)=>r.net+owner.monthly[i]);
    // Keep the same initial commitment in both strategies. Required payments
    // can raise the budget. The unused part of requestedExtra is credited once below.
    const fixed=S.mortgageInvest.budgetPolicy==='fixed';
    if(fixed)budgetFloor=Math.max(cashA[0]||0,cashB[0]||0,0);
    const eq=FC.equalizeCashFlows(cashA,cashB,budgetFloor);
    const unused=ma.rows.map(r=>r.unusedExtra||0);
    const ia=investment(S,{flows:addFlows(eq.a,unused)}),ib=investment(S,{flows:eq.b});
    A=result('Repay mortgage',{net:ia.wealth-ma.balance,...financialResult(ia),mortgage:ma.balance,interest:ma.totalInterest,mortTax:ma.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,label:'Comparable wealth*'});
    B=result('Invest instead',{net:ib.wealth-mb.balance,...financialResult(ib),mortgage:mb.balance,interest:mb.totalInterest,mortTax:mb.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,label:'Comparable wealth*'});
    note='*Both strategies exclude the same home value. '+(fixed
      ?'We keep at least the first monthly budget after payoff and invest the freed payments. If housing costs rise above it, both budgets rise together.'
      :'The monthly budget can fall after payoff. Only the unused extra amount and the difference between monthly costs are invested.');
  }else if(S.mode==='linear-annuity'){
    const m=S.mortgage,ma=mortgage(S,m.balance,m.ratePct,m.years,'linear'),mb=mortgage(S,m.balance,m.ratePct,m.years,'annuity');
    cashA=ma.rows.map((r,i)=>r.cash+owner.monthly[i]);cashB=mb.rows.map((r,i)=>r.cash+owner.monthly[i]);
    const eq=FC.equalizeCashFlows(cashA,cashB);
    const ia=investment(S,{flows:eq.a}),ib=investment(S,{flows:eq.b});
    A=result('Linear mortgage',{net:ia.wealth-ma.balance,...financialResult(ia),mortgage:ma.balance,interest:ma.totalInterest,mortTax:ma.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,label:'Comparable wealth*'});
    B=result('Annuity mortgage',{net:ib.wealth-mb.balance,...financialResult(ib),mortgage:mb.balance,interest:mb.totalInterest,mortTax:mb.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,label:'Comparable wealth*'});
    note='*The same home is owned under both strategies, so its value is excluded. Monthly payment differences are invested; common household savings and Box 3 debt remain in both strategies.';
  }else{
    const d=S.sellRent,m=S.mortgage,keep=mortgage(S,m.balance,m.ratePct,m.years,S.mortgageType,0,{wozValue:d.wozValue||S.tax.wozValue||d.homeValue});
    cashA=keep.rows.map((r,i)=>r.cash+owner.monthly[i]);cashB=rentSeries(S,d.monthlyRent);
    const sellingNow=d.homeValue*S.sellingCostPct/100,proceeds=d.homeValue-m.balance-sellingNow;
    if(proceeds<-.005)return invalidComparison(`Comparison unavailable: selling proceeds are ${Math.abs(proceeds).toFixed(2)} below the mortgage plus selling costs. Add a funded source for that shortfall before comparing.`,['Keep home','Sell now + rent/invest'],cashA,cashB);
    const eq=FC.equalizeCashFlows(cashA,cashB);
    const ia=investment(S,{flows:eq.a}),ib=investment(S,{initialPortfolio:S.startPortfolio+Math.max(0,proceeds),flows:eq.b,openingAssessment:true,prePortfolio:S.startPortfolio,preSavings:S.box3.savings,preDebt:S.box3.debt});
    const futureHome=futureHomeValue(S,d.homeValue),sellingFuture=futureHome*S.sellingCostPct/100,equity=futureHome-keep.balance-sellingFuture;
    A=result('Keep home',{net:ia.wealth+equity,...financialResult(ia),equity,mortgage:keep.balance,interest:keep.totalInterest,mortTax:keep.totalTaxBenefit,owner:owner.total,
      vve:owner.vve,maintenance:owner.maintenance,ownerTaxes:owner.ownerTaxes,insurance:owner.insurance,groundLease:owner.groundLease,selling:sellingFuture});
    B=result('Sell now + rent/invest',{net:ib.wealth,...financialResult(ib),equity:0,rent:sum(cashB),selling:sellingNow});
    note='Net sale proceeds are invested at the start of Strategy B; the household savings and Box 3 debt ledgers continue alongside the investment portfolio.';
  }
  return finalize(A,B,note,cashA,cashB,{sourcesAndUses,firstGrossHousing,firstOwnerCost:owner.monthly[0],downPaymentGross,budgetFloor});
}

return{runScenario,normalize,upfrontAllocation,purchaseSourcesAndUses,scenarioPurchaseFunding,INPUT_SOURCE_MODES,isPurchaseMode,scenarioInputData,resolveScenarioInputSource};
});

if(typeof window!=='undefined'&&window.document){(()=>{
'use strict';
const FC=window.FinanceCore,SC=window.ScenarioCore,PR=window.PurchaseRules,OI=window.OutputIntegrity,II=window.InputIntegrity,POLICY=window.Policy2026&&window.Policy2026.VALUES;
if(!FC||!SC||!PR||!OI||!II||!POLICY)throw new Error('FinanceCore, PurchaseRules, OutputIntegrity, InputIntegrity, Policy2026 and ScenarioCore must load before scenario UI');
const B3=POLICY.box3,DEDUCTION_CAP_PCT=POLICY.box1.ownHomeDeductionMaxRate*100;
const $=id=>document.getElementById(id);
const clamp=FC.clamp;
const num=(id,d=0)=>{const el=$(id);if(!el)return d;const v=Number(el.value);return Number.isFinite(v)?v:d};
const optional=id=>{const el=$(id);if(!el||el.value==='')return null;const v=Number(el.value);return Number.isFinite(v)?Math.max(0,v):null};
const fmt=v=>OI.formatMoney(Number(v)||0);
const pct=v=>(Number(v)||0).toLocaleString('en-GB',{maximumFractionDigits:2})+'%';

const panel=$('tab-scenarios');
if(!panel||panel.dataset.decisionEngine==='1')return;
panel.dataset.decisionEngine='1';
[...panel.querySelectorAll(':scope > .card')].forEach(x=>{if(x.querySelector('#exampleReturns'))return;x.classList.add('scenario-legacy-hidden');});
const firstDetails=panel.querySelector(':scope > details.fold');
if(firstDetails){const s=firstDetails.querySelector('summary');if(s)s.textContent='Final main-plan results'}
const divider=panel.querySelector(':scope > .section-divider');
if(divider){divider.querySelector('h2').textContent='Scenarios';divider.querySelector('p').textContent='Compare two financial strategies using the same household balances and the same monthly cash-flow capacity.'}

const engine=document.createElement('div');
engine.id='decisionEngine';
engine.innerHTML=`
<div class="card scenario-builder"><div class="section-head"><div><p class="section-label">1 · Choose the decision</p><p class="section-note">Purchase decisions draw directly from household starting savings, so spending cash changes future Box 3.</p></div></div><div class="grid3"><div class="field"><label for="comparisonType">What do you want to compare?</label><select id="comparisonType"><option value="buy-rent" selected>Buy a home vs Rent + invest</option><option value="downpayment">Compare two down payments</option><option value="mortgage-invest">Extra mortgage repayment vs Invest</option><option value="linear-annuity">Compare linear and annuity mortgages</option><option value="sell-rent">Keep home vs Sell now + rent/invest</option></select><p class="inline hidden" id="linearComparisonHelp">Each month, the option with the lower payment invests the difference.</p></div><div class="field"><label for="scenarioHorizonNew">How many years do you want to compare?</label><input id="scenarioHorizonNew" type="number" min="1" max="40" step="1" value="10"></div><div class="field"><label for="scenarioReturnNew">Expected annual investment return (%)</label><input id="scenarioReturnNew" type="number" min="-30" max="30" step="0.5" value="5"><p class="inline">5% is an effective annual planning starting point, not a forecast.</p></div></div><div id="scenarioQuestionNoteNew" class="callout"></div><div id="scenarioCashSourceNoteNew" class="callout"></div>
<div class="scenario-specific-new" data-scenario="buy-rent"><div class="grid3 scenario-specific-grid-new"><div class="field"><label for="scenarioBuyPriceNew">House price</label><input id="scenarioBuyPriceNew" type="number" min="0" step="1000" value="350000"></div><div class="field"><label for="scenarioBuyCostsNew">Other purchase and financing costs</label><input id="scenarioBuyCostsNew" type="number" min="0" step="500" value="8000"><p class="inline">Scenario-specific amount excluding transfer tax and the calculated NHG fee.</p></div><div class="field"><label for="scenarioDownPaymentNew">Your down payment (€)</label><input id="scenarioDownPaymentNew" type="number" min="0" step="1000" value="35000"></div><div class="field"><label for="scenarioRentNew">Monthly rent at the start of the comparison (€)</label><input id="scenarioRentNew" type="number" min="0" step="25" value="1600"><p class="inline">Use current rent or realistic comparable rent at the scenario start.</p></div><div class="field"><label for="scenarioBuyRateNew">Mortgage interest rate (% per year)</label><input id="scenarioBuyRateNew" type="number" min="0" max="20" step="0.01" value="4.00"></div><div class="field"><label for="scenarioBuyYearsNew">How many years will you take to repay the mortgage?</label><input id="scenarioBuyYearsNew" type="number" min="1" max="40" step="1" value="30"></div><div class="field"><label for="scenarioBuyMortgageTypeNew">Mortgage method</label><select id="scenarioBuyMortgageTypeNew"><option value="annuity" selected>Annuity</option><option value="linear">Linear</option></select><p class="inline">Review the repayment method for this purchase.</p></div></div></div>
<div class="scenario-specific-new hidden" data-scenario="downpayment"><div class="grid3 scenario-specific-grid-new"><div class="field"><label for="scenarioDpPriceNew">House price</label><input id="scenarioDpPriceNew" type="number" min="0" step="1000" value="350000"></div><div class="field"><label for="scenarioDpCostsNew">Other purchase and financing costs</label><input id="scenarioDpCostsNew" type="number" min="0" step="500" value="8000"><p class="inline">Shared amount excluding transfer tax and the strategy-specific calculated NHG fee.</p></div><div class="field"><label for="scenarioDownANew">Down payment in Option A (€)</label><input id="scenarioDownANew" type="number" min="0" step="1000" value="35000"></div><div class="field"><label for="scenarioDownBNew">Down payment in Option B (€)</label><input id="scenarioDownBNew" type="number" min="0" step="1000" value="15000"></div><div class="field"><label for="scenarioDpRateNew">Mortgage interest rate (% per year)</label><input id="scenarioDpRateNew" type="number" min="0" max="20" step="0.01" value="4.00"></div><div class="field"><label for="scenarioDpYearsNew">How many years will you take to repay the mortgage?</label><input id="scenarioDpYearsNew" type="number" min="1" max="40" step="1" value="30"></div><div class="field"><label for="scenarioDpMortgageTypeNew">Mortgage method</label><select id="scenarioDpMortgageTypeNew"><option value="annuity" selected>Annuity</option><option value="linear">Linear</option></select><p class="inline">The two down-payment strategies use the same repayment method.</p></div></div></div>

<div class="scenario-purchase-rules">
  <details class="inner-fold" id="scenarioPurchaseRulesNew">
    <summary>Scenario purchase rules and tax assumptions</summary>
    <div class="inner-fold-body">
      <p class="subsection-copy">These inputs belong to the active purchase comparison. They do not read the Mortgage tab's purchase price, costs, transfer-tax choice, NHG choice, WOZ or mortgage structure.</p>
      <div class="grid3 advanced-grid">
        <div class="field"><label for="scenarioPurchaseAppraisedValueNew">Property valuation (€)</label><input id="scenarioPurchaseAppraisedValueNew" type="number" min="0" step="1000" required aria-describedby="scenarioPurchaseAppraisedValueNewHint scenarioAppraisalHelp"><p class="inline" id="scenarioPurchaseAppraisedValueNewHint">Use the estimated market value from the valuation report. It may differ from the purchase price.</p><div class="toggle"><input id="scenarioAppraisalAtPriceNew" type="checkbox" checked><label for="scenarioAppraisalAtPriceNew">Use purchase price as estimated value</label></div><p class="inline" id="scenarioAppraisalHelp">Enter a valuation to replace the estimate. Clearing it pauses the funding and NHG checks.</p></div>
        <div class="field"><label for="scenarioTransferTaxModeNew">Which transfer tax applies to you?</label><select id="scenarioTransferTaxModeNew"><option value="main" selected>Main residence · 2%</option><option value="starter">Starter exemption · verify all conditions</option><option value="other-home">Residential property, not main residence · 8%</option><option value="other-real-estate">Other real estate · 10.4%</option><option value="manual">Manual amount</option></select></div>
        <div class="field hidden" id="scenarioManualTransferTaxFieldNew"><label for="scenarioManualTransferTaxNew">Manual transfer-tax amount</label><input id="scenarioManualTransferTaxNew" type="number" min="0" step="100" value="0"></div>
        <div class="field"><label for="scenarioPurchaseNhgModeNew">National Mortgage Guarantee (NHG)</label><select id="scenarioPurchaseNhgModeNew" aria-describedby="scenarioNhgTreatmentHelp"><option value="none" selected>No NHG</option><option value="standard">Standard NHG</option><option value="energy">NHG with qualifying energy measures</option><option value="unknown">I’m not sure</option></select><p class="inline" id="scenarioNhgTreatmentHelp"></p></div>
        <div class="field hidden" id="scenarioBindingOfferDateField"><label for="scenarioBindingOfferDateNew">Expected date of the binding mortgage offer (bindend aanbod)</label><input id="scenarioBindingOfferDateNew" type="date"></div>
        <div class="field"><label for="scenarioBuyingWithNew">Buying alone or with someone?</label><select id="scenarioBuyingWithNew"><option value="alone" selected>Buying alone</option><option value="one">With one other person</option><option value="three">Three or more buyers</option></select><p class="inline">Buying with someone else? Each buyer is checked on their own. The starter exemption only covers the part of the home that a starter buys. The price limit is for the whole home, not for each part.</p></div>
        <div class="field hidden" id="scenarioJointManualField"><label for="scenarioJointTransferTaxNew">Transfer tax from your notary, €</label><input id="scenarioJointTransferTaxNew" type="number" min="0" step="100" value=""><p class="inline">We can't work out transfer tax for this purchase yet. Please ask your notary for the amount and enter it here.</p><label id="scenarioJointProfileLabel"><input type="checkbox" id="scenarioJointProfile"> Both buyers live here as fiscal partners and assign the full home result to this income. Enter the qualifying debt share below. Otherwise select Exclude mortgage tax.</label></div>
        <div class="field hidden" id="scenarioBuyerAgeFieldNew"><label for="scenarioBuyerAgeNew">How old will you be when you become the owner?</label><input id="scenarioBuyerAgeNew" type="number" min="0" max="120" step="1" value="35"></div>
      </div>
      <div id="scenarioStarterConditionsNew" class="grid2 hidden">
        <div class="toggle"><input id="scenarioStarterMainResidenceNew" type="checkbox" checked><label for="scenarioStarterMainResidenceNew">I will use the property as my main residence</label></div>
        <div class="field"><label for="scenarioStarterUnusedNew">Have you used the first-time buyer transfer tax exemption before?</label><select id="scenarioStarterUnusedNew" aria-describedby="scenarioStarterUnusedNewHelp"><option value="">Choose an answer</option><option value="no">No</option><option value="yes">Yes</option><option value="unknown">I’m not sure</option></select><p class="inline" id="scenarioStarterUnusedNewHelp">Each person can use the starter exemption only once. If unsure, check with your notary.</p></div>
      </div>
      <div class="grid2 advanced-grid" style="margin-top:12px">
        <div class="toggle"><input id="scenarioPurchaseHraEnabledNew" type="checkbox" checked><label for="scenarioPurchaseHraEnabledNew">Include modeled mortgage-interest relief for this purchase</label></div>
        <div class="field"><label for="scenarioPurchaseDeductionRateNew">Modeled deduction rate %</label><input id="scenarioPurchaseDeductionRateNew" type="number" min="0" max="60" step="0.01" value="${DEDUCTION_CAP_PCT}"><p class="inline">Local purchase-scenario assumption. Stage 4 replaces the compressed Box 1 bridge.</p></div>
      </div>
      <div id="scenarioPurchaseRuleStatusNew" class="callout"></div>
    </div>
  </details>
</div>
<div class="scenario-specific-new hidden" data-scenario="mortgage-invest"><div class="grid2 scenario-specific-grid-new"><div class="field"><label for="scenarioExtraMonthlyNew">How much extra can you set aside each month? (€)</label><input id="scenarioExtraMonthlyNew" type="number" min="0" step="50" value="500" aria-describedby="scenarioExtraMonthlyNewHint"><p class="inline" id="scenarioExtraMonthlyNewHint">Only enter the extra money you are deciding whether to invest or use to repay your mortgage faster.</p></div><div class="field"><label for="scenarioBudgetPolicy">What happens to your budget once the mortgage is paid off?</label><select id="scenarioBudgetPolicy"><option value="fixed">Keep investing the freed payments</option><option value="variable">Let monthly spending fall</option></select><p class="inline" id="budgetPolicyHint">Keep the starting budget to see what happens if you invest the money you used to spend on mortgage payments.</p></div></div></div>
<div class="scenario-specific-new hidden" data-scenario="sell-rent"><div class="grid2 scenario-specific-grid-new"><div class="field"><label for="scenarioHomeValueNew">Current home value</label><input id="scenarioHomeValueNew" type="number" min="0" step="1000" value="400000"></div><div class="field"><label for="scenarioSellRentNew">Monthly rent at the start of the comparison (€)</label><input id="scenarioSellRentNew" type="number" min="0" step="25" value="1600"><p class="inline">Expected rent immediately after selling.</p></div></div></div></div>
<div class="card"><div class="section-head"><div><p class="section-label">2 · Shared assumptions</p><p class="section-note">Both strategies use the same economic assumptions. Owner-only costs are included in affordability and comparison cash flows.</p></div></div><div class="grid3"><div class="field scenario-budget-field"><label for="scenarioMonthlyBudgetNew">Monthly housing + investing budget</label><input id="scenarioMonthlyBudgetNew" type="number" min="0" step="50" value="2500"><p class="inline">Affordability check only. Common surplus is excluded from the comparison.</p></div><div class="field scenario-existing-mortgage-method-field"><label for="scenarioMortgageMethodNew">Existing-mortgage method where relevant</label><select id="scenarioMortgageMethodNew"><option value="selected" selected>Use selected method from Mortgage</option><option value="linear">Linear</option><option value="annuity">Annuity</option></select></div><div class="field scenario-upfront-field"><label for="scenarioUpfrontCashTreatmentNew">What will you do with money left after the purchase?</label><select id="scenarioUpfrontCashTreatmentNew"><option value="invest" selected>Invest it</option><option value="savings">Keep it in savings</option></select><p class="inline">Applies to Buy/Rent and Down Payment only.</p></div><div class="field"><label for="scenarioHomeGrowthNew">Expected yearly change in property value (%)</label><input id="scenarioHomeGrowthNew" type="number" min="-20" max="20" step="0.25" value="2"></div><div class="field"><label for="scenarioRentGrowthNew">Expected yearly change in rent (%)</label><input id="scenarioRentGrowthNew" type="number" min="-10" max="20" step="0.25" value="2.5"></div><div class="field"><label for="scenarioSellingCostNew">Selling costs % of home value</label><input id="scenarioSellingCostNew" type="number" min="0" max="15" step="0.25" value="2"></div><div class="field"><label for="scenarioOwnerCostGrowthNew">Expected yearly change in homeownership costs (%)</label><input id="scenarioOwnerCostGrowthNew" type="number" min="-10" max="20" step="0.25" value="2"><p class="inline">Escalates VVE, maintenance, owner taxes, insurance and ground lease from their starting amounts.</p></div><div class="field"><label for="scenarioVveNew">Monthly homeowners’ association fees (VvE) and other costs (€)</label><input id="scenarioVveNew" type="number" min="0" step="25" value="250"></div><div class="field"><label for="scenarioMaintenanceNew">Other owner maintenance per year</label><input id="scenarioMaintenanceNew" type="number" min="0" step="100" value="1500"></div><div class="field"><label for="scenarioOwnerTaxesNew">Annual municipal property tax (OZB, €)</label><input id="scenarioOwnerTaxesNew" type="number" min="0" step="50" value="0"><p class="inline">Optional owner-only planning input.</p></div><div class="field"><label for="scenarioInsuranceNew">Homeowner building insurance per year</label><input id="scenarioInsuranceNew" type="number" min="0" step="50" value="0"><p class="inline">Optional owner-only planning input.</p></div><div class="field"><label for="scenarioGroundLeaseNew">Annual land lease payment (erfpacht, €)</label><input id="scenarioGroundLeaseNew" type="number" min="0" step="50" value="0"><p class="inline">Optional. Use 0 if not applicable.</p></div><div class="field"><label for="scenarioGroundRentBoughtOffNew">Has the ground rent been paid in advance?</label><select id="scenarioGroundRentBoughtOffNew"><option value="no" selected>no</option><option value="yes">yes</option></select></div><div class="field"><label for="scenarioGroundRentPerpetualNew">Does the lease run forever, regardless of who owns it?</label><select id="scenarioGroundRentPerpetualNew"><option value="dont-know" selected>don't know</option><option value="no">no</option><option value="yes">yes</option></select></div><div class="field"><label for="scenarioGroundRentNotaryNew">Land lease value calculated by your notary (€)</label><input id="scenarioGroundRentNotaryNew" type="number" min="0" step="100" value="" data-optional="true"></div><div class="field"><label for="scenarioNotaryTransferDateNew">Expected date of ownership transfer (levering)</label><input id="scenarioNotaryTransferDateNew" type="date"></div><p id="scenarioErfpachtStarterNote" class="inline"></p></div><div class="callout scenario-principle"><strong>Fair-cash-flow rule:</strong> both strategies receive the same starting capital and monthly cash capacity. Mortgage principal becomes home equity. It is not treated as an economic expense. The cheaper strategy invests the dated difference.</div><div class="callout"><strong>Assumption discipline:</strong> the normal sensitivity range defaults to 2–10%. If you enter 12–14%, treat those as optimistic stress cases rather than a base plan.</div><div id="scenarioBudgetStatusNew" class="callout scenario-budget-status"></div><div id="scenarioTaxNoteNew" class="foot"></div></div>
<div class="card"><div class="section-head"><div><p class="section-label">3 · Result</p><p class="section-note">Compare what you would own and owe at the end of the period.</p></div></div><div id="scenarioVerdictNew" class="scenario-verdict-new"></div><p class="result-disclaimer" id="scenarioResultDisclaimer">Estimate based on your assumptions and simplified 2026 rules. Not a recommendation or a tax calculation.</p><div class="compare-grid scenario-result-grid-new"><div class="strategy-result-new" id="strategyAResultNew"></div><div class="strategy-result-new" id="strategyBResultNew"></div></div><details class="inner-fold"><summary>Why the result looks this way</summary><div class="inner-fold-body"><div class="table-wrap scenario-table-wrap-new"><table class="scenario-table-new"><thead><tr><th>Driver</th><th id="strategyAHeadNew">Strategy A</th><th id="strategyBHeadNew">Strategy B</th></tr></thead><tbody id="scenarioBreakdownBodyNew"></tbody></table></div></div></details><p class="borrowing-notice" id="scenarioPurchaseBorrowingNotice">This planner doesn't check what a lender would let you borrow. Ask a lender or an AFM-licensed adviser. <button type="button" class="info-button" id="scenarioPurchaseBorrowingInfo" aria-expanded="false" aria-controls="scenarioPurchaseBorrowingPanel" aria-label="More about borrowing limits">ⓘ</button><span id="scenarioPurchaseBorrowingPanel" class="info-panel" role="region" aria-labelledby="scenarioPurchaseBorrowingInfo">This planner does not check how much a lender would let you borrow. It does not apply Nibud income limits (LTI) or a lender's own assessment. For your maximum mortgage, ask a lender or an AFM-licensed mortgage adviser.</span></p><details class="inner-fold hidden" id="scenarioFundingDetailsNew"><summary>How the purchase is funded</summary><div class="inner-fold-body"><p class="subsection-copy">Each funded purchase must satisfy property price + transaction costs = mortgage proceeds + buyer cash.</p><div class="table-wrap scenario-table-wrap-new"><table class="scenario-table-new"><thead><tr><th>Funding line</th><th id="fundingAHeadNew">Strategy A</th><th id="fundingBHeadNew">Strategy B</th></tr></thead><tbody id="scenarioFundingBodyNew"></tbody></table></div><div class="callout" id="scenarioFundingStatusNew"></div></div></details></div>
<details class="fold"><summary>What if investment returns are different?</summary><div class="fold-body"><p class="subsection-copy">Normal planning range defaults to 2–10%. You can enter higher returns manually as explicit upside stress tests.</p><div class="grid3 advanced-grid"><div class="field"><label for="sensitivityLowNew">Lowest effective annual return %</label><input id="sensitivityLowNew" type="number" min="-30" max="30" step="0.5" value="2"></div><div class="field"><label for="sensitivityHighNew">Highest effective annual return %</label><input id="sensitivityHighNew" type="number" min="-30" max="30" step="0.5" value="10"></div><div class="field"><label for="sensitivityStepNew">Increase the tested return by (percentage points)</label><input id="sensitivityStepNew" type="number" min="0.5" max="10" step="0.5" value="2"></div></div><div id="sensitivitySummaryNew" class="callout"></div><div class="table-wrap sensitivity-wrap-new"><table class="scenario-table-new"><thead><tr><th>Effective annual investment return</th><th>Strategy A</th><th>Strategy B</th><th>Option with higher estimated wealth</th></tr></thead><tbody id="sensitivityBodyNew"></tbody></table></div></div></details>`;

const sourceCard=document.createElement('div');
sourceCard.className='card scenario-source-card';
sourceCard.id='scenarioSourceCard';
sourceCard.innerHTML=`<input type="hidden" id="scenarioImportedHomeProfile"><input type="hidden" id="scenarioPurchaseSnapshot"><div class="section-head"><div><p class="section-label">1 · Choose your starting figures</p><p class="section-note">Copy your current plan or enter new figures just for this comparison.</p></div></div><div class="scenario-source-grid"><label class="scenario-source-option"><input id="scenarioSourceImported" type="radio" name="scenarioDataSource" value="imported"><span><strong>Use my existing planner data</strong><small>Copy relevant values from Invest savings and your mortgage section for review.</small></span></label><label class="scenario-source-option"><input id="scenarioSourceFresh" type="radio" name="scenarioDataSource" value="fresh"><span><strong>Start blank.</strong><small>Enter new values here.</small></span></label></div><div id="scenarioSourceStatus" class="callout"><strong>Choose a starting-data option.</strong> Results stay locked until you choose and review the required inputs.</div><button type="button" id="scenarioRefreshImport" class="secondary hidden">Update from my plan</button>`;
engine.prepend(sourceCard);

const startingCard=document.createElement('div');
startingCard.className='card hidden';
startingCard.id='scenarioStartingDataCard';
startingCard.innerHTML=`<div class="section-head"><div><p class="section-label">3 · Your financial situation</p><p class="section-note">These are the balances, mortgage facts and tax choices used by this comparison.</p></div></div><div id="scenarioInputProvenance" class="callout"></div><div class="grid3">
  <div class="field"><label for="scenarioStartMonthFresh">Plan start month <span class="scenario-source-tag" data-source-for="scenarioStartMonthFresh"></span></label><select id="scenarioStartMonthFresh">${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('')}</select></div>
  <div class="field"><label for="scenarioStartYearFresh">Plan start year <span class="scenario-source-tag" data-source-for="scenarioStartYearFresh"></span></label><input id="scenarioStartYearFresh" type="number" min="2020" max="2100" step="1" value="2026"></div>
  <div class="field"><label for="scenarioStartPortfolioFresh">Current investment portfolio <span class="scenario-source-tag" data-source-for="scenarioStartPortfolioFresh"></span></label><input id="scenarioStartPortfolioFresh" type="number" min="0" step="100" placeholder="Enter 0 if none"></div>
  <div class="field"><label for="scenarioStartSavingsFresh">Savings and cash <span class="scenario-source-tag" data-source-for="scenarioStartSavingsFresh"></span></label><input id="scenarioStartSavingsFresh" type="number" min="0" step="100" placeholder="Enter 0 if none"></div>
  <div class="field"><label for="scenarioStartDebtFresh">Other qualifying debts under Box 3 (€) <span class="scenario-source-tag" data-source-for="scenarioStartDebtFresh"></span></label><input id="scenarioStartDebtFresh" type="number" min="0" step="100" placeholder="Enter 0 if none"></div>
  <div class="field"><label for="scenarioBox3ModeFresh">Which Box 3 tax rules should we use? <span class="scenario-source-tag" data-source-for="scenarioBox3ModeFresh"></span></label><select id="scenarioBox3ModeFresh"><option value="none">Ignore Box 3 tax</option><option value="current" selected>2026 rules throughout</option><option value="transition" disabled>Transition rules unavailable</option><option value="future" disabled>Future rules unavailable</option></select></div>
  <div class="field"><label for="scenarioTaxPartnersFresh">Are you calculating alone or with a tax partner? <span class="scenario-source-tag" data-source-for="scenarioTaxPartnersFresh"></span></label><select id="scenarioTaxPartnersFresh" aria-describedby="scenarioPartnerHelp"><option value="" disabled>Choose for Box 3</option><option value="1" selected>1 person</option><option value="2">2 fiscal partners</option></select><p class="inline hidden" id="scenarioPartnerHelp">Your purchase uses two fiscal partners. Your investment plan uses one taxpayer. Choose which count to use for Box 3 in this comparison.</p></div>
  <div class="field"><label for="scenarioBox3PaySourceFresh">Pay Box 3 tax from <span class="scenario-source-tag" data-source-for="scenarioBox3PaySourceFresh"></span></label><select id="scenarioBox3PaySourceFresh"><option value="savings" selected>Savings / cash</option><option value="portfolio">Investment portfolio</option><option value="external">External cash flow</option></select></div>
  <div class="field"><label for="scenarioSavingsReturnFresh">Expected annual interest on savings (%) <span class="scenario-source-tag" data-source-for="scenarioSavingsReturnFresh"></span></label><input id="scenarioSavingsReturnFresh" type="number" min="-10" max="30" step="0.1" value="2"></div>
  <div class="field"><label for="scenarioDebtInterestFresh">Yearly interest on your Box 3 debts (%) <span class="scenario-source-tag" data-source-for="scenarioDebtInterestFresh"></span></label><input id="scenarioDebtInterestFresh" type="number" min="0" max="30" step="0.1" value="4"></div>
</div>
<div class="scenario-existing-finance" id="scenarioExistingMortgageFresh"><p class="subsection-title">Mortgage used by this comparison</p><div class="grid3">
  <div class="field"><label for="scenarioMortgageBalanceFresh">How much do you still owe? (€) <span class="scenario-source-tag" data-source-for="scenarioMortgageBalanceFresh"></span></label><input id="scenarioMortgageBalanceFresh" type="number" min="0" step="100" placeholder="Required"></div>
  <div class="field"><label for="scenarioMortgageRateFresh">Mortgage interest rate (% per year) <span class="scenario-source-tag" data-source-for="scenarioMortgageRateFresh"></span></label><input id="scenarioMortgageRateFresh" type="number" min="0" max="20" step="0.01" placeholder="Required"></div>
  <div class="field"><label for="scenarioMortgageYearsFresh">How many years are left on your mortgage? <span class="scenario-source-tag" data-source-for="scenarioMortgageYearsFresh"></span></label><input id="scenarioMortgageYearsFresh" type="number" min="1" max="40" step="1" placeholder="Required"></div>
  <div class="field"><label for="scenarioMortgageMethodFresh">Mortgage method <span class="scenario-source-tag" data-source-for="scenarioMortgageMethodFresh"></span></label><select id="scenarioMortgageMethodFresh"><option value="annuity">Annuity</option><option value="linear">Linear</option></select></div>
</div></div>
<p class="subsection-title">Mortgage tax relief (Box 1)</p><div class="grid3">
  <div class="field"><label for="scenarioTaxTreatmentFresh">How should we estimate your mortgage tax relief?</label><select id="scenarioTaxTreatmentFresh" aria-describedby="taxChoiceHelp"><option value="auto" selected>Automatic 2026 Box 1 calculation</option><option value="manual">Use my estimated deduction rate</option><option value="none">Exclude mortgage tax (compare gross costs)</option></select><p class="inline" id="taxChoiceHelp">Unsure how much qualifies? <button type="button" id="compareGross" class="secondary">Compare without mortgage tax relief</button></p></div>
  <div class="field scenario-tax-auto"><label for="scenarioIncomeFresh">Annual income before tax (Box 1, €) <span class="scenario-source-tag" data-source-for="scenarioIncomeFresh"></span></label><input id="scenarioIncomeFresh" type="number" min="0" step="1000" placeholder="Required for automatic tax"></div>
  <div class="field scenario-tax-enabled"><label for="scenarioWozFresh">WOZ value <span class="scenario-source-tag" data-source-for="scenarioWozFresh"></span></label><input id="scenarioWozFresh" type="number" min="0" step="1000" placeholder="Required when mortgage tax is included" aria-describedby="scenarioWozFreshHint"><p class="inline" id="scenarioWozFreshHint">Use the official property value on your municipal WOZ assessment.</p></div>
  <div class="field scenario-tax-manual hidden"><label for="scenarioManualDeductionFresh">Your estimated mortgage tax relief rate (%) <span class="scenario-source-tag" data-source-for="scenarioManualDeductionFresh"></span></label><input id="scenarioManualDeductionFresh" type="number" min="0" max="60" step="0.01" value="${DEDUCTION_CAP_PCT}"></div>
  <div class="field scenario-tax-eligibility"><label for="scenarioHraYearsFresh">How many years of mortgage tax relief do you have left? <span class="scenario-source-tag" data-source-for="scenarioHraYearsFresh"></span></label><input id="scenarioHraYearsFresh" type="number" min="0" max="30" step="1" placeholder="Required" aria-describedby="scenarioHraYearsFreshHint"><p class="inline" id="scenarioHraYearsFreshHint">If you have used 5 of 30 eligible years, enter 25. This is separate from your fixed interest period.</p></div>
  <div class="field scenario-tax-eligibility"><label for="scenarioQualifyingDebtFresh">What percentage of your mortgage qualifies for tax relief? <span class="scenario-source-tag" data-source-for="scenarioQualifyingDebtFresh"></span></label><input id="scenarioQualifyingDebtFresh" type="number" min="0" max="100" step="1" placeholder="Required" aria-describedby="scenarioQualifyingDebtFreshHint"><p class="inline" id="scenarioQualifyingDebtFreshHint">If €240,000 of your €300,000 mortgage qualifies, enter 80. Enter 100 only if the entire loan qualifies.</p></div>
</div>
<details class="inner-fold" id="advancedBox3Comparison"><summary>Advanced Box 3 settings (optional)</summary><div class="inner-fold-body"><p class="subsection-copy">The 2026 rules option holds the 2026 tax parameters constant throughout the comparison. Future rules and the transition are unavailable.</p><div class="grid4 advanced-grid">
  <div class="field"><label for="scenarioCurrentTaxRateFresh">2026 Box 3 tax rate %</label><input id="scenarioCurrentTaxRateFresh" type="number" min="0" max="100" step="0.1" value="${B3.taxRate*100}"></div>
  <div class="field"><label for="scenarioCurrentAllowanceFresh">2026 allowance per person</label><input id="scenarioCurrentAllowanceFresh" type="number" min="0" step="100" value="${B3.allowancePerPerson}"></div>
  <div class="field"><label for="scenarioInvestmentNotionalFresh">2026 assumed return on investments for tax (%)</label><input id="scenarioInvestmentNotionalFresh" type="number" min="0" max="30" step="0.01" value="${B3.investmentDeemedRate*100}"></div>
  <div class="field"><label for="scenarioSavingsNotionalFresh">2026 assumed return on savings for tax (%)</label><input id="scenarioSavingsNotionalFresh" type="number" min="0" max="30" step="0.01" value="${B3.savingsDeemedRate*100}"></div>
  <div class="field"><label for="scenarioDebtNotionalFresh">2026 assumed interest on debts for tax (%)</label><input id="scenarioDebtNotionalFresh" type="number" min="0" max="30" step="0.01" value="${B3.debtDeemedRate*100}"></div>
  <div class="field"><label for="scenarioDebtThresholdFresh">2026 debt threshold</label><input id="scenarioDebtThresholdFresh" type="number" min="0" step="100" value="${B3.debtThresholdPerPerson}"></div>
  <div class="field"><label for="scenarioFirstJan1PortfolioFresh">Investments on 1 January of the starting year (€)</label><input id="scenarioFirstJan1PortfolioFresh" type="number" min="0" step="100" data-optional="true" placeholder="Needed for a mid-year start"></div>
  <div class="field"><label for="scenarioFirstJan1SavingsFresh">Savings on 1 January of the starting year (€)</label><input id="scenarioFirstJan1SavingsFresh" type="number" min="0" step="100" data-optional="true" placeholder="Needed for a mid-year start"></div>
  <div class="field"><label for="scenarioFirstJan1DebtFresh">Box 3 debt on 1 January of the starting year (€)</label><input id="scenarioFirstJan1DebtFresh" type="number" min="0" step="100" data-optional="true" placeholder="Needed for a mid-year start"></div>
  <p class="inline" id="scenarioPeildatumLine">Box 3 uses what you owned and owed on 1 January. A home or investment you buy later in January counts from 1 January next year. One you sell later in January still counts this year. Enter your 1 January values from before the purchase or sale.</p>
  <div class="field"><label for="scenarioDebtRepaymentFresh">Monthly Box 3 debt repayment</label><input id="scenarioDebtRepaymentFresh" type="number" min="0" step="50" value="0"></div>
  <div class="field"><label for="scenarioDebtRepaymentSourceFresh">Debt repayment source</label><select id="scenarioDebtRepaymentSourceFresh"><option value="external" selected>External cash flow</option><option value="savings">Savings</option></select></div>
</div></div></details>`;
engine.querySelector('.scenario-builder').insertAdjacentElement('afterend',startingCard);

startingCard.querySelector('#compareGross').addEventListener('click',()=>{
  const choice=$('scenarioTaxTreatmentFresh');
  choice.value='none';
  choice.dispatchEvent(new Event('change',{bubbles:true}));
  choice.focus();
});
const sharedCard=engine.querySelector('#scenarioMonthlyBudgetNew')?.closest('.card');
if(sharedCard){
  const label=sharedCard.querySelector('.section-label');if(label)label.textContent='4 · Shared assumptions';
  const budgetLabel=sharedCard.querySelector('label[for="scenarioMonthlyBudgetNew"]');if(budgetLabel)budgetLabel.textContent='How much can you comfortably spend on housing each month? (€, optional)';
  const budget=engine.querySelector('#scenarioMonthlyBudgetNew');if(budget){budget.value='';budget.dataset.optional='true';budget.placeholder='Optional';}
  const budgetHelp=budget?.closest('.field')?.querySelector('.inline');if(budgetHelp)budgetHelp.textContent='We use this limit to flag high monthly costs. It does not change which option ends with more money.';
  const ownerFields=['scenarioVveNew','scenarioMaintenanceNew','scenarioOwnerTaxesNew','scenarioInsuranceNew','scenarioGroundLeaseNew'].map(id=>engine.querySelector(`#${id}`)?.closest('.field')).filter(Boolean);
  const firstOwner=ownerFields[0];
  if(firstOwner){
    const ownerWrap=document.createElement('div');ownerWrap.className='scenario-owner-block';
    ownerWrap.innerHTML=`<div class="field"><label for="scenarioOwnerTotalNew">Owner costs excluding mortgage, per month</label><input id="scenarioOwnerTotalNew" type="number" min="0" step="25" placeholder="Enter total monthly amount"><p class="inline">Includes VvE/service charges, maintenance, owner taxes, building insurance and ground lease.</p></div><label class="scenario-owner-toggle"><input id="scenarioOwnerItemizedNew" type="checkbox"> Break down this amount</label><div id="scenarioOwnerBreakdownFields" class="grid3 hidden"></div>`;
    firstOwner.parentElement.insertBefore(ownerWrap,firstOwner);
    const detailGrid=ownerWrap.querySelector('#scenarioOwnerBreakdownFields');ownerFields.forEach(field=>detailGrid.appendChild(field));
  }
}
const resultCard=engine.querySelector('#scenarioVerdictNew')?.closest('.card');if(resultCard){const label=resultCard.querySelector('.section-label');if(label)label.textContent='5 · Review and result';const review=document.createElement('details');review.id='scenarioReviewPanel';review.className='inner-fold';review.open=true;review.innerHTML='<summary>Figures behind this comparison</summary><div class="inner-fold-body"><div id="scenarioReviewSummary" class="scenario-review-list"></div></div>';resultCard.insertBefore(review,engine.querySelector('#scenarioVerdictNew'));}
const builderLabel=engine.querySelector('.scenario-builder .section-label');if(builderLabel)builderLabel.textContent='2 · Choose the decision';
if(divider)divider.insertAdjacentElement('afterend',engine);else panel.prepend(engine);
for(const scope of ['scenario','buy-rent','downpayment'])II.installRateChange(scope);
engine.querySelector('#scenarioPurchaseHraEnabledNew')?.closest('.grid2')?.classList.add('hidden');

const style=document.createElement('style');
style.textContent=`.scenario-legacy-hidden{display:none!important}.scenario-builder .scenario-specific-new{margin-top:14px;padding-top:14px;border-top:.5px solid var(--border)}.scenario-principle{margin-top:4px}.scenario-budget-status{margin-top:10px}.scenario-budget-status.warn{background:var(--amberbg);color:var(--amber)}.scenario-budget-warning{color:var(--amber)!important;font-weight:600}.scenario-verdict-new{background:var(--accentbg);border-radius:var(--small);padding:15px 17px;margin-bottom:12px;color:var(--secondary);font-size:13px;line-height:1.55}.scenario-verdict-new.invalid{background:var(--amberbg);color:var(--amber)}.scenario-verdict-new strong{display:block;color:var(--text);font-size:15px;margin-bottom:3px}.scenario-verdict-new small{display:block;color:var(--muted);margin-top:7px;font-size:11px}.scenario-result-grid-new{margin-top:4px}.strategy-result-new{border:1px solid var(--border);border-radius:var(--radius);padding:17px;background:var(--alt);min-width:0}.strategy-result-new.leader{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.strategy-name-new{font-size:14px;font-weight:600}.strategy-label-new{font-size:11px;color:var(--muted);margin-top:3px}.strategy-value-new{font-size:24px;font-weight:600;letter-spacing:-.02em;margin:5px 0 12px}.strategy-mini-new{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:.5px solid var(--border);font-size:11px}.strategy-mini-new span{color:var(--muted)}.strategy-mini-new strong{text-align:right}.scenario-table-wrap-new,.sensitivity-wrap-new{margin-top:10px;max-height:430px}.scenario-table-new{min-width:620px}.scenario-table-new th:first-child,.scenario-table-new td:first-child{text-align:left}.scenario-purchase-rules{margin-top:14px}.scenario-purchase-rules.hidden{display:none!important}.scenario-funding-difference-ok{color:var(--green);font-weight:600}.scenario-funding-difference-bad{color:var(--amber);font-weight:600}@media(max-width:800px){.scenario-specific-grid-new{grid-template-columns:1fr}}`;
style.textContent+=`.scenario-source-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.scenario-source-option{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--border);border-radius:var(--radius);padding:15px;cursor:pointer;background:var(--alt)}.scenario-source-option:has(input:checked){border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.scenario-source-option input{margin-top:3px}.scenario-source-option span{display:grid;gap:4px}.scenario-source-option small{color:var(--muted);font-weight:400;line-height:1.4}.scenario-source-tag{display:inline-block;color:var(--accent);font-size:9px;font-weight:600;margin-left:4px}.scenario-owner-block{grid-column:1/-1;border-top:.5px solid var(--border);padding-top:12px}.scenario-owner-block>.field{max-width:420px}.scenario-owner-toggle{display:inline-flex;gap:7px;align-items:center;margin:8px 0 12px;cursor:pointer}.scenario-existing-finance{margin-top:16px}.scenario-review-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 16px;margin-top:8px}.scenario-review-list span{font-size:11px;color:var(--secondary)}@media(max-width:800px){.scenario-source-grid,.scenario-review-list{grid-template-columns:1fr}}`;
document.head.appendChild(style);
const economicDisclosure=document.createElement('div');
economicDisclosure.className='callout';
economicDisclosure.innerHTML='Future euros, before inflation. Investment returns are uncertain, and money repaid on a mortgage is hard to get back. <button type="button" class="info-button" id="scenarioRiskInfo" aria-expanded="false" aria-controls="scenarioRiskPanel" aria-label="More about risk and liquidity">ⓘ</button><span id="scenarioRiskPanel" class="info-panel" role="region" aria-labelledby="scenarioRiskInfo">Risk and liquidity: results are nominal euros, not inflation-adjusted purchasing power. Investment returns are uncertain and sequence-dependent. Mortgage repayment is less liquid than cash or investments, and this model does not assign liquidity a euro value.</span>';
$('scenarioBudgetStatusNew')?.insertAdjacentElement('beforebegin',economicDisclosure);

function selectedMortType(){const v=$('scenarioMortgageMethodNew').value;if(v==='linear'||v==='annuity')return v;return document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType||'annuity'}
function mainMortgage(){
  const buying=$('mortgageMode')?.value==='purchase';
  const purchase=buying?window.PurchaseCosts?.getSummary():null;
  return {
    balance:buying?(purchase?.valid?purchase.requiredLoan:''):$('mortBalance').value,
    ratePct:$(buying?'purchaseRate':'mortRate').value,
    years:$(buying?'purchaseYears':'mortYears').value,
    ...II.mortgageRateChange(),
    purchase
  };
}
function hraContext(){return window.LogicIntegrityUI?.mortgageTaxContext?.()||{hraRemainingMonths:360,qualifyingInterestFraction:1}}
// Preserve missing and out-of-range entries until validation. In particular,
// a missing return must never acquire the meaning of an explicit zero.
const importedNumbers={
  startYear:'scenarioStartYearFresh',annualReturn:'scenarioReturnNew',
  startPortfolio:'scenarioStartPortfolioFresh',box3Savings:'scenarioStartSavingsFresh',
  box3Debt:'scenarioStartDebtFresh',box3SavingsReturn:'scenarioSavingsReturnFresh',
  box3DebtInterest:'scenarioDebtInterestFresh',box3DebtMonthlyRepayment:'scenarioDebtRepaymentFresh',
  currentTaxRate:'scenarioCurrentTaxRateFresh',currentAllowance:'scenarioCurrentAllowanceFresh',
  currentNotional:'scenarioInvestmentNotionalFresh',currentSavingsNotional:'scenarioSavingsNotionalFresh',
  currentDebtNotional:'scenarioDebtNotionalFresh',currentDebtThreshold:'scenarioDebtThresholdFresh'
};
function copyPlannerNumbers(){
  for(const [from,to] of Object.entries(importedNumbers)){
    const input=$(from);
    const valid=II.validateControl(input).valid;
    setScenarioValue(to,valid?input.value:'');
    if(!valid){
      const tag=document.querySelector('[data-source-for="'+to+'"]');
      if(tag)tag.textContent='Correct the source and refresh, or enter a value here';
    }
  }
}

function scenarioBox3(){
  return{
    mode:$('scenarioBox3ModeFresh')?.value||'none',taxPartners:clamp(num('scenarioTaxPartnersFresh',1),1,2),paySource:$('scenarioBox3PaySourceFresh')?.value||'savings',
    currentTaxRate:clamp(num('scenarioCurrentTaxRateFresh',B3.taxRate*100),0,100)/100,currentAllowance:Math.max(0,num('scenarioCurrentAllowanceFresh',B3.allowancePerPerson)),currentNotional:clamp(num('scenarioInvestmentNotionalFresh',B3.investmentDeemedRate*100),0,30)/100,
    currentSavingsNotional:clamp(num('scenarioSavingsNotionalFresh',B3.savingsDeemedRate*100),0,30)/100,currentDebtNotional:clamp(num('scenarioDebtNotionalFresh',B3.debtDeemedRate*100),0,30)/100,currentDebtThreshold:Math.max(0,num('scenarioDebtThresholdFresh',B3.debtThresholdPerPerson)),
    firstJan1Portfolio:optional('scenarioFirstJan1PortfolioFresh'),firstJan1Savings:optional('scenarioFirstJan1SavingsFresh'),firstJan1Debt:optional('scenarioFirstJan1DebtFresh'),
    savings:Math.max(0,num('scenarioStartSavingsFresh',0)),debt:Math.max(0,num('scenarioStartDebtFresh',0)),savingsReturnPct:clamp(num('scenarioSavingsReturnFresh',2),-10,30),debtInterestPct:clamp(num('scenarioDebtInterestFresh',4),0,30),
    debtMonthlyRepayment:Math.max(0,num('scenarioDebtRepaymentFresh',0)),debtRepaymentSource:$('scenarioDebtRepaymentSourceFresh')?.value==='savings'?'savings':'external',
  };
}

function plannerTaxConfig(){
  const blocked=$('grossIncome')?.dataset.rulingUnavailable==='1';
  const hra=hraContext(),mode=$('deductionMode')?.value||'auto',income=blocked?0:Math.max(0,num('grossIncome',0));
  return{enabled:blocked?false:$('mortTaxEnabled')?.checked!==false,calculationMode:mode==='manual'?'manual-rate':'box1-2026',deductionRate:blocked?0:FC.appliedOwnHomeDeductionRate({mode,manualRatePct:num('manualDeduction',DEDUCTION_CAP_PCT),grossIncome:income}),box1IncomeBeforeOwnHome:income,wozValue:Math.max(0,num('wozValue',0)),hraRemainingMonths:hra.hraRemainingMonths,qualifyingInterestFraction:hra.qualifyingInterestFraction};
}

function plannerSnapshot(){
  return {mortgageType:document.querySelector('.compare-card.active[data-mort-type]')?.dataset.mortType||'annuity',
    mortgage:mainMortgage(),tax:plannerTaxConfig(),box3:{taxPartners:num('taxPartners',1)}};
}

function scenarioTaxConfig(mode){
  const purchaseMode=SC.isPurchaseMode(mode),treatment=$('scenarioTaxTreatmentFresh')?.value||'auto',income=Math.max(0,num('scenarioIncomeFresh',0));
  const purchaseTerm=mode==='downpayment'?clamp(num('scenarioDpYearsNew',30),1,40):clamp(num('scenarioBuyYearsNew',30),1,40);
  const hraMonths=purchaseMode?Math.min(360,Math.round(purchaseTerm*12)):Math.min(360,Math.round(Math.max(0,num('scenarioHraYearsFresh',0))*12));
  const qualifying=purchaseMode?1:clamp(num('scenarioQualifyingDebtFresh',0),0,100)/100;
  const manual=treatment==='manual',enabled=treatment!=='none';
  return{enabled,calculationMode:manual?'manual-rate':'box1-2026',deductionRate:enabled?FC.appliedOwnHomeDeductionRate({mode:manual?'manual':'auto',manualRatePct:num('scenarioManualDeductionFresh',DEDUCTION_CAP_PCT),grossIncome:income}):0,box1IncomeBeforeOwnHome:income,wozValue:Math.max(0,num('scenarioWozFresh',0)),hraRemainingMonths:hraMonths,qualifyingInterestFraction:qualifying};
}

function scenarioStartingData(mode){return{startYear:clamp(num('scenarioStartYearFresh',2026),2020,2100),startMonth:clamp(num('scenarioStartMonthFresh',1),1,12),investmentReturnPct:clamp(num('scenarioReturnNew',5),-30,30),startPortfolio:Math.max(0,num('scenarioStartPortfolioFresh',0)),mortgageType:$('scenarioMortgageMethodFresh')?.value==='linear'?'linear':'annuity',mortgage:{...II.mortgageRateChange('scenario'),balance:Math.max(0,num('scenarioMortgageBalanceFresh',0)),ratePct:clamp(num('scenarioMortgageRateFresh',0),0,20),years:clamp(num('scenarioMortgageYearsFresh',30),1,40)},tax:scenarioTaxConfig(mode),box3:scenarioBox3()}}

let scenarioSourceMode=null,showMissing=false,firstMissing=null;
const touchedFields=new Set();
const resultAction=document.createElement('button');
resultAction.id='scenarioResultAction';
resultAction.className='scenario-result-action';
resultAction.type='button';
engine.appendChild(resultAction);
function focusAnswer(el){
  if(!el)return;
  for(let p=el;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'center'});
}
resultAction.addEventListener('click',()=>{
  showMissing=true;
  updateEngine();
  focusAnswer(firstMissing||$('purchaseReviewConfirm')||$('scenarioVerdictNew'));
});
$('scenarioVerdictNew').tabIndex=-1;
let confirmedAssumptions=null;
const editedAssumptions=new Set();
function resetReview(){
  showMissing=false;firstMissing=null;confirmedAssumptions=null;
  touchedFields.clear();editedAssumptions.clear();
}
function financingCostSummary(config,ledgers){
  const rules=config.purchaseRules,base=rules.deductibleFinancingCosts;
  const snapshot=purchaseSnapshot(),paid=snapshot?.initialFee||0;
  const share=rules.qualifyingInterestFraction??config.tax.qualifyingInterestFraction??1;
  function describe(ledger){
    const fee=paid||ledger?.nhgFee||0;
    const total=base+(paid||rules.deductNhgFee===false?0:fee*share);
    const amount=OI.formatClosingCash(total);
    const explanation='We use '+amount+' of mortgage costs to estimate your first-year tax relief';
    if(rules.deductNhgFee===false&&fee)return explanation+'. The NHG fee is excluded from the tax estimate.';
    if(!fee)return explanation+'.';
    return explanation+' ('+OI.formatClosingCash(fee)+
      (paid?' NHG fee already entered in purchase costs':' NHG fee calculated for this loan')+').';
  }
  const a=describe(ledgers?.A),b=describe(ledgers?.B);
  return ledgers?.B&&a!==b?'Option A: '+a+' · Option B: '+b:a;
}
function reviewPurchase(config,verdict,ledgers){
  const cashId='scenarioUpfrontCashTreatmentNew',costId='scenarioDeductibleFinancingCostsNew';
  const auto=config.tax.enabled&&config.tax.calculationMode==='box1-2026'&&config.purchaseRules.propertyUse==='main-residence';
  const key=JSON.stringify([scenarioSourceMode,config.mode,config.upfrontCashTreatment,auto?financingCostSummary(config,ledgers):null]);
  const review=document.createElement('div');
  review.id='purchaseDecisionReview';
  const title=document.createElement('strong');
  title.textContent='Check your purchase assumptions';
  review.appendChild(title);
  function add(id,summary){
    const row=document.createElement('p'),edit=document.createElement('button');
    edit.type='button';edit.textContent='Edit';
    edit.setAttribute('aria-label','Edit '+summary);
    edit.onclick=()=>focusAnswer($(id));
    const snapshot=purchaseSnapshot(),imported=scenarioSourceMode==='imported';
    const original=id===cashId?(snapshot?'savings':'invest'):(snapshot?.deductible??0);
    const changed=id===cashId?config.upfrontCashTreatment!==original:snapshot?.manualDeduction||config.purchaseRules.deductibleFinancingCosts!==original;
    let source=editedAssumptions.has(id)||changed?'Edited here':'Starting assumption';
    if(imported&&!editedAssumptions.has(id)&&!changed){
      source=id===costId&&snapshot?.deductible!=null?'Copied from purchase costs at import':'Comparison default';
    }
    if(imported&&snapshot&&id===costId&&snapshot.deductible==null&&!editedAssumptions.has(id))source='Saved comparison value';
    if(id===costId&&snapshot?.manualDeduction)source='Amount entered here. Confirm it for the current qualifying share';
    if(id===costId&&source==='Copied from purchase costs at import'&&[ledgers?.A,ledgers?.B].some(ledger=>ledger?.nhgFee>0)){
      source='Base costs copied at import, NHG fee calculated here';
    }
    row.append(summary+' · '+source+' ',edit);review.appendChild(row);
  }
  add(cashId,config.upfrontCashTreatment==='savings'?'Keep remaining cash in savings':'Invest remaining cash');
  if(auto)add(costId,financingCostSummary(config,ledgers));
  if(confirmedAssumptions!==key){
    const button=document.createElement('button');
    button.id='purchaseReviewConfirm';button.type='button';button.textContent='Confirm assumptions and view result';
    button.onclick=()=>{confirmedAssumptions=key;updateEngine();focusAnswer(verdict);};
    review.appendChild(button);resultCard.classList.add('awaiting-purchase-review');
  }
  verdict.before(review);
  return confirmedAssumptions!==key;
}
const sourceFieldIds=['scenarioStartMonthFresh','scenarioStartYearFresh','scenarioStartPortfolioFresh','scenarioStartSavingsFresh','scenarioStartDebtFresh','scenarioBox3ModeFresh','scenarioTaxPartnersFresh','scenarioBox3PaySourceFresh','scenarioSavingsReturnFresh','scenarioDebtInterestFresh','scenarioMortgageBalanceFresh','scenarioMortgageRateFresh','scenarioMortgageYearsFresh','scenarioFixedRateMonthsFresh','scenarioResetRateFresh','scenarioMortgageMethodFresh','scenarioIncomeFresh','scenarioWozFresh','scenarioManualDeductionFresh','scenarioHraYearsFresh','scenarioQualifyingDebtFresh'];
function setScenarioValue(id,value){const el=$(id);if(el&&value!==null&&value!==undefined)el.value=String(value)}
function setSourceTags(label){document.querySelectorAll('.scenario-source-tag').forEach(tag=>{tag.textContent=label});}
// The same household cash has two dates. A new purchase starts before closing.
// An existing-loan strategy starts with what was left after that purchase.
function purchaseSnapshot(){
  try{return JSON.parse($('scenarioPurchaseSnapshot').value||'null');}catch{return null;}
}
// Repayment and sale start from the imported purchase, never from one
// of the two hypothetical down-payment strategies. Rebuild on restore too.
function legacyDeductionUnknown(copy){
  return copy&&typeof copy.deductFees!=='boolean'&&
    (copy.initialFee>0||copy.nhgMode&&copy.nhgMode!=='none'||num('scenarioDeductibleFinancingCostsNew')>0);
}
function importedClosing(copy){
  const unresolved='Check the loan, purchase costs, appraisal, NHG and tax eligibility in Buy vs Rent or update the comparison from your plan.';
  const selected=$('scenarioPurchaseNhgModeNew').value;
  const paid=copy.initialFee>0;
  if(paid&&(selected!=='none'||num('scenarioBuyCostsNew')<copy.initialFee))
    return {reason:'Keep the paid NHG fee in other costs and turn off the additional NHG calculation in Buy vs Rent.'};
  if(copy.nhgMode&&copy.nhgMode!=='none'&&selected==='none')return {reason:unresolved};
  if(!$('scenarioDeductibleFinancingCostsNew'))return {reason:unresolved};
  if(legacyDeductionUnknown(copy)&&$('scenarioTaxTreatmentFresh').value!=='none')
    return {reason:'Update from your plan to confirm which mortgage costs qualify for tax relief.'};
  const purchase=config('buy-rent');
  const rules=purchase.purchaseRules;
  const required=['scenarioBuyPriceNew','scenarioBuyCostsNew','scenarioDownPaymentNew','scenarioPurchaseAppraisedValueNew'];
  if(rules.transferTaxMode==='manual')required.push(rules.jointManual?'scenarioJointTransferTaxNew':'scenarioManualTransferTaxNew');
  if(selected==='energy')required.push('scenarioQualifyingEnergySpendNew');
  if(rules.propertyUse==='main-residence'&&$('scenarioTaxTreatmentFresh').value!=='none')
    required.push('scenarioPurchaseHraYearsNew','scenarioPurchaseQualifyingDebtPctNew');
  if(!String(copy.before??'').trim()||!Number.isFinite(Number(copy.before))||Number(copy.before)<0||
    required.some(id=>!$(id).value.trim()||Number($(id).value)<0))return {reason:unresolved};
  purchase.buyRent.cash=Number(copy.before);
  const ledger=window.Stage10Remediation.purchaseFundingForCall(purchase);
  if(ledger.propertyPrice!==copy.price||rules.notaryTransferDate!==copy.transferDate||
     Math.abs(ledger.mortgageProceeds-num('scenarioMortgageBalanceFresh'))>.005||
     ledger.errors.some(error=>error.code!=='purchase-cash-shortfall'))return {reason:unresolved};
  const fee=paid?copy.initialFee:ledger.nhgFee;
  const reason=ledger.fundingShortfall>0?
    `This purchase has a funding gap of ${OI.formatClosingCash(ledger.fundingShortfall)}${fee?' including the NHG fee':''}. Review Buy vs Rent before comparing loans.`:'';
  const jointConfirmed=rules.buyingWith==='alone'||(rules.buyingWith==='one'&&$('scenarioJointProfile').checked);
  return {ledger,reason,fee,rules,jointConfirmed,profile:$('scenarioImportedHomeProfile').value};
}
// Linked comparisons use one acquisition. Edit these terms in Buy vs Rent.
const linkedFields={
  scenarioMortgageRateFresh:'scenarioBuyRateNew',scenarioMortgageYearsFresh:'scenarioBuyYearsNew',
  scenarioFixedRateMonthsFresh:'scenarioBuyFixedRateMonthsNew',scenarioResetRateFresh:'scenarioBuyResetRateNew',
  scenarioHraYearsFresh:'scenarioPurchaseHraYearsNew',scenarioQualifyingDebtFresh:'scenarioPurchaseQualifyingDebtPctNew'
};
function linkPurchaseTerms(linked){
  for(const [target,source] of Object.entries(linkedFields)){
    const field=$(target);
    field.readOnly=linked;
    if(linked)field.value=$(source).value;
    const tag=document.querySelector('[data-source-for="'+target+'"]');
    if(tag&&linked)tag.textContent='Edit in Buy vs Rent';
  }
  if(linked)$('scenarioMortgageMethodFresh').value=$('scenarioBuyMortgageTypeNew').value;
}
let linkedClosing=null;
function selectSnapshotCash(mode){
  linkedClosing=null;
  const savings=$('scenarioStartSavingsFresh');
  savings.readOnly=false;
  const copy=purchaseSnapshot();
  const imported=copy&&scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED;
  linkPurchaseTerms(Boolean(imported&&!SC.isPurchaseMode(mode)));
  if(!imported)return;
  // Older saved purchases recorded the confirmation only in the joint checkbox.
  if(copy.fiscalPartners===undefined){
    copy.fiscalPartners=$('scenarioJointProfile').checked;
    if(copy.fiscalPartners&&$('scenarioTaxPartnersFresh').value==='1')setScenarioValue('scenarioTaxPartnersFresh','');
    $('scenarioPurchaseSnapshot').value=JSON.stringify(copy);
  }
  const key=SC.isPurchaseMode(mode)?'before':'after';
  if(copy.active!==key){
    if(copy.active==='before')copy.before=savings.value;
    if(key==='before')savings.value=copy.before;
    copy.active=key;
  }
  linkedClosing=key==='after'?importedClosing(copy):null;
  if(linkedClosing){
    savings.readOnly=true;
    savings.value=linkedClosing.ledger?.remainingSavings??'';
  }
  $('scenarioPurchaseSnapshot').value=JSON.stringify(copy);
  const tag=document.querySelector('[data-source-for="scenarioStartSavingsFresh"]');
  if(tag)tag.textContent=linkedClosing?'Cash after closing (from Buy vs Rent)':'Savings before closing';
}
// Existing loans never supply the financing terms of a hypothetical purchase.
function setPurchaseLoanTerms(loan={}){
  for(const prefix of ['scenarioBuy','scenarioDp']){
    setScenarioValue(prefix+'RateNew',loan.ratePct??'');
    setScenarioValue(prefix+'YearsNew',loan.years??'');
    setScenarioValue(prefix+'FixedRateMonthsNew',loan.fixedRateMonths??'');
    setScenarioValue(prefix+'ResetRateNew',loan.resetRatePct??'');
  }
}
function copyPurchase(p,x){
  setPurchaseLoanTerms(x.mortgage);
  const buyers=$('purchaseBuyingWith').value;
  const joint=buyers!=='alone';
  const treatment=$('purchaseTransferTaxMode').value;
  const manual=treatment==='manual'||joint;
  const initialFee=p.nhgFee||0;
  // A paid fee is already in other costs. An unpaid fee needs the scenario's own NHG check.
  const nhgMode=initialFee||p.occupancy!=='main'?'none':$('purchaseNhgMode').value;
  if(p.fiscalPartners&&x.box3.taxPartners!==2)setScenarioValue('scenarioTaxPartnersFresh','');
  const costs=p.baseCosts+initialFee;
  const debtShare=x.tax.qualifyingInterestFraction;
  const deductFees=$('purchaseDeductFees').checked&&p.deductionsEligible;
  const eligibleBeforeShare=p.deductibleFinancingCosts+initialFee;
  const deductible=deductFees?eligibleBeforeShare*debtShare:0;
  const data={
    scenarioBuyPriceNew:p.price,scenarioDpPriceNew:p.price,scenarioDownPaymentNew:p.downPayment,scenarioDownANew:p.downPayment,
    scenarioBuyCostsNew:costs,scenarioDpCostsNew:costs,scenarioDeductibleFinancingCostsNew:deductible,
    scenarioBuyMortgageTypeNew:x.mortgageType,scenarioDpMortgageTypeNew:x.mortgageType,
    scenarioPurchaseTypeNew:'existing-home',scenarioPurchaseNhgModeNew:nhgMode,scenarioUpfrontCashTreatmentNew:'savings',
    scenarioBindingOfferDateNew:'',scenarioNhgNonEnergyCostStackNew:'',scenarioQualifyingEnergySpendNew:nhgMode==='energy'?'':0,
    scenarioPropertyUseNew:p.nonMain?'non-main':'main-residence',
    scenarioBuyingWithNew:buyers,scenarioTransferTaxModeNew:joint?(p.nonMain?'other-home':'main'):p.nonMain&&!manual?'other-home':treatment,
    scenarioBuyerAgeNew:$('purchaseStarterAge').value,scenarioJointTransferTaxNew:joint?p.transferTax:'',
    scenarioManualTransferTaxNew:treatment==='manual'?p.transferTax:0,
    scenarioPurchaseAppraisedValueNew:p.appraisal??'',scenarioNotaryTransferDateNew:$('purchaseNotaryTransferDate').value,
    scenarioGroundRentBoughtOffNew:$('purchaseGroundRentBoughtOff').value,
    scenarioGroundRentPerpetualNew:$('purchaseGroundRentPerpetual').value,
    scenarioGroundRentNotaryNew:$('purchaseGroundRentNotary').value,scenarioGroundLeaseNew:p.groundLeaseAnnual,
    scenarioPurchaseQualifyingDebtPctNew:p.nonMain?0:100*debtShare,
    scenarioPurchaseHraYearsNew:p.nonMain?0:x.tax.hraRemainingMonths/12
  };
  Object.entries(data).forEach(([id,value])=>setScenarioValue(id,value));
  $('scenarioJointProfile').checked=joint&&p.occupancy==='main'&&!p.box1Blocked;
  $('scenarioAppraisalAtPriceNew').checked=p.appraisalSource==='auto';
  $('scenarioStarterUnusedNew').value=$('singleStarterUsed')?.value||'';
  $('scenarioStarterMainResidenceNew').checked=!p.nonMain;
  const other=$('purchaseOwnerMonthly').value;
  setScenarioValue('scenarioMonthlyBudgetNew',$('purchaseComfortMonthly').value);
  setScenarioValue('scenarioOwnerTotalNew',other);
  // A single monthly entry covers all non-lease costs. Keep ground rent
  // separate for Box 1 without duplicating any previous itemized expenses.
  $('scenarioOwnerItemizedNew').checked=p.groundLeaseAnnual>0;
  setScenarioValue('scenarioVveNew',other||0);
  for(const id of ['scenarioMaintenanceNew','scenarioOwnerTaxesNew','scenarioInsuranceNew'])setScenarioValue(id,0);
  syncOwnerMode();
  $('scenarioPurchaseSnapshot').value=JSON.stringify({
    before:String(p.savings),active:null,nhgMode,deductible,deductFees,eligibleBeforeShare,
    occupancy:p.occupancy,fiscalPartners:p.fiscalPartners,initialFee,
    manual,tax:p.transferTax,price:p.price,transferDate:data.scenarioNotaryTransferDateNew
  });
  selectSnapshotCash($('comparisonType').value);
}
function clearImportedPurchase(){
  const old=purchaseSnapshot();
  $('scenarioPurchaseSnapshot').value='';
  if(!old)return;
  setPurchaseLoanTerms();
  // Do not leak a previous joint purchase or paid fee into a fresh comparison.
  const defaults={scenarioBuyingWithNew:'alone',scenarioPurchaseTypeNew:'existing-home',
    scenarioBindingOfferDateNew:'',scenarioNhgNonEnergyCostStackNew:'',scenarioQualifyingEnergySpendNew:0,
    scenarioJointTransferTaxNew:'',scenarioManualTransferTaxNew:0,scenarioBuyerAgeNew:'',scenarioStarterUnusedNew:'',
    scenarioNotaryTransferDateNew:'',scenarioGroundRentNotaryNew:'',scenarioGroundRentBoughtOffNew:'no',
    scenarioGroundRentPerpetualNew:'dont-know',scenarioPurchaseAppraisedValueNew:'',
    scenarioTransferTaxModeNew:'main',scenarioPurchaseNhgModeNew:'none',scenarioPropertyUseNew:'main-residence',scenarioUpfrontCashTreatmentNew:'invest',
    scenarioDeductibleFinancingCostsNew:0,scenarioPurchaseQualifyingDebtPctNew:'',scenarioPurchaseHraYearsNew:''};
  Object.entries(defaults).forEach(([id,value])=>setScenarioValue(id,value));
  $('scenarioJointProfile').checked=false;
  $('scenarioAppraisalAtPriceNew').checked=true;
}
function applyPlannerSnapshot(){
  const x=plannerSnapshot(),t=x.tax;
  setSourceTags('Copied from your plan');
  copyPlannerNumbers();
  const selectors={startMonth:'scenarioStartMonthFresh',box3Mode:'scenarioBox3ModeFresh',
    taxPartners:'scenarioTaxPartnersFresh',box3PaySource:'scenarioBox3PaySourceFresh',
    box3DebtRepaymentSource:'scenarioDebtRepaymentSourceFresh'};
  for(const [from,to] of Object.entries(selectors))setScenarioValue(to,$(from).value);
  setScenarioValue('scenarioFixedRateMonthsFresh',x.mortgage.fixedRateMonths??'');
  setScenarioValue('scenarioResetRateFresh',x.mortgage.resetRatePct??'');
  setScenarioValue('scenarioMortgageBalanceFresh',x.mortgage.balance);setScenarioValue('scenarioMortgageRateFresh',x.mortgage.ratePct);setScenarioValue('scenarioMortgageYearsFresh',x.mortgage.years);setScenarioValue('scenarioMortgageMethodFresh',x.mortgageType);setScenarioValue('scenarioTaxTreatmentFresh',t.enabled===false?'none':t.calculationMode==='manual-rate'?'manual':'auto');setScenarioValue('scenarioIncomeFresh',t.box1IncomeBeforeOwnHome);setScenarioValue('scenarioWozFresh',t.wozValue);setScenarioValue('scenarioManualDeductionFresh',t.deductionRate*100);setScenarioValue('scenarioHraYearsFresh',t.hraRemainingMonths/12);setScenarioValue('scenarioQualifyingDebtFresh',t.qualifyingInterestFraction*100);
  // Keep the imported tax scope with its snapshot, independent of later Mortgage edits.
  const p=x.mortgage.purchase;
  const profile=!p?'existing':!p.valid?'invalid':p.nonMain?'non-main':p.box1Blocked?'unconfirmed':'main';
  setScenarioValue('scenarioImportedHomeProfile',profile);
  if(profile==='non-main'){
    setScenarioValue('scenarioTaxTreatmentFresh','none');
    setScenarioValue('scenarioHraYearsFresh',0);
    setScenarioValue('scenarioQualifyingDebtFresh',0);
  }
  const prev=purchaseSnapshot();
  if(prev&&!p){
    clearImportedPurchase();
    for(const id of ['scenarioBuyPriceNew','scenarioDpPriceNew','scenarioDownPaymentNew','scenarioDownANew','scenarioBuyCostsNew','scenarioDpCostsNew'])setScenarioValue(id,'');
  }
  if(p?.valid&&!window.PlannerCash?.conflict&&II.validateIds(['box3Savings','startPortfolio']).valid)copyPurchase(p,x);
  else if(p||window.PlannerCash?.conflict||!II.validateIds(['box3Savings','startPortfolio']).valid){
    clearImportedPurchase();
    setScenarioValue('scenarioImportedHomeProfile','invalid');
    setScenarioValue('scenarioStartSavingsFresh','');
  }
}

function clearPersonalScenarioFields(){
  setPurchaseLoanTerms();
  ['scenarioMonthlyBudgetNew','scenarioStartPortfolioFresh','scenarioStartSavingsFresh','scenarioStartDebtFresh','scenarioMortgageBalanceFresh','scenarioMortgageRateFresh','scenarioMortgageYearsFresh','scenarioFixedRateMonthsFresh','scenarioResetRateFresh','scenarioIncomeFresh','scenarioWozFresh','scenarioHraYearsFresh','scenarioQualifyingDebtFresh','scenarioOwnerTotalNew','scenarioVveNew','scenarioMaintenanceNew','scenarioOwnerTaxesNew','scenarioInsuranceNew','scenarioGroundLeaseNew','scenarioBuyPriceNew','scenarioBuyCostsNew','scenarioDownPaymentNew','scenarioRentNew','scenarioBuyWozNew','scenarioDpPriceNew','scenarioDpCostsNew','scenarioDownANew','scenarioDownBNew','scenarioDpWozNew','scenarioHomeValueNew','scenarioSellRentNew','scenarioSellWozNew','scenarioExtraMonthlyNew'].forEach(id=>{const el=$(id);if(el)el.value='';});
}

function startFreshScenario(){
  clearImportedPurchase();
  $('scenarioBudgetPolicy').value='fixed';
  setScenarioValue('scenarioImportedHomeProfile','');
  $('scenarioJointProfile').checked=false;
  clearPersonalScenarioFields();['scenarioFirstJan1PortfolioFresh','scenarioFirstJan1SavingsFresh','scenarioFirstJan1DebtFresh'].forEach(id=>{const el=$(id);if(el)el.value='';});
  const defaults={scenarioStartMonthFresh:1,scenarioStartYearFresh:2026,scenarioHorizonNew:10,scenarioReturnNew:5,scenarioBox3ModeFresh:'current',scenarioTaxPartnersFresh:1,scenarioBox3PaySourceFresh:'savings',scenarioSavingsReturnFresh:2,scenarioDebtInterestFresh:4,scenarioMortgageMethodFresh:'annuity',scenarioTaxTreatmentFresh:'auto',scenarioManualDeductionFresh:DEDUCTION_CAP_PCT,scenarioCurrentTaxRateFresh:B3.taxRate*100,scenarioCurrentAllowanceFresh:B3.allowancePerPerson,scenarioInvestmentNotionalFresh:B3.investmentDeemedRate*100,scenarioSavingsNotionalFresh:B3.savingsDeemedRate*100,scenarioDebtNotionalFresh:B3.debtDeemedRate*100,scenarioDebtThresholdFresh:B3.debtThresholdPerPerson,scenarioDebtRepaymentFresh:0,scenarioDebtRepaymentSourceFresh:'external',scenarioHomeGrowthNew:2,scenarioRentGrowthNew:2.5,scenarioSellingCostNew:2,scenarioOwnerCostGrowthNew:2};
  Object.entries(defaults).forEach(([id,value])=>setScenarioValue(id,value));if($('scenarioOwnerItemizedNew'))$('scenarioOwnerItemizedNew').checked=false;setSourceTags('');
  ['scenarioStartMonthFresh','scenarioStartYearFresh','scenarioSavingsReturnFresh','scenarioDebtInterestFresh'].forEach(id=>{const tag=document.querySelector(`[data-source-for="${id}"]`);if(tag)tag.textContent='Calculator assumption';});
}

// Store the user's choice alongside the value. A cleared manual valuation stays
// unknown across price changes, a change of comparison and saved-plan restore.
const valuation=$('scenarioPurchaseAppraisedValueNew'),estimateAtPrice=$('scenarioAppraisalAtPriceNew');
for(const event of ['input','change'])valuation.addEventListener(event,()=>{estimateAtPrice.checked=false;});
function purchaseRuleConfig(){
  return{
    enabled:true,
    deductNhgFee:purchaseSnapshot()?.deductFees!==false,
    transferTaxMode:$('scenarioTransferTaxModeNew')?.value||'main',
    manualTransferTax:Math.max(0,num('scenarioManualTransferTaxNew',0)),
    appraisedValue:optional('scenarioPurchaseAppraisedValueNew'),
    appraisalAtPrice:estimateAtPrice.checked,
    nhgMode:$('scenarioPurchaseNhgModeNew')?.value||'none',
    bindingOfferDate:$('scenarioBindingOfferDateNew')?.value||'',
    buyingWith:$('scenarioBuyingWithNew')?.value||'alone',
    buyerAge:clamp(num('scenarioBuyerAgeNew',35),0,120),
    starterMainResidence:$('scenarioStarterMainResidenceNew')?.checked!==false,
    starterExemptionUnused:$('scenarioStarterUnusedNew').value==='no',
    groundRentBoughtOff:$('scenarioGroundRentBoughtOffNew')?.value==='yes',
    groundRentPerpetual:$('scenarioGroundRentPerpetualNew')?.value||'dont-know',
    notaryCapitalisedCanon:optional('scenarioGroundRentNotaryNew'),
    notaryTransferDate:$('scenarioNotaryTransferDateNew')?.value||''
  };
}
function config(mode=$('comparisonType').value){
  const purchaseMode=SC.isPurchaseMode(mode),source=scenarioStartingData(mode);
  const scenarioConfig={
    ...(!purchaseMode&&linkedClosing?.ledger?{importedClosing:linkedClosing}:{}),
    mode,horizonYears:clamp(num('scenarioHorizonNew',10),1,40),investmentReturnPct:clamp(num('scenarioReturnNew',5),-30,30),
    purchaseCosts:0,purchaseRules:purchaseRuleConfig(),mortgageType:purchaseMode?'annuity':source.mortgageType,mortgage:purchaseMode?{balance:0,ratePct:0,years:30}:source.mortgage,tax:scenarioTaxConfig(mode),box3:source.box3,upfrontCashTreatment:$('scenarioUpfrontCashTreatmentNew')?.value==='savings'?'savings':'invest',homeGrowthPct:clamp(num('scenarioHomeGrowthNew',2),-20,20),rentGrowthPct:clamp(num('scenarioRentGrowthNew',2.5),-10,20),sellingCostPct:clamp(num('scenarioSellingCostNew',2),0,15),
    ownerCostMode:$('scenarioOwnerItemizedNew')?.checked?'itemized':'total',ownerCostTotalMonthly:Math.max(0,num('scenarioOwnerTotalNew',0)),vveMonthly:Math.max(0,num('scenarioVveNew',0)),maintenanceAnnual:Math.max(0,num('scenarioMaintenanceNew',0)),ownerTaxesAnnual:Math.max(0,num('scenarioOwnerTaxesNew',0)),insuranceAnnual:Math.max(0,num('scenarioInsuranceNew',0)),groundLeaseAnnual:Math.max(0,num('scenarioGroundLeaseNew',0)),ownerCostGrowthPct:clamp(num('scenarioOwnerCostGrowthNew',2),-10,20),
    buyRent:{...(mode==='buy-rent'?II.mortgageRateChange(mode):{}),price:Math.max(0,num('scenarioBuyPriceNew',350000)),purchaseCosts:Math.max(0,num('scenarioBuyCostsNew',8000)),downPayment:Math.max(0,num('scenarioDownPaymentNew',35000)),monthlyRent:Math.max(0,num('scenarioRentNew',1600)),mortgageRatePct:clamp(num('scenarioBuyRateNew',4),0,20),mortgageYears:clamp(num('scenarioBuyYearsNew',30),1,40),mortgageType:$('scenarioBuyMortgageTypeNew')?.value==='linear'?'linear':'annuity',wozValue:Math.max(0,num('scenarioWozFresh',num('scenarioBuyPriceNew',350000)))},
    downpayment:{...(mode==='downpayment'?II.mortgageRateChange(mode):{}),price:Math.max(0,num('scenarioDpPriceNew',350000)),purchaseCosts:Math.max(0,num('scenarioDpCostsNew',8000)),downA:Math.max(0,num('scenarioDownANew',35000)),downB:Math.max(0,num('scenarioDownBNew',15000)),mortgageRatePct:clamp(num('scenarioDpRateNew',4),0,20),mortgageYears:clamp(num('scenarioDpYearsNew',30),1,40),mortgageType:$('scenarioDpMortgageTypeNew')?.value==='linear'?'linear':'annuity',wozValue:Math.max(0,num('scenarioWozFresh',num('scenarioDpPriceNew',350000)))},
    mortgageInvest:{extraMonthly:Math.max(0,num('scenarioExtraMonthlyNew',500)),budgetPolicy:$('scenarioBudgetPolicy').value},sellRent:{homeValue:Math.max(0,num('scenarioHomeValueNew',400000)),monthlyRent:Math.max(0,num('scenarioSellRentNew',1600))}
  };
  return SC.resolveScenarioInputSource({sourceMode:scenarioSourceMode,plannerData:source,freshData:source,scenarioConfig});
}
function question(mode){
  if(mode==='buy-rent')return'The mortgage and buyer cash must cover the purchase price and transaction costs. Check the loan terms here after importing a planned purchase.';
  if(mode==='downpayment')return'Each strategy has a complete funding ledger using the same property, costs, rate, term and method. Only buyer cash toward the price differs.';
  if(mode==='mortgage-invest')return'Compares directing the same extra monthly amount to mortgage principal or investments. Money left after mortgage payoff is invested, not discarded.';
  if(mode==='linear-annuity')return'Both mortgages start with the same balance, interest rate and remaining term. The comparison shows how much you would have in savings and investments after subtracting your debts.';
  return'Compares keeping the current home with selling now, investing net proceeds and renting. A sale shortfall must be funded before comparison.';
}
function visibility(){
  const mode=$('comparisonType').value,purchaseMode=mode==='buy-rent'||mode==='downpayment',transferMode=$('scenarioTransferTaxModeNew')?.value||'main';
  $('linearComparisonHelp').classList.toggle('hidden',mode!=='linear-annuity');
  selectSnapshotCash(mode);
  if(purchaseMode&&estimateAtPrice.checked)valuation.value=$(mode==='buy-rent'?'scenarioBuyPriceNew':'scenarioDpPriceNew').value;
  document.querySelectorAll('.scenario-specific-new').forEach(el=>el.classList.toggle('hidden',el.dataset.scenario!==mode));
  document.querySelectorAll('.scenario-upfront-field').forEach(el=>el.classList.toggle('hidden',!purchaseMode));
  document.querySelectorAll('.scenario-existing-mortgage-method-field').forEach(el=>el.classList.add('hidden'));
  document.querySelectorAll('.scenario-purchase-rules').forEach(el=>el.classList.toggle('hidden',!purchaseMode));
  $('scenarioPurchaseBorrowingNotice')?.classList.toggle('hidden',!purchaseMode);
  const joint=$('scenarioBuyingWithNew').value!=='alone';
  $('scenarioTransferTaxModeNew').closest('.field').classList.toggle('hidden',joint);
  $('scenarioManualTransferTaxFieldNew')?.classList.toggle('hidden',joint||transferMode!=='manual');
  $('scenarioBuyerAgeFieldNew')?.classList.toggle('hidden',transferMode!=='starter');
  $('scenarioBindingOfferDateField')?.classList.toggle('hidden',['none','unknown'].includes($('scenarioPurchaseNhgModeNew')?.value||'none'));
  const jointField=$('scenarioJointManualField'),taxCopy=purchaseSnapshot();
  const copiedTax=taxCopy?.manual&&!taxCopy.taxReviewed&&taxCopy.price===num(mode==='downpayment'?'scenarioDpPriceNew':'scenarioBuyPriceNew')&&taxCopy.transferDate===$('scenarioNotaryTransferDateNew').value&&Number($('scenarioJointTransferTaxNew').value)===taxCopy.tax;
  jointField.querySelector('label').textContent=copiedTax?'Transfer tax copied from Buy a home (€)':'Transfer tax from your notary, €';
  jointField.querySelector('.inline').textContent=copiedTax?'Confirm this amount with your notary.':'Enter the transfer tax your notary confirmed for this purchase.';
  $('scenarioJointManualField')?.classList.toggle('hidden',($('scenarioBuyingWithNew')?.value||'alone')==='alone');
  $('scenarioStarterConditionsNew')?.classList.toggle('hidden',transferMode!=='starter');
  $('scenarioStartingDataCard')?.classList.toggle('hidden',!scenarioSourceMode);
  $('scenarioEconomicInputsStage91')?.classList.toggle('hidden',!scenarioSourceMode);
  $('taxChoiceHelp').hidden=$('scenarioTaxTreatmentFresh').value==='none';
  let grossNote=$('grossTaxNote');
  if(!grossNote){
    grossNote=document.createElement('p');grossNote.id='grossTaxNote';grossNote.className='inline';
    grossNote.textContent='We’ll show costs before tax relief. You can add your tax details later.';
    $('taxChoiceHelp').after(grossNote);
  }
  grossNote.hidden=!$('taxChoiceHelp').hidden;
  $('scenarioExistingMortgageFresh')?.classList.toggle('hidden',purchaseMode);
  document.querySelectorAll('.scenario-tax-eligibility').forEach(el=>el.classList.toggle('hidden',purchaseMode||$('scenarioTaxTreatmentFresh')?.value==='none'));
  const taxTreatment=$('scenarioTaxTreatmentFresh')?.value||'auto';
  const showJointProfile=purchaseMode&&$('scenarioBuyingWithNew').value==='one'&&taxTreatment!=='none'&&$('scenarioPropertyUseNew')?.value==='main-residence';
  $('scenarioJointProfileLabel').classList.toggle('hidden',!showJointProfile);
  $('scenarioJointProfile').disabled=!showJointProfile;
  document.querySelectorAll('.scenario-tax-auto').forEach(el=>el.classList.toggle('hidden',taxTreatment!=='auto'));
  document.querySelectorAll('.scenario-tax-manual').forEach(el=>el.classList.toggle('hidden',taxTreatment!=='manual'));
  document.querySelectorAll('.scenario-tax-enabled').forEach(el=>el.classList.toggle('hidden',taxTreatment==='none'));
  $('budgetPolicyHint').textContent=$('scenarioBudgetPolicy').value==='fixed'?'After payoff, the money freed from the mortgage stays in your investment budget.':'After payoff, spending can fall. Only the amounts still allocated to investments are deposited.';
  $('scenarioQuestionNoteNew').textContent=question(mode);
  const copy=purchaseSnapshot();
  const paid=copy?.initialFee||0;
  const feeLabel=paid?`Paid NHG fee of ${fmt(paid)} already included in other costs`:'';
  const nhg=$('scenarioPurchaseNhgModeNew');
  nhg.options[0].textContent=paid?`Paid NHG fee · ${fmt(paid)}`:'No NHG';
  $('scenarioNhgTreatmentHelp').textContent=nhg.value==='unknown'?'Ask your lender about NHG or choose No NHG for an estimate without it.':paid?feeLabel+'. Start blank for a new NHG calculation.':"The simplified rule check uses this scenario's price, appraisal and mortgage amount.";
  const copyLine=copy?(' Mortgage terms and costs are copied at import.'+(copy.manual?' Check the copied transfer tax if the transaction changes.':'')+(paid?' '+feeLabel+'.':'')+(copy.occupancy==='mixed'?' This purchase has mixed occupancy.':'')):'';
  const note=$('scenarioCashSourceNoteNew');if(note){note.classList.toggle('hidden',!purchaseMode);if(purchaseMode)note.innerHTML=`<strong>Starting savings used by this comparison: ${OI.formatClosingCash(Math.max(0,num('scenarioStartSavingsFresh',0)))}</strong><br><span>Transfer tax, NHG and purchase costs are calculated from this scenario. Mortgage-tab purchase inputs are not read after the snapshot is created.${copyLine}</span>${estimateAtPrice.checked?'<br><span>The market value is estimated at the purchase price. Enter a valuation under Scenario purchase rules to check the actual funding gap.</span>':''}`;}
}
function wealthLabel(){
  const years=num('scenarioHorizonNew',10),mode=$('comparisonType').value;
  const label=['linear-annuity','mortgage-invest'].includes(mode)?'Net position excluding the home':'Estimated net worth';
  return label+' after '+years+' '+(years===1?'year':'years');
}
function card(el,r,lead,valid=true){
  el.className='strategy-result-new'+(lead?' leader':'');
  if(!valid){el.innerHTML=`<p class="strategy-name-new">${r.name}</p><p class="strategy-label-new">Comparison unavailable</p><p class="strategy-value-new">—</p>`;return;}
  const mode=$('comparisonType').value;
  const includesHome=mode==='downpayment'||(['buy-rent','sell-rent'].includes(mode)&&el.id==='strategyAResultNew');
  el.innerHTML=`<p class="strategy-name-new">${r.name}</p><p class="strategy-label-new">${wealthLabel()}</p><p class="strategy-value-new">${fmt(r.net)}</p>${includesHome?'<p class="inline">Includes what you would keep from selling the home after paying the mortgage and selling costs.</p>':''}<div class="strategy-mini-new"><span>Investment portfolio</span><strong>${fmt(r.invest)}</strong></div><div class="strategy-mini-new"><span>Savings / cash</span><strong>${fmt(r.savings)}</strong></div><div class="strategy-mini-new"><span>Other qualifying debts under Box 3 (€)</span><strong>${fmt(r.box3Debt)}</strong></div><div class="strategy-mini-new"><span>Mortgage remaining</span><strong>${fmt(r.mortgage)}</strong></div>${r.equity!==undefined&&r.equity!==null?`<div class="strategy-mini-new"><span>Home equity after sale costs</span><strong>${fmt(r.equity)}</strong></div>`:''}`;
}
function breakdown(A,B){
  $('strategyAHeadNew').textContent=A.name;$('strategyBHeadNew').textContent=B.name;
  const rows=[[wealthLabel(),A.net,B.net],['Investment portfolio',A.invest,B.invest],['Savings / cash',A.savings,B.savings],['Box 3 debt',A.box3Debt,B.box3Debt],['Household financial wealth',A.financial,B.financial],['Home equity after selling costs',A.equity,B.equity],['Mortgage remaining',A.mortgage,B.mortgage],['Gross mortgage interest',A.interest,B.interest],['Estimated mortgage tax relief over the comparison',A.mortTax,B.mortTax],['Rent paid',A.rent,B.rent],['Owner costs excluding mortgage',A.owner,B.owner],['VVE / service charges',A.vve,B.vve],['Other maintenance',A.maintenance,B.maintenance],['OZB / owner taxes',A.ownerTaxes,B.ownerTaxes],['Homeowner insurance',A.insurance,B.insurance],['Ground lease / erfpacht',A.groundLease,B.groundLease],['Purchase price',A.purchasePrice,B.purchasePrice],['Purchase costs',A.purchase,B.purchase],['Buyer cash at purchase',A.buyerCash,B.buyerCash],['Mortgage proceeds at purchase',A.mortgageProceeds,B.mortgageProceeds],['Funding identity difference',A.fundingDifference,B.fundingDifference],['Selling costs used in comparison',A.selling,B.selling],['Settled Box 3 tax',A.box3,B.box3],['Unsettled final-year Box 3 estimate',A.unsettledBox3,B.unsettledBox3],['Box 3 tax paid externally',A.externalTax,B.externalTax],['External Box 3 debt repayment',A.externalDebtRepayment,B.externalDebtRepayment],['Box 3 debt interest',A.box3DebtInterest,B.box3DebtInterest],['Terminal value of dated external outflows',A.externalCashFlowFutureValue,B.externalCashFlowFutureValue]];
  const body=$('scenarioBreakdownBodyNew');body.innerHTML='';
  rows.forEach(([l,a,b])=>{if((a===undefined||a===null)&&(b===undefined||b===null))return;const tr=document.createElement('tr');tr.innerHTML=`<td>${l}</td><td>${a===undefined||a===null?'—':fmt(a)}</td><td>${b===undefined||b===null?'—':fmt(b)}</td>`;body.appendChild(tr)});
}
function renderFunding(x){
  const details=$('scenarioFundingDetailsNew'),body=$('scenarioFundingBodyNew'),status=$('scenarioFundingStatusNew');
  if(!details||!body||!status)return;
  const funding=x?.sourcesAndUses;
  details.classList.toggle('hidden',!funding);
  if(!funding){
    body.replaceChildren();status.textContent='';
    const rule=$('scenarioPurchaseRuleStatusNew'),erfpacht=$('scenarioErfpachtStarterNote');
    if(rule){rule.classList.remove('warn');rule.textContent='';}
    if(erfpacht)erfpacht.textContent='';
    return;
  }
  const A=funding.A,B=funding.B,paid=purchaseSnapshot()?.initialFee||0;
  $('fundingAHeadNew').textContent=x.strategies?.A?.name||x.A?.name||'Strategy A';
  $('fundingBHeadNew').textContent=B?(x.strategies?.B?.name||x.B?.name||'Strategy B'):'Not applicable';
  const rows=[
    ['Property price','propertyPrice'],
    ['Other purchase and financing costs','baseCosts'],
    ['Transfer tax','transferTaxAmount'],
    [paid?'Paid NHG fee (already included in entered costs)':'NHG fee','nhgFee'],
    ['Total purchase costs','transactionCosts'],
    ['Total uses','totalUses'],
    ['Mortgage proceeds','mortgageProceeds'],
    ['Buyer cash toward price','buyerCashTowardPrice'],
    ['Buyer cash for costs','buyerCashForCosts'],
    ['Total buyer cash','totalBuyerCash'],
    ['Total sources','totalSources'],
    ['Sources minus uses','identityDifference'],
    ['Starting savings','availableSavings'],
    ['Savings remaining after purchase','remainingSavings'],
    ['Cash shortfall','shortfall']
  ];
  body.innerHTML='';
  rows.forEach(([label,key])=>{
    const tr=document.createElement('tr');
    const value=(item,key)=>{
      if(key==='transferTaxAmount')return item.transferTax?.amount;
      // Separate the paid fee in this breakdown without charging it again.
      if(paid&&key==='baseCosts')return item.baseCosts-paid;
      if(paid&&key==='nhgFee')return paid;
      return item[key];
    };
    const a=A?OI.formatClosingCash(value(A,key)):'—',b=B?OI.formatClosingCash(value(B,key)):'—';
    const cls=key==='identityDifference'?((Math.abs(Number(A?.[key])||0)<=.005&&Math.abs(Number(B?.[key])||0)<=.005)?'scenario-funding-difference-ok':'scenario-funding-difference-bad'):'';
    tr.innerHTML=`<td>${label}</td><td class="${cls}">${a}</td><td class="${cls}">${b}</td>`;
    body.appendChild(tr);
  });
  const ledgers=[A,B].filter(Boolean),valid=ledgers.every(item=>item.valid&&Math.abs(item.identityDifference)<=.005);
  status.classList.toggle('warn',!valid);
  const warnings=ledgers.flatMap(item=>item.warnings||[]);
  const erfpachtNote=$('scenarioErfpachtStarterNote');if(erfpachtNote)erfpachtNote.textContent=ledgers.map(item=>item.transferTax?.erfpachtNote).find(Boolean)||'';
  status.innerHTML=valid
    ?`<strong>Sources and uses reconcile.</strong><br><span>Each purchase ledger balances to zero within one cent.${warnings.length?' '+warnings.join(' '):''}</span>`
    :`<strong>Purchase funding is invalid.</strong><br><span>${ledgers.flatMap(item=>item.errors||[]).map(error=>error.message).join(' ')}</span>`;
  const rule=$('scenarioPurchaseRuleStatusNew'),first=ledgers[0];
  if(rule){
    rule.classList.toggle('warn',!valid||warnings.length>0);
    const fee=paid?`${OI.formatClosingCash(paid)} already included in other costs`:OI.formatClosingCash(first?.nhgFee||0);
    rule.innerHTML=first?`<strong>Scenario-local 2026 purchase calculation</strong><br>Transfer tax: ${OI.formatClosingCash(first.transferTax?.amount||0)} · NHG fee: ${fee} · total purchase costs: ${OI.formatClosingCash(first.transactionCosts||0)}.${warnings.length?`<br>${warnings.join('<br>')}`:''}`:'';
  }
}
function budgetStatus(x){
  const input=$('scenarioMonthlyBudgetNew'),el=$('scenarioBudgetStatusNew');
  function show(status,message){
    el.dataset.budgetStatus=status;
    el.classList.toggle('warn',status==='over'||status==='incomplete'||status==='unfunded');
    el.classList.remove('r65-compact-ok');
    el.textContent=message;
  }
  const shortfalls=Object.entries(x.sourcesAndUses||{}).filter(([,ledger])=>ledger?.funded===false);
  if(shortfalls.length){
    const gaps=shortfalls.map(([key,ledger])=>`${x[key].name} needs ${OI.formatClosingCash(ledger.shortfall)} more cash at closing.`);
    show('unfunded',`Starting housing-cost check unavailable. ${gaps.join(' ')}`);
    return 0;
  }
  const hasLimit=Boolean(input?.value.trim());
  if(!hasLimit&&!Number.isFinite(x.firstGrossHousing)&&!x.downPaymentGross){
    show('optional','Optional comfortable housing limit not entered.');
    return 0;
  }
  if(!x.valid||!Number.isFinite(x.firstRequirement)){
    show('incomplete','Starting housing-cost check unavailable. Complete the comparison and resolve any funding gaps first.');
    return 0;
  }
  const budget=Math.max(0,num('scenarioMonthlyBudgetNew',0));
  if(x.downPaymentGross){
    const [a,b]=x.downPaymentGross.map(cost=>Math.round(cost*100));
    const gap=hasLimit?(Math.max(a,b)-Math.round(budget*100))/100:0;
    const money=OI.formatClosingCash;
    show(!hasLimit?'optional':gap>0?'over':'passed',
      `First month before any tax refund, including owner costs: ${x.A.name}, ${money(a/100)}; ${x.B.name}, ${money(b/100)}. `+
      (!hasLimit?'':gap>0?`The higher cost is ${money(gap)} above your monthly limit.`:'Both costs fit your monthly limit.'));
    return gap;
  }
  if(Number.isFinite(x.firstGrossHousing)){
    const money=new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR'});
    const gross=x.firstGrossHousing,gap=hasLimit?(Math.max(Math.round(gross*100),Math.round(x.cashB[0]*100))-Math.round(budget*100))/100:0;
    show(!hasLimit?'optional':gap>0?'over':'passed',`First month including owner costs, before a possible refund ${money.format(gross)}, after estimated tax ${money.format(x.cashA[0])}. Rent ${money.format(x.cashB[0])}. ${!hasLimit?'':gap>0?'The higher gross cost exceeds your limit by '+money.format(gap)+'.':'Both gross costs fit your limit.'}`);
    return gap;
  }
  const gap=x.firstRequirement-budget;
  if(gap>.01)show('over',`The higher starting housing cost is ${fmt(x.firstRequirement)}/mo, ${fmt(gap)}/mo above your comfortable limit.`);
  else show('passed',`Starting housing-cost check passed. The higher starting cost is ${fmt(x.firstRequirement)}/mo against your ${fmt(budget)} limit.`);
  return gap;
}
const sensitivityFold=$('sensitivityBodyNew').closest('details');
$('sensitivitySummaryNew').setAttribute('role','status');
sensitivityFold.addEventListener('toggle',()=>{
  if(sensitivityFold.open&&window.__DIMP_CANONICAL_COMPARISON?.valid)sensitivity();
});
function sensitivity(){
  const body=$('sensitivityBodyNew'),summary=$('sensitivitySummaryNew');
  body.replaceChildren();
  summary.textContent='';
  const pending=window.__DIMP_CANONICAL_COMPARISON?.reviewPending;
  if(pending){summary.textContent=OI.PURCHASE_REVIEW_MESSAGE;return;}
  if(!sensitivityFold.open)return;
  const report=II.validateIds(['sensitivityLowNew','sensitivityHighNew','sensitivityStepNew']);
  if(!report.valid){summary.textContent=II.summary(report);return;}
  let {sensitivityLowNew:low,sensitivityHighNew:high,sensitivityStepNew:step}=report.values;
  if(high<low)[low,high]=[high,low];
  const active=window.__DIMP_ACTIVE_SCENARIO_CONFIG;
  const at=r=>OI.canonicalComparisonResult(SC.runScenario({...active,investmentReturnPct:r}),{mode:active.mode,years:active.horizonYears,returnPct:r});

  // The requested step controls the table. Probe the whole interval at least
  // every half point, including the final partial step, then refine each change.
  const displayed=new Set([low,high]);
  for(let r=low+step;r<high-1e-9;r+=step)displayed.add(r);
  const scan=new Set(displayed);
  for(let r=low+.5;r<high-1e-9;r+=.5)scan.add(r);
  const rows=document.createDocumentFragment(),crossings=new Set();
  let previous=null,allTied=true;
  for(const r of [...scan].sort((a,b)=>a-b)){
    const x=at(r);
    if(!x.valid){summary.textContent='Sensitivity unavailable. Review your comparison inputs.';return;}
    if(x.outcome!=='tie')allTied=false;
    if(x.difference===0)crossings.add(pct(r));
    if(previous&&previous.difference*x.difference<0){
      let left=previous.r,right=r;
      while(right-left>.0001){
        const mid=(left+right)/2,probe=at(mid);
        if(!probe.valid){summary.textContent='Sensitivity unavailable. Review your comparison inputs.';return;}
        if(probe.difference*previous.difference>0)left=mid;
        else right=mid;
      }
      crossings.add(pct((left+right)/2));
    }
    previous={r,difference:x.difference};
    if(!displayed.has(r))continue;
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${pct(r)}</td><td>${fmt(x.strategies.A.net)}</td><td>${fmt(x.strategies.B.net)}</td><td>${x.outcome==='tie'?'Tie':x.outcome}</td>`;
    rows.appendChild(tr);
  }
  body.appendChild(rows);
  if(allTied)summary.textContent='The strategies tie at every tested return. There is no single break-even rate.';
  else if(low===high)summary.textContent='Enter two different returns to search for a crossover.';
  else if(crossings.size)summary.textContent=`Approximate break-even ${crossings.size===1?'return':'returns'} at ${[...crossings].join(' and ')} per year.`;
  else summary.textContent='The options did not break even at any of the returns tested.';
}
function scenarioInputReport(mode){
  const purchase=SC.isPurchaseMode(mode);
  const nonMain=purchase&&$('scenarioPropertyUseNew')?.value==='non-main';
  const controls=[...engine.querySelectorAll('input')].filter(el=>!sensitivityFold.contains(el)&&!el.closest('#nextEuroCard')&&
    !(nonMain&&['scenarioIncomeFresh','scenarioWozFresh','scenarioManualDeductionFresh'].includes(el.id)));
  const cashLabel=$('scenarioStartSavingsFresh').labels[0];
  const cashPrompt=purchase?'How much do you have in savings before buying? (€) ':'Savings and cash ';
  if(cashLabel.firstChild.nodeValue!==cashPrompt)cashLabel.firstChild.nodeValue=cashPrompt;
  const woz=$('scenarioWozFresh');
  woz.dataset.optional=String(purchase);
  woz.placeholder=purchase?'Optional for a purchase':'Enter the assessed value';
  $('scenarioWozFreshHint').textContent=purchase?'If you leave this blank, we use the purchase price as an estimate.':'Use the official property value on your municipal WOZ assessment.';
  const eligibilityActive=purchase&&!nonMain&&$('scenarioTaxTreatmentFresh').value!=='none';
  for(const id of ['scenarioPurchaseHraYearsNew','scenarioPurchaseQualifyingDebtPctNew']){
    const el=$(id);
    if(el){el.disabled=!eligibilityActive;el.required=eligibilityActive;el.closest('.field').classList.toggle('hidden',!eligibilityActive);}
  }
  const report=II.validateControls(controls,{showError:control=>showMissing||touchedFields.has(control)});
  const usesBox1=$('scenarioTaxTreatmentFresh').value!=='none';
  const profile=$('scenarioImportedHomeProfile').value;
  const linkedRules=linkedClosing?.rules;
  let reason='';
  if(usesBox1&&!nonMain&&(purchase||num('scenarioMortgageBalanceFresh')>0)){
    if($('scenarioTaxTreatmentFresh').value==='auto'&&!(num('scenarioIncomeFresh')>0))reason='Enter annual employment income for automatic Box 1 tax or exclude mortgage tax.';
    else if(!purchase&&!(num('scenarioWozFresh')>0))reason='Enter a positive WOZ value or exclude mortgage tax.';
  }
  if(!SC.isPurchaseMode(mode)&&scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED){
    if(profile==='invalid')reason='Complete the purchase details in Mortgage and update the comparison from your latest plan.';
    else if(usesBox1&&profile==='non-main')reason='This imported property is not a main home. Select Exclude mortgage tax.';
    else if(usesBox1&&profile==='unconfirmed')reason='Joint Box 1 allocation is unconfirmed. Exclude mortgage tax or confirm the purchase details and update the comparison from your latest plan.';
  }
  if(SC.isPurchaseMode(mode)&&usesBox1&&$('scenarioPropertyUseNew')?.value==='main-residence'){
    const buyers=$('scenarioBuyingWithNew').value;
    if(buyers==='three'||(buyers==='one'&&!$('scenarioJointProfile').checked))reason='Confirm the joint Box 1 allocation under Scenario purchase rules or select Exclude mortgage tax.';
  }
  const imported=scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED;
  const copy=imported?purchaseSnapshot():null;
  const partners=$('scenarioTaxPartnersFresh');
  const needsCount=$('scenarioBox3ModeFresh').value==='current'&&!partners.value;
  const flagCount=needsCount&&(showMissing||touchedFields.has(partners));
  partners.classList.toggle('input-invalid',flagCount);
  partners.setAttribute('aria-invalid',String(flagCount));
  $('scenarioPartnerHelp').classList.toggle('hidden',!needsCount);
  if(needsCount){
    report.valid=false;
    report.errors.unshift({control:partners,id:partners.id,code:'box3-taxpayers',message:'Choose one taxpayer or two fiscal partners for Box 3 in section 3, Your financial situation.'});
  }
  if(imported&&profile==='invalid')reason='Correct the portfolio, savings or purchase inputs and update the comparison from your latest plan, or choose Start blank.';
  if(linkedRules){
    const other=linkedRules.propertyUse==='non-main';
    if(other&&(usesBox1||$('scenarioBox3ModeFresh').value!=='none'))
      reason='This linked purchase is a non-main home. Exclude mortgage tax and Box 3 for a gross loan comparison.';
    else if(!other&&usesBox1&&!linkedClosing.jointConfirmed)
      reason='Confirm the joint Box 1 allocation in Buy vs Rent or exclude mortgage tax.';
    if(usesBox1&&!other&&(!$('scenarioDeductibleFinancingCostsNew')?.value.trim()||
      num('scenarioDeductibleFinancingCostsNew')<0))
      reason='Enter financing deductions in Buy vs Rent, including zero if none.';
  }
  if(linkedClosing?.reason)reason=linkedClosing.reason;
  if(copy&&purchase){
    if(['mixed','unknown'].includes(copy.occupancy)&&(usesBox1||$('scenarioBox3ModeFresh').value!=='none')){
      reason='This purchase has mixed or unknown occupancy. Exclude mortgage tax and Box 3 for a gross comparison.';
    }
    if(usesBox1&&legacyDeductionUnknown(copy))
      reason='Update from your plan to confirm which mortgage costs qualify for tax relief.';
    const price=num(mode==='buy-rent'?'scenarioBuyPriceNew':'scenarioDpPriceNew');
    const changed=copy.price!==price||copy.transferDate!==$('scenarioNotaryTransferDateNew').value;
    const joint=$('scenarioBuyingWithNew').value!=='alone';
    if(copy.manual&&changed&&(joint||$('scenarioTransferTaxModeNew').value==='manual')&&!copy.taxReviewed){
      reason='The price or transfer date changed. Confirm the new transfer tax amount in Scenario purchase rules.';
    }
    if(copy.initialFee>0&&$('scenarioPurchaseNhgModeNew').value!=='none'){
      reason='The purchase costs copied from your plan already include a paid NHG fee. Keep these costs or choose Start blank to calculate a new fee.';
    }else if(copy.initialFee>num(mode==='buy-rent'?'scenarioBuyCostsNew':'scenarioDpCostsNew')){
      reason=`Other purchase costs must include the paid NHG fee of ${fmt(copy.initialFee)}. Start blank for a different purchase.`;
    }
  }
  const transfer=$('scenarioNotaryTransferDateNew').value;
  const startMonth=String(num('scenarioStartMonthFresh',1)).padStart(2,'0');
  if(purchase&&transfer&&transfer.slice(0,7)!==num('scenarioStartYearFresh',2026)+'-'+startMonth)
    reason='Match the comparison start month and year to the ownership transfer before comparing purchase costs and payments.';
  if(purchase&&$('scenarioPurchaseNhgModeNew').value==='unknown')
    reason='Check NHG with your lender or select No NHG to compare without it.';
  const history=$('scenarioStarterUnusedNew');
  const rule=purchaseRuleConfig();
  const house=num(mode==='downpayment'?'scenarioDpPriceNew':'scenarioBuyPriceNew');
  const needsHistory=purchase&&window.PurchaseRules.needsStarterHistory({
    ...rule,housePrice:house,acquisitionYear:num('scenarioStartYearFresh'),
    yearlyCanon:$('scenarioOwnerItemizedNew').checked?num('scenarioGroundLeaseNew'):0
  },rule.buyerAge,rule.starterMainResidence);
  history.disabled=!needsHistory;
  history.closest('.field').classList.toggle('hidden',!needsHistory);
  if(needsHistory&&!['no','yes'].includes(history.value))
    reason='Check your starter exemption with your notary or enter the transfer tax manually.';
  if(reason){report.valid=false;report.errors.unshift({code:'home-profile',message:reason});}
  if(SC.isPurchaseMode(mode)&&!estimateAtPrice.checked&&!(Number(valuation.value)>0)&&!report.errors.some(e=>e.control===valuation)){
    if(showMissing||touchedFields.has(valuation)){valuation.setAttribute('aria-invalid','true');valuation.classList.add('input-invalid');}
    report.valid=false;
    report.errors.unshift({control:valuation,id:valuation.id,code:'appraisal-required',message:'Enter an appraised value above zero or select the purchase price estimate under Scenario purchase rules.'});
  }
  return report;
}
function ownerMonthlyTotal(){return num('scenarioVveNew',0)+(num('scenarioMaintenanceNew',0)+num('scenarioOwnerTaxesNew',0)+num('scenarioInsuranceNew',0)+num('scenarioGroundLeaseNew',0))/12}
function syncOwnerMode(){
  const itemized=Boolean($('scenarioOwnerItemizedNew')?.checked),detail=$('scenarioOwnerBreakdownFields'),total=$('scenarioOwnerTotalNew');
  detail?.classList.toggle('hidden',!itemized);if(total)total.disabled=itemized;
  ['scenarioVveNew','scenarioMaintenanceNew','scenarioOwnerTaxesNew','scenarioInsuranceNew','scenarioGroundLeaseNew'].forEach(id=>{const el=$(id);if(el)el.disabled=!itemized;});
  if(itemized&&total)total.value=String(Math.round(ownerMonthlyTotal()*100)/100);
}
function renderReview(mode){
  const target=$('scenarioReviewSummary');if(!target)return;
  const source=scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED?'Copied from your plan':'Entered for this comparison';
  const items=[['Starting figures',source],['Compare after',`${num('scenarioHorizonNew',0)} ${num('scenarioHorizonNew',0)===1?'year':'years'}`],['Investment return',`${num('scenarioReturnNew',0)}%`],['Starting portfolio',fmt(num('scenarioStartPortfolioFresh',0))],['Savings and cash',fmt(num('scenarioStartSavingsFresh',0))],['Box 3 debt',fmt(num('scenarioStartDebtFresh',0))],['Owner costs at start',fmt($('scenarioOwnerItemizedNew')?.checked?ownerMonthlyTotal():num('scenarioOwnerTotalNew',0))+'/mo'],['Mortgage tax',$('scenarioTaxTreatmentFresh')?.selectedOptions?.[0]?.textContent||'Not set']];
  if(!SC.isPurchaseMode(mode))items.push(['Mortgage balance',fmt(num('scenarioMortgageBalanceFresh',0))],['Mortgage rate',`${num('scenarioMortgageRateFresh',0)}%`],['Remaining term',`${num('scenarioMortgageYearsFresh',0)} years`]);
  const rateScope=SC.isPurchaseMode(mode)?mode:'scenario';
  const {fixedRateMonths,resetRatePct}=II.mortgageRateChange(rateScope);
  if(fixedRateMonths!=null){
    const valid=II.validMortgageRateChange(rateScope);
    items.push(['Rate change',valid?`${resetRatePct}% after ${fixedRateMonths} months`:'Check the fixed period and new rate']);
  }
  if(mode==='sell-rent')items.push(['Current home value',fmt(num('scenarioHomeValueNew',0))],['Starting rent',fmt(num('scenarioSellRentNew',0))+'/mo']);
  if(mode==='buy-rent')items.push(['Purchase price',fmt(num('scenarioBuyPriceNew',0))],['Starting rent',fmt(num('scenarioRentNew',0))+'/mo']);
  if(SC.isPurchaseMode(mode)&&$('scenarioTaxTreatmentFresh').value!=='none'&&$('scenarioPropertyUseNew')?.value==='main-residence'&&!num('scenarioWozFresh')){
    items.push(['Estimated WOZ from purchase price',fmt(num(mode==='buy-rent'?'scenarioBuyPriceNew':'scenarioDpPriceNew'))]);
  }
  if(mode==='mortgage-invest'){
    const common=$('scenarioCommonMonthlyInvestmentFresh');
    const schedule=common&&!common.value.trim();
    const extra=num('scenarioExtraMonthlyNew',0);
    if(schedule)items.push(['Regular deposits',$('scenarioInvestmentPhases')?.innerText||'Enter your investment schedule']);
    else if(common){
      const base=num(common.id,0);
      items.push(['Invest more',fmt(base+extra)+' invested per month at the start'],['Repay faster',fmt(base)+' invested and '+fmt(extra)+' repaid per month at the start']);
    }
  }
  target.replaceChildren(...items.map(([label,value])=>{const span=document.createElement('span');span.textContent=`${label}: ${value}`;return span;}));
}
function renderInvalidInputs(mode,report){
  const reason=II.summary(report),canonical=OI.canonicalComparisonResult({valid:false,status:'invalid-input',reason},{mode}),model=OI.comparisonOutputModel(canonical),A=canonical.strategies.A,B=canonical.strategies.B,verdict=$('scenarioVerdictNew');
  firstMissing=report.errors.find(e=>e.control)?.control||null;
  if(!firstMissing&&scenarioSourceMode){
    const reason=report.errors[0]?.message||'';
    const id=/starter exemption/i.test(reason)?'scenarioStarterUnusedNew':/income/i.test(reason)?'scenarioIncomeFresh':/WOZ/.test(reason)?'scenarioWozFresh':/joint Box 1/i.test(reason)?'scenarioJointProfile':/NHG/.test(reason)?'scenarioPurchaseNhgModeNew':null;
    firstMissing=id?$(id):null;
  }
  resultAction.textContent=firstMissing?'Go to first missing answer':'View result';
  window.__DIMP_CANONICAL_COMPARISON=canonical;
  $('scenarioTaxNoteNew').textContent='';
  window.__DIMP_ACTIVE_SCENARIO_CONFIG=null;
  budgetStatus(canonical);
  engine.dispatchEvent(new Event('scenario-result-updated'));
  card($('strategyAResultNew'),A,false,false);card($('strategyBResultNew'),B,false,false);
  verdict.classList.add('invalid');
  if(scenarioSourceMode==='fresh'&&!showMissing&&!touchedFields.size&&report.errors.some(e=>e.code==='required'))verdict.textContent='Enter your details to compare.';
  else verdict.innerHTML=`<strong>${model.title}</strong><span> ${model.detail}</span>`;
  $('scenarioBreakdownBodyNew').innerHTML='';$('sensitivityBodyNew').innerHTML='';$('sensitivitySummaryNew').innerHTML='<strong>Sensitivity unavailable.</strong> Complete the required inputs.';
  const taxpayerError=report.errors.find(error=>error.code==='box3-taxpayers');
  if(taxpayerError){
    const link=document.createElement('a');
    link.href='#'+taxpayerError.control.id;
    link.textContent='Enter the number of taxpayers';
    link.onclick=event=>{event.preventDefault();focusAnswer(taxpayerError.control);};
    verdict.append(' ',link);
  }
  renderFunding(canonical);
}
function purchaseAssumptions(config,ledgers){
  const rules=config.purchaseRules;
  const paid=purchaseSnapshot()?.initialFee||0;
  const auto=config.tax.enabled&&config.tax.calculationMode==='box1-2026'&&rules.propertyUse==='main-residence';
  const items=[
    config.upfrontCashTreatment==='savings'?'Unused upfront cash stays in savings.':'Unused upfront cash is invested.',
    auto?financingCostSummary(config,ledgers)+' The results breakdown shows the estimated tax relief separately.':'No financing cost deduction is modelled.'
  ];
  if(paid)items.push(`The ${fmt(paid)} paid NHG fee is already included in other costs.`);
  else if(rules.nhgMode!=='none')items.push('The NHG fee is calculated separately.');
  if(config.box3.mode==='current')items.push(config.box3.taxPartners===2?'Box 3 uses two fiscal partners.':'Box 3 uses one taxpayer.');
  const line=document.createElement('p');
  line.id='scenarioPurchaseAssumptions';
  line.textContent=items.join(' ');
  return line;
}
function firstMonthSummary(x,includeRelief){
  const money=OI.formatClosingCash,hasLimit=$('scenarioMonthlyBudgetNew').value.trim()!=='';
  const limit=num('scenarioMonthlyBudgetNew',0),buying=x.firstGrossHousing,rent=x.cashB[0];
  let text=`Buying would cost ${money(buying)} in the first month, before any tax refund, including ${money(x.firstOwnerCost)} in owner costs.`;
  if(hasLimit){
    const difference=(Math.round(buying*100)-Math.round(limit*100))/100;
    text+=Math.abs(difference)<.005?` That matches the ${money(limit)} monthly limit you entered.`:
      ` That’s ${money(Math.abs(difference))} ${difference>0?'above':'below'} the ${money(limit)} monthly limit you entered.`;
    const rentGap=(Math.round(rent*100)-Math.round(limit*100))/100;
    if(rentGap>0)text+=` Renting would cost ${money(rent)} in the first month, ${money(rentGap)} above your limit.`;
  }
  if(includeRelief)text+=` After estimated tax relief, buying would cost ${money(x.cashA[0])}. Refund timing can vary.`;
  return text;
}
function updateEngine(){
  $('purchaseDecisionReview')?.remove();
  resultCard.classList.remove('awaiting-purchase-review');
  firstMissing=null;
  resultAction.hidden=!scenarioSourceMode;
  resultAction.textContent='View result';
  visibility();const mode=$('comparisonType').value;renderReview(mode);if(!scenarioSourceMode){renderInvalidInputs(mode,{valid:false,errors:[{message:'Choose whether to use existing planner data or start blank.'}]});return;}const report=scenarioInputReport(mode);if(!report.valid){renderInvalidInputs(mode,report);return;}const activeConfig=config();
  window.__DIMP_ACTIVE_SCENARIO_CONFIG=activeConfig;const x=SC.runScenario(activeConfig),gap=budgetStatus(x),verdict=$('scenarioVerdictNew'),years=clamp(num('scenarioHorizonNew',10),1,40),returnPct=clamp(num('scenarioReturnNew',5),-30,30),canonical=OI.canonicalComparisonResult(x,{mode,years,returnPct,budgetGap:gap}),model=OI.comparisonOutputModel(canonical),A=canonical.strategies.A,B=canonical.strategies.B;renderFunding(canonical);
  if(canonical.valid&&SC.isPurchaseMode(mode)){
    canonical.reviewPending=reviewPurchase(activeConfig,verdict,canonical.sourcesAndUses);
    if(canonical.reviewPending)resultAction.textContent='Review assumptions';
  }
  window.__DIMP_CANONICAL_COMPARISON=canonical;
  engine.dispatchEvent(new Event('scenario-result-updated'));
  $('scenarioTaxNoteNew').textContent='';
  if(!canonical.valid){card($('strategyAResultNew'),A,false,false);card($('strategyBResultNew'),B,false,false);verdict.classList.add('invalid');verdict.innerHTML=`<strong>${model.title}</strong><span> ${model.detail}</span>`;$('scenarioBreakdownBodyNew').innerHTML='';$('sensitivityBodyNew').innerHTML='';$('sensitivitySummaryNew').innerHTML='<strong>Sensitivity unavailable.</strong> Resolve the comparison inputs first.';return;}
  verdict.classList.remove('invalid');card($('strategyAResultNew'),A,canonical.outcome==='A',true);card($('strategyBResultNew'),B,canonical.outcome==='B',true);
  verdict.innerHTML=`<strong>${model.title}</strong>${Number.isFinite(x.firstGrossHousing)?`<p>${firstMonthSummary(x,activeConfig.tax.enabled)}</p>`:''}<span> ${model.detail}</span>${canonical.note?`<small class="${mode==='mortgage-invest'?'scenario-payoff-note':''}">${canonical.note}</small>`:''}${gap>0&&!Number.isFinite(x.firstGrossHousing)?`<small class="scenario-budget-warning">The higher first-month cost exceeds your monthly limit by ${OI.formatClosingCash(gap)}.</small>`:''}`;
  if(SC.isPurchaseMode(mode)){
    verdict.appendChild(purchaseAssumptions(activeConfig,canonical.sourcesAndUses));

  }
  if(mode==='mortgage-invest'){
    const line=document.createElement('p'),base=activeConfig.commonMonthlyInvestment,extra=activeConfig.mortgageInvest.extraMonthly;
    line.textContent=activeConfig.commonInvestmentSchedule?`Both options use your imported deposits. ${$('scenarioInvestmentHelp').textContent} The extra ${fmt(extra)} a month goes to investments or mortgage repayment.`:
      `At the start: invest ${fmt(base+extra)} a month, or invest ${fmt(base)} and repay an extra ${fmt(extra)} a month. The regular investment continues for the ${years}-year comparison.`;
    verdict.appendChild(line);
  }
  if(!SC.isPurchaseMode(mode)&&scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED&&['non-main','unconfirmed'].includes($('scenarioImportedHomeProfile').value)){
    const scope=document.createElement('small');
    scope.className='scenario-payoff-note';
    scope.textContent='Gross loan comparison only. Personal Box 1 relief and any Box 3 tax on this home and its loan are excluded.';
    verdict.appendChild(scope);
  }
  const startMonth=clamp(num('scenarioStartMonthFresh',1),1,12),midYear=startMonth>1,endMonth=((startMonth-1+years*12-1)%12)+1;
  if(activeConfig.importedClosing){
    const line=document.createElement('small');
    line.textContent='Linked to Buy vs Rent. Loan terms and purchase-year costs come from that purchase. January balances are measured before closing.';
    verdict.appendChild(line);
  }
  $('scenarioTaxNoteNew').textContent=`Box 3: ${$('scenarioBox3ModeFresh')?.selectedOptions?.[0]?.textContent||'not set'}. Mortgage-interest tax: ${$('scenarioTaxTreatmentFresh')?.selectedOptions?.[0]?.textContent||'not set'}.${midYear?' A first-year 1 January snapshot is required for a mid-year start.':''}${endMonth!==12?' Final partial-year Box 3 remains an unsettled estimate.':''}`;
  breakdown(A,B);sensitivity();
}
document.querySelectorAll('input[name="scenarioDataSource"]').forEach(input=>input.addEventListener('change',()=>{resetReview();scenarioSourceMode=input.value;if(scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED){clearPersonalScenarioFields();applyPlannerSnapshot();$('scenarioRefreshImport')?.classList.remove('hidden');$('scenarioSourceStatus').innerHTML='<strong>Figures copied from your plan.</strong> If you change your plan, update this comparison to use the new figures.';}else{startFreshScenario();$('scenarioRefreshImport')?.classList.add('hidden');$('scenarioSourceStatus').innerHTML='<strong>Fresh comparison started.</strong> Only values entered in Scenarios will be used.';}syncOwnerMode();updateEngine();}));
$('scenarioRefreshImport')?.addEventListener('click',()=>{if(scenarioSourceMode!==SC.INPUT_SOURCE_MODES.IMPORTED)return;resetReview();applyPlannerSnapshot();$('scenarioSourceStatus').innerHTML='<strong>Figures updated.</strong> This comparison now uses the latest figures from Invest savings and your mortgage section.';updateEngine();});
$('scenarioOwnerItemizedNew')?.addEventListener('change',()=>{syncOwnerMode();updateEngine();});
startingCard.addEventListener('input',event=>{if(scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED&&sourceFieldIds.includes(event.target.id)){const tag=document.querySelector(`[data-source-for="${event.target.id}"]`);if(tag)tag.textContent='Edited for this comparison';}});
startingCard.addEventListener('change',event=>{if(scenarioSourceMode===SC.INPUT_SOURCE_MODES.IMPORTED&&sourceFieldIds.includes(event.target.id)){const tag=document.querySelector(`[data-source-for="${event.target.id}"]`);if(tag)tag.textContent='Edited for this comparison';}});
function handleScenarioEdit({target,isTrusted}){
  if(isTrusted&&target.name!=='scenarioDataSource'){touchedFields.add(target);
    if(['scenarioUpfrontCashTreatmentNew','scenarioDeductibleFinancingCostsNew'].includes(target.id)){
      editedAssumptions.add(target.id);
      confirmedAssumptions=null;
    }
  }
  const copy=purchaseSnapshot();
  if(copy?.manualDeduction&&target.id==='scenarioPurchaseQualifyingDebtPctNew')confirmedAssumptions=null;
  if(copy&&isTrusted&&target.id==='scenarioDeductibleFinancingCostsNew'){
    copy.manualDeduction=true;
    $('scenarioPurchaseSnapshot').value=JSON.stringify(copy);
  }
  if(copy&&target.id==='scenarioPurchaseQualifyingDebtPctNew'&&copy.deductFees&&
     Number.isFinite(copy.eligibleBeforeShare)&&!copy.manualDeduction){
    const share=clamp(num(target.id,0),0,100)/100;
    copy.deductible=Math.round(copy.eligibleBeforeShare*share*100)/100;
    setScenarioValue('scenarioDeductibleFinancingCostsNew',copy.deductible);
    confirmedAssumptions=null;
    $('scenarioPurchaseSnapshot').value=JSON.stringify(copy);
  }
  if(copy&&copy.manual){
    if(['scenarioBuyPriceNew','scenarioDpPriceNew','scenarioNotaryTransferDateNew','comparisonType'].includes(target.id))copy.taxReviewed=false;
    if(['scenarioJointTransferTaxNew','scenarioManualTransferTaxNew'].includes(target.id))copy.taxReviewed=target.value.trim()!=='';
    $('scenarioPurchaseSnapshot').value=JSON.stringify(copy);
  }
  if(target.closest('#nextEuroCard'))return;
  if(sensitivityFold.contains(target)){
    if(window.__DIMP_CANONICAL_COMPARISON?.valid)sensitivity();
    return;
  }
  if(target.closest('#scenarioOwnerBreakdownFields')&&$('scenarioOwnerItemizedNew')?.checked){
    $('scenarioOwnerTotalNew').value=String(Math.round(ownerMonthlyTotal()*100)/100);
  }
  updateEngine();
}
engine.addEventListener('input',handleScenarioEdit);
engine.addEventListener('change',handleScenarioEdit);
syncOwnerMode();
updateEngine();
})();}
