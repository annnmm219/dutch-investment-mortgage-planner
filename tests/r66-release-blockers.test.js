'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Policy=require('../policy-2026.js');
const FC=require('../finance-core.js');
const PR=require('../purchase-rules.js');
const State=require('../app-state.js');
const UI=require('../view-density.js');
const OI=require('../output-integrity.js');

const ROOT=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');

const LICENSE_TEXT=`Copyright © 2026 An Tu. All rights reserved.

This software and its source code, documentation and content are proprietary. You may not copy, modify, distribute, sublicense, sell or use any part of it, except as needed to view or run the published web app or as allowed by mandatory law, without the copyright holder's prior written permission. A public repository does not grant an open-source licence.

NO WARRANTY. The software is provided "as is" and "as available", without warranty of any kind, express or implied, including accuracy, fitness for a particular purpose and non-infringement. To the fullest extent permitted by law, the copyright holder is not liable for any loss or damage arising from its use.

NOT FINANCIAL ADVICE. The software produces simplified planning estimates. It is not financial, tax, investment or mortgage advice within the meaning of the Dutch Financial Supervision Act (Wft), and it does not assess what a lender would let you borrow. Tax rules are simplified and dated. Consult an AFM-licensed adviser or the Belastingdienst before making decisions.
`;

const FOOTER_LINE='© 2026 An Tu. All rights reserved. Provided as is, without warranty. Planning estimates only, not financial, tax or mortgage advice.';
const BORROWING_NOTICE='This planner does not check how much a lender would let you borrow. It does not apply Nibud income limits (LTI) or a lender\'s own assessment. For your maximum mortgage, ask a lender or an AFM-licensed mortgage adviser.';
const HEADER_NOTICE='Planning estimates only, not financial, tax or mortgage advice. Your financial inputs are calculated and saved locally in your browser.';
const HEADER_DETAILS='Rules simplified, as of 14 Nov 2026. Your inputs are stored only in this browser (localStorage). They are not sent to us or to anyone else. The downloaded file can run offline. On GitHub Pages, GitHub records the IP address of every visitor for security. See the GitHub Privacy Statement. Other hosts and preview services may log your IP address and page requests under their own privacy policies. "Clear saved plan" deletes everything this planner saved in this browser.';
const RESULT_NOTICE='Estimate based on your assumptions and simplified 2026 rules. Not a recommendation or a tax calculation.';

function withoutDetails(html){
  let out='',i=0,depth=0;
  const lower=html.toLowerCase();
  while(i<html.length){
    if(lower.startsWith('<details',i)&&/[\s>/]/.test(html[i+8]||'>')){depth++;i+=8;continue;}
    if(depth&&lower.startsWith('</details>',i)){depth--;i+=10;continue;}
    if(!depth)out+=html[i];
    i++;
  }
  return out;
}

function walk(dir,acc=[]){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(entry.name==='node_modules'||entry.name==='.git')continue;
    const full=path.join(dir,entry.name);
    if(entry.isDirectory())walk(full,acc);
    else if(/\.(html|css|js|mjs)$/.test(entry.name))acc.push(full);
  }
  return acc;
}

function externalAssetRefs(file,source){
  const refs=[];
  const consider=url=>{
    if(!/^https?:\/\//i.test(url))return;
    if(/localhost|127\.0\.0\.1|w3\.org/i.test(url))return;
    refs.push(`${path.relative(ROOT,file)} -> ${url}`);
  };
  if(file.endsWith('.html')){
    for(const match of source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi))consider(match[1]);
    for(const match of source.matchAll(/<link\b[^>]*>/gi)){
      const href=/href\s*=\s*["']([^"']+)["']/i.exec(match[0]);
      const rel=/rel\s*=\s*["']([^"']+)["']/i.exec(match[0]);
      if(href&&/stylesheet|preload|icon|font|manifest/i.test(rel?.[1]||''))consider(href[1]);
    }
    for(const match of source.matchAll(/<(?:img|video|audio|source|iframe)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi))consider(match[1]);
  }
  if(file.endsWith('.css')||file.endsWith('.html')){
    for(const match of source.matchAll(/url\(\s*["']?(https?:\/\/[^"')\s]+)/gi))consider(match[1]);
    for(const match of source.matchAll(/@import\s+["'](https?:\/\/[^"']+)/gi))consider(match[1]);
  }
  if(/\.(js|mjs)$/.test(file)){
    for(const match of source.matchAll(/(?:import\s*\(\s*|new\s+(?:Shared)?Worker\s*\(\s*)["'](https?:\/\/[^"']+)/g))consider(match[1]);
    for(const match of source.matchAll(/\.src\s*=\s*["'](https?:\/\/[^"']+)/g))consider(match[1]);
    for(const match of source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["'](https?:\/\/[^"']+)/gi))consider(match[1]);
    for(const match of source.matchAll(/<link\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*rel\s*=\s*["'](?:stylesheet|preload|font)/gi))consider(match[1]);
  }
  return refs;
}

function writtenStorageKeys(){
  const keys=new Set();
  for(const file of walk(ROOT)){
    const source=fs.readFileSync(file,'utf8');
    const constants=new Map();
    for(const match of source.matchAll(/const\s+([A-Z0-9_]+)\s*=\s*(['"])([^'"]+)\2/g))constants.set(match[1],match[3]);
    for(const match of source.matchAll(/(?:localStorage|\bstorage)\.setItem\(\s*(['"])([^'"]+)\1/g))keys.add(match[2]);
    for(const match of source.matchAll(/(?:localStorage|\bstorage)\.setItem\(\s*([A-Z0-9_]+)/g)){
      if(constants.has(match[1]))keys.add(constants.get(match[1]));
    }
  }
  return [...keys];
}

function memoryStorage(keys){
  const data=new Map(keys.map(key=>[key,'saved']));
  return {
    get length(){return data.size;},
    key(index){return [...data.keys()][index]??null;},
    getItem(key){return data.has(key)?data.get(key):null;},
    setItem(key,value){data.set(key,String(value));},
    removeItem(key){data.delete(key);}
  };
}

function ageInDays(iso,now=new Date()){
  const verified=Date.parse(`${iso}T00:00:00Z`);
  const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  return (today-verified)/86400000;
}

test('published page makes no external asset request',()=>{
  const refs=walk(ROOT).flatMap(file=>externalAssetRefs(file,fs.readFileSync(file,'utf8')));
  assert.deepEqual(refs,[]);
});

test('policy verification age stays inside the single 365-day constant',()=>{
  assert.equal(Policy.MAX_POLICY_VERIFIED_AGE_DAYS,365);
  assert.ok(ageInDays(Policy.LAST_VERIFIED_AT)<=Policy.MAX_POLICY_VERIFIED_AGE_DAYS);
  Policy.ITEMS.forEach(item=>{
    assert.equal(item.lastVerifiedAt,item.key==='box1.generalCreditPreAow'?'2026-12-18':Policy.LAST_VERIFIED_AT);
    assert.ok(ageInDays(item.lastVerifiedAt)<=Policy.MAX_POLICY_VERIFIED_AGE_DAYS,item.key);
  });
  Object.values(Policy.SOURCES).forEach(source=>{
    assert.ok(ageInDays(source.lastVerifiedAt)<=Policy.MAX_POLICY_VERIFIED_AGE_DAYS,source.sourceTitle);
  });
});

test('LICENSE, copyright footer and borrowing notice are present and outside any fold',()=>{
  assert.equal(read('LICENSE'),LICENSE_TEXT);
  assert.equal(require('../package.json').license,'UNLICENSED');
  const html=read('index.html');
  const visible=withoutDetails(html);
  assert.match(visible,new RegExp(FOOTER_LINE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.match(visible,new RegExp(OI.releaseLabel().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.equal(OI.releaseLabel().includes('not yet deployed'),OI.RELEASE_META.patched==null);
  assert.doesNotMatch(html,/3 Sep 2026|2026-09-03/);
  assert.equal([...visible.matchAll(new RegExp(BORROWING_NOTICE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))].length,2);
  assert.match(visible,new RegExp(HEADER_NOTICE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.equal([...visible.matchAll(new RegExp(RESULT_NOTICE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))].length,2);
  assert.doesNotMatch(html,/ANTU Group/);
  assert.doesNotMatch(read('LICENSE'),/ANTU Group/);
  const borrowingAt=html.indexOf('id="borrowingCapacityNotice"');
  const purchaseAt=html.indexOf('id="purchaseBorrowingNotice"');
  const loanAt=html.indexOf('id="purchaseLtv"');
  const purchaseEnd=html.indexOf('id="purchaseMortgageFields"');
  const scheduleAt=html.indexOf('<summary>Mortgage payment schedule</summary>');
  assert.ok(borrowingAt>0&&borrowingAt<scheduleAt);
  assert.ok(loanAt>0&&loanAt<purchaseAt&&purchaseAt<scheduleAt);
  assert.ok(purchaseEnd>0&&purchaseEnd<purchaseAt);
  assert.doesNotMatch(withoutDetails(html.slice(purchaseEnd,purchaseAt+1)),/<details/);
  const scenario=read('scenario-engine.js');
  const scenarioVisible=withoutDetails(scenario);
  const notice=BORROWING_NOTICE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  assert.equal([...scenarioVisible.matchAll(new RegExp(notice,'g'))].length,1);
  const scenarioNoticeAt=scenario.indexOf('id="scenarioPurchaseBorrowingNotice"');
  const fundingAt=scenario.indexOf('id="scenarioFundingDetailsNew"');
  assert.ok(scenarioNoticeAt>0&&scenarioNoticeAt<fundingAt);
  assert.match(scenarioVisible,/id="scenarioPurchaseBorrowingNotice"/);
  assert.match(scenario,/\$\('scenarioPurchaseBorrowingNotice'\)\?\.classList\.toggle\('hidden',!purchaseMode\)/);
  const openAt=scenario.lastIndexOf('<p',scenarioNoticeAt);
  assert.match(scenario.slice(openAt,scenarioNoticeAt),/class="borrowing-notice"/);
  assert.doesNotMatch(scenario.slice(openAt,scenarioNoticeAt),/\bhidden\b/);
});

test('approved not-advice and source label copy is exact',()=>{
  const html=read('index.html');
  assert.equal(UI.HEADER_TRUST_LINE,HEADER_NOTICE);
  assert.equal(UI.HEADER_TRUST_DETAILS,HEADER_DETAILS);
  assert.match(html,/id="headerTrustLine"/);
  assert.match(html,/id="headerNotAdvice"/);
  assert.match(html,/<button type="button" class="info-button" id="headerTrustInfo" aria-expanded="false" aria-controls="headerTrustPanel" aria-label="About these estimates and your data">ⓘ<\/button>/);
  assert.match(html,/id="headerTrustPanel" class="info-panel"/);
  assert.ok(html.includes(HEADER_DETAILS));
  assert.doesNotMatch(html,/title="[^"]*Rules simplified/);
  assert.doesNotMatch(html,/Multi-stage investing|Plan investments, mortgage choices/);
  assert.match(read('styles.css'),/\.info-button\{[^}]*min-width:24px;min-height:24px/);
  assert.match(read('view-density.js'),/event\.key!=='Escape'/);
  assert.match(read('view-density.js'),/button\.focus\(\)/);
  assert.doesNotMatch(read('view-density.js'),/mouseenter|mouseover/);
  assert.match(html,/<strong>What this tool is\.<\/strong> This planner is a general calculation model\./);
  assert.match(html,/<a href="https:\/\/www\.afm\.nl\/nl-nl\/sector\/registers">https:\/\/www\.afm\.nl\/nl-nl\/sector\/registers<\/a>/);
  assert.match(html,/<a href="https:\/\/whathemortgage\.com\/"[^>]*>whathemortgage\.com<\/a>/);
  assert.doesNotMatch(html,/WhatTheMortgage/);
  assert.match(read('scenario-engine.js'),/id="scenarioResultDisclaimer">Estimate based on your assumptions and simplified 2026 rules\. Not a recommendation or a tax calculation\./);
  assert.match(read('next-euro.js'),/id="nextEuroResultDisclaimer">Estimate based on your assumptions and simplified 2026 rules\. Not a recommendation or a tax calculation\./);
  const state=read('app-state.js');
  assert.doesNotMatch(state,/<strong>Saved in this browser only:<\/strong>/);
  assert.match(read('view-density.js'),/showSavedStatus/);
  assert.match(read('view-density.js'),/aria-hidden','true'/);
  assert.match(read('view-density.js'),/Saved in this browser/);
  assert.match(read('view-density.js'),/New plan/);
  assert.match(read('view-density.js'),/Previous plan restored/);
  assert.doesNotMatch(read('view-density.js'),/aria-label','Saved'/);
  assert.match(state,/Opening the downloaded file locally needs no web host\. If you open a preview link, the preview service may log your IP address and page requests\. On GitHub Pages, GitHub records your IP address for security\./);
  assert.match(read('view-density.js'),/reset\.textContent='Clear saved plan'/);
  assert.match(state,/Clear saved plan\? This deletes everything this planner saved in this browser and starts a plan with zero balances\./);
});

test('the investment UI disables legacy Box 3 modes and shows the adopted bills status',()=>{
  const html=read('index.html');
  const options=html.match(/<select id="box3Mode">([\s\S]+?)<\/select>/)[1];
  assert.match(options,/<option value="none">Ignore Box 3 tax<\/option>/);
  assert.match(options,/<option value="current" selected>2026 rules for the whole plan<\/option>/);
  for(const mode of ['future','transition'])assert.match(options,new RegExp(`<option value="${mode}" disabled[^>]*>`));
  const notice=html.match(/id="futureLawWarning"[^>]*>([^]*?)<\/div>/)[1];
  assert.match(notice,/separate 2029 tax model is unavailable until a classified asset ledger is built.*2026 assumptions beyond 2028/i);
  const status=notice.match(/id="futureLawPanel"[^>]*>([^<]+)<\/span>/)[1];
  assert.match(status,/15 Dec 2026,? the Eerste Kamer adopted/);
  assert.match(status,/36\.748.*37\.053.*37\.022/);
  assert.match(status,/17 Dec 2026,? all three await Royal Assent and Staatsblad publication/);
  assert.match(status,/36\.748 and article I of 37\.053.*commencement decree.*1 Jan 2029/);
  assert.doesNotMatch(html,/id="(?:futureStart|futureTaxRate|futureExempt|futureLossThreshold|bLoss)"/);
});

test('Reset examples clears every planner storage key the source writes',()=>{
  const keys=writtenStorageKeys();
  assert.ok(keys.includes('dutch-investment-mortgage-planner:r6'));
  assert.ok(keys.includes('dimp.stage91.scenario-state.v1'));
  assert.ok(keys.includes('dimp.stage91.main-mortgage-type.v1'));
  assert.ok(keys.includes('dimp.stage10.scenario-state.v1'));
  assert.ok(!keys.includes('dimp-model-meta'));
  assert.doesNotMatch(read('logic-integrity-ui.js')+read('output-integrity.js'),/dimp-model-meta/);
  assert.ok(keys.includes('dimp-r64-jan1-confirmed'));
  keys.forEach(key=>assert.match(key,State.PLANNER_STORAGE_KEY_PATTERN,key));
  const storage=memoryStorage([...keys,'unrelated-app']);
  State.clearPlannerStorage(storage);
  keys.forEach(key=>assert.equal(storage.getItem(key),null,key));
  assert.equal(storage.getItem('unrelated-app'),'saved');
  assert.match(read('app-state.js'),/function safeRemove\(\)\{if\(!storageWorks\)return;try\{clearPlannerStorage\(storage\);\}/);
});

test('starter exemption uses €555,000 through 2026 and €615,000 from January 2027',()=>{
  assert.equal(PR.starterLimitForAcquisitionYear(),555000);
  assert.equal(PR.starterLimitForAcquisitionYear(2026),555000);
  assert.equal(PR.starterLimitForAcquisitionYear(2027),615000);
  assert.equal(PR.transferTax2026({propertyValue:555000,mode:'starter'}).starterEligible,true);
  assert.equal(PR.transferTax2026({propertyValue:555001,mode:'starter'}).starterEligible,false);
  assert.match(PR.transferTax2026({propertyValue:555001,mode:'starter'}).warning,/€555,000 in 2026/);
  assert.equal(PR.transferTax2026({propertyValue:615000,mode:'starter',acquisitionYear:2026}).starterEligible,false);
  const from2027=PR.transferTax2026({propertyValue:615000,mode:'starter',acquisitionYear:2027});
  assert.equal(from2027.amount,0);
  assert.equal(from2027.starterEligible,true);
  const above2027=PR.transferTax2026({propertyValue:615001,mode:'starter',acquisitionYear:2027});
  assert.equal(above2027.starterEligible,false);
  assert.match(above2027.warning,/€615,000 in 2027/);
  assert.doesNotMatch(above2027.warning,/2026/);
  assert.equal(PR.starterEligibility2026({buyerAge:30,mainResidence:true,exemptionUnused:true,propertyValue:555000}).eligible,true);
  assert.equal(PR.starterEligibility2026({buyerAge:30,mainResidence:true,exemptionUnused:true,propertyValue:615000,acquisitionYear:2027}).eligible,true);
  assert.equal(PR.starterEligibility2026({buyerAge:30,mainResidence:true,exemptionUnused:true,propertyValue:615001,acquisitionYear:2027}).eligible,false);
  assert.equal(Policy.VALUES.transferTax.starterExemptionValueLimit,555000);
  assert.equal(Policy.VALUES.transferTax.starterExemptionValueLimitFrom2027,615000);
  assert.match(Policy.SOURCES.starterExemption2027.sourceUrl,/stcrt-2025-40375/);
});

test('Box 3 provisional rates and the Hillen planning series stay put',()=>{
  assert.equal(Policy.getItem('box3.savingsDeemedRate').status,'provisional');
  assert.equal(Policy.getItem('box3.debtDeemedRate').status,'provisional');
  assert.match(Policy.getItem('box3.savingsDeemedRate').notes,/Recheck in Q1 2027/);
  assert.match(Policy.getItem('box3.debtDeemedRate').notes,/Recheck in Q1 2027/);
  assert.equal(Policy.getItem('hillen.planningAnnualReductionAfter2026').status,'planning-series');
  assert.equal(Policy.VALUES.box3.savingsDeemedRate,.0128);
  assert.equal(Policy.VALUES.box3.debtDeemedRate,.027);
  assert.equal(Policy.VALUES.futureBox3Proposal.taxRate,.36);
  assert.equal(Policy.VALUES.futureBox3Proposal.exempt,1800);
  assert.equal(Policy.VALUES.futureBox3Proposal.alternativeExempt,undefined);
  assert.equal(Policy.VALUES.futureBox3Proposal.lossThreshold,500);
  assert.equal(Policy.VALUES.futureBox3Proposal.startYear,2029);
  assert.equal(FC.appliedOwnHomeDeductionRate({grossIncome:60000}),Policy.VALUES.box1.ownHomeDeductionMaxRate);
  assert.equal(String(FC.appliedOwnHomeDeductionRate({grossIncome:30000})*100),'35.75');
  const state=read('app-state.js');
  assert.match(state,/if\(auto&&FC\)\{const income=parseFlexibleNumber\(\$\('grossIncome'\)\?\.value\)\|\|0;manual\.value=String\(FC\.appliedOwnHomeDeductionRate\(\{mode:'auto',grossIncome:income\}\)\*100\);\}/);
  assert.match(state,/manualDeductionPercent\(\$\('manualDeduction'\)\?\.value\)/);
  assert.doesNotMatch(read('index.html'),/id="futureExemptAltPreset"/);
  assert.doesNotMatch(read('index.html'),/value="59357"|value="1800"|€59,357|€118,714|6\.00%/);
  assert.doesNotMatch(read('view-density.js'),/59357|1\.28|2\.70|3800|1800/);
  assert.doesNotMatch(read('stage9-1-remediation.js'),/59357|\.0128|\.027|3800|1800/);
  assert.doesNotMatch(read('next-euro.js'),/box3SavingsReturn',1\.28|box3DebtInterest',2\.7/);
  assert.equal(Policy.VALUES.thirtyPercentRuling.maxTaxFreeAllowance,78600);
  assert.equal(Policy.VALUES.thirtyPercentRuling.rate,.30);
  assert.equal(Policy.VALUES.thirtyPercentRuling.wntNorm,262000);
  assert.equal(Policy.VALUES.thirtyPercentRuling.taxYearScope,'2026-only');
  const rulingCap=Policy.getItem('thirtyPercentRuling.maxTaxFreeAllowance');
  const rulingRate=Policy.getItem('thirtyPercentRuling.rate');
  assert.equal(rulingCap.value,78600);
  assert.equal(rulingCap.taxYear,2026);
  assert.equal(rulingCap.taxYearScope,'2026-only');
  assert.match(rulingCap.notes,/2026-only/);
  assert.match(rulingCap.sourceUrl,/belastingdienst\.nl\/.*inhoud_van_de_regeling/);
  assert.equal(rulingCap.additionalSourceUrl,'https://zoek.officielebekendmakingen.nl/stcrt-2025-27439.html');
  assert.match(Policy.SOURCES.thirtyPercentRulingWntNorm.sourceUrl,/stcrt-2025-27439\.html/);
  assert.equal(rulingRate.taxYearScope,'2026-only');
  assert.match(rulingRate.notes,/2026-only/);
  assert.match(read('app-state.js'),/Policy2026\.VALUES\.thirtyPercentRuling\.maxTaxFreeAllowance/);
  assert.doesNotMatch(read('app-state.js'),/78600/);
});

test('30% ruling cap stays €78,600 and is labelled 2026-only with official sources',()=>{
  assert.equal(Policy.VALUES.thirtyPercentRuling.maxTaxFreeAllowance,78600);
  assert.equal(Policy.getItem('thirtyPercentRuling.maxTaxFreeAllowance').taxYearScope,'2026-only');
  assert.match(Policy.SOURCES.thirtyPercentRuling.sourceUrl,/belastingdienst\.nl/);
  assert.equal(Policy.SOURCES.thirtyPercentRulingWntNorm.sourceUrl,'https://zoek.officielebekendmakingen.nl/stcrt-2025-27439.html');
  assert.doesNotMatch(read('view-density.js'),/planner-storage-bar\.r65-save-compact>span:first-child\{display:none/);
});
