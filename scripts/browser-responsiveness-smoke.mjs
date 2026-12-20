import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, devices } from 'playwright';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};

function delay(ms){return new Promise(resolve=>setTimeout(resolve,ms));}

const server=http.createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
    const file=path.resolve(ROOT,relative);
    if(!file.startsWith(ROOT+path.sep))throw new Error('Invalid path');
    const info=await stat(file);
    if(!info.isFile())throw new Error('Not a file');
    const body=await readFile(file);
    res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
    res.end(body);
  }catch(_error){
    res.writeHead(404,{'content-type':'text/plain; charset=utf-8'});
    res.end('Not found');
  }
});

await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {port}=server.address();
const browserName=process.env.DIMP_BROWSER==='webkit'?'webkit':'chromium';
const engine=browserName==='webkit'?webkit:chromium;
const deviceName=process.env.DIMP_DEVICE||'';
const device=deviceName&&devices[deviceName]?devices[deviceName]:{};
const browser=await engine.launch({headless:true});
const context=await browser.newContext({...device});

await context.addInitScript(()=>{
  const NativeMutationObserver=window.MutationObserver;
  window.__r65MutationCallbacks=0;
  window.MutationObserver=class CountingMutationObserver extends NativeMutationObserver{
    constructor(callback){
      super((records,observer)=>{
        window.__r65MutationCallbacks++;
        return callback(records,observer);
      });
    }
  };

});

const page=await context.newPage();
const pageErrors=[];
const externalRequests=[];
page.on('pageerror',error=>pageErrors.push(String(error?.stack||error)));
page.on('request',request=>{
  let host='';
  try{host=new URL(request.url()).hostname;}catch{host='';}
  if(host&&host!=='127.0.0.1'&&host!=='localhost')externalRequests.push(request.url());
});
await page.route(/^https:\/\//,route=>route.abort());
page.setDefaultTimeout(15000);

async function responsivePing(label){
  const result=await Promise.race([
    page.evaluate(()=>new Promise(resolve=>setTimeout(()=>resolve({
      version:document.getElementById('modelVersion')?.textContent||'',
      callbacks:window.__r65MutationCallbacks||0,
      phases:document.getElementById('phaseList')?.children.length||0,
      scenario:document.getElementById('comparisonType')?.value||'',
      globalSwitchVisible:Boolean(document.getElementById('viewDensityBar')&&getComputedStyle(document.getElementById('viewDensityBar')).display!=='none'),
      globalBannerVisible:Boolean(document.getElementById('advancedStateSummary')&&getComputedStyle(document.getElementById('advancedStateSummary')).display!=='none'),
      box3Fold:Boolean(document.getElementById('r65Box3Advanced')),
      mortgageFold:Boolean(document.getElementById('r65MortgageAdvanced')),
      scenarioFold:Boolean(document.getElementById('r65ScenarioAdvanced')),
      howFold:Boolean(document.getElementById('r65ScenarioHow')),
      saveText:document.getElementById('plannerSaveStatus')?.textContent||'',
      scenarioReturn:document.getElementById('scenarioReturnNew')?.value||'',
      sourceMode:document.querySelector('input[name="scenarioDataSource"]:checked')?.value||'',
      sourceStatus:document.getElementById('scenarioSourceStatus')?.textContent||''
    }),100))),
    delay(5000).then(()=>{throw new Error(`${label}: browser main thread did not answer within 5 seconds`);})
  ]);
  if(!result.version.includes('R6.6'))throw new Error(`${label}: wrong model version: ${result.version}`);
  if(result.phases<1)throw new Error(`${label}: phase UI did not initialize`);
  if(result.callbacks>1000)throw new Error(`${label}: excessive MutationObserver callbacks (${result.callbacks})`);
  if(result.globalSwitchVisible||result.globalBannerVisible)throw new Error(`${label}: obsolete global density UI is visible`);
  if(!result.box3Fold||!result.mortgageFold||!result.scenarioFold||!result.howFold)throw new Error(`${label}: one or more local assumption folds are missing`);
  return result;
}

const HEADER_LINE='Planning estimates only, not financial, tax or mortgage advice. Your financial inputs are calculated and saved locally in your browser.';
const HEADER_DETAILS='Rules simplified, as of 14 Nov 2026. Your inputs are stored only in this browser (localStorage). They are not sent to us or to anyone else. The downloaded file can run offline. On GitHub Pages, GitHub records the IP address of every visitor for security. See the GitHub Privacy Statement. Other hosts and preview services may log your IP address and page requests under their own privacy policies. "Clear saved plan" deletes everything this planner saved in this browser.';
const FOOTER_RULES='2026 rules verified 14 Nov 2026';

async function assertHeaderVisible(label){
  const result=await page.evaluate(({line,details,footer})=>{
    const shown=(el,box)=>{
      const style=getComputedStyle(el);
      const api=typeof el.checkVisibility==='function'?el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):true;
      return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>0&&box.width>0&&box.height>0&&api;
    };
    const trust=document.getElementById('headerTrustLine');
    const button=document.getElementById('headerTrustInfo');
    const panel=document.getElementById('headerTrustPanel');
    const rules=document.getElementById('modelVersion');
    const status=document.getElementById('plannerSaveStatus');
    if(!trust||!button||!panel||!rules||!status)return{ok:false,reason:'missing'};
    rules.scrollIntoView({block:'center'});
    const trustBox=trust.getBoundingClientRect(),buttonBox=button.getBoundingClientRect(),rulesBox=rules.getBoundingClientRect();
    const trustText=(trust.textContent||'').replace(/\s+/g,' ').trim();
    const panelText=(panel.textContent||'').replace(/\s+/g,' ').trim();
    const statusText=(status.textContent||'').replace(/\s+/g,' ').trim();
    const sameLine=button.parentElement?.id==='headerNotAdvice'&&buttonBox.bottom>trustBox.top&&buttonBox.top<trustBox.bottom+buttonBox.height;
    return{
      ok:shown(trust,trustBox)&&trustText===line&&shown(button,buttonBox)&&buttonBox.width>=24&&buttonBox.height>=24&&sameLine&&panelText===details&&panel.getAttribute('aria-hidden')!=='true'&&getComputedStyle(panel).display!=='none'&&button.getAttribute('aria-expanded')==='false'&&!button.hasAttribute('title')&&!panel.hasAttribute('title')&&(rules.textContent||'').includes(footer)&&shown(rules,rulesBox)&&statusText==='New plan'&&!/saved/i.test(statusText),
      trustText,panelText,buttonBox:{width:buttonBox.width,height:buttonBox.height},expanded:button.getAttribute('aria-expanded'),status:statusText,footer:(rules.textContent||'').trim(),rulesBox:{width:rulesBox.width,height:rulesBox.height}
    };
  },{line:HEADER_LINE,details:HEADER_DETAILS,footer:FOOTER_RULES});
  if(!result.ok)throw new Error(`${label}: header is not visible as approved: ${JSON.stringify(result)}`);
  const snapshot=await page.locator('header').ariaSnapshot();
  if(!snapshot.includes('Rules simplified, as of 14 Nov 2026.'))throw new Error(`${label}: info text is missing from the accessibility tree: ${snapshot}`);
  if(!snapshot.includes('not sent to us or to anyone else'))throw new Error(`${label}: privacy detail is missing from the accessibility tree: ${snapshot}`);
}

async function exerciseHeaderInfo(label){
  const button=page.locator('#headerTrustInfo');
  const panel=page.locator('#headerTrustPanel');
  await button.hover();
  if(await button.getAttribute('aria-expanded')!=='false')throw new Error(`${label}: info opened on hover`);
  await button.click();
  if(await button.getAttribute('aria-expanded')!=='true')throw new Error(`${label}: click did not open the info panel`);
  const opened=await panel.evaluate(el=>{
    const style=getComputedStyle(el),box=el.getBoundingClientRect();
    const api=typeof el.checkVisibility==='function'?el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):true;
    return style.display!=='none'&&style.visibility!=='hidden'&&box.height>8&&api&&el.classList.contains('is-open');
  });
  if(!opened)throw new Error(`${label}: opened info panel is not visible`);
  if((await panel.textContent()).replace(/\s+/g,' ').trim()!==HEADER_DETAILS)throw new Error(`${label}: opened info panel text changed`);
  await page.keyboard.press('Escape');
  if(await button.getAttribute('aria-expanded')!=='false')throw new Error(`${label}: Escape did not close the info panel`);
  if(await page.evaluate(()=>document.activeElement?.id)!=='headerTrustInfo')throw new Error(`${label}: Escape did not return focus to the info button`);
  await page.keyboard.press('Enter');
  if(await button.getAttribute('aria-expanded')!=='true')throw new Error(`${label}: Enter did not open the info panel`);
  await page.keyboard.press('Escape');
  await page.keyboard.press(' ');
  if(await button.getAttribute('aria-expanded')!=='true')throw new Error(`${label}: Space did not open the info panel`);
  await page.keyboard.press('Escape');
}

async function assertExampleReturnsLink(label,activate){
  await activate();
  const state=await page.evaluate(()=>{
    const shown=el=>{
      if(!el)return {ok:false,reason:'missing'};
      const style=getComputedStyle(el),box=el.getBoundingClientRect();
      return {ok:style.display!=='none'&&box.width>0&&box.height>0,display:style.display,width:box.width,height:box.height};
    };
    const labelEl=document.getElementById('exampleReturns');
    const card=labelEl?.closest('.card');
    return {
      tab:document.querySelector('.tab[data-tab="scenarios"]')?.classList.contains('active')===true,
      active:document.activeElement?.id||'',
      legacy:card?.classList.contains('scenario-legacy-hidden')===true,
      card:shown(card),
      low:shown(document.getElementById('scenarioRate1')),
      middle:shown(document.getElementById('scenarioRate2')),
      high:shown(document.getElementById('scenarioRate3'))
    };
  });
  if(!state.tab)throw new Error(`${label}: Scenarios tab is not active`);
  if(state.active!=='exampleReturns')throw new Error(`${label}: focus is ${JSON.stringify(state.active)}`);
  if(state.legacy)throw new Error(`${label}: Example returns card is still marked legacy-hidden`);
  for(const key of ['card','low','middle','high']){
    if(!state[key].ok)throw new Error(`${label}: ${key} is not visible ${JSON.stringify(state[key])}`);
  }
}

async function assertControlVisible(id){
  const state=await page.evaluate(elementId=>{
    const el=document.getElementById(elementId);
    if(!el)return{ok:false,reason:'missing'};
    let node=el;
    while(node){
      if(node.tagName==='DETAILS')node.open=true;
      node=node.parentElement;
    }
    const style=getComputedStyle(el);
    const box=el.getBoundingClientRect();
    const label=document.querySelector(`label[for="${elementId}"]`)?.textContent||'';
    return{ok:style.display!=='none'&&style.visibility!=='hidden'&&box.width>0&&box.height>0,label,display:style.display,width:box.width,height:box.height};
  },id);
  if(!state.ok)throw new Error(`#${id} is not visible ${JSON.stringify(state)}`);
  return state.label;
}

async function assertErfpachtAndRulingInputs(){
  await page.locator('.tab[data-tab="scenarios"]').click();
  await page.locator('#scenarioOwnerItemizedNew').check();
  const labels={
    scenarioGroundLeaseNew:'Annual land lease payment (erfpacht, €)',
    scenarioGroundRentBoughtOffNew:'Has the ground rent been paid in advance?',
    scenarioGroundRentPerpetualNew:"Does the lease run forever, regardless of who owns it?",
    scenarioGroundRentNotaryNew:'Land lease value calculated by your notary (€)',
    scenarioNotaryTransferDateNew:'Expected date of ownership transfer (levering)'
  };
  for(const [id,expected] of Object.entries(labels)){
    const actual=await assertControlVisible(id);
    if(actual!==expected)throw new Error(`#${id} label is ${JSON.stringify(actual)}`);
  }
  await page.locator('#scenarioOwnerItemizedNew').uncheck();
  await page.waitForFunction(()=>document.getElementById('scenarioOwnerTotalNew')?.disabled!==true);
  await page.locator('.tab[data-tab="mortgage"]').click();
  const masters=await assertControlVisible('under30Masters');
  if(masters!=="Under 30 with a Dutch or equivalent foreign master’s")throw new Error(`master's toggle label is ${JSON.stringify(masters)}`);
  await page.locator('.tab[data-tab="investment"]').click();
}

async function assertSavedStatus(label){
  await page.waitForFunction(()=>document.getElementById('plannerSaveStatus')?.dataset.saveState==='saved');
  const status=page.locator('#plannerSaveStatus');
  const visible=await status.locator('[aria-hidden="true"]').textContent();
  if(visible!=='✓ Saved')throw new Error(`${label}: visible save status is ${JSON.stringify(visible)}`);
  const name=await status.evaluate(el=>{
    const hidden=[...el.querySelectorAll('[aria-hidden="true"]')].map(node=>node.textContent).join('');
    const accessible=[...el.childNodes].filter(node=>!(node instanceof Element)||node.getAttribute('aria-hidden')!=='true').map(node=>node.textContent||'').join('').replace(/\s+/g,' ').trim();
    return{accessible,hidden,label:el.getAttribute('aria-label'),title:el.querySelector('[aria-hidden="true"]')?.title||''};
  });
  if(name.accessible!=='Saved in this browser')throw new Error(`${label}: save accessible text is ${JSON.stringify(name)}`);
  if(name.label)throw new Error(`${label}: save status must not use an aria-label`);
  if(!/^\d{2}:\d{2}$/.test(name.title))throw new Error(`${label}: save time tooltip missing: ${JSON.stringify(name)}`);
  await page.getByRole('status',{name:'Saved in this browser'}).waitFor();
}

try{
  await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('phaseList')?.children.length>=1&&document.getElementById('r65ScenarioAdvanced')&&document.getElementById('plannerStorageBar'));
  await delay(750);
  await page.setViewportSize({width:1280,height:800});
  await assertHeaderVisible('desktop');
  await exerciseHeaderInfo('desktop');
  await page.setViewportSize({width:390,height:844});
  await assertHeaderVisible('mobile');
  for(const width of [320,390,440]){
    await page.setViewportSize({width,height:844});
    const nav=await page.locator('.plan-actions').evaluate(el=>({
      height:el.getBoundingClientRect().height,
      buttons:[...el.querySelectorAll('button')].map(button=>({
        height:button.offsetHeight,overflow:button.scrollHeight-button.clientHeight
      }))
    }));
    if(nav.height>124||nav.buttons.length!==4||nav.buttons.some(b=>b.height<44||b.height>58||b.overflow>1))
      throw new Error('Mobile planning buttons overflow at '+width+'px: '+JSON.stringify(nav));
  }
  await page.setViewportSize({width:390,height:844});
  await exerciseHeaderInfo('mobile');
  await page.setViewportSize({width:1280,height:800});
  const initial=await responsivePing('initial load');
  await assertExampleReturnsLink('click',async()=>{await page.locator('#exampleReturnsLink').click();});
  await page.locator('.tab[data-tab="investment"]').click();
  await page.locator('#exampleReturnsLink').focus();
  await assertExampleReturnsLink('Enter',async()=>{await page.keyboard.press('Enter');});
  await page.locator('.tab[data-tab="investment"]').click();
  await assertErfpachtAndRulingInputs();

  await page.locator('#annualReturn').fill('7');
  await page.locator('#annualReturn').dispatchEvent('input');
  await assertSavedStatus('after save');
  await page.setViewportSize({width:390,height:844});
  await assertSavedStatus('after save mobile');
  await page.setViewportSize({width:1280,height:800});
  const beforeImport=await responsivePing('planner edit before scenario import');
  if(beforeImport.sourceMode)throw new Error(`scenario selected a data source silently: ${beforeImport.sourceMode}`);

  await page.locator('.tab[data-tab="scenarios"]').click();
  await page.locator('#scenarioSourceImported').check();
  await page.waitForFunction(()=>document.getElementById('scenarioReturnNew')?.value==='7');
  const imported=await responsivePing('explicit planner snapshot');
  if(imported.sourceMode!=='imported'||!/Figures copied from your plan/i.test(imported.sourceStatus))throw new Error(`scenario import was not explicit: ${JSON.stringify(imported)}`);
  await page.selectOption('#comparisonType','mortgage-invest');
  await page.locator('#scenarioExtraMonthlyNew').fill('500');
  await page.locator('#scenarioOwnerTotalNew').fill('491.33');
  await delay(500);
  const scenario=await responsivePing('scenario rerender');

  await page.locator('#r65ScenarioAdvanced > summary').click();
  await page.locator('#r65ScenarioHow > summary').click();
  await delay(500);
  const localFolds=await responsivePing('local advanced folds');

  await page.locator('.tab[data-tab="mortgage"]').click();
  await page.locator('#r65MortgageAdvanced > summary').click();
  await delay(300);
  const mortgage=await responsivePing('mortgage assumptions fold');

  for(const [goal,heading,field] of [
    ['purchase','Home purchase plan','housePrice'],
    ['mortgage','Existing mortgage plan','mortBalance'],
    ['purchase','Home purchase plan','housePrice']
  ]){
    await page.locator('#planner-tab-'+goal).click();
    await page.locator('#'+field).waitFor({state:'visible'});
    if(await page.locator('#mortgageMode').isVisible() ||
       await page.locator('#mortgagePlanHeading').innerText()!==heading)
      throw new Error('Unexpected mortgage controls or heading for '+goal);
  }
  await page.locator('#housePrice').fill('580000');
  await page.locator('#housePrice').dispatchEvent('change');
  await page.locator('#purchaseCostDetails').evaluate(el=>{el.open=true;});
  await page.locator('#purchaseTransferTaxMode').selectOption('starter');
  await page.locator('#purchaseNotaryTransferDate').fill('2026-06-15');
  await page.locator('#purchaseNotaryTransferDate').dispatchEvent('input');
  await page.locator('#purchaseNotaryTransferDate').dispatchEvent('change');
  await page.waitForFunction(()=>Number(document.getElementById('purchaseTransferTax')?.value)>=11600);
  const beforeTax=await page.locator('#purchaseTransferTax').inputValue();
  await page.locator('#purchaseNotaryTransferDate').fill('2027-01-15');
  await page.locator('#purchaseNotaryTransferDate').dispatchEvent('input');
  await page.locator('#purchaseNotaryTransferDate').dispatchEvent('change');
  await page.waitForFunction(()=>Number(document.getElementById('purchaseTransferTax')?.value)===0);
  const afterTax=await page.locator('#purchaseTransferTax').inputValue();
  if(Number(beforeTax)<11600||Number(afterTax)!==0)throw new Error(`starter transfer-date refresh failed: ${beforeTax} -> ${afterTax}`);

  if(pageErrors.length)throw new Error(`Browser page errors:\n${pageErrors.join('\n\n')}`);
  if(externalRequests.length)throw new Error(`Third-party requests:\n${externalRequests.join('\n')}`);
  await page.evaluate(()=>localStorage.setItem('dutch-investment-mortgage-planner:r6',JSON.stringify({kind:'dimp.planner-state.v2',schema:2,savedAt:'2026-10-27T12:00:00.000Z',controls:{},meta:{}})));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('plannerSaveStatus')?.textContent==='Previous plan restored');
  const restored=await page.locator('#plannerSaveStatus').textContent();
  if(/✓ Saved|Saved in this browser/.test(restored||''))throw new Error(`Restored plan was labelled saved: ${restored}`);
  console.log(JSON.stringify({release:'R6.6',responsive:true,initial,beforeImport,imported,scenario,localFolds,mortgage,pageErrors:0,externalRequests:0},null,2));
  console.log('R6.6 Chromium interface and responsiveness smoke test passed.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
