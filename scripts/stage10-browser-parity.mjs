import {setJanuaryBalances} from './box3-browser-inputs.mjs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium, webkit, devices} from 'playwright';
const browserEngine=process.env.DIMP_BROWSER==='webkit'?webkit:chromium;
const deviceProfile=process.env.DIMP_DEVICE&&devices[process.env.DIMP_DEVICE]?devices[process.env.DIMP_DEVICE]:null;

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const MODES=['buy-rent','downpayment','mortgage-invest','linear-annuity','sell-rent'];
const VIEWPORTS=[['desktop',{viewport:{width:1440,height:1000}}],['mobile',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]];
const server=http.createServer(async(req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),rel=p==='/'?'index.html':p.replace(/^\/+/,''),file=path.resolve(ROOT,rel);if(!file.startsWith(ROOT+path.sep))throw 0;const s=await stat(file);if(!s.isFile())throw 0;res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(await readFile(file));}catch{res.writeHead(404);res.end('Not found');}});

function data(mode,i){
  const years=[20,25,30][i%3],purchase=mode==='buy-rent'||mode==='downpayment',nonMain=purchase&&i===8,energy=purchase&&i===9;
  const price=energy?460000:300000+i*12000,appraisal=price;
  return{
    id:`${mode}-${i+1}`,mode,i,startYear:2026,startMonth:1,horizon:3+i%3,ret:2.5+i*.55,
    portfolio:25000+i*6500,monthly:200+i*50,savings:energy?270000:220000+i*5000,debt:i%4===0?8000+i*500:0,
    partners:i%3===0?2:1,pay:['savings','portfolio','external'][i%3],fallback:['invest','savings','consume'][i%3],
    saveRate:1.5+(i%4)*.25,debtRate:3.2+(i%3)*.35,debtPay:i%4===0?250+i*20:0,debtSource:i%2?'savings':'external',
    mort:{balance:180000+i*15000,rate:2.6+i*.18,years,type:i%2?'linear':'annuity'},income:62000+i*4500,woz:340000+i*12000,
    hra:Math.min(years,18+(i%4)*3),qual:70+(i%4)*10,owner:325+i*20,ownerGrowth:1.5+(i%4)*.25,
    homeGrowth:1.5+(i%5)*.3,rentGrowth:1.8+(i%4)*.35,sellCost:1.5+(i%3)*.25,
    purchaseType:'existing-home',propertyUse:nonMain?'non-main':'main-residence',transfer:nonMain?'manual':'main',manualTax:nonMain?26000:0,
    appraisal,nhg:energy?'energy':'none',energySpend:energy?20000:0,nhgStack:energy?460000:null,
    deductibleCosts:purchase&&!nonMain&&i%2===0?1000:0,rentalIncome:nonMain?12000:0,rentalGrowth:nonMain?1:0,
    privateUseDays:nonMain?45:0,privateUseWoz:nonMain?price:0,purchaseHra:nonMain?0:Math.min(30,20+(i%3)*5),purchaseQual:nonMain?0:75+(i%3)*10,
    buy:{price,costs:6500+i*100,down:energy?100000:65000+i*2500,rent:1250+i*55,rate:3.1+i*.12,years,type:i%2?'linear':'annuity'},
    dp:{price,costs:6500+i*100,a:energy?125000:90000+i*2500,b:energy?100000:55000+i*1800,rate:3.1+i*.12,years,type:i%2?'linear':'annuity'},
    extra:250+i*40,sell:{value:420000+i*16000,rent:1350+i*60}
  };
}

async function activate(page,id){await page.waitForFunction(x=>!!document.getElementById(x),id);await page.evaluate(x=>{const el=document.getElementById(x),panel=el.closest('.panel');if(panel&&!panel.classList.contains('active'))document.querySelector(`.tab[data-tab="${panel.id.slice(4)}"]`)?.click();for(let n=el.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;},id);}
async function set(page,id,value,{allowHidden=false}={}){await activate(page,id);const el=page.locator(`#${id}`),type=await el.getAttribute('type'),tag=await el.evaluate(e=>e.tagName.toLowerCase());if(await el.isDisabled()){const cur=(type==='checkbox'||type==='radio')?await el.isChecked():await el.inputValue();if(String(cur)===String(value)||(String(cur).trim()===''&&Number(value)===0)||Number(cur)===Number(value))return;throw new Error(`${id} disabled at ${JSON.stringify(cur)}; need ${JSON.stringify(value)}`);}if(!await el.isVisible()){if(allowHidden)return;throw new Error(`${id} is not visible for active mode`);}if(type==='checkbox'||type==='radio'){if(value)await el.check();else await el.uncheck();}else if(tag==='select')await el.selectOption(String(value));else await el.fill(String(value));}
async function phase(page,field,value){await page.locator('.tab[data-tab="investment"]').click();const el=page.locator(`#phaseList [data-i="0"][data-field="${field}"]`);await el.waitFor({state:'visible'});(await el.evaluate(e=>e.tagName.toLowerCase()))==='select'?await el.selectOption(String(value)):await el.fill(String(value));}
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));

async function planner(page,d){
  await set(page,'phaseCount',1);await settle(page);await set(page,'startMonth',d.startMonth);await set(page,'startYear',d.startYear);await set(page,'startPortfolio',d.portfolio);await set(page,'annualReturn',d.ret);await phase(page,'years',d.horizon);await phase(page,'monthlyInvest',d.monthly);await phase(page,'mortgageExtra',0);await phase(page,'annualBonus',0);
  await set(page,'box3Mode','current');await set(page,'taxPartners',d.partners);await set(page,'box3PaySource',d.pay);await set(page,'box3Savings',d.savings);await set(page,'box3Debt',d.debt);await set(page,'box3SavingsReturn',d.saveRate);await set(page,'box3DebtInterest',d.debtRate);await set(page,'box3DebtMonthlyRepayment',d.debtPay);await set(page,'box3DebtRepaymentSource',d.debtSource);await set(page,'box3DebtFallbackDestination',d.fallback);
  await setJanuaryBalances(page,d);
  await page.locator('#planner-tab-mortgage').click();await set(page,'mortBalance',d.mort.balance);await set(page,'mortRate',d.mort.rate);await set(page,'mortYears',d.mort.years);await page.locator(d.mort.type==='linear'?'#linearCompare':'#annuityCompare').click();if(await page.locator('#grossAnnualIncome').count())await set(page,'grossAnnualIncome',d.income);else await set(page,'grossIncome',d.income);await set(page,'wozValue',d.woz);await set(page,'deductionMode','auto');await set(page,'mortTaxEnabled',true);await set(page,'hraRemainingYears',d.hra);await set(page,'hraRemainingMonths',0);await set(page,'qualifyingBox1DebtPct',d.qual);await settle(page);
}

async function owned(page,d){
  await set(page,'comparisonType',d.mode);await set(page,'scenarioHorizonNew',d.horizon);await set(page,'scenarioReturnNew',d.ret);await set(page,'scenarioOwnerItemizedNew',false);await set(page,'scenarioOwnerTotalNew',d.owner);await set(page,'scenarioOwnerCostGrowthNew',d.ownerGrowth,{allowHidden:true});await set(page,'scenarioHomeGrowthNew',d.homeGrowth,{allowHidden:true});await set(page,'scenarioRentGrowthNew',d.rentGrowth,{allowHidden:true});await set(page,'scenarioSellingCostNew',d.sellCost,{allowHidden:true});if(await page.locator('#scenarioUpfrontCashTreatmentNew').isVisible())await set(page,'scenarioUpfrontCashTreatmentNew','invest');
  if(d.mode==='buy-rent'){await set(page,'scenarioBuyPriceNew',d.buy.price);await set(page,'scenarioBuyCostsNew',d.buy.costs);await set(page,'scenarioDownPaymentNew',d.buy.down);await set(page,'scenarioRentNew',d.buy.rent);await set(page,'scenarioBuyRateNew',d.buy.rate);await set(page,'scenarioBuyYearsNew',d.buy.years);await set(page,'scenarioBuyMortgageTypeNew',d.buy.type);}
  if(d.mode==='downpayment'){await set(page,'scenarioDpPriceNew',d.dp.price);await set(page,'scenarioDpCostsNew',d.dp.costs);await set(page,'scenarioDownANew',d.dp.a);await set(page,'scenarioDownBNew',d.dp.b);await set(page,'scenarioDpRateNew',d.dp.rate);await set(page,'scenarioDpYearsNew',d.dp.years);await set(page,'scenarioDpMortgageTypeNew',d.dp.type);}
  if(d.mode==='mortgage-invest')await set(page,'scenarioExtraMonthlyNew',d.extra);
  if(d.mode==='sell-rent'){await set(page,'scenarioHomeValueNew',d.sell.value);await set(page,'scenarioSellRentNew',d.sell.rent);}
  if(['buy-rent','downpayment'].includes(d.mode)){
    await set(page,'scenarioPurchaseTypeNew',d.purchaseType);await set(page,'scenarioPropertyUseNew',d.propertyUse);await settle(page);
    await set(page,'scenarioPurchaseAppraisedValueNew',d.appraisal);await set(page,'scenarioTransferTaxModeNew',d.transfer);await settle(page);
    if(d.transfer==='manual')await set(page,'scenarioManualTransferTaxNew',d.manualTax);
    await set(page,'scenarioDeductibleFinancingCostsNew',d.deductibleCosts);
    await set(page,'scenarioPurchaseNhgModeNew',d.nhg);await settle(page);
    if(d.nhg!=='none')await set(page,'scenarioNhgNonEnergyCostStackNew',d.nhgStack);
    await set(page,'scenarioQualifyingEnergySpendNew',d.energySpend);
    if(d.propertyUse==='non-main'){
      assert.ok(await page.locator('#scenarioPurchaseQualifyingDebtPctNew').isDisabled());
      assert.ok(await page.locator('#scenarioPurchaseHraYearsNew').isDisabled());
    }else{
      await set(page,'scenarioPurchaseQualifyingDebtPctNew',d.purchaseQual);
      await set(page,'scenarioPurchaseHraYearsNew',d.purchaseHra);
    }
    if(d.propertyUse==='non-main'){
      await set(page,'scenarioPropertyUsePatternNew','own-holiday');
      await set(page,'scenarioDaysLetNew',Math.max(0,365-d.privateUseDays));
      await set(page,'scenarioBuildingDaysNew',0);
      await set(page,'scenarioPropertyRentalIncomeNew',d.rentalIncome);await set(page,'scenarioPropertyIncomeGrowthNew',d.rentalGrowth);await set(page,'scenarioPropertyPrivateUseDaysNew',d.privateUseDays,{allowHidden:true});await set(page,'scenarioPropertyPrivateUseWozNew',d.privateUseWoz);await settle(page);
    }
  }
  await settle(page);
}

async function fresh(page,d){
  await set(page,'scenarioStartMonthFresh',d.startMonth);await set(page,'scenarioStartYearFresh',d.startYear);await set(page,'scenarioStartPortfolioFresh',d.portfolio);await set(page,'scenarioStartSavingsFresh',d.savings);await set(page,'scenarioStartDebtFresh',d.debt);await set(page,'scenarioCommonMonthlyInvestmentFresh',d.monthly);await set(page,'scenarioDebtFallbackFresh',d.fallback);await set(page,'scenarioBox3ModeFresh','current');await set(page,'scenarioTaxPartnersFresh',d.partners);await set(page,'scenarioBox3PaySourceFresh',d.pay);await set(page,'scenarioSavingsReturnFresh',d.saveRate);await set(page,'scenarioDebtInterestFresh',d.debtRate);await set(page,'scenarioDebtRepaymentFresh',d.debtPay);await set(page,'scenarioDebtRepaymentSourceFresh',d.debtSource);
  await setJanuaryBalances(page,d,d.mode);
  const purchase=['buy-rent','downpayment'].includes(d.mode);if(!purchase){await set(page,'scenarioMortgageBalanceFresh',d.mort.balance);await set(page,'scenarioMortgageRateFresh',d.mort.rate);await set(page,'scenarioMortgageYearsFresh',d.mort.years);await set(page,'scenarioMortgageMethodFresh',d.mort.type);}
  await set(page,'scenarioTaxTreatmentFresh','auto');await set(page,'scenarioIncomeFresh',d.income);await set(page,'scenarioWozFresh',d.woz);if(!purchase){await set(page,'scenarioHraYearsFresh',d.hra);await set(page,'scenarioQualifyingDebtFresh',d.qual);}await settle(page);
}

async function snap(page){return page.evaluate(()=>{const clean=x=>JSON.parse(JSON.stringify(x)),cfg=clean(window.__DIMP_ACTIVE_SCENARIO_CONFIG||{});delete cfg.inputSource;const canonical=clean(window.__DIMP_CANONICAL_COMPARISON||{}),run=window.ScenarioCore.runScenario(clean(window.__DIMP_ACTIVE_SCENARIO_CONFIG||{})),values={};document.querySelectorAll('#tab-scenarios input,#tab-scenarios select').forEach(el=>{if(!el.id||el.name==='scenarioDataSource'||el.disabled||el.closest('.hidden'))return;const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')return;values[el.id]=(el.type==='checkbox'||el.type==='radio')?!!el.checked:String(el.value??'');});const provenance={};document.querySelectorAll('.scenario-source-tag[data-source-for]').forEach(el=>{if(!el.closest('.hidden'))provenance[el.dataset.sourceFor]=String(el.textContent||'').trim();});const identity=window.Stage10Remediation.releaseIdentity();const exportRows=window.OutputIntegrity.canonicalExportRows({comparison:canonical});return{cfg,canonical,ledgers:clean(run.stage91Ledgers||[]),values,provenance,stored:JSON.parse(localStorage.getItem(window.Stage91Remediation.SNAPSHOT_KEY)||'null'),identity,exportRows};});}
function provenance(s,route,label){const xs=Object.values(s.provenance).filter(Boolean);assert.ok(xs.length,`${label}: no provenance`);if(route==='imported')assert.ok(xs.some(x=>/Copied from your plan|Planner phases vary/i.test(x)),`${label}: imported provenance wrong`);else assert.ok(xs.some(x=>/Entered here|Calculator assumption/i.test(x)),`${label}: fresh provenance wrong`);}
function sameActiveValues(a,b,label){const ak=Object.keys(a.values).sort(),bk=Object.keys(b.values).sort();assert.deepEqual(bk,ak,`${label}: active input set differs`);for(const k of ak)assert.equal(b.values[k],a.values[k],`${label}: ${k} differs`);}

async function one(page,d,view){
  const label=`${view}/${d.id}`;console.log(`Stage 10 parity case ${label}`);await page.evaluate(()=>localStorage.clear());await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.Stage10Remediation&&window.Stage91Remediation&&document.getElementById('scenarioPropertyUseNew'));
  await planner(page,d);await page.locator('.tab[data-tab="scenarios"]').click();await set(page,'comparisonType',d.mode);await page.locator('#scenarioSourceImported').check();await settle(page);await owned(page,d);const imported=await snap(page);
  assert.equal(imported.canonical.valid,true,`${label}: imported invalid ${imported.canonical.reason||''}`);assert.deepEqual(imported.cfg.commonInvestmentSchedule?.phases.map(p=>[p.months,p.monthlyInvest,p.annualBonus]),[[d.horizon*12,d.monthly,0]],`${label}: import must retain the deposit schedule`);assert.equal(imported.cfg.box3.debtFallbackDestination,d.fallback);provenance(imported,'imported',label);assert.ok(imported.stored?.canonical,`${label}: save missing canonical`);
  if(['buy-rent','downpayment'].includes(d.mode)){
    assert.equal(imported.cfg.purchaseRules.purchaseType,d.purchaseType,`${label}: purchase type missing from config`);
    assert.equal(imported.cfg.purchaseRules.propertyUse,d.propertyUse,`${label}: property use missing from config`);
    assert.equal(imported.cfg.purchaseRules.deductibleFinancingCosts,d.deductibleCosts,`${label}: deductible financing costs missing`);
    if(d.nhg!=='none')assert.equal(imported.cfg.purchaseRules.nhgNonEnergyCostStack,d.nhgStack,`${label}: NHG a-g stack missing`);
    if(d.propertyUse==='non-main'){
      assert.equal(imported.cfg.purchaseRules.grossRentalIncomeAnnual,d.rentalIncome,`${label}: rental income missing`);
      assert.equal(imported.cfg.purchaseRules.propertyUsePattern,'own-holiday',`${label}: second-home pattern missing`);
      assert.equal(imported.cfg.purchaseRules.daysLet,365-d.privateUseDays,`${label}: days let missing`);
      const propertyLedger=imported.ledgers.find(x=>x?.nonMainPropertyBox3)||imported.ledgers[0],propertyBuckets=Object.values(propertyLedger?.yearBuckets||{});
      assert.ok(propertyBuckets.some(x=>(x?.propertyRentalIncome||0)>0),`${label}: rental income absent from property ledger`);
      assert.ok(propertyBuckets.some(x=>(x?.propertyOwnUseAddition||0)>0),`${label}: own-use addition absent from property ledger`);
      assert.equal(imported.canonical.strategies.A.mortTax,0,`${label}: non-main property received Box 1 relief`);
    }
  }
  const sourceRow=imported.exportRows.find(r=>r[1]==='Calculation manifest (SHA-256 of 12 files; not a Git commit)');assert.ok(sourceRow,`${label}: export missing calculation manifest row`);assert.equal(sourceRow[2],imported.identity.calculationManifestSha||imported.identity.calculationSourceSha||'UNFROZEN',`${label}: export release identity differs from runtime identity`);

  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.Stage10Remediation&&window.__DIMP_CANONICAL_COMPARISON?.valid===true);await settle(page);const reloaded=await snap(page);assert.deepEqual(reloaded.cfg,imported.cfg,`${label}: config changed on reload`);assert.deepEqual(reloaded.canonical,imported.canonical,`${label}: result changed on reload`);assert.deepEqual(reloaded.provenance,imported.provenance,`${label}: provenance changed on reload`);
  const frozen=await page.locator('#scenarioStartPortfolioFresh').inputValue();await set(page,'startPortfolio',d.portfolio+9999);await page.locator('.tab[data-tab="scenarios"]').click();assert.equal(await page.locator('#scenarioStartPortfolioFresh').inputValue(),frozen,`${label}: imported snapshot mutated without Refresh`);await page.locator('#scenarioRefreshImport').click();await settle(page);assert.equal(await page.locator('#scenarioStartPortfolioFresh').inputValue(),String(d.portfolio+9999),`${label}: Refresh failed`);await set(page,'startPortfolio',d.portfolio);await page.locator('.tab[data-tab="scenarios"]').click();await page.locator('#scenarioRefreshImport').click();await settle(page);await owned(page,d);
  // The fixture spans the full horizon. Explicitly choose the same fixed amount as Start blank.
  await set(page,'scenarioCommonMonthlyInvestmentFresh',d.monthly);await settle(page);const baseline=await snap(page);
  assert.deepEqual(baseline.canonical,imported.canonical,`${label}: fixed override changed the result`);
  assert.deepEqual(baseline.ledgers,imported.ledgers,`${label}: fixed override changed the ledger`);
  await page.locator('#scenarioSourceFresh').check();await settle(page);assert.equal(await page.locator('#scenarioStartPortfolioFresh').inputValue(),'',`${label}: Fresh retained portfolio`);await fresh(page,d);await owned(page,d);const direct=await snap(page);assert.equal(direct.canonical.valid,true,`${label}: fresh invalid ${direct.canonical.reason||''}`);provenance(direct,'fresh',label);assert.deepEqual(direct.cfg,baseline.cfg,`${label}: config mismatch imported/fresh`);assert.deepEqual(direct.canonical,baseline.canonical,`${label}: result mismatch imported/fresh`);assert.deepEqual(direct.ledgers,baseline.ledgers,`${label}: ledger mismatch imported/fresh`);sameActiveValues(baseline,direct,label);
  await set(page,'startPortfolio',d.portfolio+54321);const after=await snap(page);assert.deepEqual(after.cfg,direct.cfg,`${label}: Fresh read hidden planner state`);assert.deepEqual(after.canonical,direct.canonical,`${label}: Fresh result changed from hidden planner edit`);return{view,mode:d.mode,id:d.id};
}

async function targetedBoundaries(page){
  await page.evaluate(()=>localStorage.clear());await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.Stage10Remediation&&document.getElementById('scenarioPropertyUseNew'));
  await planner(page,data('buy-rent',0));await page.locator('.tab[data-tab="scenarios"]').click();await page.locator('#scenarioSourceImported').check();await settle(page);
  const d=data('buy-rent',0);await owned(page,d);
  await set(page,'scenarioPurchaseTypeNew','new-build');await settle(page);let s=await snap(page);assert.equal(s.canonical.valid,false,'new-build purchase should be blocked');assert.match(s.canonical.reason,/existing homes only|new-build/i);
  await set(page,'scenarioPurchaseTypeNew','existing-home');await set(page,'scenarioPropertyUseNew','non-main');await set(page,'scenarioPropertyUsePatternNew','long-term');await set(page,'scenarioTransferTaxModeNew','manual');await set(page,'scenarioManualTransferTaxNew',18000);await set(page,'scenarioPropertyRentalIncomeNew',0);await set(page,'scenarioPropertyPrivateUseDaysNew',0,{allowHidden:true});await settle(page);s=await snap(page);assert.equal(s.canonical.valid,true,'manual transfer tax + explicit non-main classification should be valid');assert.equal(s.canonical.strategies.A.mortTax,0,'manual transfer tax may not imply Box 1');
  for(const id of ['box3Mode','scenarioBox3ModeFresh']){
    for(const mode of ['future','transition'])assert.equal(await page.locator(`#${id} option[value="${mode}"]`).isDisabled(),true);
  }
  await page.waitForFunction(()=>localStorage.getItem(window.PlannerState.STORAGE_KEY)&&localStorage.getItem(window.Stage91Remediation.SNAPSHOT_KEY));
  await page.evaluate(()=>{
    const plannerKey=window.PlannerState.STORAGE_KEY;
    const planner=JSON.parse(localStorage.getItem(plannerKey));
    planner.controls['id:box3Mode']={kind:'value',value:'future'};
    localStorage.setItem(plannerKey,JSON.stringify(planner));
    const scenarioKey=window.Stage91Remediation.SNAPSHOT_KEY;
    const scenario=JSON.parse(localStorage.getItem(scenarioKey));
    scenario.values.scenarioBox3ModeFresh={kind:'value',value:'transition'};
    localStorage.setItem(scenarioKey,JSON.stringify(scenario));
  });
  await page.reload({waitUntil:'load'});
  await settle(page);
  const investment=await page.evaluate(()=>window.__DIMP_CANONICAL_RESULT);
  assert.equal(investment.assumptions.box3Mode,'future');
  assert.equal(investment.available,false);
  assert.equal(investment.results.settledBox3Tax,null);
  assert.equal(investment.results.portfolioAfterBox3,null);
  assert.deepEqual(investment.yearBuckets,[]);
  assert.match(investment.reason,/classified asset ledger/i);
  await activate(page,'box3Mode');
  assert.match(await page.locator('#futureLawWarning').innerText(),/classified asset ledger/i);
  s=await snap(page);
  assert.equal(s.canonical.valid,false,'the stored transition comparison must fail closed');
  assert.match(s.canonical.reason,/classified asset ledger|non-main-property/i);

  await set(page,'box3Mode','current');
  await set(page,'scenarioBox3ModeFresh','current');await set(page,'scenarioPropertyUseNew','main-residence');await set(page,'scenarioTransferTaxModeNew','main');await set(page,'scenarioPurchaseNhgModeNew','energy');await set(page,'scenarioNhgNonEnergyCostStackNew',470001);await set(page,'scenarioQualifyingEnergySpendNew',20000);await settle(page);s=await snap(page);assert.equal(s.canonical.valid,false,'NHG a-g stack above €470,000 should be rejected');assert.match(s.canonical.reason,/non-energy cost stack|NHG/i);
  return true;
}

await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await browserEngine.launch({headless:true}),url=`http://127.0.0.1:${server.address().port}/`,results=[],errors=[];
try{
  for(const [view,opts] of VIEWPORTS){
    const context=await browser.newContext(opts),page=await context.newPage();page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(`${view}: ${String(e?.stack||e)}`));await page.route(/^https:\/\//,r=>r.abort());await page.goto(url,{waitUntil:'domcontentloaded'});
    if(view==='desktop')await targetedBoundaries(page);
    for(const mode of MODES)for(let i=0;i<10;i++)results.push(await one(page,data(mode,i),view));await context.close();
  }
  assert.equal(errors.length,0,`Browser page errors:\n${errors.join('\n\n')}`);assert.equal(results.filter(x=>x.view==='desktop').length,50);assert.equal(results.filter(x=>x.view==='mobile').length,50);
  console.log(JSON.stringify({stage:'R6.6 Stage 10 genuine browser parity',datasetsPerViewport:50,desktopExactPairs:50,mobileExactPairs:50,modes:Object.fromEntries(MODES.map(m=>[m,10])),saveReload:true,explicitRefresh:true,freshIsolation:true,propertyClassification:true,nonMainCurrentReturn:true,proposedNonMainBlocked:true,exactNhgCaps:true,deductibleCostPath:true,rentalInputDefinition:true,existingHomeScope:true,newBuildBlocked:true,exportIdentity:true,browserErrors:0},null,2));
  console.log('Stage 10 browser parity passed.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
