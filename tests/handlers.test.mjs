// Run both real Deno handlers in Node 24 with isolated, in-memory dependencies.
// No credentials, customer records or external requests are used.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const origin = 'https://www.cakesbysharn.co.uk';
const preview = 'https://candidate.example.pages.dev';
const key = 'test-only';
const env = {RESEND_API_KEY:key,CAKES_PREVIEW_ORIGIN:preview};
let handler, database, calls, replies, identity, rows, permit, meter, auditFailure;
globalThis.Deno = {env:{get:name=>env[name]}, serve:cb=>{handler=cb;}};
registerHooks({resolve(specifier,ctx,next){
  if (/^https:\/\/esm.sh\/@supabase\/supabase-js@\d+\.\d+\.\d+$/.test(specifier)) {
    return {shortCircuit:true,url:'data:text/javascript,export function createClient(){return globalThis.mockClient()}'};
  }
  return next(specifier,ctx);
}});
globalThis.mockClient = () => database;
globalThis.fetch = async (url,opts)=>{
  assert.match(url,/^https:\/\/api\.resend\.com\/emails(\/[-a-f0-9]+)?$/);
  calls.push({url,...opts});
  const result = replies.shift() ?? 200;
  if (result === 'offline') throw Error('connection lost');
  if (typeof result === 'object') return Response.json(result);
  return Response.json({id:'abcdefab-cdef-abcd-efab-cdefabcdefab'}, {status:result});
};
await import('../supabase/functions/submit-enquiry/index.ts');
const submit=handler;
await import('../supabase/functions/manage-enquiries/index.ts');
const manage=handler;

const id='11111111-1111-4111-8111-111111111111';
const input = {requestId:id,name:'Test <Baker>',email:'test@example.invalid',mobile:'07700 900123',
  fulfilment:'collection',preferredDate:'2099-01-30',items:[{key:'loaves:0',quantity:1}]};
const approval = {id,action:'confirm',confirmedDate:'2099-01-30',confirmedTime:'3pm',
  detailsConfirmed:true, customerContacted:true,finalTotalPence:1234};
function request(fn,payload,headers={Authorization:'Bearer mock'}) {
  return fn(new Request('https://test.invalid/',{method:'POST',headers:{origin,...headers},
    body:JSON.stringify(payload)}));
}
function query(table) {
  const checks=[];
  let value, update, single=false;
  const unique = {enquiries:['id'], customer_email_notifications:['enquiry_id','kind']};
  const builder = {
    select(){return this;},order(){return this;},eq(k,v){checks.push(r=>r[k]===v);return this;},
    is(k,v){return this.eq(k,v);},in(k,vs){checks.push(r=>vs.includes(r[k]));return this;},
    insert(v){value=v;return this;},update(v){update=v;return this;},
    maybeSingle(){single=true;return this;},single(){single=true;return this;},
    then(resolve,reject){
      try {
        let found=rows[table].filter(r=>checks.every(fn=>fn(r)));
        if(value) {
          if (found.some(r=>unique[table].every(k=>r[k]===value[k]))) return resolve({error:{code:'23505'}});
          const row={id:crypto.randomUUID(),reference:'CBS-TEST'+rows[table].length,deleted_at:null,
            auto_declined_at:null,status:'pending',attempted_at:new Date().toISOString(),...value};
          rows[table].push(row);
          found=[row];
        }
        if(update){
          if(auditFailure && update.status==='sent') return resolve({error:{code:'unavailable'}});
          found.forEach(r=>Object.assign(r,update));
        }
        resolve({data:single?found[0]??null:found,error:null});
      } catch(error){reject(error);}
    }
  };
  return builder;
}
beforeEach(()=>{
  calls=[];replies=[];permit=true;meter=0;auditFailure=false;delete env.ENQUIRY_ALERT_TO;
  identity={id,email_confirmed_at:'2026-01-01'};
  rows={enquiries:[],orders:[],customer_email_notifications:[],admin_accounts:[
    {user_id:id,active:true,role:'operator',display_name:'Operator'}
  ]};
  database={auth:{getUser:async()=>({data:{user:identity}})},from:query,
    async rpc(name,args) {
      if (name==='check_enquiry_rate_limit') {meter++;return {data:permit};}
      if (name==='admin_paginated_enquiries') return {data:{enquiries:rows.enquiries,orders:rows.orders}};
      if (name==='admin_decide_enquiry') {
        const current=rows.enquiries.find(r=>r.id===args.p_id);
        current.status=args.p_action==='confirm'?'confirmed':'declined';
        current.sharn_notes=args.p_notes;
        if(current.status==='confirmed') rows.orders.push({enquiry_id:current.id,order_reference:'CBS-ORD-TEST',
          agreed_date:args.p_date,agreed_time:args.p_time,total_pence:args.p_total_pence,fulfilment:'collection',
          deleted_at:null,status:'approved'});
        return {data:{status:current.status}};
      }
      if(name==='admin_mark_notified') return {data:true};
      throw Error('unexpected RPC');
    }};
});
function pending() {
  rows.enquiries.push({id,reference:'CBS-TEST',status:'pending',deleted_at:null,auto_declined_at:null,
    customer_name:input.name,customer_email:input.email});
}

test('preflight only allows the two domains and a configured preview',async()=>{
  for(const site of [origin,'https://cakesbysharn.co.uk',preview,'https://other.pages.dev']){
    const res=await submit(new Request('https://test.invalid',{method:'OPTIONS',headers:{origin:site}}));
    assert.equal(res.headers.get('access-control-allow-origin'),site.includes('other')?null:site);
    assert.equal(res.headers.get('vary'),'Origin');
  }
});
test('invalid entries never write or email',async()=>{
  for(const bad of [{mobile:''},{email:'none'},{requestId:'bad'},{website:'bot'},
      {preferredDate:'2024-02-31'},{preferredDate:'2020-05-01'},{items:[...input.items,...input.items]},
      {items:[{key:'loaves:0',quantity:51}]},{items:[]},{fulfilment:'delivery',deliveryAddress:''}]) {
    assert.equal((await request(submit,{...input,...bad})).status,400);
  }
  assert.equal((await request(submit,{...input,notes:'🍰'.repeat(5000)})).status,413);
  assert.equal(rows.enquiries.length+calls.length+meter,0);
});
test('server calculates fixed prices and accepts 50, with old clients supported',async()=>{
  const res=await request(submit,{...input,requestId:undefined,items:[{key:'loaves:0',quantity:50,price:1}]});
  assert.equal(res.status,201);
  assert.equal(rows.enquiries[0].items[0].estimatedUnitPence,500);
  assert.equal(rows.enquiries[0].customer_mobile,'+447700900123');
  assert.match(JSON.parse(calls[0].body).html,/Test &lt;Baker&gt;/);
});
test('two concurrent requests and a later retry yield one stored enquiry and receipt',async()=>{
  const responses=await Promise.all([request(submit,input),request(submit,input)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  const receipts=await Promise.all(responses.map(r=>r.json()));
  assert.equal(receipts[0].reference,receipts[1].reference);
  permit=false;
  const res=await request(submit,{...input,mobile:'+447700900123'});
  assert.equal((await res.json()).acknowledgmentEmailSent,true);
  assert.equal((await request(submit,{...input,name:'Different'})).status,429);
  assert.equal(rows.enquiries.length,1);assert.equal(calls.length,1);
});
test('provider throttling retries the same email and same key',async()=>{
  replies=[429,200];
  const res=await request(submit,input);
  assert.equal((await res.json()).acknowledgmentEmailSent,true);
  assert.equal(calls.length,2);assert.equal(calls[0].body,calls[1].body);
  assert.equal(calls[0].headers['Idempotency-Key'],rows.enquiries[0].id+':acknowledgment');
  assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);
});
test('definite rejection permits one admin retry',async()=>{
  replies=[422];
  assert.equal((await (await request(submit,input)).json()).acknowledgmentEmailSent,false);
  const retry={action:'retry-acknowledgment-email',id:rows.enquiries[0].id};
  assert.equal(rows.customer_email_notifications[0].status,'failed');
  assert.equal((await (await request(manage,retry)).json()).notification.sent,true);
  assert.equal((await request(manage,retry)).status,409);
  assert.equal(calls.length,2);
});
for(const scenario of ['lost response','lost audit']){
  test(scenario+' never permits a blind resend',async()=>{
    if (scenario==='lost response') replies=['offline',422]; else auditFailure=true;
    assert.equal((await request(submit,input)).status,201);
    const count=calls.length;
    assert.equal(rows.customer_email_notifications[0].status,'pending');
    const retry={action:'retry-acknowledgment-email',id:rows.enquiries[0].id};
    assert.equal((await request(manage,retry)).status,409);assert.equal(calls.length,count);
  });
}
test('optional staff alert contains no customer details',async()=>{
  env.ENQUIRY_ALERT_TO='staff@example.invalid';
  await request(submit,input);
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(calls[1].body).to,[env.ENQUIRY_ALERT_TO]);
  assert.doesNotMatch(calls[1].body,/Baker|test@example|7700900/);
});
test('admin requires an active account and verified email',async()=>{
  assert.equal((await request(manage,approval,{})).status,401);
  identity.email_confirmed_at=null;
  assert.equal((await request(manage,approval)).status,403);
  identity.email_confirmed_at='2026-01-01';rows.admin_accounts[0].active=false;
  assert.equal((await request(manage,approval)).status,403);
  assert.equal(calls.length,0);
});
test('approval rejects partial input, zero total and an archived enquiry',async()=>{
  pending();
  for (const bad of [{finalTotalPence:0},{finalTotalPence:'100'},{finalTotalPence:1.25},
    {customerContacted:false},{detailsConfirmed:false},{confirmedTime:' '}]) {
    assert.equal((await request(manage,{...approval,...bad})).status,400);
  }
  rows.enquiries[0].deleted_at='2026-01-01';
  assert.equal((await request(manage,approval)).status,409);
  assert.equal(rows.orders.length+calls.length,0);
});
test('confirmed order sends the agreed amount once and only status returns to admin',async()=>{
  pending();
  const res=await request(manage,approval);
  assert.equal((await res.json()).notification.sent,true);
  assert.match(JSON.parse(calls[0].body).text,/£12\.34/);
  assert.equal((await request(manage,approval)).status,409);
  assert.equal(calls.length,1);
  replies=[{last_event:'delivered',to:input.email,html:'private content'}];
  const result=await request(manage,{action:'email-status',id});
  assert.deepEqual(await result.json(),{messages:[{kind:'approved',status:'delivered to receiving server'}]});
  replies=[403];
  const fallback=await request(manage,{action:'email-status',id});
  assert.match((await fallback.json()).messages[0].status,/unverified/);
});
test('decline escapes customer text and suppresses a second send',async()=>{
  pending();
  const res=await request(manage,{id,action:'decline',notes:'Sorry, <date> unavailable.'});
  assert.equal((await res.json()).notification.sent,true);
  assert.match(JSON.parse(calls[0].body).html,/&lt;date&gt;/);
  assert.equal((await request(manage,{id,action:'retry-decision-email'})).status,409);
  assert.equal(calls.length,1);
});
