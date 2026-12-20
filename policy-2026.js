(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.Policy2026=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';

function deepFreeze(value){
  if(!value||typeof value!=='object'||Object.isFrozen(value))return value;
  Object.getOwnPropertyNames(value).forEach(key=>deepFreeze(value[key]));
  return Object.freeze(value);
}

const TAX_YEAR=2026;
const EFFECTIVE_FROM='2026-01-01';
const LAST_VERIFIED_AT='2026-11-14';
const MAX_POLICY_VERIFIED_AGE_DAYS=365;
const BOX3_LEGISLATION_VERIFIED_AT='2026-12-17';

const SOURCES=deepFreeze({
  generalCreditPreAow:{
    sourceTitle:'Tabel algemene heffingskorting 2026',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/algemene_heffingskorting/tabel-algemene-heffingskorting-2026',
    authority:'Belastingdienst',
    lastVerifiedAt:'2026-12-18'
  },
  box1Rates:{
    sourceTitle:'Box 1: uitleg en tarieven',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/boxen_en_tarieven/box_1/box_1',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  ownHomeDeductionAdjustment:{
    sourceTitle:'Tariefsaanpassing eigen woning',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/nl/koopwoning/content/tariefsaanpassing-eigen-woning',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  ownHomeAdjustmentLegislation:{
    sourceTitle:'Memorie van toelichting Wet maatregelen woningmarkt 2014',
    sourceUrl:'https://zoek.officielebekendmakingen.nl/kst-33756-3.html',
    authority:'Tweede Kamer der Staten-Generaal',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  mortgageInterestDeduction:{
    sourceTitle:'Heb ik recht op hypotheekrenteaftrek?',
    sourceUrl:'https://www.rijksoverheid.nl/vraag-en-antwoord/huis-kopen/hypotheekrenteaftrek',
    authority:'Rijksoverheid',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  eigenwoningforfait:{
    sourceTitle:'Eigenwoningforfait - wat is het en hoe bereken ik het?',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/nl/koopwoning/content/hoe-werkt-eigenwoningforfait',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  hillen:{
    sourceTitle:'Geen of een kleine eigenwoningschuld (Wet Hillen)',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/woning/eigenwoningforfait/geen_of_een_kleine_eigenwoningschuld/',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  box3:{
    sourceTitle:'Hoe is het box 3-inkomen op mijn voorlopige aanslag 2026 berekend?',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/nl/box-3/content/berekening-box-3-inkomen-2026',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  futureBox3ProposalStatus:{
    sourceTitle:'Wet werkelijk rendement box 3 (36.748)',
    sourceUrl:'https://www.eerstekamer.nl/wetsvoorstel/36748_wet_werkelijk_rendement_box',
    authority:'Eerste Kamer der Staten-Generaal',
    lastVerifiedAt:BOX3_LEGISLATION_VERIFIED_AT
  },
  futureBox3NovelleStatus:{
    sourceTitle:'Novelle uitbreiding vermogenswinstbelasting box 3 (37.053)',
    sourceUrl:'https://www.eerstekamer.nl/wetsvoorstel/37053_novelle_uitbreiding',
    authority:'Eerste Kamer der Staten-Generaal',
    lastVerifiedAt:BOX3_LEGISLATION_VERIFIED_AT
  },
  taxPlan2027Status:{
    sourceTitle:'Belastingplan 2027 (37.022)',
    sourceUrl:'https://www.eerstekamer.nl/wetsvoorstel/37022_belastingplan_2027',
    authority:'Eerste Kamer der Staten-Generaal',
    lastVerifiedAt:BOX3_LEGISLATION_VERIFIED_AT
  },
  futureBox3NovelleAdoptedText:{
    sourceTitle:'Novelle uitbreiding vermogenswinstbelasting box 3 (37.053), adopted bill, Article VII',
    sourceUrl:'https://www.eerstekamer.nl/behandeling/20261112/gewijzigd_voorstel_van_wet',
    authority:'Eerste Kamer der Staten-Generaal',
    lastVerifiedAt:BOX3_LEGISLATION_VERIFIED_AT
  },
  transferTax:{
    sourceTitle:'Het tarief van de overdrachtsbelasting',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/woning/overdrachtsbelasting/tarieven_overdrachtsbelasting/',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  starterExemption:{
    sourceTitle:'Wanneer kunt u de startersvrijstelling krijgen (overdrachtsbelasting)?',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/woning/overdrachtsbelasting/startersvrijstelling/startersvrijstelling',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  starterExemption2027:{
    sourceTitle:'Stcrt. 2025, 40375',
    sourceUrl:'https://zoek.officielebekendmakingen.nl/stcrt-2025-40375.html',
    authority:'Staatscourant',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  nhg:{
    sourceTitle:'NHG-grens in 2026 vastgesteld op € 470.000',
    sourceUrl:'https://www.nhg.nl/nhg-actueel/nhg-grens-in-2026-vastgesteld-op-470000/',
    authority:'Nationale Hypotheek Garantie',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  nhg2027:{
    sourceTitle:'NHG-grens in 2027 naar € 500.000',
    sourceUrl:'https://www.nhg.nl/nhg-actueel/nhg-grens-in-2027-naar-500000-euro',
    authority:'Nationale Hypotheek Garantie',
    lastVerifiedAt:'2026-11-14'
  },
  ltv:{
    sourceTitle:'Hoeveel kan ik maximaal lenen voor mijn koopwoning?',
    sourceUrl:'https://www.rijksoverheid.nl/vraag-en-antwoord/huis-kopen/maximaal-bedrag-lenen-koopwoning',
    authority:'Rijksoverheid',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  thirtyPercentRuling:{
    sourceTitle:'Inhoud van de expatregeling',
    sourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/internationaal/personeel/u_bent_niet_in_nederland_gevestigd_loonheffingen_inhouden/als_u_loonheffingen_gaat_inhouden/extraterritoriale_kosten_en_de_30procentregeling/inhoud_van_de_regeling/',
    authority:'Belastingdienst',
    lastVerifiedAt:LAST_VERIFIED_AT
  },
  thirtyPercentRulingWntNorm:{
    sourceTitle:'Stcrt. 2025, 27439',
    sourceUrl:'https://zoek.officielebekendmakingen.nl/stcrt-2025-27439.html',
    authority:'Staatscourant',
    lastVerifiedAt:LAST_VERIFIED_AT
  }
});

const VALUES=deepFreeze({
  taxYear:TAX_YEAR,
  box1:{
    generalCreditPreAow:{maximum:3115,phaseOutStart:29736,phaseOutEnd:78426,phaseOutRate:.06398},
    preAowBrackets:[
      {lower:0,upper:38883,rate:.3575},
      {lower:38883,upper:78426,rate:.3756},
      {lower:78426,upper:null,rate:.495}
    ],
    ownHomeDeductionMaxRate:.3756,
    ownHomeHighIncomeAdjustmentRate:.1194
  },
  thirtyPercentRuling:{
    rate:.30,
    maxTaxFreeAllowance:78600,
    wntNorm:262000,
    taxableSalaryThreshold:48013,
    taxableSalaryThresholdUnder30Masters:36497,
    taxYearScope:'2026-only'
  },
  ownHome:{
    maximumQualifyingMortgageMonths:360
  },
  eigenwoningforfait:{
    rateBands:[
      {lower:0,upper:12500,rate:0},
      {lower:12500,upper:25000,rate:.001},
      {lower:25000,upper:50000,rate:.002},
      {lower:50000,upper:75000,rate:.0025},
      {lower:75000,upper:1350000,rate:.0035}
    ],
    highValueThreshold:1350000,
    highValueBase:4725,
    highValueExcessRate:.0235
  },
  hillen:{
    phaseOutStartYear:2019,
    legacyPhaseOutYears:30,
    relief2026:.71867,
    planningAnnualReductionAfter2026:.048,
    zeroFromYear:2041
  },
  box3:{
    taxRate:.36,
    allowancePerPerson:59357,
    investmentDeemedRate:.06,
    savingsDeemedRate:.0128,
    debtDeemedRate:.027,
    debtThresholdPerPerson:3800
  },
  futureBox3Proposal:{
    // Legacy preview defaults retained for stored inputs, outside the active 2026 policy items.
    taxRate:.36,
    exempt:1800,
    lossThreshold:500,
    startYear:2029,
    status:'adopted-uncommenced',
    sourceKey:'futureBox3ProposalStatus',
    additionalSourceKeys:['futureBox3NovelleStatus','taxPlan2027Status','futureBox3NovelleAdoptedText'],
    lastVerifiedAt:BOX3_LEGISLATION_VERIFIED_AT,
    notes:'The Eerste Kamer adopted Wet werkelijk rendement box 3 (36.748), the Novelle uitbreiding vermogenswinstbelasting box 3 (37.053), and Belastingplan 2027 (37.022) on 15 Dec 2026. As of 17 Dec 2026 all three await Royal Assent and Staatsblad publication. Bill 36.748 and article I of 37.053 also await a commencement decree, with 1 Jan 2029 as the target date. The separate 2029 tax model is unavailable until a classified asset ledger is built. The planner can project 2026 assumptions beyond 2028. The property-cost deduction in article II(C) of 37.053 requires a separate commencement decree and remains disabled.'
  },
  transferTax:{
    mainResidenceRate:.02,
    otherResidenceRate:.08,
    otherRealEstateRate:.104,
    starterExemptionValueLimit:555000,
    starterExemptionValueLimitFrom2027:615000,
    starterMinimumAge:18,
    starterMaximumAge:34
  },
  nhg:{
    standardLimit:470000,
    energyLimit:498200,
    feeRate:.004,
    offerYears:{
      2026:{standardLimit:470000,energyLimit:498200,feeRate:.004,status:'final'},
      2027:{standardLimit:500000,energyLimit:530000,feeRate:.004,status:'final'}
    }
  },
  ltv:{
    standardLimit:1
  }
});

function item(key,value,status,sourceKey,notes='',extra={}){
  return deepFreeze({
    key,
    value,
    taxYear:TAX_YEAR,
    effectiveFrom:EFFECTIVE_FROM,
    status,
    sourceKey,
    sourceTitle:SOURCES[sourceKey].sourceTitle,
    sourceUrl:SOURCES[sourceKey].sourceUrl,
    authority:SOURCES[sourceKey].authority,
    lastVerifiedAt:SOURCES[sourceKey].lastVerifiedAt,
    notes,
    taxYearScope:extra.taxYearScope||null,
    additionalSourceTitle:extra.additionalSourceTitle||null,
    additionalSourceUrl:extra.additionalSourceUrl||null
  });
}

const ITEMS=deepFreeze([
  item('box1.generalCreditPreAow',VALUES.box1.generalCreditPreAow,'final','generalCreditPreAow','The general credit depends on combined income across all three boxes after personal deductions. The separate 2026 illustration requires a full-year resident below AOW age without personal deductions.',{
    taxYearScope:'2026-only',
    additionalSourceTitle:'Wat is de algemene heffingskorting en hoeveel krijg ik?',
    additionalSourceUrl:'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/prive/inkomstenbelasting/heffingskortingen_boxen_tarieven/heffingskortingen/algemene_heffingskorting/'
  }),
  item('box1.preAowBrackets',VALUES.box1.preAowBrackets,'final','box1Rates'),
  item('box1.ownHomeDeductionMaxRate',VALUES.box1.ownHomeDeductionMaxRate,'final','ownHomeDeductionAdjustment'),
  item('box1.ownHomeHighIncomeAdjustmentRate',VALUES.box1.ownHomeHighIncomeAdjustmentRate,'final','ownHomeDeductionAdjustment','For taxpayers in the highest 2026 Box 1 bracket, this rate adjustment limits the own-home deduction effect to 37.56%.'),
  item('ownHome.maximumQualifyingMortgageMonths',VALUES.ownHome.maximumQualifyingMortgageMonths,'final','mortgageInterestDeduction'),
  item('eigenwoningforfait.rateBands',VALUES.eigenwoningforfait.rateBands,'final','eigenwoningforfait'),
  item('eigenwoningforfait.highValueThreshold',VALUES.eigenwoningforfait.highValueThreshold,'final','eigenwoningforfait'),
  item('eigenwoningforfait.highValueBase',VALUES.eigenwoningforfait.highValueBase,'final','eigenwoningforfait'),
  item('eigenwoningforfait.highValueExcessRate',VALUES.eigenwoningforfait.highValueExcessRate,'final','eigenwoningforfait'),
  item('hillen.relief2026',VALUES.hillen.relief2026,'final','hillen'),
  item('hillen.zeroFromYear',VALUES.hillen.zeroFromYear,'final','hillen'),
  item('hillen.planningAnnualReductionAfter2026',VALUES.hillen.planningAnnualReductionAfter2026,'planning-series','hillen','The current model continues the published phase-out direction as a 4.8 percentage-point annual planning series after 2026.'),
  item('box3.taxRate',VALUES.box3.taxRate,'final','box3'),
  item('box3.allowancePerPerson',VALUES.box3.allowancePerPerson,'final','box3'),
  item('box3.investmentDeemedRate',VALUES.box3.investmentDeemedRate,'final','box3'),
  item('box3.savingsDeemedRate',VALUES.box3.savingsDeemedRate,'provisional','box3','Belastingdienst states this percentage will be finalised in early 2027 for the definitive 2026 assessment. Recheck in Q1 2027.'),
  item('box3.debtDeemedRate',VALUES.box3.debtDeemedRate,'provisional','box3','Belastingdienst states this percentage will be finalised in early 2027 for the definitive 2026 assessment. Recheck in Q1 2027.'),
  item('box3.debtThresholdPerPerson',VALUES.box3.debtThresholdPerPerson,'final','box3'),
  item('transferTax.mainResidenceRate',VALUES.transferTax.mainResidenceRate,'final','transferTax'),
  item('transferTax.otherResidenceRate',VALUES.transferTax.otherResidenceRate,'final','transferTax'),
  item('transferTax.otherRealEstateRate',VALUES.transferTax.otherRealEstateRate,'final','transferTax'),
  item('transferTax.starterExemptionValueLimit',VALUES.transferTax.starterExemptionValueLimit,'final','starterExemption'),
  item('transferTax.starterAgeRange',[VALUES.transferTax.starterMinimumAge,VALUES.transferTax.starterMaximumAge],'final','starterExemption'),
  item('nhg.standardLimit',VALUES.nhg.standardLimit,'final','nhg'),
  item('nhg.energyLimit',VALUES.nhg.energyLimit,'final','nhg'),
  item('nhg.feeRate',VALUES.nhg.feeRate,'final','nhg'),
  item('nhg.offerYears.2027.standardLimit',VALUES.nhg.offerYears[2027].standardLimit,'final','nhg2027','Binding offers from 1 Jan 2027.',{additionalSourceTitle:'Voorwaarden & Normen NHG 2027',additionalSourceUrl:'https://www.nhg.nl/media/niyjzin0/vn-nhg-2027.pdf'}),
  item('nhg.offerYears.2027.energyLimit',VALUES.nhg.offerYears[2027].energyLimit,'final','nhg2027','Binding offers from 1 Jan 2027 with energy-saving measures.',{additionalSourceTitle:'Voorwaarden & Normen NHG 2027',additionalSourceUrl:'https://www.nhg.nl/media/niyjzin0/vn-nhg-2027.pdf'}),
  item('nhg.offerYears.2027.feeRate',VALUES.nhg.offerYears[2027].feeRate,'final','nhg2027'),
  item('ltv.standardLimit',VALUES.ltv.standardLimit,'final','ltv'),
  item('thirtyPercentRuling.rate',VALUES.thirtyPercentRuling.rate,'final','thirtyPercentRuling','2026-only. Do not apply the 30% rate to years after 2026 without a new label.',{taxYearScope:'2026-only'}),
  item('thirtyPercentRuling.maxTaxFreeAllowance',VALUES.thirtyPercentRuling.maxTaxFreeAllowance,'final','thirtyPercentRuling','2026-only. Full-year maximum tax-free allowance: 30% of the €262,000 WNT norm (Stcrt. 2025, 27439, art. I, in force 1 Jan 2026). Do not apply 30% or €78,600 to years after 2026 without a new label.',{taxYearScope:'2026-only',additionalSourceTitle:SOURCES.thirtyPercentRulingWntNorm.sourceTitle,additionalSourceUrl:SOURCES.thirtyPercentRulingWntNorm.sourceUrl}),
  item('thirtyPercentRuling.taxableSalaryThreshold',VALUES.thirtyPercentRuling.taxableSalaryThreshold,'final','thirtyPercentRuling','2026-only. Taxable salary after the allowance must be more than this amount.',{taxYearScope:'2026-only'}),
  item('thirtyPercentRuling.taxableSalaryThresholdUnder30Masters',VALUES.thirtyPercentRuling.taxableSalaryThresholdUnder30Masters,'final','thirtyPercentRuling','2026-only. Lower threshold for someone under 30 with a Dutch or equivalent foreign master\'s.',{taxYearScope:'2026-only'})
]);

const ITEM_BY_KEY=deepFreeze(Object.fromEntries(ITEMS.map(entry=>[entry.key,entry])));

function getValue(path){
  const keys=String(path).split('.');
  let cursor=VALUES;
  for(const key of keys){
    if(cursor==null||!Object.prototype.hasOwnProperty.call(cursor,key))throw new RangeError(`Unknown 2026 policy value: ${path}`);
    cursor=cursor[key];
  }
  return cursor;
}

function getItem(key){
  const entry=ITEM_BY_KEY[key];
  if(!entry)throw new RangeError(`Unknown 2026 policy item: ${key}`);
  return entry;
}

function validateMetadata(items=ITEMS){
  const errors=[];
  items.forEach((entry,index)=>{
    const prefix=entry?.key||`item[${index}]`;
    if(entry?.taxYear!==TAX_YEAR)errors.push(`${prefix}: taxYear must be ${TAX_YEAR}`);
    if(entry?.effectiveFrom!==EFFECTIVE_FROM)errors.push(`${prefix}: effectiveFrom must be ${EFFECTIVE_FROM}`);
    if(!['final','provisional','planning-series'].includes(entry?.status))errors.push(`${prefix}: invalid status`);
    if(!/^https:\/\//.test(entry?.sourceUrl||''))errors.push(`${prefix}: missing official HTTPS source URL`);
    if(!entry?.sourceTitle)errors.push(`${prefix}: missing source title`);
    if(!entry?.authority)errors.push(`${prefix}: missing authority`);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(entry?.lastVerifiedAt||''))errors.push(`${prefix}: invalid verification date`);
  });
  return{valid:errors.length===0,errors};
}

const THIRTY_PERCENT_RULING_NOTICE='In 2026 the ruling applies only if taxable salary after the tax-free allowance is more than €48,013, or more than €36,497 if you are under 30 and have a Dutch or equivalent foreign master’s. Below the applicable amount, the planner applies no reduction. If a full 30% would take taxable salary to or below that amount, only the part that leaves taxable salary just above the threshold counts. Your jaaropgaaf remains authoritative.';

return{
  TAX_YEAR,
  THIRTY_PERCENT_RULING_NOTICE,
  EFFECTIVE_FROM,
  LAST_VERIFIED_AT,
  MAX_POLICY_VERIFIED_AGE_DAYS,
  SOURCES,
  VALUES,
  ITEMS,
  ITEM_BY_KEY,
  getValue,
  getItem,
  validateMetadata
};
});
