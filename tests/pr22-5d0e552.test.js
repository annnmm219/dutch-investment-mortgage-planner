'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const PR=require('../purchase-rules.js');

const buyers=[{share:50,age:30,mainHome:true,usedBefore:false},{share:50,age:32,mainHome:true,usedBefore:false}];
const OLD_SENTENCE='We can\'t tell whether the starter exemption applies, because it depends on the ground rent (erfpacht) details. This estimate uses the standard 2% transfer tax. Your notary can confirm.';
const CAVEAT='This estimate uses 2%. Your notary can confirm.';

test('main-residence joint buyers pay 2% of the capitalised canon, not the starter exemption',()=>{
  const shared={housePrice:500000,appraisedValue:500000,transferTaxMode:'main',yearlyCanon:2000,groundRentPerpetual:'yes',acquisitionYear:2026};
  const single=PR.calculatePurchase2026({...shared,ownSavings:0,baseCosts:0,nhgMode:'none'});
  const joint=PR.mortgageTabTransfer({...shared,buying:'one',buyers});
  assert.equal(Math.round(single.transferTax.amount),10680);
  assert.equal(Math.round(joint.amount),10680);
  assert.equal(joint.amount,single.transferTax.amount);
});

test('main-residence joint undetermined ground rent drops the starter sentence',()=>{
  const tab=PR.mortgageTabTransfer({
    housePrice:500000,appraisedValue:500000,transferTaxMode:'main',buying:'one',acquisitionYear:2026,
    yearlyCanon:2000,groundRentPerpetual:'dont-know',buyers
  });
  const spoken=`${tab.line||''} ${tab.note||''}`;
  assert.equal(Math.round(tab.amount),10000);
  assert.doesNotMatch(spoken,/We can't tell whether the starter exemption applies/);
  assert.equal(spoken.includes(OLD_SENTENCE),false);
  if(spoken.includes('Your notary can confirm'))assert.equal(spoken.includes(CAVEAT),true);
  assert.match(fs.readFileSync(path.join(__dirname,'..','purchase-costs.js'),'utf8'),/Main-residence transfer tax: 2%\./);
});
