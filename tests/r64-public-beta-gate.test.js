'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const Gate=require('../logic-integrity-ui.js');

function fresh(decorated=true){
  delete require.cache[require.resolve('../finance-core.js')];
  delete require.cache[require.resolve('../scenario-engine.js')];
  const FC=require('../finance-core.js');
  if(decorated)Gate.decorateFinanceCore(FC);
  const SC=require('../scenario-engine.js');
  if(decorated)Gate.decorateScenarioCore(SC);
  return{FC,SC};
}

function approx(actual,expected,tolerance=.02,message=''){
  assert.ok(Number.isFinite(actual),`${message} actual is not finite: ${actual}`);
  assert.ok(Math.abs(actual-expected)<=tolerance,`${message} expected ${expected}, got ${actual}`);
}

function currentBox3(overrides={}){
  return{
    mode:'current',taxPartners:1,paySource:'external',currentTaxRate:.36,currentAllowance:59357,currentNotional:.06,
    currentSavingsNotional:.0128,currentDebtNotional:.027,currentDebtThreshold:3800,savings:0,debt:0,
    savingsReturnPct:0,debtInterestPct:0,futureStart:2028,futureTaxRate:.36,futureExempt:1800,futureLossThreshold:500,
    ...overrides
  };
}

function baseScenario(overrides={}){
  return{
    mode:'mortgage-invest',months:6,horizonYears:.5,investmentReturnPct:0,startYear:2026,startMonth:7,startPortfolio:0,
    purchaseCosts:0,mortgageType:'annuity',mortgage:{balance:100000,ratePct:0,years:30},
    tax:{enabled:false,deductionRate:0,wozValue:0},
    box3:currentBox3({firstJan1Portfolio:0,firstJan1Savings:0,firstJan1Debt:0}),
    homeGrowthPct:0,rentGrowthPct:0,sellingCostPct:0,vveMonthly:0,maintenanceAnnual:0,ownerTaxesAnnual:0,
    insuranceAnnual:0,groundLeaseAnnual:0,mortgageInvest:{extraMonthly:0},...overrides
  };
}

test('R6.6 uses one public model identity and state schema',()=>{
  assert.equal(Gate.MODEL_META.version,'R6.6');
  assert.equal(Gate.MODEL_META.ruleYear,2026);
  assert.equal(Gate.MODEL_META.updated,'2026-11-04');
  assert.equal(Gate.MODEL_META.stateSchema,4);
});

test('mid-year Box 3 distinguishes missing values from explicit zero',()=>{
  const missing=Gate.resolveJan1Snapshot({startYear:2026,startMonth:7,box3Mode:'current',firstJan1Portfolio:null,firstJan1Savings:null,firstJan1Debt:null});
  assert.equal(missing.required,true);
  assert.equal(missing.valid,false);
  assert.deepEqual(missing.missing,['portfolio','savings','debt']);
  const zero=Gate.resolveJan1Snapshot({startYear:2026,startMonth:7,box3Mode:'current',firstJan1Portfolio:0,firstJan1Savings:0,firstJan1Debt:0});
  assert.equal(zero.valid,true);
  assert.deepEqual(zero.snapshot,{portfolio:0,savings:0,debt:0});
});

test('plan-start balances are used only after explicit confirmation',()=>{
  const resolution=Gate.resolveJan1Snapshot({startYear:2026,startMonth:7,box3Mode:'current',assumePlanStartAsJan1:true,startPortfolio:120000,box3Savings:30000,box3Debt:10000});
  assert.equal(resolution.valid,true);
  assert.equal(resolution.source,'plan-start-assumption');
  assert.deepEqual(resolution.snapshot,{portfolio:120000,savings:30000,debt:10000});
});

test('missing mid-year Jan 1 snapshot blocks a tax-adjusted FinanceCore result',()=>{
  const {FC}=fresh();
  const result=FC.simulateInvestmentFlows({initialPortfolio:120000,flows:Array(6).fill(0),annualReturnPct:0,startYear:2026,startMonth:7,
    box3Mode:'current',paySource:'external',currentTaxRate:.36,currentAllowance:59357,currentNotional:.06,
    firstJan1Portfolio:null,firstJan1Savings:null,firstJan1Debt:null});
  assert.equal(result.taxStatus,'missing-jan1-snapshot');
  assert.equal(result.totalTax,null);
  assert.equal(result.householdComparableWealth,null);
  assert.equal(result.taxAdjustedComparableAvailable,false);
});

test('explicit mid-year Jan 1 portfolio produces the deemed 2026 estimate',()=>{
  const {FC}=fresh();
  const result=FC.simulateInvestmentFlows({initialPortfolio:120000,flows:Array(6).fill(0),annualReturnPct:0,startYear:2026,startMonth:7,
    box3Mode:'current',paySource:'external',currentTaxRate:.36,currentAllowance:59357,currentNotional:.06,
    currentSavingsNotional:.0128,currentDebtNotional:.027,currentDebtThreshold:3800,
    firstJan1Portfolio:120000,firstJan1Savings:0,firstJan1Debt:0});
  approx(result.totalTax,1309.8888,.02,'Box 3 deemed tax');
  assert.equal(result.taxAdjustedComparableAvailable,true);
});

test('a mid-year purchase uses one common historical Jan 1 snapshot for buyer and renter',()=>{
  const {SC}=fresh();
  const scenario=SC.runScenario(baseScenario({mode:'buy-rent',startPortfolio:0,mortgage:{balance:0,ratePct:0,years:30},
    box3:currentBox3({savings:150000,firstJan1Portfolio:0,firstJan1Savings:150000,firstJan1Debt:0}),
    buyRent:{purchaseCosts:0,mortgageType:'annuity',price:100000,downPayment:100000,monthlyRent:0,mortgageRatePct:0,mortgageYears:30,wozValue:100000}}));
  assert.equal(scenario.valid,true);
  approx(scenario.A.box3,417.68,.02,'buyer first-year Box 3');
  approx(scenario.B.box3,417.68,.02,'renter first-year Box 3');
});

test('direct and decorated entry points gate legacy Box 3 modes before computing tax',()=>{
  for(const decorated of [false,true]){
    const {FC,SC}=fresh(decorated);
    for(const mode of ['future','transition']){
      for(const [startYear,startMonth,months] of [[2026,1,12],[2026,7,18],[2027,1,12],[2029,1,12]]){
        const period={startYear,startMonth};
        const config={...period,box3Mode:mode,annualReturnPct:5};
        const flow=FC.simulateInvestmentFlows({...config,initialPortfolio:120000,flows:Array(months).fill(0)});
        const plan=FC.simulatePlan({...config,startPortfolio:120000,phases:[{years:months/12}]});
        for(const result of [flow,plan]){
          assert.equal(result.taxAdjustedComparableAvailable,false);
          assert.equal(result.taxStatus,'not-estimable');
          assert.equal(result.totalTax,null);
          assert.equal(result.unsettledTaxEstimate,null);
          assert.equal(result.householdComparableWealth,null);
          assert.match(result.taxBlockReason,/unavailable.*classified asset ledger/i);
        }
        const comparison=SC.runScenario(baseScenario({...period,months,horizonYears:months/12,box3:currentBox3({mode})}));
        assert.equal(comparison.valid,false);
        assert.match(comparison.reason,/unavailable.*classified asset ledger/i);
      }
    }
  }
});

test('none and the held-flat 2026 rule sensitivity continue through later plan years',()=>{
  const {FC,SC}=fresh();
  const config={initialPortfolio:120000,flows:Array(24).fill(0),annualReturnPct:5,startYear:2026,startMonth:1};
  const noTax=FC.simulateInvestmentFlows({...config,box3Mode:'none'});
  const current=FC.simulateInvestmentFlows({...config,box3Mode:'current'});
  assert.equal(noTax.totalTax,0);
  assert.ok(current.totalTax>0);
  assert.equal(current.yearBuckets[2026].regime,'current');
  assert.equal(current.yearBuckets[2027].regime,'current');
  for(const mode of ['none','current']){
    const comparison=SC.runScenario(baseScenario({startMonth:1,months:24,horizonYears:2,box3:currentBox3({mode})}));
    assert.equal(comparison.valid,true,comparison.reason);
  }
});

test('new purchase mortgage over 30 years cannot receive default HRA',()=>{
  const {SC}=fresh();
  const blocked=SC.runScenario(baseScenario({mode:'buy-rent',startMonth:1,months:12,horizonYears:1,box3:{...currentBox3(),mode:'none'},
    tax:{enabled:true,deductionRate:.3756,wozValue:350000},
    buyRent:{purchaseCosts:0,mortgageType:'annuity',price:350000,downPayment:350000,monthlyRent:0,mortgageRatePct:4,mortgageYears:40,wozValue:350000}}));
  assert.equal(blocked.valid,false);
  assert.equal(blocked.status,'purchase-hra-term-blocked');
  const grossOnly=SC.runScenario(baseScenario({mode:'buy-rent',startMonth:1,months:12,horizonYears:1,
    box3:{...currentBox3({savings:350000}),mode:'none'},tax:{enabled:false,deductionRate:0,wozValue:350000},
    buyRent:{purchaseCosts:0,mortgageType:'annuity',price:350000,downPayment:350000,monthlyRent:0,mortgageRatePct:4,mortgageYears:40,wozValue:350000}}));
  assert.equal(grossOnly.valid,true);
});

test('existing mortgages over 30 years require a gross comparison even with remaining HRA years',()=>{
  const {SC}=fresh();
  const config=baseScenario({mode:'mortgage-invest',startMonth:1,months:12,horizonYears:1,
    box3:{...currentBox3(),mode:'none'},mortgage:{balance:200000,ratePct:4,years:40},
    tax:{enabled:true,deductionRate:.3756,wozValue:250000,hraRemainingMonths:120,qualifyingInterestFraction:1},mortgageInvest:{extraMonthly:100}});
  const blocked=SC.runScenario(config);
  assert.equal(blocked.valid,false);
  assert.match(blocked.reason,/30-year Box 1/);
  const gross=SC.runScenario({...config,tax:{...config.tax,enabled:false}});
  assert.equal(gross.valid,true);
  assert.equal(gross.A.mortTax,0);
  assert.equal(gross.B.mortTax,0);
  const supported=SC.runScenario({...config,mortgage:{...config.mortgage,years:30}});
  assert.equal(supported.valid,true);
  assert.ok(supported.A.mortTax>0);
  assert.ok(supported.B.mortTax>0);
});
