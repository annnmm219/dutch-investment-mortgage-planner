(function(root,factory){
  const Policy2026=typeof module==='object'&&module.exports?require('./policy-2026.js'):root.Policy2026;
  const api=factory(Policy2026);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.OutputIntegrity=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Policy2026){
'use strict';
if(!Policy2026)throw new Error('Policy2026 is required by OutputIntegrity');

const RELEASE_META=Object.freeze({
  version:'R6.6',
  ruleYear:2026,
  updated:'2026-11-04',
  patched:'2026-12-18',
  stateSchema:4,
  releaseName:'Decision Integrity'
});
const PURCHASE_REVIEW_MESSAGE='Confirm your purchase assumptions to compare results.';
const BOX1_EXCLUDED='This comparison excludes mortgage tax relief.';
const BOX1_LIMITATION_LINE='Tax credits (heffingskortingen) are not included. With an income between about €30,000 and €78,000, your real tax benefit is usually higher than shown: about 6.4% of your deductions more. Example: €10,000 of deductions can give about €640 more.';

const CANONICAL_KINDS=Object.freeze({
  plan:'dimp.canonical-plan-result.v1',
  comparison:'dimp.canonical-comparison-result.v1',
  nextEuro:'dimp.canonical-next-euro-result.v1'
});

function finiteOrNull(value){
  if(value===null||value===undefined||value==='')return null;
  const number=Number(value);
  return Number.isFinite(number)?number:null;
}

function finiteOr(value,fallback=0){
  const number=finiteOrNull(value);
  return number===null?fallback:number;
}

function taxAdjustedAvailable(result){
  return Boolean(result)&&result.taxAdjustedComparableAvailable!==false;
}

const wholeEuros=new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0});
const eurosAndCents=new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR'});
function formatMoney(value){
  const number=finiteOrNull(value);
  if(number===null)throw new TypeError('formatMoney requires a finite number');
  return wholeEuros.format(Math.round(number)||0);
}

function formatClosingCash(value){
  const n=finiteOrNull(value);
  if(n===null)return 'Unavailable';
  const rounded=Math.round(n*100)/100;
  if(Number.isInteger(rounded))return formatMoney(rounded===0?0:rounded);
  return eurosAndCents.format(rounded);
}

function formatOptionalMoney(value,fallback='Unavailable'){
  const number=finiteOrNull(value);
  return number===null?fallback:formatMoney(number);
}

function formatExportNumber(value){
  const number=finiteOrNull(value);
  return number===null?'':number.toFixed(2).replace(/^-0\.00$/,'0.00');
}

function formatExportRate(value){
  const n=finiteOrNull(value);
  return n===null?'':Number(n.toFixed(2))===n?formatExportNumber(n):String(n);
}
function formatPercent(value){
  const number=finiteOrNull(value);
  return number===null?'Unavailable':(Math.abs(number)<.005?0:number).toLocaleString('en-GB',{maximumFractionDigits:2})+'%';
}

function releaseStampStatus({patched=null,releaseBuild=false}={}){
  if(releaseBuild&&(patched==null||patched===''))return{ok:false,reason:'A release build needs a patch date. Run npm run stamp-release -- YYYY-MM-DD before merging.'};
  if(patched!=null&&patched!==''&&!/^\d{4}-\d{2}-\d{2}$/.test(String(patched)))return{ok:false,reason:'Patch date must be YYYY-MM-DD.'};
  return{ok:true,patched:patched||null};
}

function shortDate(iso){
  const date=String(iso||'').split('-');
  const months=['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return date.length===3?`${Number(date[2])} ${months[Number(date[1])]||date[1]} ${date[0]}`:String(iso||'');
}

function releaseLabel(meta=RELEASE_META){
  const patch=meta.patched?`patched ${shortDate(meta.patched)}`:'patched not yet deployed';
  return `Calculation build ${meta.version} · released ${shortDate(meta.updated)} · ${patch} · ${meta.ruleYear} rules verified ${shortDate(Policy2026.LAST_VERIFIED_AT)}`;
}

function cloneSeries(source={}){
  return (Array.isArray(source.series)?source.series:[]).map(row=>({
    year:finiteOrNull(row.year),
    month:finiteOrNull(row.month),
    portfolio:finiteOrNull(row.portfolio),
    mortgage:finiteOrNull(row.mort),
    invested:finiteOrNull(row.invested)
  }));
}

function cloneYearBuckets(source={}){
  return Object.values(source.yearBuckets||{}).sort((a,b)=>finiteOr(a.year)-finiteOr(b.year)).map(bucket=>({...bucket}));
}

function canonicalPlanResult(selectedResult={},beforeBox3Result={},config={}){
  const available=taxAdjustedAvailable(selectedResult);
  const mode=config.box3Mode||config.box3?.mode||'none';
  const ignored=mode==='none';
  const paySource=config.box3PaySource||config.box3?.paySource||'savings';
  const reason=String(selectedResult.taxBlockReason||selectedResult.reason||'Complete the required Box 3 information to calculate a tax-adjusted result.');
  const beforePortfolio=finiteOrNull(beforeBox3Result.portfolio);
  if(beforePortfolio===null)throw new TypeError('canonicalPlanResult requires a finite before-Box-3 portfolio');
  const displaySource=available&&!ignored?selectedResult:beforeBox3Result;
  const status=available?(selectedResult.taxStatus||selectedResult.box3Status||'settled'):(selectedResult.taxStatus||selectedResult.box3Status||'not-estimable');
  // The actual opening balances can differ from both form defaults and the
  // Jan 1 tax snapshot, particularly when cash is spent on a home at the start.
  const first=Object.values(displaySource.yearBuckets||{})[0];
  const opening=first?first.startPortfolio+first.startSavings-first.startDebt:null;
  const externalPayments=available?finiteOrNull(selectedResult.externalCashFlows?.reduce((sum,amount)=>sum+amount,0)):null;
  const deposits=available?finiteOrNull(selectedResult.netHouseholdDeposits):null;
  const closing=available?finiteOrNull(selectedResult.netFinancialAssets-selectedResult.unsettledTaxEstimate):null;
  const inflation=finiteOr(config.inflationPct);
  const reportedGain=[opening,externalPayments,deposits,closing].every(Number.isFinite)
    ?closing-opening-deposits-externalPayments:null;
  const results={
    mortgageCashInvested:finiteOr(displaySource.fallbackInvested),
    openingPortfolio:finiteOrNull(first?.startPortfolio),
    portfolioGainBeforeBox3:finiteOrNull(beforePortfolio-beforeBox3Result.invested),
    openingNetAssets:finiteOrNull(opening),
    netHouseholdDeposits:deposits,
    outsidePayments:externalPayments,
    portfolioFees:available?finiteOrNull(selectedResult.portfolioFees):null,
    netAssetsAfterEstimatedTax:closing,
    householdFinancialGain:reportedGain,
    openingEuroValue:closing!==null&&inflation>0?finiteOrNull(closing/Math.pow(1+inflation/100,selectedResult.horizonMonths/12)):null,
    portfolioBeforeBox3:beforePortfolio,
    portfolioAfterBox3:available?finiteOrNull(selectedResult.portfolio):null,
    savingsBeforeBox3:finiteOrNull(beforeBox3Result.savings),
    savingsAfterBox3:available?finiteOrNull(selectedResult.savings):null,
    box3DebtBeforeBox3:finiteOrNull(beforeBox3Result.box3Debt),
    box3DebtAfterBox3:available?finiteOrNull(selectedResult.box3Debt):null,
    netFinancialAssetsBeforeBox3:finiteOrNull(beforeBox3Result.netFinancialAssets),
    netFinancialAssetsAfterBox3:available?finiteOrNull(selectedResult.netFinancialAssets):null,
    comparableWealthBeforeBox3:finiteOrNull(beforeBox3Result.householdComparableWealth??beforeBox3Result.comparableWealth),
    comparableWealthAfterBox3:available?finiteOrNull(selectedResult.householdComparableWealth??selectedResult.comparableWealth):null,
    mortgageRemaining:finiteOrNull(selectedResult.mort??beforeBox3Result.mort),
    totalInvested:finiteOrNull(selectedResult.invested??beforeBox3Result.invested),
    settledBox3Tax:available?finiteOrNull(selectedResult.box3Tax??selectedResult.totalTax):null,
    unsettledBox3Tax:available?finiteOrNull(selectedResult.unsettledTaxEstimate):null,
    plannedBox3DebtRepayment:available?finiteOrNull(selectedResult.plannedBox3DebtRepayment):null,
    totalDebtRepaid:available?finiteOrNull(selectedResult.totalDebtRepaid):null,
    box3DebtRepaymentShortfall:available?finiteOrNull(selectedResult.box3DebtRepaymentShortfall):null,
    unusedBox3DebtRepayment:available?finiteOrNull(selectedResult.unusedBox3DebtRepayment):null,
    externalDebtRepayment:available?finiteOrNull(selectedResult.externalDebtRepayment):null,
    externalBox3Tax:available?finiteOrNull(selectedResult.externalTax):null,
    taxPaidFromPortfolio:available?finiteOrNull(selectedResult.taxPaidFromPortfolio):null,
    taxPaidFromSavings:available?finiteOrNull(selectedResult.taxPaidFromSavings):null,
    externalCashFlowFutureValue:available?finiteOrNull(selectedResult.externalCashFlowFutureValue):null,
    lossCarry:available?finiteOrNull(selectedResult.lossCarry):null
  };
  return{
    kind:CANONICAL_KINDS.plan,
    available,
    ignored,
    status,
    reason,
    ruleYear:RELEASE_META.ruleYear,
    assumptions:{
      box3Mode:mode,
      currentTaxRate:finiteOrNull(config.currentTaxRate),
      mortgageTaxEnabled:config.mortTaxEnabled!==false,
      box3PaySource:paySource,
      effectiveAnnualInvestmentReturnPct:finiteOrNull(config.annualReturnPct??config.annualReturn),
      investmentFeePct:finiteOr(config.investmentFeePct),
      inflationPct:inflation,
      shockYear:finiteOr(config.shockYear),
      shockReturnPct:config.shockYear?finiteOrNull(config.shockReturnPct):null,
      startYear:finiteOrNull(config.startYear),
      startMonth:finiteOrNull(config.startMonth)
    },
    results,
    series:cloneSeries(displaySource),
    yearBuckets:available?cloneYearBuckets(displaySource):[]
  };
}

function unavailablePlanResult(reason='Complete the required inputs to calculate results.',config={}){
  return{
    kind:CANONICAL_KINDS.plan,
    available:false,
    ignored:false,
    status:'invalid-input',
    reason:String(reason),
    ruleYear:RELEASE_META.ruleYear,
    assumptions:{
      box3Mode:String(config.box3Mode||''),
      box3PaySource:String(config.box3PaySource||''),
      effectiveAnnualInvestmentReturnPct:null,
      investmentFeePct:null,inflationPct:null,shockYear:null,shockReturnPct:null,
      startYear:null,
      startMonth:null
    },
    results:{
      openingPortfolio:null,portfolioGainBeforeBox3:null,openingNetAssets:null,netHouseholdDeposits:null,
      outsidePayments:null,portfolioFees:null,netAssetsAfterEstimatedTax:null,householdFinancialGain:null,openingEuroValue:null,
      portfolioBeforeBox3:null,portfolioAfterBox3:null,savingsBeforeBox3:null,savingsAfterBox3:null,
      box3DebtBeforeBox3:null,box3DebtAfterBox3:null,netFinancialAssetsBeforeBox3:null,netFinancialAssetsAfterBox3:null,
      comparableWealthBeforeBox3:null,comparableWealthAfterBox3:null,mortgageRemaining:null,totalInvested:null,
      plannedBox3DebtRepayment:null,
      totalDebtRepaid:null,
      box3DebtRepaymentShortfall:null,
      unusedBox3DebtRepayment:null,
      externalDebtRepayment:null,
      settledBox3Tax:null,unsettledBox3Tax:null,externalBox3Tax:null,taxPaidFromPortfolio:null,
      taxPaidFromSavings:null,externalCashFlowFutureValue:null,lossCarry:null
    },
    series:[],
    yearBuckets:[]
  };
}

function withoutBox3(config={}){
  const copy={...config,canonicalOutput:false,box3Mode:'none'};
  if(config.box3)copy.box3={...config.box3,mode:'none'};
  return copy;
}

function decorateFinanceCore(core,onCanonical){
  if(!core||typeof core.simulatePlan!=='function')throw new TypeError('FinanceCore.simulatePlan is required');
  if(core.__r66Stage6CanonicalOutput)return core;
  const original=core.simulatePlan.bind(core);
  core.simulatePlan=function(config={}){
    const selected=original(config);
    if(config.canonicalOutput!==true)return selected;
    const mode=config.box3Mode||config.box3?.mode||'none';
    const before=mode==='none'?selected:original(withoutBox3(config));
    const canonical=canonicalPlanResult(selected,before,config);
    const enriched={...selected,canonicalResult:canonical};
    if(typeof onCanonical==='function')onCanonical(enriched,canonical,config);
    return enriched;
  };
  Object.defineProperty(core,'__r66Stage6CanonicalOutput',{value:true,enumerable:false});
  return core;
}

function assertKind(value,kind,label){
  if(!value||value.kind!==kind)throw new TypeError(`${label} requires the Stage 6 canonical result`);
  return value;
}

function planExportRows(canonical){
  assertKind(canonical,CANONICAL_KINDS.plan,'planExportRows');
  const r=canonical.results;
  return[
    ['Box 3','Status',canonical.available?(canonical.ignored?'Ignored':String(canonical.status)):'Not estimable'],
    ['Box 3','Mode',String(canonical.assumptions.box3Mode)],
    ['Box 3','Payment source',String(canonical.assumptions.box3PaySource)],
    ['Box 3','Reason',canonical.available?'':canonical.reason],
    ['Results','Portfolio before Box 3 (EUR)',formatExportNumber(r.portfolioBeforeBox3)],
    ['Results','Portfolio after settled Box 3 (EUR)',formatExportNumber(r.portfolioAfterBox3)],
    ['Results','Savings before Box 3 (EUR)',formatExportNumber(r.savingsBeforeBox3)],
    ['Results','Savings after settled Box 3 (EUR)',formatExportNumber(r.savingsAfterBox3)],
    ['Results','Box 3 debt before Box 3 (EUR)',formatExportNumber(r.box3DebtBeforeBox3)],
    ['Results','Box 3 debt after settled Box 3 (EUR)',formatExportNumber(r.box3DebtAfterBox3)],
    ['Results','Box 3 debt repayment planned (EUR)',formatExportNumber(r.plannedBox3DebtRepayment)],
    ['Results','Box 3 debt repaid (EUR)',formatExportNumber(r.totalDebtRepaid)],
    ['Results','Box 3 debt repayment shortfall (EUR)',formatExportNumber(r.box3DebtRepaymentShortfall)],
    ['Results','Unused Box 3 repayment budget (EUR)',formatExportNumber(r.unusedBox3DebtRepayment)],
    ['Results','Box 3 debt repaid externally (EUR)',formatExportNumber(r.externalDebtRepayment)],
    ['Results','Net financial assets before Box 3 (EUR)',formatExportNumber(r.netFinancialAssetsBeforeBox3)],
    ['Results','Net financial assets after settled Box 3 (EUR)',formatExportNumber(r.netFinancialAssetsAfterBox3)],
    ['Results','Comparable wealth before Box 3 (EUR)',formatExportNumber(r.comparableWealthBeforeBox3)],
    ['Results','Tax-adjusted comparable wealth (EUR)',formatExportNumber(r.comparableWealthAfterBox3)],
    ['Results','Settled Box 3 tax (EUR)',formatExportNumber(r.settledBox3Tax)],
    ['Results','Unsettled Box 3 estimate (EUR)',formatExportNumber(r.unsettledBox3Tax)],
    ['Results','Box 3 tax paid externally (EUR)',formatExportNumber(r.externalBox3Tax)],
    ['Results','Box 3 tax paid from portfolio (EUR)',formatExportNumber(r.taxPaidFromPortfolio)],
    ['Results','Box 3 tax paid from savings (EUR)',formatExportNumber(r.taxPaidFromSavings)],
    ['Results','External outflows at plan horizon (EUR)',formatExportNumber(r.externalCashFlowFutureValue)],
    ['Results','Loss carryforward (EUR)',formatExportNumber(r.lossCarry)],
    ['Results','Mortgage remaining (EUR)',formatExportNumber(r.mortgageRemaining)],
    ['Results','Total invested (EUR)',formatExportNumber(r.totalInvested)],
    ['Investment','Base annual return (%)',formatExportRate(canonical.assumptions.effectiveAnnualInvestmentReturnPct)],
    ['Investment','Annual fund fee (%)',formatExportRate(canonical.assumptions.investmentFeePct)],
    ['Investment','Inflation per year (%)',formatExportRate(canonical.assumptions.inflationPct)],
    ['Investment','Replacement plan year (0 off)',canonical.assumptions.shockYear??''],
    ['Investment','Replacement annual return (%)',formatExportRate(canonical.assumptions.shockReturnPct)],
    ['Investment','Opening portfolio (EUR)',formatExportNumber(r.openingPortfolio)],
    ['Investment','Portfolio gain before Box 3 (EUR)',formatExportNumber(r.portfolioGainBeforeBox3)],
    ['Investment','Fund fees included in returns (EUR)',formatExportNumber(r.portfolioFees)],
    ['Investment','Opening net financial assets (EUR)',formatExportNumber(r.openingNetAssets)],
    ['Investment','Net deposits excluding outside payments (EUR)',formatExportNumber(r.netHouseholdDeposits)],
    ['Investment','Outside payments at amounts paid (EUR)',formatExportNumber(r.outsidePayments)],
    ['Investment','Closing net assets after selected tax including unsettled estimate (EUR)',formatExportNumber(r.netAssetsAfterEstimatedTax)],
    ['Investment','Household financial gain after net deposits and outside payments (EUR)',formatExportNumber(r.householdFinancialGain)],
    ['Investment','Closing net assets in start-of-plan euros (EUR)',formatExportNumber(r.openingEuroValue)],
    ['Box 1 estimate','Limitation',canonical.assumptions?.mortgageTaxEnabled===false?BOX1_EXCLUDED:BOX1_LIMITATION_LINE]
  ];
}

function outputModel(canonical){
  assertKind(canonical,CANONICAL_KINDS.plan,'outputModel');
  const r=canonical.results;
  const useAfter=canonical.available&&!canonical.ignored;
  const tax=canonical.available?r.settledBox3Tax:null;
  const unsettled=canonical.available?r.unsettledBox3Tax:null;
  const headline=useAfter?r.portfolioAfterBox3:r.portfolioBeforeBox3;
  const unsettledSuffix=unsettled&&unsettled>0?` ${formatMoney(unsettled)} remains an unsettled final-year estimate.`:'';
  const funding=[
    ['savings / cash',r.taxPaidFromSavings],
    ['the investment portfolio',r.taxPaidFromPortfolio],
    ['external cash',r.externalBox3Tax]
  ].filter(([,amount])=>amount>0);
  const amounts=funding.map(([label,amount])=>`€${amount.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})} from ${label}`);
  const taxSub=canonical.available
    ?canonical.ignored
      ?'Box 3 ignored.'
      :(amounts.length?`Settled tax was funded with ${amounts.join(' + ')}.`:tax===0?'No settled Box 3 tax.':'The funding breakdown is unavailable.')+unsettledSuffix
    :canonical.reason;
  const lastSettled=canonical.yearBuckets?.findLast(b=>b.settled);
  const rate=canonical.assumptions.currentTaxRate;
  const customRate=rate!=null&&Math.abs(rate-Policy2026.VALUES.box3.taxRate)>1e-8?' Custom tax rate '+formatPercent(rate*100)+'.':'';
  const endYear=canonical.yearBuckets?.at(-1)?.year;
  const settlement=lastSettled?` Includes ${formatMoney(lastSettled.box3Tax)} for ${lastSettled.year}.`:'';
  const taxPeriod=endYear&&!canonical.ignored&&canonical.assumptions.box3Mode==='current'
    ?`${settlement} This projection uses your 2026 assumptions through ${endYear}.${customRate}`:'';

  const afterTaxSub=canonical.available
    ?canonical.ignored
      ?'Same as the before-Box-3 projection because tax is switched off.'
      :r.taxPaidFromPortfolio>0
        ?'Includes lower future compounding after settled tax withdrawals.'
        :'The investment portfolio funds none of the settled tax.'
    :'Tax-adjusted portfolio is not shown while Box 3 is unavailable.';
  return{
    canonical,
    available:canonical.available,
    ignored:canonical.ignored,
    status:canonical.status,
    reason:canonical.reason,
    headlineLabel:useAfter?'Investment portfolio after settled Box 3':'Investment portfolio before Box 3',
    headlineValue:formatOptionalMoney(headline),
    headlineSub:canonical.available?(canonical.ignored?'Box 3 is switched off for this projection.':'After settled Box 3 charges under the selected treatment.'):'Tax-adjusted result unavailable; showing the before-Box-3 projection.',
    chartLabel:useAfter?'Portfolio after settled Box 3':'Portfolio before Box 3',
    chartSeries:canonical.series,
    beforeTaxLabel:'Portfolio before Box 3',
    beforeTaxValue:formatOptionalMoney(r.portfolioBeforeBox3),
    beforeTaxSub:'What your investments would be worth without Box 3 tax.',
    taxValue:canonical.available?formatOptionalMoney(tax,'€0'):'Not estimable',
    taxSub:taxSub+taxPeriod,
    afterTaxLabel:canonical.available&&!canonical.ignored?'Portfolio after settled Box 3':'Tax-adjusted portfolio',
    afterTaxValue:canonical.available?formatOptionalMoney(r.portfolioAfterBox3):'Unavailable',
    afterTaxSub,
    scenarioTaxText:canonical.available?(canonical.ignored?'Box 3 ignored':`${formatOptionalMoney(tax,'€0')} settled Box 3${unsettled&&unsettled>0?` + ${formatMoney(unsettled)} unsettled`:''}`):'Tax-adjusted result unavailable',
    blockYearTable:!canonical.available,
    householdAvailable:canonical.available,
    household:{
      savings:r.savingsAfterBox3,
      box3Debt:r.box3DebtAfterBox3,
      netFinancialAssets:r.netFinancialAssetsAfterBox3,
      externalTax:r.externalBox3Tax,
      externalCashFlowFutureValue:r.externalCashFlowFutureValue,
      lossCarry:r.lossCarry
    },
    exportRows:planExportRows(canonical)
  };
}

function scenarioCardModel(canonical){
  const model=outputModel(canonical);
  const mortgage=model.canonical.results.mortgageRemaining;
  const mortgageText=mortgage===null?'':` · mortgage ${formatMoney(mortgage)}`;
  const sub=model.available?model.scenarioTaxText:'Before Box 3 projection · tax-adjusted result unavailable';
  return{value:model.headlineValue,sub:`${sub}${mortgageText}`};
}

function canonicalComparisonResult(result={},context={}){
  const A=result.A||{name:'Strategy A'};
  const B=result.B||{name:'Strategy B'};
  const aNet=finiteOrNull(A.net),bNet=finiteOrNull(B.net);
  const valid=result.valid!==false&&aNet!==null&&bNet!==null;
  const difference=valid?aNet-bNet:null;
  const tolerance=Math.max(0,finiteOr(context.tieTolerance,1));
  const outcome=!valid?'unavailable':Math.abs(difference)<tolerance?'tie':difference>0?'A':'B';
  return{
    kind:CANONICAL_KINDS.comparison,
    valid,
    status:valid?'available':String(result.status||'unavailable'),
    reason:String(result.reason||'The comparison is unavailable for the entered assumptions.'),
    assumptions:{
      comparisonType:String(context.mode||context.comparisonType||''),
      years:finiteOrNull(context.years),
      effectiveAnnualInvestmentReturnPct:finiteOrNull(context.returnPct)
    },
    strategies:{A:{...A},B:{...B}},
    difference,
    absoluteDifference:difference===null?null:Math.abs(difference),
    outcome,
    peakRequirement:finiteOrNull(result.peakRequirement),
    budgetGap:Math.max(0,finiteOr(context.budgetGap,0)),
    note:String(result.note||''),
    sourcesAndUses:result.sourcesAndUses?{
      A:result.sourcesAndUses.A?{...result.sourcesAndUses.A}:null,
      B:result.sourcesAndUses.B?{...result.sourcesAndUses.B}:null
    }:null
  };
}

function comparisonExportRows(canonical){
  assertKind(canonical,CANONICAL_KINDS.comparison,'comparisonExportRows');
  if(canonical.reviewPending)return [
    ['Decision comparison','Status','Awaiting confirmation'],
    ['Decision comparison','Reason',PURCHASE_REVIEW_MESSAGE],
    ['Decision comparison','Comparison type',canonical.assumptions.comparisonType],
    ['Decision comparison','Difference A minus B (EUR)',''],
    ['Decision comparison','Higher modeled wealth','']
  ];
  const A=canonical.strategies.A,B=canonical.strategies.B;
  const outcome=canonical.outcome==='A'?A.name:canonical.outcome==='B'?B.name:canonical.outcome==='tie'?'Modeled tie':'Unavailable';
  return[
    ['Decision comparison','Status',canonical.valid?'Available':'Unavailable'],
    ['Decision comparison','Reason',canonical.valid?'':canonical.reason],
    ['Decision comparison','Comparison type',canonical.assumptions.comparisonType],
    ['Decision comparison','Strategy A',String(A.name||'Strategy A')],
    ['Decision comparison','Strategy A comparable wealth (EUR)',formatExportNumber(canonical.valid?A.net:null)],
    ['Decision comparison','Strategy B',String(B.name||'Strategy B')],
    ['Decision comparison','Strategy B comparable wealth (EUR)',formatExportNumber(canonical.valid?B.net:null)],
    ['Decision comparison','Difference A minus B (EUR)',formatExportNumber(canonical.difference)],
    ['Decision comparison','Higher modeled wealth',outcome],
    ['Decision comparison','Horizon (years)',formatExportNumber(canonical.assumptions.years)],
    ['Decision comparison','Effective annual investment return (%)',formatExportRate(canonical.assumptions.effectiveAnnualInvestmentReturnPct)]
  ];
}

function comparisonOutputModel(canonical){
  assertKind(canonical,CANONICAL_KINDS.comparison,'comparisonOutputModel');
  if(!canonical.valid)return{
    title:'Comparison unavailable.',
    detail:canonical.reason,
    outcome:'unavailable',
    strategies:canonical.strategies,
    exportRows:comparisonExportRows(canonical)
  };
  const years=canonical.assumptions.years;
  const period=years===null?'at the selected horizon':`after ${years.toLocaleString('en-GB',{maximumFractionDigits:2})} ${years===1?'year':'years'}`;
  const winner=canonical.strategies[canonical.outcome],other=canonical.strategies[canonical.outcome==='A'?'B':'A'];
  const title=canonical.outcome==='tie'
    ?`Under these assumptions, ${canonical.strategies.A.name} and ${canonical.strategies.B.name} end level ${period}.`
    :`Under these assumptions, ${winner.name} ends ${formatMoney(canonical.absoluteDifference)} higher than ${other.name} ${period}.`;
  let headline=title;
  if(canonical.assumptions.comparisonType==='buy-rent'){
    const when=period[0].toUpperCase()+period.slice(1);
    const choice=canonical.outcome==='A'?'buying than renting and investing':'renting and investing than buying';
    headline=canonical.outcome==='tie'
      ?`${when}, your estimated net worth is about the same whether you buy or rent and invest.`
      :`${when}, we estimate you’d be ${formatMoney(canonical.absoluteDifference)} better off ${choice}.`;
  }
  if(canonical.assumptions.comparisonType==='downpayment'){
    const amount=strategy=>strategy.name.replace(/^Down payment of /,'');
    if(canonical.outcome==='tie'&&amount(canonical.strategies.A)===amount(canonical.strategies.B)){
      headline=`Both down payments are ${amount(canonical.strategies.A)}. Both options end with the same estimated wealth ${period}.`;
    }else if(canonical.outcome!=='tie'){
      headline=`Putting down ${amount(winner)} leaves you with about ${formatMoney(canonical.absoluteDifference)} more in estimated wealth than putting down ${amount(other)} ${period}.`;
    }
  }
  const rate=canonical.assumptions.effectiveAnnualInvestmentReturnPct;
  const detail=rate===null?'Uses the selected tax, mortgage and cash-flow assumptions.':`Uses the entered ${formatPercent(rate)} effective annual investment return and selected tax, mortgage and cash-flow assumptions.`;
  return{title:headline,detail,outcome:canonical.outcome,strategies:canonical.strategies,exportRows:comparisonExportRows(canonical)};
}

function canonicalNextEuroResult(analysis={}){
  const selected=analysis.selected||{};
  const difference=finiteOrNull(analysis.difference??selected.difference);
  const leader=selected.leader||analysis.leader||(difference===null?'unavailable':Math.abs(difference)<1?'tie':difference>0?'invest':'repay');
  const amount=finiteOrNull(analysis.amount??analysis.extraMonthly);
  // With no extra payment the two strategies coincide. Only the search
  // for a unique break-even rate is undefined.
  const noExtra=amount===0&&analysis.main?.reason==='no-extra'&&difference===0&&leader==='tie';
  const valid=noExtra||(analysis.main?.valid!==false&&difference!==null&&!['unavailable',null,undefined].includes(leader));
  const range=valid&&Array.isArray(analysis.main?.range)?analysis.main.range:[];
  const breakEvenReturns=valid&&Array.isArray(analysis.main?.breakEvens)?analysis.main.breakEvens:[];
  const leaderRanges=valid&&Array.isArray(analysis.main?.leaderRanges)?analysis.main.leaderRanges:[];
  const quick=Array.isArray(analysis.quick)?analysis.quick.map(row=>{
    const rowDifference=finiteOrNull(row.difference??row.current?.difference);
    const rowLeader=row.current?.leader||row.leader||(rowDifference===null?'unavailable':Math.abs(rowDifference)<1?'tie':rowDifference>0?'invest':'repay');
    const rowValid=row.valid!==false&&rowDifference!==null&&rowLeader!=='unavailable';
    return{
      amount:finiteOrNull(row.amount),
      valid:rowValid,
      breakEvenReturnPct:row.breakEven==null?null:finiteOrNull(row.breakEven),
      breakEvenStatus:row.valid===false?'invalid':row.breakEven==null?'outside-range':'found',
      difference:rowValid?rowDifference:null,
      absoluteDifference:rowValid?Math.abs(rowDifference):null,
      outcome:rowValid?rowLeader:'unavailable'
    };
  }):[];
  return{
    kind:CANONICAL_KINDS.nextEuro,
    valid,
    reason:String(analysis.main?.reason||selected.reason||'The comparison is unavailable for the entered assumptions.'),
    amount,
    years:finiteOrNull(analysis.years),
    assumedReturnPct:finiteOrNull(analysis.assumedReturnPct??analysis.selectedReturnPct),
    breakEvenReturnPct:valid?finiteOrNull(analysis.main?.breakEven):null,
    breakEvenStatus:!valid?'invalid':noExtra?'not-applicable':breakEvenReturns.length>1?'multiple':analysis.main?.breakEven==null?'outside-range':'found',
    range,
    breakEvenReturns,
    leaderRanges,
    difference:valid?difference:null,
    absoluteDifference:valid?Math.abs(difference):null,
    outcome:valid?leader:'unavailable',
    quick
  };
}

function nextEuroExportRows(canonical){
  assertKind(canonical,CANONICAL_KINDS.nextEuro,'nextEuroExportRows');
  const outcome=canonical.outcome==='invest'?'Invest':canonical.outcome==='repay'?'Repay mortgage':canonical.outcome==='tie'?'Modeled tie':'Unavailable';
  return[
    ['Next Euro','Status',canonical.valid?'Available':'Unavailable'],
    ['Next Euro','Reason',canonical.valid?'':canonical.reason],
    ['Next Euro','Monthly amount (EUR)',formatExportNumber(canonical.amount)],
    ['Next Euro','Horizon (years)',formatExportNumber(canonical.years)],
    ['Next Euro','Entered effective annual return (%)',formatExportRate(canonical.assumedReturnPct)],
    ['Next Euro','Break-even status',canonical.breakEvenStatus],
    ['Next Euro','Break-even effective annual return (%)',formatExportNumber(canonical.breakEvenReturnPct)],
    ['Next Euro','Break-even return crossings (%)',canonical.breakEvenReturns.map(formatExportNumber).join(' / ')],
    ['Next Euro','Higher modeled wealth',outcome],
    ['Next Euro','Absolute difference at the end (EUR)',formatExportNumber(canonical.absoluteDifference)],
    ...(canonical.valid&&canonical.mortgageTaxEnabled===false?[['Next Euro','Mortgage tax relief',BOX1_EXCLUDED]]:[])
  ];
}

function nextEuroOutputModel(canonical){
  assertKind(canonical,CANONICAL_KINDS.nextEuro,'nextEuroOutputModel');
  const choice=canonical.outcome==='invest'?'Invest':canonical.outcome==='repay'?'Repay mortgage':canonical.outcome==='tie'?'Modeled tie':'Unavailable';
  let breakEvenValue='Unavailable',breakEvenSub=canonical.reason;
  if(canonical.breakEvenStatus==='not-applicable'){
    breakEvenValue='Not applicable';
    breakEvenSub='With €0 extra each month, both strategies end level at every return.';
  }else if(canonical.breakEvenStatus==='found'){
    breakEvenValue=formatPercent(canonical.breakEvenReturnPct);
    breakEvenSub='Effective annual investment return under the selected tax and mortgage assumptions.';
  }else if(canonical.breakEvenStatus==='multiple'){
    breakEvenValue=`${canonical.breakEvenReturns.length} crossings`;
    breakEvenSub=canonical.breakEvenReturns.map(formatPercent).join(' · ');
  }else if(canonical.breakEvenStatus==='outside-range'){
    const [min,max]=canonical.range;
    breakEvenValue='Outside tested range';
    if(min!=null&&max!=null){
      breakEvenValue='No crossing';
      breakEvenSub=`No crossing found from ${formatPercent(min)} to ${formatPercent(max)}.`;
    }
  }
  return{
    breakEvenValue,
    breakEvenSub,
    choiceValue:choice,
    choiceSub:canonical.valid?`At the entered annual return of ${formatPercent(canonical.assumedReturnPct)}.${canonical.outcome==='tie'&&canonical.absoluteDifference>0?' The estimated difference is less than €1.':''}`:canonical.reason,
    differenceValue:canonical.valid?formatMoney(canonical.absoluteDifference):'Unavailable',
    exportRows:nextEuroExportRows(canonical)
  };
}

function canonicalExportRows({plan,comparison,nextEuro}={}){
  const rows=[];
  if(plan?.kind===CANONICAL_KINDS.plan)rows.push(...planExportRows(plan));
  if(comparison?.kind===CANONICAL_KINDS.comparison)rows.push(...comparisonExportRows(comparison));
  if(nextEuro?.kind===CANONICAL_KINDS.nextEuro)rows.push(...nextEuroExportRows(nextEuro));
  return rows;
}

function csvEscape(value){
  const text=String(value??'');
  return /[",\n\r]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;
}

function outputCsv(model,extraRows=[]){
  const rows=Array.isArray(model)?model:model?.exportRows;
  if(!Array.isArray(rows))throw new TypeError('outputCsv requires an output model or export rows');
  return [['Section','Assumption','Value'],...rows,...extraRows]
    .map(row=>row.map(csvEscape).join(','))
    .join('\r\n');
}

function bootBrowser(){
  if(typeof window==='undefined'||typeof document==='undefined')return;
  const $=id=>document.getElementById(id);
  const FC=window.FinanceCore;
  if(!FC)throw new Error('FinanceCore must load before output-integrity.js');
  let latestCanonical=null;
  let scheduled=false;

  window.MODEL_META=RELEASE_META;

  decorateFinanceCore(FC,(enriched,canonical,config)=>{
    if(config.canonicalOutputScope==='card')return;
    latestCanonical=canonical;
    window.__DIMP_CANONICAL_RESULT=canonical;
    window.__R641_LAST_MAIN_RESULT=enriched;
    schedule();
  });

  function schedule(){
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{
      const run=()=>{scheduled=false;apply();};
      if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else run();
    },0);
  }

  function setText(id,value){const el=$(id);if(el)el.textContent=value;}

  function setStatLabel(valueId,label){
    const item=$(valueId)?.closest('.stat,.summary-item');
    const target=item?.querySelector('.stat-label,.k');
    if(target)target.textContent=label;
  }

  function updateRelease(){
    document.documentElement.dataset.modelVersion=RELEASE_META.version;
    document.documentElement.dataset.stateSchema=String(RELEASE_META.stateSchema);
    setText('modelVersion',releaseLabel());
  }

  function updateHeadline(model){
    setStatLabel('sPortfolio',model.headlineLabel);
    setText('sPortfolio',model.headlineValue);
    setText('sPortfolioSub',model.headlineSub);
    setText('bBeforeTaxLabel',model.beforeTaxLabel);
    setText('bBeforeTax',model.beforeTaxValue);
    setText('bBeforeTaxSub',model.beforeTaxSub);
    setText('sBox3',model.taxValue);
    setText('sBox3Sub',model.taxSub);
    setText('bAfterTaxLabel',model.afterTaxLabel);
    setText('bAfterTax',model.afterTaxValue);
    setText('bAfterTaxSub',model.afterTaxSub);
    if(!model.available)setText('taxSummaryPeriod','Tax-adjusted result unavailable');
  }

  function updateChart(model){
    const canvas=$('mainChart');
    const chart=window.Chart?.getChart?.(canvas)||window.Chart?.getChart?.('mainChart');
    if(chart?.data?.datasets?.[0]){
      chart.data.datasets[0].label=model.chartLabel;
      chart.data.datasets[0].data=model.chartSeries.map(row=>Math.round(finiteOr(row.portfolio)));
      if(chart.data.datasets[1])chart.data.datasets[1].data=model.chartSeries.map(row=>Math.round(finiteOr(row.mortgage)));
      if(chart.data.datasets[2])chart.data.datasets[2].data=model.chartSeries.map(row=>Math.round(finiteOr(row.invested)));
      chart.update?.('none');
    }
    const legend=document.querySelector('#tab-scenarios .legend span:first-child');
    if(legend){
      const icon=legend.querySelector('i');
      legend.textContent='';
      if(icon)legend.appendChild(icon);
      legend.appendChild(document.createTextNode(model.chartLabel));
    }
  }

  function updateYearTable(model){
    if(!model.blockYearTable)return;
    const body=$('box3YearBody');
    if(!body)return;
    const columns=body.closest('table')?.querySelectorAll('thead th').length||6;
    body.innerHTML='';
    const row=document.createElement('tr');
    const cell=document.createElement('td');
    cell.colSpan=columns;
    cell.textContent=`Year-by-year Box 3 results are unavailable. ${model.reason}`;
    row.appendChild(cell);
    body.appendChild(row);
  }

  function updateInvestment(canonical){
    const {results:r,assumptions:a}=canonical;
    const active=[
      a.investmentFeePct&&`Annual fund fee ${formatPercent(a.investmentFeePct)}`,
      a.shockYear&&`Year ${a.shockYear} return ${formatPercent(a.shockReturnPct)}`,
      a.inflationPct&&`Annual inflation ${formatPercent(a.inflationPct)}`
    ].filter(Boolean);
    setText('activeInvestmentAdjustments',active.join(' · '));
    $('activeInvestmentAdjustments')?.classList.toggle('hidden',!active.length);
    const scenarioField=$('r65ScenarioReturnDisplay')||$('scenarioReturnNew')?.closest('.field');
    if(scenarioField&&active.length&&!$('scenarioConstantReturnNotice')){
      scenarioField.insertAdjacentHTML('beforeend','<p id="scenarioConstantReturnNotice" class="inline">Comparisons use the constant return shown here. The Investment plan’s fund fee, one-year change and inflation setting stay separate.</p>');
    }
    $('scenarioConstantReturnNotice')?.classList.toggle('hidden',!active.length);
    setText('investmentTotal',formatOptionalMoney(r.totalInvested));
    setText('investmentDeposits',r.openingPortfolio===null||r.totalInvested===null?'':`${formatMoney(r.openingPortfolio)} at the start plus ${formatMoney(r.totalInvested-r.openingPortfolio)} deposited`);
    const deposits=$('investmentDeposits');
    if(deposits&&r.mortgageCashInvested>0){
      const link=document.createElement('a');
      link.href='#unusedMortgageDestination';
      link.textContent='Change where unused mortgage payments go';
      link.onclick=event=>{
        event.preventDefault();
        const field=$('unusedMortgageDestination');
        if(!field)return;
        if(!field.closest('.panel.active')){
          const goal=$('mortgageMode').value==='purchase'?'planner-tab-purchase':'planner-tab-mortgage';
          $(goal)?.click();
        }
        for(let p=field;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
        field.focus({preventScroll:true});
        field.scrollIntoView({block:'center'});
      };
      deposits.append(' · '+formatMoney(r.mortgageCashInvested)+' redirected from unused mortgage payments. ',link);
    }
    setText('investmentGainBefore',formatOptionalMoney(r.portfolioGainBeforeBox3));
    setText('householdGainLabel',canonical.ignored?'Household gain or loss with Box 3 off':'Household gain or loss after Box 3');
    setText('householdGain',formatOptionalMoney(r.householdFinancialGain));
    setText('investmentBuyingPower',r.openingEuroValue===null?'':`At ${formatPercent(a.inflationPct)} annual inflation, final net financial assets of ${formatMoney(r.netAssetsAfterEstimatedTax)} are worth ${formatMoney(r.openingEuroValue)} in euros at the start of the plan.`);
    $('investmentBuyingPower')?.classList.toggle('hidden',r.openingEuroValue===null);
    setText('investmentReconciliation',r.householdFinancialGain===null?'Unavailable until the plan and tax inputs are complete.':
      `The final portfolio plus savings, less Box 3 debt and any unsettled tax estimate, totals ${formatMoney(r.netAssetsAfterEstimatedTax)}. Subtract opening net assets of ${formatMoney(r.openingNetAssets)}, net deposits of ${formatMoney(r.netHouseholdDeposits)} and ${formatMoney(r.outsidePayments)} in outside payments for tax, debt or redirected cash. The gain uses what you paid, without compounding those payments. Internal transfers cancel out.`+
      (a.investmentFeePct?` Fund fees of ${formatMoney(r.portfolioFees)} are already reflected in portfolio returns.`:''));
  }

  function updateHousehold(model){
    updateInvestment(model.canonical);
    window.Box3Household?.renderLiquidity?.(model.canonical);
    const h=model.household;
    const value=item=>model.householdAvailable?formatOptionalMoney(item):'Unavailable';
    setText('householdSavingsEnd',value(h.savings));
    setText('householdDebtEnd',value(h.box3Debt));
    setText('householdNetEnd',value(h.netFinancialAssets));
    setText('householdExternalTax',value(h.externalTax));
    setText('householdExternalFutureValue',value(h.externalCashFlowFutureValue));
  }

  function ensureStatusCallout(model){
    const host=$('regimeExplanation')?.closest('.card');
    if(!host)return;
    let callout=$('box3OutputIntegrityStatus');
    if(!callout){
      callout=document.createElement('div');
      callout.id='box3OutputIntegrityStatus';
      callout.className='callout';
      host.appendChild(callout);
    }
    callout.classList.toggle('hidden',model.available);
    callout.classList.toggle('warn',!model.available);
    callout.innerHTML=model.available
      ?''
      :`<strong>Output status: tax-adjusted values unavailable.</strong><br><span>${model.reason} Untaxed projections are labeled Before Box 3.</span>`;
  }

  function appendAssumptionLog(model){
    const log=$('assumptionLog');
    if(!log)return;
    const marker='[Canonical output]';
    const current=String(log.textContent||'').split('\n').filter(line=>!line.startsWith(marker));
    current.push(`${marker} Box 3 status: ${model.available?(model.ignored?'Ignored':model.status):'Not estimable'}`);
    current.push(`${marker} Portfolio before Box 3: ${model.beforeTaxValue}`);
    current.push(`${marker} Portfolio after settled Box 3: ${model.afterTaxValue}`);
    if(!model.available)current.push(`${marker} Reason: ${model.reason}`);
    log.textContent=current.join('\n');
  }

  function ensureInterpretationWarnings(){
    const taxBenefit=$('mTaxBenefit')?.closest('.summary-item');
    const label=taxBenefit?.querySelector('.k');
    const sub=taxBenefit?.querySelector('.s');
    if(label)label.textContent='Estimated mortgage tax relief';
    if(sub)sub.textContent=$('mortTaxEnabled')?.checked?'Estimated mortgage interest relief under the 2026 rules.':BOX1_EXCLUDED;

    const boxCard=$('box3Mode')?.closest('.card');
    if(boxCard&&!$('r641ThirtyPercentBox3Warning')){
      const warning=document.createElement('div');
      warning.id='r641ThirtyPercentBox3Warning';
      warning.className='callout warn';
      warning.innerHTML='<strong>30% ruling and Box 3:</strong> the ruling checkbox changes only the Box 1 income estimate. It does not model transitional partial foreign taxpayer treatment that may affect Box 3 for some users through 2026.';warning.classList.add('hidden');
      boxCard.appendChild(warning);
    }
    if(boxCard&&!$('r641FrozenRulesWarning')){
      const warning=document.createElement('div');
      warning.id='r641FrozenRulesWarning';
      warning.className='callout';
      warning.innerHTML='2026 rules are held constant for later years. This is not a forecast of Dutch law. <button type="button" class="info-button" id="frozenRulesInfo" aria-expanded="false" aria-controls="frozenRulesPanel" aria-label="More about rules held constant">ⓘ</button><span id="frozenRulesPanel" class="info-panel" role="region" aria-labelledby="frozenRulesInfo">Long-horizon assumption: except for the Hillen phase-out, entered WOZ and most 2026 tax parameters are held constant. This is a constant-rules scenario, not a forecast of future Dutch law.</span>';
      boxCard.appendChild(warning);
    }
    const owner=$('scenarioVveNew')?.closest('.card');
    if(owner&&!$('r641OwnerCostWarning')){
      const warning=document.createElement('div');
      warning.id='r641OwnerCostWarning';
      warning.className='callout';
      warning.classList.add('hidden');warning.innerHTML='<strong>Owner-cost assumption:</strong> VvE, maintenance, owner taxes, insurance and ground lease escalate at the entered effective annual owner-cost growth rate. This is a planning assumption, not a forecast.';
      owner.appendChild(warning);
    }
    const savingsLabel=document.querySelector('label[for="box3SavingsReturn"]');
    if(savingsLabel)savingsLabel.textContent='Expected annual interest on savings (%)';
    const debtLabel=document.querySelector('label[for="box3DebtInterest"]');
    if(debtLabel)debtLabel.textContent='Yearly interest on your Box 3 debts (%)';
  }

  function apply(){
    updateRelease();
    ensureInterpretationWarnings();
    const canonical=window.__DIMP_CANONICAL_RESULT||latestCanonical;
    if(!canonical)return;
    const model=outputModel(canonical);
    window.__DIMP_OUTPUT_MODEL=model;
    window.__R641_OUTPUT_MODEL=model;
    updateHeadline(model);
    updateChart(model);
    updateYearTable(model);
    updateHousehold(model);
    ensureStatusCallout(model);
    appendAssumptionLog(model);
  }

  document.addEventListener('input',schedule);
  document.addEventListener('change',schedule);
  window.addEventListener('load',schedule,{once:true});
  updateRelease();
  ensureInterpretationWarnings();
  schedule();
}

function settlementPeriod(plan){
  const last=plan?.yearBuckets?.findLast(bucket=>bucket.settled);
  return last?'December '+last.year:'No year settled';
}

return{
  settlementPeriod,
  RELEASE_META,
  CANONICAL_KINDS,
  finiteOrNull,
  taxAdjustedAvailable,
  formatMoney,
  formatClosingCash,
  formatOptionalMoney,
  formatExportNumber,
  formatPercent,
  releaseLabel,
  releaseStampStatus,
  canonicalPlanResult,
  unavailablePlanResult,
  withoutBox3,
  decorateFinanceCore,
  planExportRows,
  outputModel,
  scenarioCardModel,
  canonicalComparisonResult,
  comparisonExportRows,
  comparisonOutputModel,
  canonicalNextEuroResult,
  nextEuroExportRows,
  nextEuroOutputModel,
  PURCHASE_REVIEW_MESSAGE,BOX1_EXCLUDED,canonicalExportRows,
  csvEscape,
  outputCsv,
  bootBrowser
};
});

if(typeof window!=='undefined'&&window.document)window.OutputIntegrity.bootBrowser();
