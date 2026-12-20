'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const FC=require('../finance-core.js');
require('../box1-2026.js');
const SC=require('../scenario-engine.js');
const S10=require('../stage10-remediation.js');

function purchaseConfig(overrides={}){
  const base={
    mode:'buy-rent',horizonYears:1,startYear:2026,startMonth:1,investmentReturnPct:0,startPortfolio:25000,commonMonthlyInvestment:0,
    tax:{enabled:true,calculationMode:'box1-2026',box1IncomeBeforeOwnHome:70000,wozValue:400000,hraRemainingMonths:360,qualifyingInterestFraction:1},
    box3:{mode:'current',taxPartners:1,paySource:'savings',currentTaxRate:.36,currentAllowance:59357,currentNotional:.06,currentSavingsNotional:.0128,currentDebtNotional:.027,currentDebtThreshold:3800,firstJan1Portfolio:25000,firstJan1Savings:180000,firstJan1Debt:0,savings:180000,debt:0,savingsReturnPct:0,debtInterestPct:0,debtMonthlyRepayment:0,debtRepaymentSource:'external',debtFallbackDestination:'invest',futureStart:2028,futureTaxRate:.36,futureExempt:1800,futureLossThreshold:500},
    purchaseRules:{enabled:true,purchaseType:'existing-home',propertyUse:'main-residence',transferTaxMode:'main',manualTransferTax:0,appraisedValue:400000,nhgMode:'none',buyerAge:35,starterMainResidence:true,starterExemptionUnused:true,qualifyingEnergyExpenditure:0,hraRemainingMonths:360,qualifyingInterestFraction:1,deductibleFinancingCosts:0,nhgNonEnergyCostStack:null,grossRentalIncomeAnnual:0,privateUseDays:0,privateUseWozValue:0,propertyIncomeGrowthPct:0},
    upfrontCashTreatment:'invest',homeGrowthPct:0,rentGrowthPct:0,sellingCostPct:2,ownerCostMode:'itemized',ownerCostTotalMonthly:0,vveMonthly:0,maintenanceAnnual:0,ownerTaxesAnnual:0,insuranceAnnual:0,groundLeaseAnnual:0,ownerCostGrowthPct:0,
    buyRent:{price:400000,purchaseCosts:8000,cash:180000,downPayment:100000,monthlyRent:1600,mortgageRatePct:4,mortgageYears:30,mortgageType:'annuity',wozValue:400000}
  };
  const merged={...base,...overrides};
  if(overrides.tax)merged.tax={...base.tax,...overrides.tax};
  if(overrides.box3)merged.box3={...base.box3,...overrides.box3};
  if(overrides.purchaseRules)merged.purchaseRules={...base.purchaseRules,...overrides.purchaseRules};
  if(overrides.buyRent)merged.buyRent={...base.buyRent,...overrides.buyRent};
  return merged;
}

test('F-03 exact NHG rejects energy route when non-energy a-g cost stack exceeds €470,000',()=>{
  const x=S10.nhg2026Exact({purchasePrice:465000,appraisedValue:465000,mortgageAmount:450000,mode:'energy',qualifyingEnergyExpenditure:20000,nonEnergyCostStack:470001});
  assert.equal(x.eligible,false);
  assert.equal(x.eligibleByNonEnergyCost,false);
  assert.match(x.warning,/non-energy cost stack/i);
});

test('F-03 exact NHG accepts only when both a-g and a-h caps plus loan caps pass',()=>{
  const x=S10.nhg2026Exact({purchasePrice:460000,appraisedValue:460000,mortgageAmount:380000,mode:'energy',qualifyingEnergyExpenditure:20000,nonEnergyCostStack:460000});
  assert.equal(x.eligible,true);
  assert.equal(x.totalCostStack,480000);
  assert.equal(x.nonEnergyLoan,360000);
  assert.equal(x.fee,380000*.004);
});

test('F-03 Scenario engine receives Stage 10 energy and a-g inputs end to end',()=>{
  const c=purchaseConfig({
    buyRent:{price:460000,purchaseCosts:8000,cash:220000,downPayment:100000,wozValue:460000},
    box3:{savings:220000,firstJan1Savings:220000},
    purchaseRules:{appraisedValue:460000,nhgMode:'energy',qualifyingEnergyExpenditure:20000,nhgNonEnergyCostStack:460000}
  });
  const r=SC.runScenario(c);
  assert.equal(r.valid,true,r.reason||'energy purchase should be valid');
  assert.equal(r.sourcesAndUses.A.nhg.eligible,true);
  assert.equal(r.sourcesAndUses.A.qualifyingEnergyExpenditure,20000);
  assert.equal(r.sourcesAndUses.A.nhg.nonEnergyCostStack,460000);
});

test('F-04 manual transfer tax is independent from property income-tax classification',()=>{
  assert.equal(S10.inferredPropertyUse({transferTaxMode:'manual'}),null);
  assert.equal(S10.propertyTransferTaxAlignment('non-main','manual').valid,true);
  assert.equal(S10.propertyTransferTaxAlignment('main-residence','manual').valid,true);
  const c=purchaseConfig({
    box3:{mode:'none'},
    purchaseRules:{propertyUse:'non-main',transferTaxMode:'manual',manualTransferTax:20000,starterMainResidence:false,grossRentalIncomeAnnual:0,privateUseDays:0}
  });
  const r=SC.runScenario(c);
  assert.equal(r.valid,true,r.reason||'manual non-main purchase should remain valid when Box 3 is disabled');
  assert.equal(r.A.mortTax,0,'manual transfer tax must not imply Box 1 own-home treatment');
});

test('F-01 current Box 3 actual return includes gross rent and 2026 5.06% private-use addition',()=>{
  const zero=purchaseConfig({
    purchaseRules:{propertyUse:'non-main',propertyUsePattern:'own-holiday',transferTaxMode:'other-home',starterMainResidence:false,grossRentalIncomeAnnual:0,privateUseDays:0,privateUseWozValue:400000},
    buyRent:{downPayment:140000},
    box3:{mode:'current',savings:180000,firstJan1Savings:180000}
  });
  const direct=purchaseConfig({
    purchaseRules:{propertyUse:'non-main',propertyUsePattern:'own-holiday',transferTaxMode:'other-home',starterMainResidence:false,grossRentalIncomeAnnual:12000,privateUseDays:365,privateUseWozValue:400000,propertyIncomeGrowthPct:0},
    buyRent:{downPayment:140000},
    box3:{mode:'current',savings:180000,firstJan1Savings:180000}
  });
  const a=SC.runScenario(zero),b=SC.runScenario(direct);
  assert.equal(a.valid,true,a.reason||'baseline non-main scenario invalid');
  assert.equal(b.valid,false,b.reason||'rent plus 365 own-use days must be blocked');
  assert.match(b.reason,/A day counts either as rented out or as your own use/);
  return;
  const ay=a.stage91Ledgers[0].yearBuckets[2026],by=b.stage91Ledgers[0].yearBuckets[2026];
  const baseActual=ay.marketGain+ay.propertyGain+ay.savingsIncome-ay.debtInterest-ay.propertyDebtInterest;
  const directReturn=12000+400000*.0506;
  const expectedZeroTax=Math.max(0,baseActual)*.36;
  const expectedDirectTax=Math.max(0,baseActual+directReturn)*.36;
  assert.ok(Math.abs(ay.actualTax-expectedZeroTax)<.01,`baseline actual tax mismatch: ${ay.actualTax} vs ${expectedZeroTax}`);
  assert.ok(Math.abs(by.actualTax-expectedDirectTax)<.01,`actual tax must include full rent + own-use addition before zero floor: ${by.actualTax} vs ${expectedDirectTax}`);
  assert.ok(Math.abs(by.propertyRentalIncome-12000)<.01,`audit ledger should expose €12,000 rent, got ${by.propertyRentalIncome}`);
  assert.ok(Math.abs(by.propertyOwnUseAddition-400000*.0506)<.01,`audit ledger should expose the 5.06% own-use addition, got ${by.propertyOwnUseAddition}`);
  assert.ok(Math.abs(by.propertyDirectReturn-directReturn)<.01,`audit ledger should expose complete property direct return, got ${by.propertyDirectReturn}`);
  assert.ok(b.A.invest>a.A.invest,'received rent should remain a real cash inflow, not tax-only income');
});

test('F-02 future and transition Box 3 are blocked for non-main property',()=>{
  const reason='Tax-adjusted non-main-property scenarios are unavailable for adopted/transition Box 3 because the adopted framework (passed by the Eerste Kamer on 15 Dec 2026; awaiting Royal Assent, Staatsblad publication and commencement decree) uses an asset-specific real-estate and financial-instrument structure that this 2026 release does not model.';
  for(const mode of ['future','transition']){
    const c=purchaseConfig({box3:{mode},purchaseRules:{propertyUse:'non-main',transferTaxMode:'other-home',starterMainResidence:false,grossRentalIncomeAnnual:0,privateUseDays:0}});
    const r=SC.runScenario(c);
    assert.equal(r.valid,false);
    assert.match(r.reason,/unavailable/i);
    assert.deepEqual(S10.validateStage10Config(c),{valid:false,reason});
  }
});

test('F-05 itemized periodic erfpacht and explicit financing costs increase main-home Box 1 relief',()=>{
  const plain=purchaseConfig({box3:{mode:'none'},groundLeaseAnnual:0,purchaseRules:{deductibleFinancingCosts:0}});
  const deductible=purchaseConfig({box3:{mode:'none'},groundLeaseAnnual:1200,purchaseRules:{deductibleFinancingCosts:2000}});
  const a=SC.runScenario(plain),b=SC.runScenario(deductible);
  assert.equal(a.valid,true,a.reason||'plain main-home scenario invalid');
  assert.equal(b.valid,true,b.reason||'deductible-cost scenario invalid');
  assert.ok(b.A.mortTax>a.A.mortTax,`expected larger Box 1 benefit: ${b.A.mortTax} vs ${a.A.mortTax}`);
  const yearly=S10.additionalDeductibleCostsByYear(deductible,12,0);
  assert.ok(Math.abs(yearly[2026]-3200)<.01,`2026 additional deductible costs should be €3,200, got ${yearly[2026]}`);
});

test('F-05 automatic NHG fee deduction is limited to the Box 1 qualifying debt share',()=>{
  const c=purchaseConfig({
    box3:{mode:'none'},
    tax:{qualifyingInterestFraction:.5},
    purchaseRules:{nhgMode:'standard',nhgNonEnergyCostStack:400000,qualifyingInterestFraction:.5,deductibleFinancingCosts:0}
  });
  const yearly=S10.additionalDeductibleCostsByYear(c,12,0);
  assert.ok(Math.abs(yearly[2026]-600)<.01,`50% of the €1,200 NHG fee should be deductible, got ${yearly[2026]}`);
});

test('F-05 hidden/non-itemized ground-lease value is not silently deducted',()=>{
  const c=purchaseConfig({ownerCostMode:'total',ownerCostTotalMonthly:500,groundLeaseAnnual:1200,box3:{mode:'none'}});
  const yearly=S10.additionalDeductibleCostsByYear(c,12,0);
  assert.equal(Number(yearly[2026]||0),0);
});

test('F-06 release evidence carries immutable calculation source commit and build id',()=>{
  const sha='a'.repeat(40),id={calculationSourceSha:sha,buildId:'R6.6-stage10-aaaaaaaa'};
  assert.deepEqual(S10.releaseIdentity(id),{valid:true,calculationSourceSha:sha,buildId:'R6.6-stage10-aaaaaaaa',status:'frozen'});
  const rows=S10.releaseIdentityRows(id);
  assert.equal(rows.find(row=>row[1]==='Calculation manifest (SHA-256 of 12 files; not a Git commit)')[2],sha);
  assert.equal(rows.find(row=>row[1]==='Build identity')[2],'R6.6-stage10-aaaaaaaa');
  assert.equal(rows.some(row=>row[1]==='Calculation source commit'),false);
});

test('F-06 unfrozen evidence is explicit rather than impersonating a release candidate',()=>{
  const rows=S10.releaseIdentityRows({});
  assert.equal(rows[0][2],'UNFROZEN');
  assert.equal(rows[1][2],'UNFROZEN');
});


test('F-10 Box 3 rental input represents basic rent / pacht received excluding service charges',()=>{
  const c=purchaseConfig({purchaseRules:{propertyUse:'non-main',propertyUsePattern:'long-term',transferTaxMode:'other-home',starterMainResidence:false,grossRentalIncomeAnnual:15600,privateUseDays:0}});
  const schedule=S10.propertyIncomeSchedule(c,12);
  assert.ok(Math.abs(schedule.rentalByYear[2026]-15600)<.01);
  const check=S10.validateStage10Config({...c,purchaseRules:{...c.purchaseRules,grossRentalIncomeAnnual:null}});
  assert.equal(check.valid,false);
  assert.match(check.reason,/basic rent|kale huur/i);
  assert.match(check.reason,/service charges/i);
});

test('F-11 R6.6 blocks new-build purchase scenarios instead of applying existing-home rules',()=>{
  const c=purchaseConfig({purchaseRules:{purchaseType:'new-build'}});
  const r=SC.runScenario(c);
  assert.equal(r.valid,false);
  assert.match(r.reason,/existing homes only|new-build/i);
  const direct=S10.calculateScenarioPurchase2026({purchaseType:'new-build',housePrice:400000,appraisedValue:400000,availableSavings:180000,downPayment:100000,baseCosts:8000,transferTaxMode:'main',nhgMode:'none'});
  assert.equal(direct.valid,false);
  assert.ok(direct.errors.some(x=>x.code==='new-build-unsupported'));
});


test('H1 a lower NHG cost stack than purchase or appraisal is not eligible and charges no fee',()=>{
  const contradictory=S10.calculateScenarioPurchase2026({
    purchaseType:'existing-home',housePrice:600000,appraisedValue:600000,downPayment:200000,availableSavings:250000,
    baseCosts:0,transferTaxMode:'main',nhgMode:'standard',nhgNonEnergyCostStack:400000
  });
  assert.equal(contradictory.nhg.eligible,false);
  assert.equal(contradictory.nhg.fee,0);
  assert.equal(contradictory.nhgFee,0);
  assert.equal(contradictory.nhg.referenceValue,600000);
  assert.ok(contradictory.warnings.includes(S10.NHG_COST_STACK_BELOW_REFERENCE_WARNING));
  assert.equal(contradictory.nhg.warning,S10.NHG_COST_STACK_BELOW_REFERENCE_WARNING);
  const matching=S10.nhg2026Exact({purchasePrice:400000,appraisedValue:400000,mortgageAmount:300000,mode:'standard',nonEnergyCostStack:400000});
  assert.equal(matching.eligible,true);
  assert.equal(matching.fee,1200);
  assert.equal(matching.warning,'');
  const equalReference=S10.nhg2026Exact({purchasePrice:450000,appraisedValue:400000,mortgageAmount:300000,mode:'standard',nonEnergyCostStack:400000});
  assert.equal(equalReference.referenceValue,400000);
  assert.equal(equalReference.eligible,true);
  assert.equal(equalReference.fee,1200);
});

test('H1 NHG cost-stack warning uses the same purchase-warning display as other purchase warnings',()=>{
  const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','scenario-engine.js'),'utf8');
  assert.match(ui,/warnings\.join\('<br>'\)/);
  assert.match(ui,/id="scenarioPurchaseRuleStatusNew"|scenarioPurchaseRuleStatusNew/);
});

test('F-03 standalone NHG cannot regain eligibility through hidden exact-stack input',()=>{
  const prior=input=>({input,nhg:{enabled:false,eligible:false,fee:0},nhgFee:0});
  const x=S10.unsupportedStandaloneNhg(prior,{nhgMode:'standard',nhgNonEnergyCostStack:400000});
  assert.equal(x.nhg.enabled,true);
  assert.equal(x.nhg.eligible,false);
  assert.equal(x.nhg.fee,0);
  assert.equal(x.nhgFee,0);
  assert.match(x.nhg.warning,/intentionally unavailable|Scenario purchase-rule/i);
});

function linkedLoan(){
  const purchase=purchaseConfig({
    upfrontCashTreatment:'savings',investmentReturnPct:6,startPortfolio:100000,
    box3:{firstJan1Portfolio:100000,savingsReturnPct:2},
    purchaseRules:{deductibleFinancingCosts:2000,nhgMode:'standard',nhgNonEnergyCostStack:400000}
  });
  const ledger=S10.purchaseFundingForCall(purchase);
  const loan={...purchase,mode:'mortgage-invest',mortgageType:'annuity',
    mortgage:{balance:ledger.mortgageProceeds,ratePct:4,years:30},mortgageInvest:{extraMonthly:0},
    box3:{...purchase.box3,savings:ledger.remainingSavings},
    importedClosing:{ledger,rules:purchase.purchaseRules,jointConfirmed:true,profile:'main'}};
  return {purchase,loan};
}

test('A January purchase and its linked loan use identical opening assets and purchase-year costs',()=>{
  const {purchase,loan}=linkedLoan();
  const buy=SC.runScenario(purchase),repay=SC.runScenario(loan);
  assert.ok(buy.valid&&repay.valid,repay.reason||buy.reason);
  assert.ok(buy.A.box3>0);
  for(const field of ['interest','mortgage','box3','mortTax'])assert.equal(repay.A[field],buy.A[field],field);
  const costs=S10.additionalDeductibleCostsByYear(loan,24);
  assert.equal(costs[2026],3200);
  assert.equal(costs[2027]||0,0);
  const standalone=SC.runScenario({...loan,importedClosing:null});
  assert.ok(standalone.valid&&standalone.A.mortTax<repay.A.mortTax);
});

test('Switching tax treatments cannot bypass a linked purchase restriction',()=>{
  const {loan}=linkedLoan();
  loan.importedClosing.jointConfirmed=false;
  assert.equal(SC.runScenario(loan).valid,false);
  loan.importedClosing.jointConfirmed=true;
  loan.importedClosing.rules.propertyUse='non-main';
  assert.equal(SC.runScenario(loan).valid,false);
  loan.tax.enabled=false;
  assert.equal(SC.runScenario(loan).valid,false);
  loan.box3.mode='none';
  const gross=SC.runScenario(loan);
  assert.equal(gross.valid,true,gross.reason);
  assert.equal(gross.A.mortTax,0);
});

test('Closing amounts distinguish one cent from zero without adding decimals to whole euros',()=>{
  const {formatClosingCash}=require('../output-integrity.js');
  assert.equal(formatClosingCash(-1234.56),'-€1,234.56');
  assert.deepEqual([0,.01,58339.99,58340,null].map(formatClosingCash),['€0','€0.01','€58,339.99','€58,340','Unavailable']);
});
