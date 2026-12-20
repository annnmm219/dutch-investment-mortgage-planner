/*
 * HuisMath | Review and upgrade checks for draft PR 22, 2175476
 * Run from the repository root with the pinned Playwright dependencies installed.
 * node scripts/audit-review.cjs chromium /path/to/previous-checkout
 * node scripts/audit-review.cjs webkit /path/to/previous-checkout
 * The optional old checkout should be b94dfde. Omitting it skips the upgrade checks.
 * PLANNER_BROWSER_PATH can override the executable. JOURNEY filters test names by regex.
 * Isolated mobile contexts, read-only local pages and in-memory downloads. No external server.
 * FAIL means a proposed acceptance condition was unmet. ERROR indicates a test or page error.
 * Exit status is nonzero if either occurs. Intended for the current English UI and amounts under a Dutch device locale.
 * Target conditions are specified for this audit, separate from the existing repository tests.
 */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { chromium, webkit, devices } = require(require.resolve('playwright', { paths: [process.cwd(),__dirname] }));
const engine = process.argv[2] || process.env.DIMP_BROWSER || 'chromium';
if (!['chromium','webkit'].includes(engine)) throw Error('Choose chromium or webkit');
const current = process.cwd();
const legacy = process.argv[3] || process.env.HUISMATH_LEGACY_CHECKOUT;
const old = legacy && path.resolve(legacy);
let root = current;
function filesFor(root) {
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const assets = new Set(['/','/index.html']);
for (const [,file] of html.matchAll(/(?:src|href)=["'](?:\.\/)?([\w./-]+\.(?:css|js))(?:\?[^"']*)?["']/g)) {
  if (!file.includes('..') && !file.startsWith('/')) assets.add('/'+file);
}
return assets;
}
const fileMap=new Map([current, ...(old ? [old] : [])].map(r=>[r,filesFor(r)]));
const server=http.createServer((req,res)=>{
  const file = (req.url || '').split('?')[0];
  if (!fileMap.get(root).has(file)) return res.writeHead(404).end();
  const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
  fs.readFile(path.join(root,file==='/' ? 'index.html' : file.slice(1)),(err,data)=>{
    if (err) return res.writeHead(404).end();
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':type+'; charset=utf-8'}).end(data);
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
  // Optional case-insensitive regular expression for quick reruns, e.g. JOURNEY="Review|Upgrade".
  async function journey(name, fn) {
    if(process.env.JOURNEY&&!new RegExp(process.env.JOURNEY,'i').test(name))return;
    const page=await browser.newPage({...devices['iPhone 13'],locale:'nl-NL'});
    page.setDefaultTimeout(24000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    const q=s=>page.locator(s.startsWith('[')?s:'#'+s);
    const text=async s=>(await q(s).innerText()).trim();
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

    await journey('Review before exporting',async({page,q,tab,open,fill,text,settle})=>{
      async function inspect(tag){
        const reviewing=await q('purchaseReviewConfirm').isVisible();
        const hidden=!(await q('scenarioVerdictNew').isVisible());
        const fold=page.locator('summary:visible').filter({hasText:'What if investment returns are different?'}).first();
        if(!await q('sensitivityLowNew').isVisible() && await fold.isVisible() && await fold.isEnabled()) {
          await fold.click();await settle(400);
        }
        if(await q('sensitivityStepNew').isVisible() && await q('sensitivityStepNew').isEnabled()){
          await fill({sensitivityStepNew:1});
        }
        await settle(750);
        const summary=await q('sensitivitySummaryNew').isVisible()?await text('sensitivitySummaryNew'):'';
        const rows=await q('sensitivityBodyNew').locator('tr:visible').allInnerTexts();
        const shortcut=await text('scenarioResultAction');
        const leaks=rows.some(r=>/€/.test(r))||/break-even return at [0-9]/i.test(summary);
        check(tag+'a Review also covers sensitivity outcomes',reviewing&&hidden&&!leaks&&shortcut==='Review assumptions',{reviewing,hidden,summary,rows:rows.length,atFive:rows.find(r=>/^5[,.%]/.test(r))||null});
        if(!await q('exportAssumptionsCsv').isVisible()&&await page.locator('summary:visible').filter({hasText:'Assumption log and CSV'}).count())await open('Assumption log and CSV');
        async function csv(){
          if(!await q('exportAssumptionsCsv').isVisible()||!await q('exportAssumptionsCsv').isEnabled())return {status:'Disabled'};
          const waiting=page.waitForEvent('download');await q('exportAssumptionsCsv').click();
          const stream=await (await waiting).createReadStream();stream.setEncoding('utf8');
          let data='';for await(const chunk of stream)data+=chunk;
          const field=k=>(data.split(/\r?\n/).find(r=>r.startsWith('Decision comparison,'+k+','))||'').split(',')[2]||'';
          return {status:field('Status'),winner:field('Higher modeled wealth'),gap:field('Difference A minus B (EUR)')};
        }
        const pre=await csv();
        check(tag+'b Withhold CSV winner until confirmation',reviewing&&hidden&&pre.status!=='Available'&&!pre.winner&&!pre.gap,pre);
        await q('purchaseReviewConfirm').click();await settle();
        const verdict=(await text('scenarioVerdictNew')).split('\n')[0];
        if(!await q('exportAssumptionsCsv').isVisible())await open('Assumption log and CSV');
        const post=await csv();
        check(tag+'c Confirmed export agrees with visible winner',await q('scenarioVerdictNew').isVisible()&&post.status==='Available'&&post.winner&&(post.winner==='Buy home'?verdict.includes('better off buying than renting and investing'):post.winner==='Rent + invest'&&verdict.includes('better off renting and investing than buying'))&&verdict.includes(eur(Math.abs(Number(post.gap.replace("'",""))))),{verdict,post});
        if(tag==='R1'){
          const cost=await q('scenarioVerdictNew').locator('strong + p').innerText();
          check('R10 First-month cost and budget follow the ten-year verdict',
            cost.includes('€1,732.25')&&cost.includes('before any tax refund')&&
            cost.includes('€82.25 above the €1,650 monthly limit'),{cost});
          const card=await text('strategyAResultNew');
          check('R11 Net worth names its horizon and includes home equity after selling costs',
            card.includes('Estimated net worth after 10 years')&&card.includes('mortgage and selling costs'),{card});
        }
      }
      await tab('purchase');
      await fill({housePrice:320000,ownSavings:30000,purchaseDownPayment:20000,purchaseRate:4,purchaseYears:30,purchaseOwnerMonthly:300,
        purchaseComfortMonthly:1650,grossAnnualIncome:62000,wozValue:320000});
      await open('Purchase costs and rules');await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:29,singleStarterUsed:'no'});
      await tab('scenarios');await q('scenarioSourceImported').check();await fill({scenarioRentNew:650});
      await inspect('R1');
      await q('scenarioSourceFresh').click();await settle();
      await fill({scenarioMonthlyBudgetNew:1650,scenarioBuyPriceNew:320000,scenarioBuyCostsNew:8000,scenarioDownPaymentNew:20000,
        scenarioRentNew:650,scenarioBuyRateNew:4,scenarioBuyYearsNew:30,scenarioStartPortfolioFresh:0,scenarioStartSavingsFresh:30000,
        scenarioStartDebtFresh:0,scenarioIncomeFresh:62000,scenarioWozFresh:320000,scenarioCommonMonthlyInvestmentFresh:0,scenarioOwnerTotalNew:300});
      if(!await q('scenarioTransferTaxModeNew').isVisible())await open('Scenario purchase rules and tax assumptions');
      await fill({scenarioPurchaseQualifyingDebtPctNew:100,scenarioPurchaseHraYearsNew:30,scenarioTransferTaxModeNew:'starter',scenarioBuyerAgeNew:29,scenarioStarterUnusedNew:'no'});
      await inspect('R2');
    });
    await journey('Projection wording and empty mortgage',async({q,fill,open,text,tab,phase})=>{
      await fill({startPortfolio:25000,box3Savings:15000});
      await phase(0,'years',10);
      await open('Advanced Box 3 assumptions');
      await fill({currentTaxRate:10});
      const tax=await text('sBox3Sub');
      check('R8 Name the custom tax rate and projection end',/Custom tax rate 10%/.test(tax)&&/through 2035/.test(tax),{tax});
      await tab('mortgage');
      const payoff=await text('mPayoffSub');
      check('R9 Empty loan asks for balance and term',/balance and remaining term/.test(payoff)&&!/low income|tax credits may/.test(await text('box1CreditDisclosure')),{payoff});
    });
    await journey('Payment destination',async({page,q,phase,fill,text,settle})=>{
      await fill({startPortfolio:25000,box3Savings:15000,annualReturn:0});
      for (const [k,v] of Object.entries({years:1,monthlyInvest:0,annualBonus:2000,bonusDest:'mortgage',mortgageExtra:300}))await phase(0,k,v);
      await settle();
      const info=await text('investmentDeposits');
      const link=page.locator("a[href='#unusedMortgageDestination']");
      await link.tap();await settle(850);
      const target=q('unusedMortgageDestination');
      const visible=await target.isVisible(),active=await page.locator('.tab.active').innerText();
      const inView=await target.evaluate(e=>{const r=e.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight});
      check('R3 Payment destination link opens the setting',visible&&inView&&await target.evaluate(el=>el===document.activeElement),{info,active,visible,inView});
    });
    if(old){
      root=old;
      await journey('Upgrade an existing plan',async({page,q,tab,open,fill,text,value,settle})=>{
        const build=()=>page.evaluate(()=>window.__DIMP_RELEASE_IDENTITY?.buildId);
        const show=async()=>{
          if(await q('planner-tab-purchase').getAttribute('aria-selected')!=='true')await tab('purchase');
          if(!await q('purchaseTransferTaxMode').isVisible())await open('Purchase costs and rules');
        };
        await show();
        await fill({housePrice:460000,ownSavings:60000,purchaseRate:3.8,wozValue:460000,grossAnnualIncome:85000});
        await fill({purchaseTransferTaxMode:'starter',purchaseBuyingWith:'one',purchaseBuyerAShare:60,purchaseBuyerAAge:32,purchaseBuyerBAge:36,purchaseJointTaxProfile:'single-allocation',purchaseAppraisedValue:460000,purchaseDownPayment:45000,purchaseNhgMode:'standard',purchaseOwnerMonthly:300,purchaseNhgFee:1660});
        const snap=async()=>({build:await build(),answer:await value('purchaseBuyerAUsed'),tax:await value('purchaseTransferTax'),cash:await text('planContext'),loan:await text('purchaseLoan')});
        const before=await snap();await settle(1250);
        root=current;await page.reload({timeout:90000});await settle(850);await show();
        const after=await snap();
        if(await q('purchaseBuyerBUsed').isVisible()||await page.locator('label[for="purchaseBuyerBUsed"]').isVisible())throw Error('Irrelevant buyer question is visible');
        if(before.build===after.build||Number(await value('housePrice').then(v=>v.replace(/[., ]/g,'')))!==460000)throw Error('Verify checkout versions and saved plan');
        check('R4 Reconfirm an old implicit exemption answer before computing',after.answer!=='no'&&after.tax===''&&after.loan==='Unavailable',{before,after});
        await fill({purchaseBuyerAUsed:'no'});await settle(1250);await page.reload();await settle(850);await show();const no=await snap();
        await fill({purchaseBuyerAUsed:'yes'});const yes=await snap();
        check('R5 Explicit answers update the cash requirement',Number(no.tax)===3680&&Number(yes.tax)===9200&&no.cash.includes(eur(1660))&&yes.cash.includes(eur(3860)),{no,yes});
      });
      root=current;
    }else console.log('SKIP R4, R5 and R6. Supply a local b94dfde directory as the second argument.');
    for(const upgrade of (old?[true,false]:[false])){
      root=upgrade?old:current;
      await journey(upgrade?'Upgrade a savings-only plan':'Current savings-only plan',async({page,q,tab,open,fill,text,value,settle})=>{
        await fill({startPortfolio:7000});await settle(1250);
        const build=()=>page.evaluate(()=>window.__DIMP_RELEASE_IDENTITY?.buildId);
        const before=await build();
        root=current;await page.reload({timeout:90000});await settle(850);
        const after=await build();
        if((before!==after)!==upgrade || Number((await value('startPortfolio')).replace(/[., ]/g,''))!==7000)throw Error('Check the saved investment and version');
        await tab('purchase');await fill({housePrice:320000,ownSavings:30000,purchaseDownPayment:20000});
        if(!await q('purchaseTransferTaxMode').isVisible())await open('Purchase costs and rules');
        await fill({purchaseTransferTaxMode:'starter',purchaseStarterAge:29});
        const answer=await value('singleStarterUsed'),tax=await value('purchaseTransferTax'),loan=await text('purchaseLoan');
        check((upgrade?'R6 Upgrade':'R7 Reload')+' No implied buyer answer from an investment-only session',answer!=='no'&&tax===''&&loan==='Unavailable',{before,after,answer,tax,loan});
      });
      root=current;
    }
  } finally {await browser.close()}
  console.log(engine,counts);
  if(counts.FAIL||counts.ERROR)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
