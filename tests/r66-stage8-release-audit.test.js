'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Policy=require('../policy-2026.js');
const FC=require('../finance-core.js');
const Box1=require('../box1-2026.js');
const OI=require('../output-integrity.js');
const Gate=require('../logic-integrity-ui.js');

const ROOT=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const close=(actual,expected,tolerance=.005)=>assert.ok(Math.abs(actual-expected)<=tolerance,`expected ${expected}, got ${actual}`);

test('Stage 8 publishes one synchronized R6.6 release identity',()=>{
  assert.equal(OI.RELEASE_META.version,'R6.6');
  assert.equal(Gate.MODEL_META.version,'R6.6');
  assert.equal(OI.RELEASE_META.releaseName,'Decision Integrity');
  assert.equal(Gate.MODEL_META.releaseName,'Decision Integrity');
  assert.equal(OI.RELEASE_META.updated,'2026-11-04');
  assert.equal(Gate.MODEL_META.updated,'2026-11-04');
  assert.equal(Policy.LAST_VERIFIED_AT,'2026-11-14');
  assert.notEqual(OI.RELEASE_META.updated,Policy.LAST_VERIFIED_AT);
  const derived=OI.releaseLabel(OI.RELEASE_META);
  assert.equal(OI.releaseLabel(),derived);
  assert.equal(derived.includes('not yet deployed'),OI.RELEASE_META.patched==null);
  assert.ok(read('index.html').includes(derived));
  const csvPatch=OI.RELEASE_META.patched||'not yet deployed';
  assert.equal(csvPatch,OI.RELEASE_META.patched==null?'not yet deployed':String(OI.RELEASE_META.patched));
  assert.match(read('stage10-remediation.js'),/Patch date',root\?\.OutputIntegrity\?\.RELEASE_META\?\.patched\|\|'not yet deployed'/);
  assert.match(read('release-identity.js'),/calculationSourceSha/);
  assert.match(read('stage10-remediation.js'),/Calculation manifest \(SHA-256 of 12 files; not a Git commit\)/);
});

test('Stage 8 retains the verified final and provisional 2026 policy classifications',()=>{
  assert.deepEqual(Policy.VALUES.box1.preAowBrackets,[
    {lower:0,upper:38883,rate:.3575},
    {lower:38883,upper:78426,rate:.3756},
    {lower:78426,upper:null,rate:.495}
  ]);
  assert.equal(Policy.VALUES.box1.ownHomeHighIncomeAdjustmentRate,.1194);
  assert.equal(Policy.VALUES.box3.taxRate,.36);
  assert.equal(Policy.VALUES.box3.allowancePerPerson,59357);
  assert.equal(Policy.VALUES.box3.investmentDeemedRate,.06);
  assert.equal(Policy.getItem('box3.savingsDeemedRate').status,'provisional');
  assert.equal(Policy.getItem('box3.debtDeemedRate').status,'provisional');
  assert.equal(Policy.getItem('box3.investmentDeemedRate').status,'final');
});

test('Stage 8 current-law Box 3 probe reproduces the official savings example before display rounding',()=>{
  const result=FC.box3TaxForYear({
    regime:'current',jan1Savings:150000,jan1Portfolio:0,jan1Debt:0,
    savingsIncome:0,marketGain:10000,debtInterest:0,allowActualRebuttal:false,
    currentTaxRate:.36,currentAllowance:59357,currentSavingsNotional:.0128,
    currentNotional:.06,currentDebtNotional:.027,currentDebtThreshold:3800,taxPartners:1
  });
  close(result.deemedReturn,1920);
  close(result.taxableBase,90643);
  close(result.notionalTax,1920*(90643/150000)*.36);
  assert.equal(result.method,'deemed return · incomplete actual-return year');
});

test('Stage 8 keeps the corrected high-income Box 1 sign',()=>{
  const result=Box1.ownHomeBox1Tax2026({
    box1IncomeBeforeOwnHome:80000,
    ewfIncome:1750,
    deductibleOwnHomeCosts:2000
  });
  close(result.tableTaxAfterOwnHome-result.taxBeforeOwnHome,-123.75);
  close(result.highIncomeAdjustment,238.80);
  close(result.taxEffect,115.05);
  close(result.taxBenefit,-115.05);
});

test('Stage 8 adjudicates the Hillen example using the statutory qualifying-cost ceiling',()=>{
  const result=Box1.ownHomeBox1Tax2026({
    box1IncomeBeforeOwnHome:80000,
    ewfIncome:4000,
    deductibleOwnHomeCosts:3500
  });
  close(result.highIncomeAdjustmentBase,3500);
  close(result.highIncomeAdjustment,417.90);
  assert.ok(result.highIncomeAdjustmentBase<=result.deductibleOwnHomeCosts);
  assert.match(Policy.SOURCES.ownHomeAdjustmentLegislation.sourceUrl,/officielebekendmakingen\.nl/);
  assert.match(read('audits/r6.6/stage8-final-audit.md'),/Belastingdienst example remains inconsistent/i);
});

test('future Box 3 is registered as adopted and awaiting commencement',()=>{
  const policy=Policy.VALUES.futureBox3Proposal;
  assert.equal(policy.status,'adopted-uncommenced');
  assert.equal(policy.lastVerifiedAt,'2026-12-17');
  assert.match(policy.notes,/Eerste Kamer adopted.*36\.748.*37\.053.*37\.022.*15 Dec 2026/);
  assert.match(policy.notes,/17 Dec 2026 all three await Royal Assent and Staatsblad publication/);
  assert.match(policy.notes,/36\.748 and article I of 37\.053.*commencement decree.*1 Jan 2029/);
  assert.match(policy.notes,/classified asset ledger/);
  assert.match(policy.notes,/article II\(C\) of 37\.053 requires a separate commencement decree and remains disabled/);
  assert.match(Policy.SOURCES[policy.sourceKey].sourceUrl,/eerstekamer\.nl\/wetsvoorstel\/36748/);
  const sources=policy.additionalSourceKeys.map(key=>Policy.SOURCES[key].sourceUrl);
  assert.ok(sources.some(url=>/eerstekamer\.nl\/wetsvoorstel\/37053/.test(url)));
  assert.ok(sources.some(url=>/eerstekamer\.nl\/wetsvoorstel\/37022/.test(url)));
  assert.ok(sources.some(url=>/eerstekamer\.nl\/behandeling\/20261112\/gewijzigd_voorstel_van_wet/.test(url)));
});

test('Stage 8 release evidence retains all five deterministic comparison modes',()=>{
  const source=read('scripts/verify-50-scenarios.js');
  for(const mode of ['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'])assert.match(source,new RegExp(`['"]${mode}['"]`));
  assert.match(source,/release:'R6\.6'/);
  assert.doesNotMatch(source,/R6\.6 Stage 6: 50\/50/);
});

test('Stage 8 release documentation preserves decision-grade boundaries',()=>{
  const readme=read('README.md');
  assert.match(readme,/not mortgage underwriting, a tax return, or personal financial advice/i);
  assert.match(readme,/does not calculate official Nibud\/LTI borrowing capacity/i);
  assert.match(readme,/Box 3 calculations for 2029 and later are unavailable until a classified asset ledger is built/i);
});
