(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.InputIntegrity=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';

const OPTIONAL_IDS=new Set([
  'firstJan1Portfolio','firstJan1Savings','firstJan1Debt',
  'scenarioPurchaseAppraisedValueNew','scenarioBuyWozNew','scenarioDpWozNew','scenarioGroundRentNotaryNew'
]);

function parseFinite(value){
  if(value===null||value===undefined||String(value).trim()==='')return{valid:false,code:'required',value:null};
  const number=Number(String(value).trim().replace(/,/g,'.'));
  return Number.isFinite(number)?{valid:true,code:null,value:number}:{valid:false,code:'not-finite',value:null};
}

function bound(control,name){
  const raw=control?.dataset?.[`flex${name}`]??control?.getAttribute?.(name.toLowerCase());
  if(raw===null||raw===undefined||raw==='')return null;
  const parsed=Number(raw);
  return Number.isFinite(parsed)?parsed:null;
}

function numericControl(control){
  const type=String(control?.type||'').toLowerCase();
  return type==='number'||control?.dataset?.flexNumber==='1';
}

function hiddenByMode(control){
  return Boolean(control?.disabled||control?.hidden||control?.classList?.contains('hidden')||control?.closest?.('.hidden'));
}

function controlLabel(control){
  if(!control)return'Input';
  const id=control.id;
  const explicit=id&&typeof document!=='undefined'?document.querySelector(`label[for="${id}"]`)?.textContent:null;
  return String(explicit||control.getAttribute?.('aria-label')||control.closest?.('.field,div')?.querySelector?.('label')?.textContent||id||control.dataset?.field||'Input').trim();
}

// The fixed period and its replacement rate are one optional assumption.
// Read the active loan only. Preserve invalid drafts on import so the receiving
// form can explain what needs correction instead of assuming a fixed rate.
const rateFields={
  mort:['mortYears','mortFixedRateMonths','mortResetRate'],
  purchase:['purchaseYears','purchaseFixedRateMonths','purchaseResetRate'],
  scenario:['scenarioMortgageYearsFresh','scenarioFixedRateMonthsFresh','scenarioResetRateFresh'],
  'buy-rent':['scenarioBuyYearsNew','scenarioBuyFixedRateMonthsNew','scenarioBuyResetRateNew'],
  downpayment:['scenarioDpYearsNew','scenarioDpFixedRateMonthsNew','scenarioDpResetRateNew']
};
function installRateChange(scope){
  const [term,months,rate]=rateFields[scope],anchor=document.getElementById(term)?.closest('.field')?.parentElement;
  if(!anchor||document.getElementById(months))return;
  const source=id=>scope==='scenario'?` <span class="scenario-source-tag" data-source-for="${id}"></span>`:'';
  const prefix={purchase:'New loan',mort:'Existing loan',scenario:'Scenario','buy-rent':'Buy vs rent',downpayment:'Down payment'}[scope];
  anchor.insertAdjacentHTML('afterend',`<details class="inner-fold"><summary>Will your interest rate change in the future? (optional)</summary>
    <div class="inner-fold-body"><p class="subsection-copy">Leave both blank for a constant rate. Enter 120 months for a change after 10 years. Payments then use the outstanding balance and remaining term. The new rate is an assumption.</p>
    <div class="grid2"><div class="field"><label for="${months}">${prefix} · months at the initial rate${source(months)}</label><input id="${months}" type="number" min="1" step="1" data-rate-partner="${rate}" data-rate-term="${term}"></div>
    <div class="field"><label for="${rate}">${prefix} · new nominal annual rate %${source(rate)}</label><input id="${rate}" type="number" min="0" max="20" step="0.01" data-rate-partner="${months}"></div></div></div></details>`);
}
function mortgageRateChange(scope=document.getElementById('mortgageMode')?.value==='purchase'?'purchase':'mort'){
  const [,months,rate]=rateFields[scope];
  const value=id=>document.getElementById(id)?.value.trim()||'';
  const fixed=value(months),next=value(rate);
  if(!fixed&&!next)return{};
  return{fixedRateMonths:parseFinite(fixed).value??fixed,resetRatePct:parseFinite(next).value??next};
}

function validMortgageRateChange(scope){
  return rateFields[scope].slice(1).every(id=>validateControl(document.getElementById(id)).valid);
}

function validateControl(control,{optionalIds=OPTIONAL_IDS}={}){
  if(!numericControl(control)||hiddenByMode(control))return{valid:true,skipped:true,control,value:null,errors:[]};
  const partner=control.dataset?.ratePartner;
  const optional=partner?!document.getElementById(partner)?.value.trim():control.dataset?.optional==='true'||optionalIds.has(control.id);
  const parsed=parseFinite(control.value);
  const label=controlLabel(control);
  const errors=[];
  if(!parsed.valid){
    if(!(optional&&parsed.code==='required'))errors.push({control,id:control.id||null,label,code:parsed.code,message:parsed.code==='required'?`${label} is required.`:`${label}: enter a number such as 5000 without the € sign.`});
  }else{
    const min=bound(control,'Min'),max=bound(control,'Max');
    if(control.dataset?.rateTerm){
      const term=parseFinite(document.getElementById(control.dataset.rateTerm)?.value).value;
      if(!Number.isInteger(parsed.value)||(term>0&&parsed.value>=Math.round(term*12)))errors.push({control,id:control.id,label,code:'fixed-period',message:'Enter a whole number of months shorter than the mortgage term.'});
    }
    if(min!==null&&parsed.value<min)errors.push({control,id:control.id||null,label,code:'min',message:`${label} must be at least ${min}.`});
    if(max!==null&&parsed.value>max)errors.push({control,id:control.id||null,label,code:'max',message:`${label} must be no more than ${max}.`});
  }
  return{valid:errors.length===0,skipped:false,control,value:errors.length?null:parsed.value,errors};
}

function uniqueControls(controls){return[...new Set(Array.from(controls||[]).filter(Boolean))];}

function showFieldError(control,error){
  if(!control.ownerDocument||!control.parentElement||control.type==='hidden')return;
  const id=control.id||('phase-'+control.dataset.i+'-'+control.dataset.field);
  const key=id+'-fieldError';
  let note=control.ownerDocument.getElementById(key);
  if(!error){if(note)note.hidden=true;return;}
  if(!note){
    note=control.ownerDocument.createElement('p');
    note.className='inline field-error';note.id=key;
    control.after(note);
    const refs=new Set((control.getAttribute('aria-describedby')||'').split(' ').filter(Boolean));
    refs.add(key);
    control.setAttribute('aria-describedby',[...refs].join(' '));
  }
  let message=error.message;
  if(['hraRemainingYears','scenarioHraYearsFresh','scenarioPurchaseHraYearsNew'].includes(id))message='Enter a number of years from 0 to 30.';
  else if(['qualifyingBox1DebtPct','scenarioQualifyingDebtFresh','scenarioPurchaseQualifyingDebtPctNew'].includes(id))message='Enter a percentage from 0 to 100.';
  else if(error.code==='required')message=id==='scenarioCommonMonthlyInvestmentFresh'?'Enter your monthly investment or 0 if you have none.':'Please enter a value.';
  else if(error.code==='min'||error.code==='max')message='Enter a number '+(error.code==='min'?'of at least '+bound(control,'Min'):'no higher than '+bound(control,'Max'))+'.';
  else if(error.code!=='fixed-period')message='Enter a number without a currency sign.';
  if(note.textContent!==message)note.textContent=message;
  note.hidden=false;
}

function validateControls(controls,options={}){
  const results=uniqueControls(controls).map(control=>validateControl(control,options));
  const errors=results.flatMap(result=>result.errors);
  results.forEach(result=>{
    const control=result.control,show=options.showError?.(control)??true;
    const invalid=show&&result.errors.length>0;
    if(!control?.setAttribute)return;
    if(invalid)control.setAttribute('aria-invalid','true');else control.removeAttribute('aria-invalid');
    control.classList?.toggle('input-invalid',invalid);
    showFieldError(control,show?result.errors[0]:null);
  });
  return{valid:errors.length===0,errors,values:Object.fromEntries(results.filter(result=>!result.skipped&&result.valid&&result.control?.id).map(result=>[result.control.id,result.value]))};
}

function controlsInRoots(roots){
  if(typeof document==='undefined')return[];
  return uniqueControls(Array.from(roots||[]).flatMap(root=>{
    const element=typeof root==='string'?document.querySelector(root):root;
    return element?[...element.querySelectorAll('input')]:[];
  }));
}

function validateRoots(roots,options={}){return validateControls(controlsInRoots(roots),options);}

function controlsById(ids){
  if(typeof document==='undefined')return[];
  return Array.from(ids||[],id=>document.getElementById(id)).filter(Boolean);
}

function validateIds(ids,options={}){return validateControls(controlsById(ids),options);}

function summary(report){
  if(report?.valid)return'';
  const messages=(report?.errors||[]).map(error=>error.message);
  return `Results unavailable. ${messages.slice(0,3).join(' ')}${messages.length>3?` ${messages.length-3} more input${messages.length-3===1?' is':'s are'} invalid.`:''}`;
}

return{installRateChange,mortgageRateChange,validMortgageRateChange,OPTIONAL_IDS,parseFinite,numericControl,hiddenByMode,validateControl,validateControls,controlsInRoots,validateRoots,controlsById,validateIds,summary};
});
