/* Run from the repository root: node scripts/audit-wording.cjs chromium|webkit.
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
async function main() {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:'+server.address().port+'/';
  const browser = await (engine==='webkit' ? webkit : chromium).launch({
    headless:true, executablePath:process.env.PLANNER_BROWSER_PATH || undefined
  });
  console.log(engine, browser.version(), 'Local planner at',root);
  // Optional case-insensitive regular expression for quick reruns, e.g. JOURNEY="Deposit|Co-buyer".
  async function journey(name, fn) {
    if(process.env.JOURNEY&&!new RegExp(process.env.JOURNEY,'i').test(name))return;
    const page=await browser.newPage({...(engine==='webkit' ? devices['iPhone 13'] : {viewport:{width:1366,height:768}}),locale:'nl-NL'});
    page.setDefaultTimeout(24000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    const q=s=>page.locator(s.startsWith('[')?s:'#'+s);
    const text=async s=>{
      const confirm=q('purchaseReviewConfirm');
      if(['scenarioVerdictNew','strategyAResultNew','strategyBResultNew'].includes(s)&&await confirm.isVisible())await confirm.click();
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
    await journey('Deposit order and the actual winner',async({page,q,tab,open,fill,text,value,settle})=>{
      await tab('scenarios'); await q('scenarioSourceFresh').click();
      check('W9 Blank purchase begins without red fields',await page.locator('#decisionEngine [aria-invalid="true"]:visible').count()===0&&await q('scenarioVerdictNew').innerText()==='Enter your details to compare.',{});
      await q('scenarioResultAction').click();
      check('W10 Missing-answer action opens the input and moves keyboard focus',await page.evaluate(()=>document.activeElement?.getAttribute('aria-invalid')==='true'),{focus:await page.evaluate(()=>document.activeElement?.id)});
      await fill({comparisonType:'downpayment',scenarioDpPriceNew:320000,scenarioDpCostsNew:8000,scenarioDownANew:10000,
        scenarioDownBNew:50000,scenarioDpRateNew:4,scenarioDpYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:80000,
        scenarioStartDebtFresh:0,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300,scenarioIncomeFresh:62000});
      if(!await q('scenarioPurchaseHraYearsNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioPurchaseQualifyingDebtPctNew:100,scenarioPurchaseHraYearsNew:30});
      async function snapshot(){
        const a=+await value('scenarioDownANew'),b=+await value('scenarioDownBNew');
        const verdict=(await text('scenarioVerdictNew')).split('\n')[0];
        const cardA=(await text('strategyAResultNew')).split('\n')[0],cardB=(await text('strategyBResultNew')).split('\n')[0];
        if(!await q('exportAssumptionsCsv').isVisible())await open('Assumption log and CSV');
        const wait=page.waitForEvent('download');await q('exportAssumptionsCsv').click();
        const stream=await (await wait).createReadStream();stream.setEncoding('utf8');
        let data='';for await (const chunk of stream)data+=chunk;
        const rows=data.split(/\r?\n/);
        function field(s){
          const prefix='Decision comparison,'+s+',';
          const row=rows.find(x=>x.startsWith(prefix));
          if(!row)throw Error('Missing CSV row '+s);
          return row.slice(prefix.length).replace(/^"|"$/g,'').replace(/""/g,'"');
        }
        const wa=Number(field('Strategy A comparable wealth (EUR)')),wb=Number(field('Strategy B comparable wealth (EUR)'));
        if(!Number.isFinite(wa)||!Number.isFinite(wb))throw Error('Non-numeric CSV wealth');
        return {a,b,wa,wb,cardA,cardB,verdict,exportA:field('Strategy A'),exportB:field('Strategy B'),exportWinner:field('Higher modeled wealth')};
      }
      // A correctly identified input may use its letter, its amount, or a truthful relative label.
      function identifies(label,v,other,letter) {
        const name=label.toLowerCase(),greater=/larger|bigger|higher down payment/.test(name),smaller=/smaller|lower down payment/.test(name);
        if((greater&&v<=other)||(smaller&&v>=other))return false;
        const amounts=[...name.matchAll(/€\s*([\d.,\s]+\d)/g)].map(m=>Number(m[1].replace(/[.,\s]/g,'')));
        if(amounts.length && !amounts.includes(v))return false;
        return greater||smaller||amounts.includes(v)||new RegExp('(?:option|strategy) '+letter+'\\b','i').test(name);
      }
      check('W11 Review both assumptions before naming a winner',await q('purchaseReviewConfirm').isVisible()&&await q('scenarioVerdictNew').isHidden()&&/of mortgage costs to estimate your first-year tax relief/.test(await q('purchaseDecisionReview').innerText()),{});
      const one=await snapshot();
      await fill({scenarioDownANew:50000,scenarioDownBNew:10000});
      const two=await snapshot();
      const pair=[one,two];
      check('W1 Wealth stays with the same deposit after swapping inputs',
        one.wa===two.wb&&one.wb===two.wa&&one.wa>one.wb&&one.a===10000&&two.b===10000,{one,two});
      for(const [i,s] of pair.entries()){
        const cards=identifies(s.cardA,s.a,s.b,'A')&&identifies(s.cardB,s.b,s.a,'B');
        const csv=identifies(s.exportA,s.a,s.b,'A')&&identifies(s.exportB,s.b,s.a,'B')&&identifies(s.exportWinner,10000,50000,i===0?'A':'B');
        check('W'+(i+2)+' Cards and CSV identify the real amounts when '+(i===0?'A':'B')+' is smaller',cards&&csv,{cards,csv,details:s});
      }
      await fill({scenarioDownANew:30000,scenarioDownBNew:30000});
      const equal=await snapshot();
      check('W4 Equal deposits are not called larger and smaller',
        equal.wa===equal.wb&&!/larger|smaller/i.test([equal.cardA,equal.cardB,equal.verdict,equal.exportA,equal.exportB].join(' ')),equal);
      await fill({scenarioDownANew:10000,scenarioDownBNew:70000});
      const gap=await text('scenarioVerdictNew');
      check('W5 The larger, underfunded deposit is not identified as the smaller one',
        /unavailable|short|need/i.test(gap)&&!/smaller.down.payment/i.test(gap)&&/70[.,]?000/.test(gap)&&/4[.,]?400/.test(gap),{gap});
      await fill({scenarioDownBNew:50000});
      const hint=await q('scenarioWozFresh').getAttribute('placeholder'),review=await text('scenarioReviewSummary');
      check('W6 An estimated WOZ must not be labelled as a compulsory entry',
        !(/required/i.test(hint||'')&&/estimated WOZ/i.test(review)),{hint,review});
      await q('compareGross').click();await settle();
      for(const id of ['scenarioPurchaseHraYearsNew','scenarioPurchaseQualifyingDebtPctNew']){
        if(await q(id).isVisible() && await q(id).isEnabled())await fill({[id]:''});
      }
      const after=await text('scenarioVerdictNew');
      check('W7 Gross deposit comparison works without mortgage tax answers',await value('scenarioTaxTreatmentFresh')==='none'&&
        !/unavailable/i.test(after)&&/€/.test(after),{after});
    });
    await journey('Co-buyer outside the age range stated in the planner',async({tab,q,open,fill,text,value})=>{
      await tab('purchase');await fill({housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000,grossAnnualIncome:85000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,
        purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseJointTaxProfile:'single-allocation',purchaseAppraisedValue:460000,purchaseDownPayment:45000,
        purchaseNhgMode:'standard',purchaseOwnerMonthly:300,purchaseNhgFee:1660});
      check('W12 Eligible buyer must answer explicitly',await value('purchaseBuyerAUsed')===''&&await value('purchaseTransferTax')===''&&await q('purchaseBuyerAUsed').isEnabled(),{});
      await fill({purchaseBuyerAUsed:'no'});
      const tests=[];
      for (const answer of ['no','yes','unknown']){
        const field=q('purchaseBuyerBUsed');
        if(await field.isVisible() && await field.isEnabled())await fill({purchaseBuyerBUsed:answer});
        tests.push({answer,tax:await value('purchaseTransferTax'),loan:await text('purchaseLoan')});
      }
      check('W8 Irrelevant uncertainty should not block an otherwise identical purchase',
        tests.every(t=>Number(t.tax)===3680&&t.loan===eur(415000)),tests);
    });
  } finally {await browser.close()}
  console.log(engine,counts);
  if(counts.FAIL||counts.ERROR)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
