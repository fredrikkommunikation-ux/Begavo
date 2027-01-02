import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeSandboxOrder, createStripeSandboxClient, verifyStripeSandboxEvent,
  resolveSandboxWebhook, buildSandboxFinancePreview, sandboxFinanceCsv } from "../server/ad-payments/stripe-sandbox.mjs";

const id="00000000-0000-4000-8000-000000000001";
const listingId="00000000-0000-4000-8000-000000000002";
const userId="00000000-0000-4000-8000-000000000003";
const now=1700000000000, seconds=now/1000;
const service="begavo_ad_fee_sandbox";
const policy={ mode:"sandbox_only",currency:"SEK",prices_ore:{Bil:10000,Husbil:0,Båt:null} };
const listing={id:listingId,ownerId:userId,sandbox:true,category:"Bil"};
const createOrder=(overrides={})=>makeSandboxOrder({id,listing,userId,pricePolicy:policy,now,...overrides});
const order=createOrder();
const session={object:"checkout.session",id:"cs_test_fixture",livemode:false,mode:"payment",currency:"sek",
  amount_total:10000,client_reference_id:id,metadata:{begavo_order_id:id,begavo_service:service},
  status:"open",payment_status:"unpaid",url:"https://checkout.stripe.com/c/pay/cs_test_fixture"};
const stored={...order,sessionId:session.id};
const paidSession={...session,status:"complete",payment_status:"paid",payment_intent:"pi_fixture"};
const paidOrder={...stored,status:"paid",paymentIntentId:"pi_fixture"};
const event={object:"event",id:"evt_fixture",livemode:false,type:"checkout.session.completed",data:{object:paidSession}};
const secret="whsec_local_fixture_only";
const sign=(body,t=seconds)=>"t="+t+",v1="+createHmac("sha256",secret).update(t+"."+body).digest("hex");
const signed=(e=event)=>{const rawBody=JSON.stringify(e);return {rawBody,signature:sign(rawBody),signingSecret:secret,nowSeconds:seconds};};
const testClient=(fetchImpl)=>createStripeSandboxClient({enabled:true,secretKey:"sk_test_fixture",returnOrigin:"https://sandbox.example.test",fetchImpl});
const fakeResponse=data=>({ok:true,status:200,json:async()=>data});

test("sandbox order prices come from server policy and owner-checked synthetic listing",()=>{
  assert.equal(order.amount,10000);
  assert.equal(createOrder({listing:{...listing,category:"Husbil"}}).status,"free");
  assert.throws(()=>createOrder({listing:{...listing,category:"Båt"}}));
  assert.throws(()=>createOrder({listing:{...listing,category:"Kläder"}}));
  assert.throws(()=>createOrder({listing:{...listing,ownerId:id}}));
  assert.throws(()=>createOrder({listing:{...listing,sandbox:false}}));
  assert.throws(()=>createOrder({pricePolicy:{...policy,mode:"draft_only"}}));
});
test("no checkout without explicit sandbox config; live keys and production origin refused",()=>{
  const base={enabled:true,secretKey:"sk_test_fixture",returnOrigin:"https://sandbox.example.test",fetchImpl:()=>{throw Error("network not expected")}};
  for(const x of [{enabled:false},{secretKey:"sk_live_fixture"},{secretKey:"rk_live_fixture"},{returnOrigin:"https://begavo.se"},{returnOrigin:"http://sandbox.example.test"}]) assert.throws(()=>createStripeSandboxClient({...base,...x}));
});
test("checkout requests carry exact amount, one-time mode and stable idempotency",async()=>{
  const calls=[];
  const client=testClient(async(url,init)=>{calls.push({url,init});return fakeResponse(session)});
  assert.equal((await client.createCheckout(order,now)).sessionId,session.id);
  await client.createCheckout(order,now+1000);
  assert.equal(calls[0].url,"https://api.stripe.com/v1/checkout/sessions");
  assert.equal(calls[0].init.headers["Idempotency-Key"],calls[1].init.headers["Idempotency-Key"]);
  assert.equal(calls[0].init.body.get("line_items[0][price_data][unit_amount]"),"10000");
  assert.equal(calls[0].init.body.get("mode"),"payment");
  assert.match(calls[0].init.body.get("success_url"),/^https:\/\/sandbox\.example\.test\//);
  await assert.rejects(client.createCheckout(createOrder({listing:{...listing,category:"Husbil"}}),now));
  await assert.rejects(client.createCheckout(stored,now));
  await assert.rejects(client.createCheckout(order,now+3600000));
  assert.equal(calls.length,2);
});
test("checkout refuses wrong amount, currency, live result, reference and non-Stripe URL",async()=>{
  for(const change of [{amount_total:1},{currency:"eur"},{livemode:true},{client_reference_id:listingId},{url:"https://example.test/checkout"}]) {
    const client=testClient(async()=>fakeResponse({...session,...change}));
    await assert.rejects(client.createCheckout(order,now));
  }
});
test("verifies the original signed raw body, rejects tampered, stale and live event",()=>{
  const p=signed();assert.equal(verifyStripeSandboxEvent(p.rawBody,p.signature,secret,seconds).id,event.id);
  assert.throws(()=>verifyStripeSandboxEvent(p.rawBody+" ",p.signature,secret,seconds));
  assert.throws(()=>verifyStripeSandboxEvent(p.rawBody,sign(p.rawBody,seconds-301),secret,seconds));
  assert.throws(()=>verifyStripeSandboxEvent(p.rawBody,p.signature,"whsec_wrong",seconds));
  const live=signed({...event,livemode:true});
  assert.throws(()=>verifyStripeSandboxEvent(live.rawBody,live.signature,secret,seconds));
});
test("authoritative Stripe status is needed; unpaid redirect or signed incomplete state cannot mark paid",async()=>{
  const call=async(current,existing=stored,e=event)=>resolveSandboxWebhook({...signed(e),client:{getCheckout:async()=>current},findOrderBySession:async()=>existing});
  const result=await call(paidSession);
  assert.equal(result.nextStatus,"paid");assert.equal(result.changed,true);
  assert.equal(result.paymentIntentId,"pi_fixture");
  assert.equal((await call(session)).nextStatus,"awaiting_payment");
  assert.equal((await call(paidSession,paidOrder)).changed,false);
  assert.equal((await call({...session,status:"expired"},paidOrder,{...event,type:"checkout.session.expired"})).nextStatus,"paid");
  assert.equal((await call({...session,status:"expired"},stored,{...event,type:"checkout.session.expired"})).nextStatus,"expired");
  assert.equal((await call(session,stored,{...event,type:"checkout.session.async_payment_failed"})).nextStatus,"failed");
  await assert.rejects(call({...paidSession,amount_total:100}));
  await assert.rejects(call({...paidSession,currency:"usd"}));
  await assert.rejects(call({...paidSession,metadata:{...paidSession.metadata,begavo_order_id:listingId}}));
  await assert.rejects(call(paidSession,{...stored,sessionId:"cs_test_other"}));
});
test("webhook rejects invalid signatures before loading orders; ignores other service",async()=>{
  let reads=0;
  const load=()=>{reads++;throw Error("never called")};
  await assert.rejects(resolveSandboxWebhook({...signed(),signature:"t=1,v1=bad",client:{},findOrderBySession:load}));
  const other={...event,data:{object:{...paidSession,metadata:{begavo_service:"vehicle_question"}}}};
  assert.equal((await resolveSandboxWebhook({...signed(other),client:{},findOrderBySession:load})).ignored,true);
  assert.equal(reads,0);
});
const tx={object:"balance_transaction",id:"txn_fixture",source:"ch_fixture",currency:"sek",amount:10000,fee:330,net:9670,status:"pending",created:seconds};
const charge={object:"charge",id:"ch_fixture",livemode:false,paid:true,captured:true,currency:"sek",amount:10000,
  amount_captured:10000,amount_refunded:0,refunded:false,disputed:false,balance_transaction:tx};
const intent={object:"payment_intent",id:"pi_fixture",livemode:false,status:"succeeded",currency:"sek",amount_received:10000,
  metadata:{begavo_service:service,begavo_order_id:id},latest_charge:charge};
test("financial preview uses actual balance transaction fee, not an estimate; CSV labeled TEST",()=>{
  const row=buildSandboxFinancePreview(paidOrder,intent);
  assert.deepEqual([row.grossOre,row.feeOre,row.netOre],[10000,330,9670]);
  assert.equal(row.testOnly,true);assert.equal(row.externalReference,"txn_fixture");
  assert.match(sandboxFinanceCsv([row]),/TEST;.*100,00;3,30;96,70;pending/);
  assert.throws(()=>sandboxFinanceCsv([row,row]));
  assert.throws(()=>sandboxFinanceCsv([{...row,testOnly:false}]));
});
test("settlement refuses wrong currency, refund, dispute, inconsistent fees and unpaid order",()=>{
  assert.throws(()=>buildSandboxFinancePreview(stored,intent));
  assert.throws(()=>buildSandboxFinancePreview(paidOrder,{...intent,livemode:true}));
  assert.throws(()=>buildSandboxFinancePreview(paidOrder,{...intent,latest_charge:{...charge,amount_refunded:1}}));
  assert.throws(()=>buildSandboxFinancePreview(paidOrder,{...intent,latest_charge:{...charge,disputed:true}}));
  for (const change of [{currency:"eur"},{net:9000},{source:"ch_other"}]) {
    assert.throws(()=>buildSandboxFinancePreview(paidOrder,{...intent,latest_charge:{...charge,balance_transaction:{...tx,...change}}}));
  }
  assert.throws(()=>buildSandboxFinancePreview(paidOrder,{...intent,latest_charge:{...charge,balance_transaction:"txn_fixture"}}));
});
test("read payment intent expands charge settlement without making a charge",async()=>{
  let call;
  const client=testClient(async(url,init)=>{call={url,init};return fakeResponse(intent)});
  assert.equal((await client.getIntent("pi_fixture")).id,"pi_fixture");
  assert.equal(call.init.method,"GET");
  assert.equal(new URL(call.url).searchParams.get("expand[]"),"latest_charge.balance_transaction");
  await assert.rejects(client.getIntent("invalid"));
});
