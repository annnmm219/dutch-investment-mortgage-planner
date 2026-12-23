/* Run from the repository root: node scripts/audit-personas.cjs chromium|webkit.
 * Synthetic browser journeys from the two December 2026 audits, updated for explicit buyer answers and the purchase review.
 */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { chromium, webkit, devices } = require(require.resolve('playwright', { paths: [process.cwd(),__dirname] }));
const engine = process.argv[2] || process.env.DIMP_BROWSER || 'chromium';
if (!['chromium','webkit'].includes(engine)) throw Error('Choose chromium or webkit');
const root = process.cwd();
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const assets = new Set(['/','/index.html']);
for (const [,file] of html.matchAll(/(?:src|href)=["'](?:\.\/)?([\w./-]+\.(?:css|js))(?:\?[^"']*)?["']/g)) {
  if (!file.includes('..') && !file.startsWith('/')) assets.add('/'+file);
}
const server=http.createServer((req,res)=>{
  const file = (req.url || '').split('?')[0];
  if (!assets.has(file)) return res.writeHead(404).end();
  const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
  fs.readFile(path.join(root,file==='/' ? 'index.html' : file.slice(1)),(err,data)=>{
    if (err) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(data);
  });
});
const counts = {PASS:0,FAIL:0,ERROR:0};
function check(id,ok,details) {
  const state = ok ? 'PASS' : 'FAIL';
  ++counts[state];
  console.log(state, id, JSON.stringify(details));
}
const eur=value=>Math.round(value).toLocaleString('en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0});
// Only extract the simple numeric Results rows, which contain no quoted commas.
async function readExport({page,tab,q,open}){
  await tab('scenarios');
  if (!await q('exportAssumptionsCsv').isVisible()) await open('Assumption log and CSV');
  const pending=page.waitForEvent('download');
  await q('exportAssumptionsCsv').click();
  const dl=await pending, stream=await dl.createReadStream();
  let body=''; stream.setEncoding('utf8');
  for await (const chunk of stream)body+=chunk;
  const lines=body.split(/\r?\n/);
  return label=>{
    const prefix='Results,'+label+',';
    const found=lines.find(line=>line.startsWith(prefix));
    if(!found)throw Error('Missing CSV row '+label);
    return found.slice(prefix.length);
  };
}
async function main() {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:'+server.address().port+'/';
  const browser = await (engine==='webkit' ? webkit : chromium).launch({
    headless:true, executablePath:process.env.PLANNER_BROWSER_PATH || undefined
  });
  console.log(engine, browser.version(), 'Local planner at',root);
  // Optional case-insensitive regular expression for quick reruns, e.g. JOURNEY="Sam|Eva".
  async function journey(name, fn) {
    if(process.env.JOURNEY&&!new RegExp(process.env.JOURNEY,'i').test(name))return;
    const page=await browser.newPage({...(engine==='webkit' ? devices['iPhone 13'] : {viewport:{width:1366,height:768}}),locale:'nl-NL'});
    page.setDefaultTimeout(24000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    const q=s=>page.locator(s.startsWith('[')?s:'#'+s);
    const text=async s=>{
      if(s==='scenarioVerdictNew'&&await q('purchaseReviewConfirm').isVisible())await q('purchaseReviewConfirm').click();
      return (await q(s).innerText()).trim();
    };
    const value=s=>q(s).inputValue();
    const settle=(ms=500)=>page.waitForTimeout(ms);
    const tab=async t=>{await q('planner-tab-'+t).click();await settle(180)};
    const open=async label=>{await page.locator('summary:visible').filter({hasText:label}).first().click();await settle(180)};
    async function set(id,v){
      const el=q(id);
      if (typeof v==='boolean') await el.setChecked(v);
      else if(await el.evaluate(e=>e.tagName==='SELECT')) await el.selectOption(String(v));
      else {await el.fill(String(v));await el.press('Tab')}
    }
    const phase=(index,field,v)=>set('[data-i="'+index+'"][data-field="'+field+'"]',v);
    async function fill(data){ for (const [k,v] of Object.entries(data)) await set(k,v);await settle() }
    try {
      await page.goto(url,{timeout:90000});
      await page.locator('#planner-tab-investment').waitFor();
      await settle(260);
      await fn({page, q, text, value, set, tab, open, phase, fill, settle});
      if(errors.length) throw Error(errors.join(' | '));
    } catch (e) { counts.ERROR++; console.error('ERROR', name, e.message) }
    finally {await page.context().close()}
  }
  try {
    await journey('Currency',async({q,tab,value,text,fill})=>{
      await tab('mortgage');
      const observed=[];
      for(const token of ['300.000','300,000']){
        await fill({mortBalance:token});
        const normalized=await value('mortBalance');
        const invalid=await q('mortBalance').getAttribute('aria-invalid');
        const first=(await text('annuityCompare')).match(/First monthly payment before tax relief\s+([^\n]+)/i)?.[1];
        observed.push({token,normalized,invalid,first});
      }
      // Accept a correctly parsed €300k or a blocked/flagged ambiguous input.
      check('R1 Currency grouping',observed.every(o=>o.first==='€1,584'||(o.invalid==='true'&&!o.first?.includes('€'))),observed);
    });
    await journey('Mila budget',async({tab,q,text,fill})=>{
      await tab('scenarios');await q('scenarioSourceFresh').click();
      await fill({scenarioRentNew:1350,scenarioMonthlyBudgetNew:100});
      const budget=await text('scenarioBudgetStatusNew'),verdict=await text('scenarioVerdictNew');
      check('R2 Incomplete budget cannot pass',/unavailable/i.test(verdict)&&!/within your comfortable limit|check passed/i.test(budget),{budget,verdict});
    });
    await journey('Mila purchase',async({tab,q,open,value,text,fill,settle})=>{
      await tab('purchase'); await fill({housePrice:320000,ownSavings:30000});
      await q('[data-r65-role="transfer-light"]').selectOption('starter');await settle();
      const loan=await text('purchaseLoan'),ltv=await text('purchaseLtv');
      await open('Purchase costs and rules');
      const status=await text('purchaseRuleStatus'),age=await value('purchaseStarterAge');
      // Blank age must not silently produce a single exempt loan and a different LTV.
      check('R3 Missing starter age', age==='' && loan!=='€298,000' && !ltv.startsWith('93.13'),{loan,ltv,age,status});
      await fill({purchaseStarterAge:35});
      const at35=await text('purchaseLoan');
      await fill({purchaseStarterAge:29,singleStarterUsed:'no'});
      const at29=await text('purchaseLoan');
      check('C1 Known buyer ages',at35==='€304,400'&&at29==='€298,000',{at35,at29});
      await tab('scenarios'); await q('scenarioSourceImported').click();await settle();
      const cash=await value('scenarioStartSavingsFresh');
      console.log('Mortgage savings copied to Scenarios',cash);
    });
    await journey('Existing mortgage',async({page,tab,fill,text,open,settle})=>{
      await tab('mortgage');
      await fill({mortBalance:300000,mortRate:4,mortYears:25,grossAnnualIncome:60000,wozValue:400000});
      const before=await text('mTaxBenefit');
      await tab('purchase');await open('Purchase costs and rules');
      await fill({purchaseTransferTaxMode:'other-home'});await tab('mortgage');
      const after=await text('mTaxBenefit');
      await page.reload({timeout:90000});await settle();await tab('mortgage');
      const restored=await text('mTaxBenefit');
      check('R4 Inactive purchase settings',before===after&&after===restored&&/€[1-9]/.test(before),{before,after,restored});
    });
    await journey('Sam',async({tab,phase,fill,q,text,settle})=>{
      await fill({startPortfolio:4000,phaseCount:2,box3Savings:0});
      await phase(0,'monthlyInvest',200); await phase(1,'monthlyInvest',350);
      await phase(1,'mortgageExtra',0); await phase(1,'annualBonus',0);await settle();
      const r=Math.pow(1.05,1/12)-1;
      let fv=4000;
      for(let m=0;m<120;m++)fv=fv*(1+r)+(m<60?200:350);
      const portfolio=await text('bBeforeTax');
      check('C2 Phased investment',portfolio==='€'+Math.round(fv).toLocaleString('en-GB'),{portfolio,expected:fv.toFixed(2)});
      await tab('mortgage');await fill({mortBalance:280000,grossAnnualIncome:60000,wozValue:400000,mortRate:'3.8',mortYears:30});
      await tab('scenarios');await q('scenarioSourceImported').click();
      await fill({comparisonType:'mortgage-invest',scenarioExtraMonthlyNew:150,scenarioCommonMonthlyInvestmentFresh:275,
        scenarioOwnerTotalNew:300,scenarioReturnNew:3,nextEuroReturn:3,nextEuroAmount:150});
      const snapshot=async()=>[await text('scenarioVerdictNew'),await text('nextEuroWinner'),await text('nextEuroDifference'),await text('nextEuroBreakEven')];
      const before=await snapshot();
      await fill({scenarioCommonMonthlyInvestmentFresh:500});await settle(1600);
      const after=await snapshot();
      check('R5 Same assumptions, same winner',/Invest instead ends €656/.test(before[0])&&/Repay mortgage ends €307/.test(after[0])&&/Repay/.test(after[1])&&after[2]==='€307',{before,after});
    });
    await journey('Eva',async({page,tab,q,fill,open,text,phase,settle})=>{
      await fill({phaseCount:1,box3Savings:0});
      await phase(0,'years',10);await phase(0,'monthlyInvest',0);
      await page.locator('input[type=checkbox]:visible').first().uncheck();
      await tab('mortgage');await fill({mortBalance:300000,mortRate:4,mortYears:25,mortTaxEnabled:false});
      const card=await text('annuityCompare');
      await tab('scenarios');await q('scenarioSourceImported').click();
      await fill({comparisonType:'mortgage-invest',scenarioExtraMonthlyNew:500,scenarioOwnerTotalNew:0});
      const verdict=await text('scenarioVerdictNew'),tie=await text('nextEuroBreakEven');
      const i=.04/12,r=Math.pow(1.05,1/12)-1,pmt=300000*i/(1-(1+i)**-300);
      const series=x=>((1+x)**120-1)/x;
      const balance=300000*(1+i)**120-pmt*series(i),delta=500*(series(r)-series(i));
      const money=v=>Math.round(v).toLocaleString('en-GB',{style:'currency',currency:'EUR',maximumFractionDigits:0});
      check('C3 Mortgage and no-tax comparison',card.includes(money(pmt))&&card.includes(money(balance))&&verdict.includes(money(delta))&&tie==='4.07%',
        {payment:pmt.toFixed(2),balance:balance.toFixed(2),delta:delta.toFixed(2),verdict,tie});
      await open('What if investment returns are different?');
      await fill({sensitivityLowNew:1,sensitivityHighNew:5,sensitivityStepNew:'2.5'});await settle();
      const summary=await text('sensitivitySummaryNew'),rows=await text('sensitivityBodyNew');
      check('R6 Search full range',!/no crossover/i.test(summary)&&/4[,.]0[67]/.test(summary),{summary,rows,expectedPct:((1+i)**12-1)*100});
    });
    await journey('Retail investment',async({page,q,phase,fill,text,tab,open,settle})=>{
      await fill({phaseCount:1,startPortfolio:25000,box3Savings:15000});
      await phase(0,'years',10); await phase(0,'monthlyInvest',600); await phase(0,'annualBonus',2000);
      await settle();
      let port=25000;
      const monthly=1.05**(1/12);
      for(let m=1;m<=120;m++) port=port*monthly+600+(m%12===0?2000:0);
      const shown=await text('bBeforeTax'),cash=await text('householdSavingsEnd');
      check('C4 Retail contribution timing',shown===eur(port)&&cash===eur(10536.09),{expected:port.toFixed(2),shown,cash});
      await fill({box3Savings:1000});
      const tax=await text('sBox3'),sub=await text('sBox3Sub');
      const visibility=await q('householdExternalTax').isVisible();
      const csv=await readExport({page,tab,q,open});
      const external=csv('Box 3 tax paid externally (EUR)'),savings=csv('Box 3 tax paid from savings (EUR)');
      check('P1 Actual tax payment source', external==='4860.30' && savings==='1126.95' &&
        (visibility||/external|outside|shortfall/i.test(sub)),{tax,sub,visibility,external,savings});
    });
    await journey('January balances',async({q,phase,fill,text,open,settle})=>{
      await fill({phaseCount:1,startPortfolio:100000,box3Savings:0});
      await phase(0,'years',1);await phase(0,'monthlyInvest',0);await settle();
      await open('Advanced Box 3 assumptions');
      const jan=q('firstJan1Portfolio');
      if(!await jan.isVisible()||await jan.isDisabled()||!await jan.isEditable()){
        check('P2 January snapshot',true,{reason:'Override not offered for January. Check the starting-balance explanation.'});return;
      }
      await fill({firstJan1Savings:0,firstJan1Debt:0});
      const taxes=[];
      for(const firstJan1Portfolio of [0,100000,200000]){
        await fill({firstJan1Portfolio});taxes.push(await text('sBox3'));
      }
      check('P2 January snapshot',new Set(taxes).size>1,{opening:100000,firstJanuary:[0,100000,200000],taxes});
    });
    // Daniel. A synthetic portfolio, with taxes disabled to isolate compounding.
    await journey('Institutional controls',async({page,tab,q,phase,fill,text,value,open,settle})=>{
      await fill({phaseCount:1,startPortfolio:1000000,box3Savings:0});
      await phase(0,'years',10);await phase(0,'monthlyInvest',5000);
      await page.locator('#tab-investment input[type=checkbox]:visible').first().uncheck();
      await tab('mortgage'); await fill({mortBalance:0}); await tab('investment');
      const cases=[];
      for(const annualReturn of [-5,0,9,5]){
        await fill({annualReturn});let n=1e6;
        for(let i=0;i<120;i++)n=n*(1+annualReturn/100)**(1/12)+5000;
        cases.push({annualReturn,expected:eur(n),actual:await text('bBeforeTax')});
      }
      check('C5 Four fixed returns',cases.every(r=>r.expected===r.actual),cases);
      const field='[data-i="0"][data-field="years"]',years=q(field);
      // A single atomic fill hides the focus loss this test is designed to catch.
      await years.click();await years.selectText();await page.keyboard.type('10',{delay:150});await settle();
      const captured=await value(field),typedTotal=await text('bBeforeTax');
      check('P3 Type 10 years',captured==='10' && typedTotal===eur(2400710.43),{captured,typedTotal});
      await phase(0,'years',10);await phase(0,'monthlyInvest','5 000');await settle();
      await fill({annualReturn:4});await fill({annualReturn:5});
      const total=await text('bBeforeTax'),input=await value('[data-i="0"][data-field="monthlyInvest"]');
      const csv=await readExport({page,tab,q,open}),deposits=csv('Total invested (EUR)'),end=csv('Portfolio before Box 3 (EUR)');
      check('P4 Space-grouped contribution', (total===eur(2400710.43)&&deposits==='1600000.00'&&end==='2400710.43')||
        (/unavailable/i.test(total)&&deposits===''&&end===''),{input,total,deposits,end});
    });
    // Lot. Appraisal and availability of customer cash are separate checks.
    await journey('Bank credit review',async({tab,q,open,text,fill})=>{
      await tab('purchase');await fill({housePrice:450000,ownSavings:30000});
      await open('Purchase costs and rules');await fill({purchaseAppraisedValue:425000});
      const loan=await text('purchaseLoan'),ltv=await text('purchaseLtv');
      await fill({ownSavings:42000});
      const lowerLoan=await text('purchaseLoan'),lowerLtv=await text('purchaseLtv');
      check('C6 Appraisal and cash',loan===eur(437000)&&ltv==='102.82%'&&lowerLoan===eur(425000)&&lowerLtv==='100%',{loan,ltv,lowerLoan,lowerLtv});
      await fill({ownSavings:30000});
      const observed=[];
      for(const purchaseAppraisedValue of [0,'']){
        await fill({purchaseAppraisedValue});
        const status=await text('purchaseRuleStatus'),ratio=await text('purchaseLtv');
        observed.push({purchaseAppraisedValue,ratio,status:status.split('\n').find(x=>/LTV|apprais/i.test(x)),
          unsafe:/within the normal 100%/i.test(status)&&!/assum|placeholder|unconfirmed|unknown/i.test(status)});
      }
      check('P5 Appraisal removed',observed.every(x=>!x.unsafe),observed);
    });
    await journey('Bank saved appraisal',async({page,tab,fill,text,value,settle})=>{
      await tab('purchase');await fill({housePrice:450000,ownSavings:30000});
      const atPrice=async housePrice=>{
        await fill({housePrice});
        return {price:housePrice,appraisal:await value('purchaseAppraisedValue'),tax:await value('purchaseTransferTax'),
          loan:await text('purchaseLoan'),ltv:await text('purchaseLtv')};
      };
      const before=await atPrice(500000);
      await atPrice(450000); await settle(1250); await page.reload({timeout:120000});await settle(1100);await tab('purchase');
      const lower=await atPrice(400000),higher=await atPrice(500000);
      const automatic=x=>+x.appraisal===x.price&&+x.tax===x.price*.02&&x.loan===eur(x.price*1.02-22000);
      check('P6 Automatic appraisal after reload',[before,higher,lower].every(automatic)&&before.ltv===higher.ltv,{before,lower,higher});
    });
    await journey('Empty mortgage rate',async({tab,fill,phase,text,q})=>{
      await fill({phaseCount:1});await phase(0,'years',10);await tab('mortgage');
      await fill({mortBalance:437000,mortYears:30,grossAnnualIncome:82000,mortRate:4});
      const payment=async()=>(await text('annuityCompare')).match(/First monthly payment before tax relief\s+([^\n]+)/i)?.[1];
      const atFour=await payment();await fill({mortRate:''});
      const empty=await payment(),invalid=await q('mortRate').getAttribute('aria-invalid');
      await fill({mortRate:0});const atZero=await payment();
      check('P7 Blank is different from zero',atFour===eur(2086.30)&&atZero===eur(437000/360)&&!empty?.includes('€'),{atFour,empty,invalid,atZero});
    });
    // Iris. Both clients live in the home. Only the 60% buyer qualifies in this case.
    await journey('Joint purchase',async({tab,phase,fill,open,text,value})=>{
      await fill({phaseCount:1,box3Savings:60000});await phase(0,'years',30);await phase(0,'monthlyInvest',0);
      await tab('purchase');await fill({grossAnnualIncome:85000,housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000});
      await open('Purchase costs and rules');
      await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseBuyerAUsed:'no'});
      const tax=await value('purchaseTransferTax'),loan=await text('purchaseLoan'),annuity=await text('annuityCompare'),linear=await text('linearCompare');
      const principal=460000+8000+460000*.4*.02-60000,i=.038/12,pmt=principal*i/(1-(1+i)**-360);
      check('C7 Joint tax and payments',+tax===3680&&loan===eur(principal)&&annuity.includes(eur(pmt))&&linear.includes(eur(principal/360+principal*i)),{tax,loan,annuity,linear});
      await fill({purchaseAppraisedValue:409000});
      const ratio=await text('purchaseLtv'),rule=await text('purchaseRuleStatus');
      check('P8 Joint LTV',ratio==='100.66%'&&!/within the normal 100%/.test(rule)&&/100[,.](7|66)%|above the normal/.test(rule),{ratio,rule});
    });
    await journey('Conflict between residence and exemption',async({tab,open,fill,text,value})=>{
      await tab('purchase');await fill({grossAnnualIncome:85000,housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:32});
      await fill({purchaseStarterMainResidence:false});
      const tax=await value('purchaseTransferTax'),loan=await text('purchaseLoan'),box1=await text('mTaxBenefit');
      await fill({purchaseTransferTaxMode:'other-home'});
      const explicitTax=await value('purchaseTransferTax'),explicitLoan=await text('purchaseLoan');
      check('P9 Non-main residence',+explicitTax===36800 && (loan===explicitLoan&&+tax===36800 || !loan.includes('€')),{tax,loan,box1,explicitTax,explicitLoan});
    });
    await journey('Joint purchase and occupancy',async({tab,phase,fill,open,text,value,q,page})=>{
      await fill({phaseCount:1,box3Savings:60000});await phase(0,'years',30);await phase(0,'monthlyInvest',0);
      await tab('purchase');await fill({grossAnnualIncome:85000,housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000});
      await open('Purchase costs and rules');
      await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseBuyerAUsed:'no',purchaseAppraisedValue:409000});
      const snapshot=async()=>({tax:await value('purchaseTransferTax'),loan:await text('purchaseLoan'),benefit:await text('mTaxBenefit'),
        ltv:await text('purchaseLtv'),mode:await value('purchaseTransferTaxMode'),main:[await q('purchaseBuyerAMain').isChecked(),await q('purchaseBuyerBMain').isChecked()],
        rule:await text('purchaseRuleStatus')});
      const summary=({rule,...rest})=>rest;
      const base=await snapshot();
      check('T1 Two known buyers',base.tax==='3680'&&base.loan===eur(411680)&&base.ltv==='100.66%',summary(base));
      await fill({purchaseBuyerAAge:''});
      const blank=await snapshot();
      check('T2 No within-limit message with unresolved joint tax',!/within the normal 100%/i.test(blank.rule)&&blank.loan!==eur(408000),blank);
      await fill({purchaseBuyerAAge:32,purchaseBuyerAMain:false,purchaseBuyerBMain:false});
      const both=await snapshot();
      await fill({purchaseTransferTaxMode:'other-home'});
      const second=await snapshot();
      const safeSecond=x=>!x.loan.includes('€')&&!x.benefit.includes('€')||
        (+x.tax===36800 && x.loan===eur(444800) && x.benefit===eur(0));
      check('T3 Neither buyer occupies the property, two routes',safeSecond(both)&&safeSecond(second),[summary(both),summary(second)]);
      for(const field of ['purchaseBuyerAMain','purchaseBuyerBMain']){
        if(await q(field).isVisible() && await q(field).isEnabled())await fill({[field]:true});
      }
      const conflict=await snapshot();
      const mismatch=/not used as the main residence: 8%/.test(conflict.rule)&&conflict.tax!==''&&+conflict.tax!==36800;
      check('T4 Global other-home rate and buyer switches agree',!mismatch,conflict);
    });
    // Mila. A missing cash balance, a sufficient deposit, and a one-euro shortfall.
    await journey('Budget at the cash threshold',async({tab,q,text,open,fill,page,value})=>{
      await tab('scenarios');await q('scenarioSourceFresh').click();
      await fill({scenarioMonthlyBudgetNew:1650,scenarioBuyPriceNew:320000,scenarioBuyCostsNew:8000,scenarioDownPaymentNew:20000,
        scenarioRentNew:1350,scenarioBuyRateNew:4,scenarioBuyYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:30000,
        scenarioStartDebtFresh:0,scenarioIncomeFresh:62000,scenarioWozFresh:320000,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300});
      await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioPurchaseQualifyingDebtPctNew:100,scenarioPurchaseHraYearsNew:30});
      const status=async()=>({budget:await text('scenarioBudgetStatusNew'),verdict:(await text('scenarioVerdictNew')).slice(0,350)});
      const under=await status();
      await fill({scenarioTransferTaxModeNew:'starter',scenarioBuyerAgeNew:29,scenarioStarterUnusedNew:'no'});
      const enough=await status();
      await fill({scenarioStartSavingsFresh:28000});
      const exact=await status();
      await fill({scenarioStartSavingsFresh:27999});
      const short=await status();
      check('T5 Funding threshold',under.budget.includes('4,400')&&!/unavailable/i.test(enough.verdict)&&!/unavailable/i.test(exact.verdict)&&
        /unavailable/i.test(short.verdict)&&/€1\b/.test(short.budget),{under,enough,exact,short});
    });
    // Inspect accessible names without relying on placeholders or visual proximity.
    await journey('Phase fields',async({q,page})=>{
      await page.locator('#phaseCount').selectOption('3');
      const fields=await page.locator('#phaseList input:visible,#phaseList select:visible').evaluateAll(els=>els.map(e=>({label:e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.labels?.[0]?.innerText||e.title||'',phase:e.dataset.i,id:e.dataset.field})));
      check('T6 Each visible phase field has a label',fields.length===15&&fields.every(f=>f.label.trim()),{count:fields.length,unlabelled:fields.filter(f=>!f.label.trim()).length});
    });
    await journey('Daniel and input drafts',async({page,tab,q,phase,fill,text,value,open,settle})=>{
      await fill({phaseCount:1,startPortfolio:1000000,box3Savings:0});
      await phase(0,'years',10);await phase(0,'monthlyInvest',5000);
      await page.locator('#tab-investment input[type=checkbox]:visible').first().uncheck();await settle();
      const before=await text('bBeforeTax');
      await phase(0,'monthlyInvest','€5.000');await settle();
      const invalid=await text('bBeforeTax');
      await fill({phaseCount:2});await fill({phaseCount:1});
      const after=await text('bBeforeTax'),amount=await value('[data-i="0"][data-field="monthlyInvest"]');
      const csv=await readExport({page,tab,q,open}),deposits=csv('Total invested (EUR)'),end=csv('Portfolio before Box 3 (EUR)');
      check('T7 Phase change retains the contribution or a blocking warning',before===eur(2400710.43)&&
        ((after===before&&deposits==='1600000.00'&&end==='2400710.43')||(/unavailable/i.test(after)&&deposits===''&&end==='')),{before,invalid,after,amount,deposits,end});
    });
    // Fixed monthly budget test. No interest or tax, zero starting cash, common deposits and owner costs.
    await journey('Eva and early payoff',async({page,tab,q,phase,fill,text,open,settle})=>{
      await fill({phaseCount:1,box3Savings:0,startPortfolio:0});await phase(0,'years',10);await phase(0,'monthlyInvest',0);
      await page.locator('#tab-investment input[type=checkbox]:visible').first().uncheck();
      await tab('mortgage');await fill({mortBalance:300000,mortRate:4,mortYears:25,mortTaxEnabled:false});
      await tab('scenarios');await q('scenarioSourceImported').check();
      await fill({comparisonType:'mortgage-invest'});
      await fill({scenarioExtraMonthlyNew:500,scenarioOwnerTotalNew:0,scenarioReturnNew:0,nextEuroReturn:0,scenarioMortgageBalanceFresh:60000,scenarioMortgageRateFresh:0,scenarioMortgageYearsFresh:10});
      const snapshot=async()=>({a:(await text('strategyAResultNew')).split('\n').filter(x=>x.startsWith('€'))[0],
        b:(await text('strategyBResultNew')).split('\n').filter(x=>x.startsWith('€'))[0],verdict:(await text('scenarioVerdictNew')).split('\n')[0]});
      const zero=await snapshot();
      await fill({scenarioReturnNew:5,nextEuroReturn:5,scenarioMortgageRateFresh:4});
      const positive=await snapshot();
      const monthly=1.05**(1/12),rate=.04/12,payment=60000*rate/(1-(1+rate)**-120);
      let debt=60000,A=0,B=0;
      for(let m=1;m<=120;m++){
        const available=payment+500,due=debt*(1+rate);
        A=A*monthly+Math.max(0,available-due);B=B*monthly+500;
        debt=Math.max(0,due-available);
      }
      check('T8 Maintain the full fixed monthly budget after early payoff',zero.a===eur(60000)&&zero.b===eur(60000)&&positive.a===eur(A)&&positive.b===eur(B),
        {zero,positive,fixedBudgetForecast:[A.toFixed(2),B.toFixed(2)]});
    });
    await journey('Lot and missing price',async({tab,fill,text,open})=>{
      await tab('purchase');await fill({housePrice:450000,ownSavings:42000});
      await open('Purchase costs and rules');await fill({purchaseAppraisedValue:425000});await fill({housePrice:''});
      const gap=await text('purchaseCashGapNote'),ltv=await text('purchaseLtv'),loan=await text('purchaseLoan'),card=await text('annuityCompare');
      check('T9 Missing purchase price withholds a valuation pass',ltv!=='0%'&&!/not more than the appraised/i.test(gap),{ltv,loan,card,gap});
    });
    await journey('Noor moves the start date',async({q,phase,fill,text,open,tab,page})=>{
      await fill({phaseCount:1,startPortfolio:25000,box3Savings:15000});
      await phase(0,'years',10);await phase(0,'monthlyInvest',600);await phase(0,'annualBonus',2000);
      await open('Advanced Box 3 assumptions');await fill({startMonth:7});
      await fill({firstJan1Portfolio:230000,firstJan1Savings:13000,firstJan1Debt:0});
      const csv=await readExport({page,tab,q,open}),settled=csv('Settled Box 3 tax (EUR)'),future=csv('Unsettled Box 3 estimate (EUR)'),wealth=csv('Tax-adjusted comparable wealth (EUR)');
      check('T10 July balances and outstanding tax',settled==='10044.95'&&future==='2073.04'&&wealth==='164206.07',{settled,future,wealth});
    });
    await journey('Sam changes the mortgage rate',async({tab,q,fill,phase,text})=>{
      await fill({startPortfolio:4000,phaseCount:2,box3Savings:0});
      await phase(0,'monthlyInvest',200);await phase(1,'monthlyInvest',350);await phase(1,'mortgageExtra',0);await phase(1,'annualBonus',0);
      await tab('mortgage');await fill({mortBalance:280000,grossAnnualIncome:60000,wozValue:400000,mortRate:3.8,mortYears:30});
      await tab('scenarios');await q('scenarioSourceImported').check();
      await fill({comparisonType:'mortgage-invest',scenarioExtraMonthlyNew:150,scenarioCommonMonthlyInvestmentFresh:430,scenarioOwnerTotalNew:300,scenarioReturnNew:3,nextEuroAmount:150,nextEuroReturn:3});
      const snapshot=async()=>[(await text('scenarioVerdictNew')).split('\n')[0],await text('nextEuroWinner'),await text('nextEuroDifference')];
      await fill({scenarioMortgageRateFresh:6});const high=await snapshot();
      await fill({scenarioMortgageRateFresh:1});const low=await snapshot();
      check('T11 Same comparison after a rate change',/Repay mortgage ends/.test(high[0])&&/Repay/.test(high[1])&&high[0].includes(high[2])&&
        /Invest instead ends/.test(low[0])&&/Invest/.test(low[1])&&low[0].includes(low[2]),{high,low});
    });
    await journey('Four goal navigation',async({page,tab,q,settle,value})=>{
      const observed=[];
      for (const [goal,panel,mode] of [['purchase','mortgage','purchase'],['mortgage','mortgage','existing'],['scenarios','scenarios'],['investment','investment']]){
        const btn=q('planner-tab-'+goal);
        if(engine==='webkit')await btn.tap();else await btn.click();
        await settle(180);
        const ok=(await btn.getAttribute('aria-selected'))==='true'&&await q('tab-'+panel).isVisible()&&(!mode||await value('mortgageMode')===mode);
        observed.push({goal,ok});
      }
      const tabs=await page.locator('[role="tablist"]:visible').count();
      const anchors=page.locator('a[href="#exampleReturns"]');
      await anchors.first().click();await settle();
      const opened=await q('exampleReturns').isVisible()&&await q('tab-scenarios').isVisible();
      check('G1 Navigation, one tab list and example link',observed.every(x=>x.ok)&&tabs===1&&opened,{tabs,observed,opened});
    });
    // Regression coverage for the previous five import and navigation checks.
    await journey('Import duration rule',async({page,tab,q,phase,fill,text,settle})=>{
      const compare=async split=>{
        await tab('investment');await fill({phaseCount:split?2:1,box3Savings:0,startPortfolio:0,annualReturn:0});
        await phase(0,'years',split?2:5);await phase(0,'monthlyInvest',200);
        if(split){await phase(1,'years',3);await phase(1,'monthlyInvest',200);}
        await page.locator('#tab-investment input[type=checkbox]:visible').first().uncheck();await settle();
        const portfolio=await text('bBeforeTax');
        await tab('mortgage');await fill({mortBalance:60000,mortRate:0,mortYears:10,mortTaxEnabled:false});
        await tab('scenarios');await q('scenarioSourceFresh').check();await settle();await q('scenarioSourceImported').check();await settle();
        await fill({comparisonType:'mortgage-invest',scenarioExtraMonthlyNew:0,scenarioOwnerTotalNew:0,scenarioReturnNew:0,scenarioHorizonNew:10,nextEuroReturn:0,nextEuroAmount:0});
        const card=async id=>(await text(id)).split('\n').filter(x=>x.startsWith('€'))[0];
        return {portfolio,a:await card('strategyAResultNew'),b:await card('strategyBResultNew'),help:await text('scenarioInvestmentHelp')};
      };
      const one=await compare(false),two=await compare(true);
      check('G2 Preserve a five-year investment schedule by default',[one,two].every(x=>x.portfolio===eur(12000)&&x.a===x.portfolio&&x.b===x.portfolio),{one,two});
    });
    await journey('Import and blank purchase assumptions',async({q,tab,fill,text,open,phase,settle})=>{
      await tab('purchase');
      await fill({housePrice:320000,ownSavings:30000,purchaseDownPayment:20000,purchaseRate:4,purchaseYears:30,purchaseOwnerMonthly:300,purchaseComfortMonthly:1650,grossAnnualIncome:62000,wozValue:320000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:29,singleStarterUsed:'no'});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:1350});
      const result=async()=> (await text('scenarioVerdictNew')).split('\n')[0];
      const imported=await result();
      await q('scenarioSourceFresh').click();await settle();
      await fill({scenarioMonthlyBudgetNew:1650,scenarioBuyPriceNew:320000,scenarioBuyCostsNew:8000,scenarioDownPaymentNew:20000,scenarioRentNew:1350,scenarioBuyRateNew:4,scenarioBuyYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:30000,scenarioStartDebtFresh:0,scenarioIncomeFresh:62000,scenarioWozFresh:320000,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300});
      if(!await q('scenarioTransferTaxModeNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioPurchaseQualifyingDebtPctNew:100,scenarioPurchaseHraYearsNew:30,scenarioTransferTaxModeNew:'starter',scenarioBuyerAgeNew:29,scenarioStarterUnusedNew:'no'});
      const noDebt=await text('scenarioVerdictNew');
      check('G3 No debt redirection required on a debt-free plan',!/unavailable/i.test(noDebt),{noDebt});
      if(await q('scenarioDebtFallbackFresh').isVisible())await fill({scenarioDebtFallbackFresh:'invest'});
      const fresh=await result();
      if(!await q('scenarioUpfrontCashTreatmentNew').isVisible())await open('Advanced scenario assumptions');
      await fill({scenarioDeductibleFinancingCostsNew:4200,scenarioUpfrontCashTreatmentNew:'savings'});
      const matched=await result();
      check('G4 Same verdict with aligned cost and cash assumptions',matched===imported&&/better off/.test(imported),{imported,fresh,matched});
    });
    await journey('Import of fiscal partners and paid NHG',async({tab,fill,phase,q,value,open,text,settle})=>{
      await fill({phaseCount:1,box3Savings:60000});await phase(0,'years',30);await phase(0,'monthlyInvest',0);
      await tab('purchase');await fill({housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000});
      await open('Purchase costs and rules');
      await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseBuyerAUsed:'no',grossAnnualIncome:85000,purchaseJointTaxProfile:'single-allocation',purchaseAppraisedValue:460000,purchaseDownPayment:45000,purchaseNhgMode:'standard',purchaseOwnerMonthly:300,purchaseNhgFee:1660});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:1700});
      if(!await q('scenarioTransferTaxModeNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      const rules=await text('scenarioPurchaseRuleStatusNew'),partners=await value('scenarioTaxPartnersFresh'),otherCosts=await value('scenarioBuyCostsNew');
      const first=(await text('scenarioVerdictNew')).split('\n')[0];
      await fill({scenarioTaxPartnersFresh:2});
      const two=(await text('scenarioVerdictNew')).split('\n')[0];
      check('G5 Resolve one versus two taxpayers before reporting a joint result',partners==='2'||/unavailable/i.test(first),{rules,otherCosts,partners,first,two});
    });
    // Additional checks. H6 to H8 are proposed clarity and consistency criteria.
    await journey('Additional deposits and linked comparison',async({page,tab,q,phase,fill,text,value,settle})=>{
      await fill({phaseCount:1,box3Savings:0,startPortfolio:0,annualReturn:0});
      await phase(0,'years',5);await phase(0,'monthlyInvest',200);
      await page.locator('#tab-investment input[type=checkbox]:visible').first().uncheck();
      await tab('mortgage');await fill({mortBalance:60000,mortRate:0,mortYears:10,mortTaxEnabled:false});
      await tab('scenarios');await q('scenarioSourceImported').check();
      await fill({comparisonType:'mortgage-invest',scenarioExtraMonthlyNew:0,scenarioOwnerTotalNew:0,scenarioReturnNew:0,scenarioHorizonNew:10});
      const totals=()=>Promise.all(['strategyAResultNew','strategyBResultNew'].map(async id=>(await text(id)).split('\n').find(x=>x.startsWith('€'))));
      const originals=await totals(),period=await text('scenarioInvestmentHelp');
      await fill({scenarioCommonMonthlyInvestmentFresh:750});const fixed=await totals();
      await fill({scenarioCommonMonthlyInvestmentFresh:0});const zero=await totals();
      await fill({scenarioCommonMonthlyInvestmentFresh:''});const reset=await totals();
      check('H1 Fixed amount, zero and clearing it restore the right totals',/60 deposits through December 2030/.test(period)&&[originals,fixed,zero,reset].every((v,i)=>v.every(n=>n===eur([12000,90000,0,12000][i]))),{originals,fixed,zero,reset,period});
      const link=async()=>[await q('nextEuroSeparate').isChecked(),...await Promise.all(['nextEuroAmount','nextEuroYears','nextEuroReturn'].map(value))];
      await fill({scenarioExtraMonthlyNew:100,scenarioHorizonNew:6,scenarioReturnNew:4});const base=await link();
      await fill({nextEuroAmount:200});await fill({scenarioExtraMonthlyNew:300,scenarioHorizonNew:7,scenarioReturnNew:3});
      const custom=await link();
      await fill({nextEuroSeparate:false});await settle(450);const linked=await link();
      check('H2 Next euro follows the main settings until separated and can rejoin',base.join()==='false,100,6,4'&&custom.join()==='true,200,6,4'&&linked.join()==='false,300,7,3',{base,custom,linked});
    });
    await journey('Additional purchase report and verdict',async({tab,q,fill,open,text,settle})=>{
      await tab('purchase');await fill({housePrice:320000,ownSavings:30000,purchaseDownPayment:20000,purchaseRate:4,purchaseYears:30,purchaseOwnerMonthly:300,purchaseComfortMonthly:1650,grossAnnualIncome:62000,wozValue:320000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:29,singleStarterUsed:'no'});
      const periods=async()=>Promise.all(['linearCompare','annuityCompare'].map(async id=>(await text(id)).split('\n').find(x=>/Interest before tax relief/.test(x))));
      const first=await periods(),before=await q('mortgageReportHorizon').evaluate(el=>!!(el.compareDocumentPosition(document.getElementById('annuityCompare'))&4));
      await fill({mortgageReportHorizon:'mortgage'});const full=await periods();
      check('H3 Both interest cards report the selected period',before&&first.every(s=>/first 5 years/i.test(s))&&full.every(s=>/full 30 years/i.test(s)),{before,first,full});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:1350});
      const assumptions=await text('scenarioVerdictNew');
      check('H4 Cash, deductions and taxpayer count are on the verdict',/stays in savings/.test(assumptions)&&/4,200 of mortgage costs to estimate your first-year tax relief/.test(assumptions)&&/one taxpayer/.test(assumptions),{assumptions});
    });
    await journey('Additional January override and period label',async({page,q,phase,fill,text,open,tab,settle})=>{
      await fill({phaseCount:1,startPortfolio:25000,box3Savings:15000});
      await phase(0,'years',10);await phase(0,'monthlyInvest',600);await phase(0,'annualBonus',2000);
      await open('Advanced Box 3 assumptions');await fill({startMonth:7});
      await fill({firstJan1Portfolio:230000,firstJan1Savings:13000,firstJan1Debt:0});
      const label=await text('taxSummaryPeriod'),note=await text('sBox3Sub');
      await fill({assumePlanStartAsJan1:true});
      const inactive=await Promise.all(['Portfolio','Savings','Debt'].map(async a=>await q('firstJan1'+a).isHidden()&&!(await q('firstJan1'+a).isEditable())));
      const csv=await readExport({page,tab,q,open});
      const settled=csv('Settled Box 3 tax (EUR)');
      check('H5 Overridden January amounts are inactive and the export recalculates',inactive.every(Boolean)&&settled==='6619.26',{inactive,settled});
      check('H6 Display the December settlement cut-off separately from June plan end',/Dec(ember)? 2035/i.test(label+' '+note)&&/Jun(e)? 2036/i.test(label),{label,note});
    });
    await journey('Additional unpaid NHG and insufficient funds',async({tab,fill,phase,q,value,open,text,settle})=>{
      await fill({phaseCount:1,box3Savings:57000});await phase(0,'years',30);await phase(0,'monthlyInvest',0);
      await tab('purchase');await fill({housePrice:460000,ownSavings:57000,purchaseRate:3.8,wozValue:460000});
      await open('Purchase costs and rules');
      await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseBuyerAUsed:'no',grossAnnualIncome:85000,purchaseJointTaxProfile:'single-allocation',purchaseAppraisedValue:460000,purchaseDownPayment:45000,purchaseNhgMode:'standard',purchaseOwnerMonthly:300});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:1700,scenarioTaxPartnersFresh:2});
      if(!await q('scenarioBindingOfferDateNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioBindingOfferDateNew:'2026-11-15',scenarioNhgNonEnergyCostStackNew:460000});
      const header=await text('planContext'),buy=await text('scenarioVerdictNew'),costs=await text('scenarioPurchaseRuleStatusNew');
      const gap=/1[.,]?340/.test(buy)&&/unavailable/i.test(buy);
      check('H7 Avoid an unqualified positive closing balance when a fee creates a shortfall',gap&&(!/320 remains/.test(header)||/excludes|before NHG|without NHG|1[.,]?340/i.test(header)),{header,buy,costs});
      await fill({comparisonType:'linear-annuity'});await settle(350);
      const cash=await value('scenarioStartSavingsFresh'),result=await text('scenarioVerdictNew');
      check('H8 Flag an unfunded imported purchase when switching to loan comparison',gap&&/unavailable|shortfall|NHG|before.*fee|funding gap/i.test(result+' '+(await text('planContext'))),{cash,result,previousGap:gap});
    });
    // Round 6. A buyer who cannot supply tax eligibility should still get gross costs.
    await journey('Gross comparison without mortgage tax facts',async({q,tab,fill,text,open,settle,value})=>{
      await tab('scenarios');await q('scenarioSourceFresh').click();
      await fill({scenarioMonthlyBudgetNew:1650,scenarioBuyPriceNew:320000,scenarioBuyCostsNew:8000,scenarioDownPaymentNew:20000,
        scenarioRentNew:1350,scenarioBuyRateNew:4,scenarioBuyYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:40000,
        scenarioStartDebtFresh:0,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300});
      await q('compareGross').click();await settle(950);
      const result=async()=> (await text('scenarioVerdictNew')).split('\n')[0];
      const first=await text('scenarioVerdictNew'),tax=await value('scenarioTaxTreatmentFresh');
      const fields=['scenarioPurchaseQualifyingDebtPctNew','scenarioPurchaseHraYearsNew'];
      const blanks=await Promise.all(fields.map(value));
      const required=await Promise.all(fields.map(id=>q(id).evaluate(el=>el.required)));
      check('J1 Excluding mortgage tax must allow a fresh comparison without eligibility answers',
        tax==='none'&&blanks.every(v=>v==='')&&required.every(v=>!v)&&/better off|tie|same wealth/i.test(first)&&!first.includes('unavailable'),{tax,blanks,required,first});
      async function grossWithSavedEligibility(share,years){
        await fill({scenarioTaxTreatmentFresh:'auto'});
        if(!await q(fields[0]).isVisible())await open('Scenario purchase rules and tax assumptions');
        await fill({scenarioPurchaseQualifyingDebtPctNew:share,scenarioPurchaseHraYearsNew:years,scenarioTaxTreatmentFresh:'none'});
        return result();
      }
      const zero=await grossWithSavedEligibility(0,0);
      const full=await grossWithSavedEligibility(100,30);
      check('J2 Supplied eligibility facts must not change a gross comparison',zero===full&&/better off/.test(full),{zero,full});
    });
    await journey('Two starting routes near the buy versus rent crossover',async({q,tab,fill,text,open,settle})=>{
      await tab('purchase');
      await fill({housePrice:320000,ownSavings:30000,purchaseDownPayment:20000,purchaseRate:4,purchaseYears:30,purchaseOwnerMonthly:300,
        purchaseComfortMonthly:1650,grossAnnualIncome:62000,wozValue:320000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:29,singleStarterUsed:'no'});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:650});
      const result=async()=> (await text('scenarioVerdictNew')).split('\n')[0];
      const imported=await result();
      await q('scenarioSourceFresh').click();await settle();
      await fill({scenarioMonthlyBudgetNew:1650,scenarioBuyPriceNew:320000,scenarioBuyCostsNew:8000,scenarioDownPaymentNew:20000,
        scenarioRentNew:650,scenarioBuyRateNew:4,scenarioBuyYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:30000,
        scenarioStartDebtFresh:0,scenarioIncomeFresh:62000,scenarioWozFresh:320000,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300});
      if(!await q('scenarioTransferTaxModeNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioPurchaseQualifyingDebtPctNew:100,scenarioPurchaseHraYearsNew:30,scenarioTransferTaxModeNew:'starter',scenarioBuyerAgeNew:29,scenarioStarterUnusedNew:'no'});
      const fresh=await result();
      if(!await q('scenarioUpfrontCashTreatmentNew').isVisible())await open('Advanced scenario assumptions');
      await fill({scenarioDeductibleFinancingCostsNew:4200});
      const onlyCosts=await result();
      await fill({scenarioUpfrontCashTreatmentNew:'savings'});
      const matched=await result();
      // Different defaults are a UX observation. Equality is required after alignment.
      check('J3 Both entry routes agree at low rent when assumptions match',matched===imported&&/better off/.test(imported)&&
        /better off/.test(fresh)&&/better off/.test(onlyCosts),{imported,fresh,onlyCosts,matched});
    });
  } finally {await browser.close()}
  console.log(engine,counts);
  if(counts.FAIL||counts.ERROR)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
