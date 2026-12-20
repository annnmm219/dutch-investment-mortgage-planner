'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const PR=require('../purchase-rules.js');

const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('a single starter with a blank age does not get the exemption',()=>{
  const blank=PR.calculatePurchase2026({
    housePrice:400000,appraisedValue:400000,ownSavings:0,baseCosts:0,transferTaxMode:'starter',buyerAge:''
  });
  assert.equal(blank.transferTax.withheld,true);
  assert.notEqual(blank.transferTax.amount,0);
  assert.match(blank.transferTax.starterLine||'',/Enter an age to check the starter exemption\./);
  assert.match(read('purchase-costs.js'),/id="purchaseStarterAge"/);
  assert.match(read('purchase-costs.js'),/How old will you be when you become the owner/);
  assert.match(read('purchase-costs.js'),/The starter exemption is for buyers aged 18 to 34 on the notary transfer date\./);
});

test('a single starter aged 35 pays 2% with the age sentence',()=>{
  const older=PR.calculatePurchase2026({
    housePrice:400000,appraisedValue:400000,ownSavings:0,baseCosts:0,transferTaxMode:'starter',buyerAge:35
  });
  assert.equal(Math.round(older.transferTax.amount),8000);
  assert.match(older.transferTax.starterLine||'',/The starter exemption is for buyers aged 18 to 34 on the notary transfer date, so 2% is used\./);
});

test('undetermined ground rent under the limit is not called a value-test failure',()=>{
  const under=PR.calculatePurchase2026({
    housePrice:500000,appraisedValue:500000,ownSavings:0,baseCosts:0,transferTaxMode:'starter',
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyerAge:30,acquisitionYear:2026
  });
  assert.equal(Math.round(under.transferTax.amount),10000);
  assert.match(under.transferTax.starterLine||'',/Starter exemption can't be checked without the ground rent \(erfpacht\) details, so 2% is used\. Your notary can confirm\./);
  assert.doesNotMatch(under.transferTax.starterLine||'',/value test fails/);
});

test('joint starter buyers use the same undetermined sentence, and €615,000 from 2027',()=>{
  const buyers=[{share:50,age:30,mainHome:true,usedBefore:false},{share:50,age:32,mainHome:true,usedBefore:false}];
  const under=PR.mortgageTabTransfer({
    housePrice:500000,appraisedValue:500000,transferTaxMode:'starter',buying:'one',acquisitionYear:2026,
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyers
  });
  assert.equal(Math.round(under.amount),10000);
  assert.match(under.starterLine||under.line,/Starter exemption can't be checked without the ground rent \(erfpacht\) details, so 2% is used\. Your notary can confirm\./);
  assert.doesNotMatch(`${under.starterLine||''} ${under.line}`,/value test fails|We can't tell whether the starter exemption applies/);
  const over=PR.mortgageTabTransfer({
    housePrice:620000,appraisedValue:620000,transferTaxMode:'starter',buying:'one',notaryTransferDate:'2027-03-01',
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyers
  });
  assert.match(over.starterLine||'',/Starter exemption value test fails: the home value is above €615,000, so 2% is used\./);
  assert.doesNotMatch(`${over.starterLine||''} ${over.line}`,/We can't tell whether the starter exemption applies/);
  const under2027=PR.mortgageTabTransfer({
    housePrice:600000,appraisedValue:600000,transferTaxMode:'starter',buying:'one',notaryTransferDate:'2027-03-01',
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyers
  });
  assert.match(under2027.starterLine||'',/Starter exemption can't be checked without the ground rent \(erfpacht\) details, so 2% is used\. Your notary can confirm\./);
  assert.doesNotMatch(under2027.starterLine||'',/value test fails/);
  const canonOver=PR.mortgageTabTransfer({
    housePrice:590000,appraisedValue:590000,transferTaxMode:'starter',buying:'one',notaryTransferDate:'2027-03-01',
    yearlyCanon:2000,groundRentPerpetual:'yes',buyers
  });
  assert.match(canonOver.starterLine||'',/Starter exemption value test fails: the home value is above €615,000, so 2% is used\./);
  const main=PR.mortgageTabTransfer({
    housePrice:500000,appraisedValue:500000,transferTaxMode:'main',buying:'one',acquisitionYear:2026,
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyers
  });
  assert.equal(Math.round(main.amount),10000);
  assert.doesNotMatch(main.line,/We can't tell whether the starter exemption applies/);
});

test('a 2027 value-test failure names the €615,000 limit',()=>{
  const over=PR.calculatePurchase2026({
    housePrice:620000,appraisedValue:620000,ownSavings:0,baseCosts:0,transferTaxMode:'starter',
    buyerAge:30,notaryTransferDate:'2027-03-01'
  });
  assert.match(over.transferTax.starterLine||'',/Starter exemption value test fails: the home value is above €615,000, so 2% is used\./);
});

test('a required notary amount opens the status with Femke\'s sentence',()=>{
  const src=read('purchase-costs.js');
  assert.match(src,/Transfer tax: enter the amount from your notary\./);
  assert.doesNotMatch(src,/PENDING FEMKE WORDING REVIEW/);
  assert.match(src,/NHG is not checked on this tab, so no NHG fee is included\. For the NHG check, use "Scenario purchase rules and tax assumptions" on the Scenarios tab\./);
  assert.match(src,/only one confirmed change is included on this tab/);
});

test('Scenario NHG help follows the binding-offer date',()=>{
  const src=read('stage10-remediation.js');
  assert.match(src,/For a binding offer in 2026, NHG requires costs a–g of at most €470,000\. Qualifying energy-saving measures \(item h\) can raise a–h to at most €498,200\./);
  assert.match(src,/For a binding offer from 1 Jan 2027, NHG requires costs a–g of at most €500,000\. Qualifying energy-saving measures \(item h\) can raise a–h to at most €530,000\./);
});

test('the stamp procedure is committed in RELEASING.md',()=>{
  const doc=read('RELEASING.md');
  assert.match(doc,/output-integrity\.js/);
  assert.match(doc,/index\.html/);
  assert.match(doc,/Europe\/Amsterdam/);
  assert.match(doc,/release-stamp-guard/);
  assert.match(doc,/last commit/);
});

test('starter history matters only when it can affect the buyer’s tax',()=>{
  const {needsStarterHistory}=require('../purchase-rules.js');
  const purchase={transferTaxMode:'starter',housePrice:500000,acquisitionYear:2026};
  assert.equal(needsStarterHistory(purchase,34,true),true);
  assert.equal(needsStarterHistory(purchase,35,true),false);
  assert.equal(needsStarterHistory(purchase,32,false),false);
  assert.equal(needsStarterHistory({...purchase,transferTaxMode:'main'},32,true),false);
  assert.equal(needsStarterHistory({...purchase,yearlyCanon:4000,groundRentPerpetual:'yes'},32,true),false);
  assert.equal(needsStarterHistory({...purchase,yearlyCanon:4000,groundRentBoughtOff:true},32,true),true);
});
