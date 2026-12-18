import assert from 'node:assert/strict';

// Both purchase comparisons allow separate pre-transaction values in January.
export async function setJanuaryBalances(page, {startMonth,portfolio,savings,debt}, scenarioMode=null){
  const required=startMonth>1||['buy-rent','downpayment'].includes(scenarioMode);
  for(const [name,value] of Object.entries({Portfolio:portfolio,Savings:savings,Debt:debt})){
    const id=scenarioMode?`scenarioFirstJan1${name}Fresh`:`firstJan1${name}`;
    const input=page.locator('#'+id);
    await input.evaluate(el=>{
      if(!el.closest('.panel.active'))throw new Error(`Inactive tab for ${el.id}`);
      for(let node=el.parentElement;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;
    });
    assert.equal(await input.isVisible(),required,`${id} visibility for month ${startMonth}`);
    if(required)await input.fill(String(value));
  }
}
