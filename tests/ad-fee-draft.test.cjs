const test = require("node:test");
const assert = require("node:assert/strict");
const { KEY, CATEGORIES, defaultPrices, parseAmount, normalize, makeDraft, loadDraft, saveDraft } = require("../site/begavo-ad-fee-draft.js");
test("agreed prices use integer öre, unresolved categories stay null", () => {
  const p = defaultPrices();
  assert.equal(p.Elektronik, 1000); assert.equal(p.Verktyg, 1000);
  assert.equal(p.Moped, 2000); assert.equal(p.Elsparkcykel, 2000);
  assert.equal(p.MC, 5000); assert.equal(p.Bil, 10000); assert.equal(p["A-traktor"], 10000);
  assert.equal(p.Husbil, 0); assert.equal(p.Husvagn, 0);
  assert.equal(p.Båt, null); assert.equal(p.Kläder, null);
  assert.equal(Object.keys(p).length, CATEGORIES.length);
});
test("zero and unpriced remain different; reject negative or malformed inputs", () => {
  assert.equal(parseAmount(""), null); assert.equal(parseAmount("0"), 0);
  assert.equal(parseAmount("100"), 10000);
  for (const value of ["-1", "3.5", "1e2", "Infinity", "1000001"]) assert.throws(() => parseAmount(value));
  assert.throws(() => normalize({version:1,currency:"SEK",mode:"active",prices_ore:{}}));
  assert.throws(() => makeDraft({Bil: -100}));
});
function mock({ role="admin", owner=true, id="owner", existing=null, failWrite=false }={}) {
  const writes = [], reads = [];
  return { writes, reads, auth:{getSession:async()=>({data:{session:{user:{id,app_metadata:{role}}}}})},
    rpc:async(name)=>{ assert.equal(name,"begavo_admin_dashboard"); return {error:owner ? null : "denied"}; },
    from:table=>{
      assert.equal(table,"begavo_admin_settings");
      return {select:()=>({eq:(name,key)=>{assert.equal(name,"setting_key");assert.equal(key,KEY);reads.push(key);return {maybeSingle:async()=>({data:existing,error:null})};}}),
        upsert:(row,options)=>{ assert.equal(options.onConflict,"setting_key");assert.equal(row.setting_key,KEY);writes.push(row);return {select:()=>({single:async()=>failWrite?{error:"denied"}:{data:{setting_value:row.setting_value}}})};}};
    }
  };
}
test("owner may load and save only inactive draft; no checkout, orders or activation", async()=>{
  const client=mock();
  const result=await loadDraft(client);
  assert.equal(result.saved,false);
  const updated=await saveDraft(client,{...result.draft.prices_ore,Bil:12000},"owner");
  assert.equal(updated.mode,"draft_only"); assert.equal(updated.prices_ore.Bil,12000);
  assert.equal(client.writes.length,1); assert.equal(client.writes[0].updated_by,"owner");
  assert.equal(Object.hasOwn(updated,"enabled"),false);
  assert.equal((await loadDraft(mock({existing:{setting_value:updated}}))).draft.prices_ore.Bil,12000);
});
test("unauthorized, changed owner and failed writes cannot claim success",async()=>{
  for (const client of [mock({role:"user"}),mock({owner:false})]) {
    await assert.rejects(loadDraft(client));await assert.rejects(saveDraft(client,defaultPrices(),"owner"));
    assert.deepEqual(client.writes,[]);assert.deepEqual(client.reads,[]);
  }
  const changed=mock({id:"other"}); await assert.rejects(saveDraft(changed,defaultPrices(),"owner"));
  assert.deepEqual(changed.writes,[]);
  await assert.rejects(saveDraft(mock({failWrite:true}),defaultPrices(),"owner"));
});
