import test from "node:test";
import assert from "node:assert/strict";
import { keepPreviousBank } from "../scripts/soundfont.mjs";
import { bankCache } from "../scripts/bank-cache.mjs";

test("Only retain a previous bank if its backing store and decoded samples fit", () => {
  const bank = {
    liveGPId: "sf:original", sampleData: new Uint8Array(120).subarray(20),
    _sampleCache: new Map([["pcm",new Float32Array(15)],["vorbis",new Float32Array(5)]]),
  };
  assert.equal(keepPreviousBank(bank,0),undefined);
  assert.equal(keepPreviousBank(bank,199),undefined);
  assert.equal(keepPreviousBank(bank,200),bank);
  assert.equal(keepPreviousBank({...bank, liveGPId:null},200),undefined);
});

test("A denied cache or quota still allows online playback without reporting offline success", async t => {
  const key = "https://example.test/livegp/";
  const url = key + "bank.bin";
  const previous = Object.getOwnPropertyDescriptor(globalThis, "caches");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "caches", previous);
    else delete globalThis.caches;
  });
  const get = t.mock.method(globalThis, "fetch", async () => new Response("part"));
  Object.defineProperty(globalThis, "caches", {
    configurable:true, get(){ throw Error("denied"); },
  });
  const denied = bankCache(key);
  assert.equal(await (await denied.part(url,4)).text(),"part");
  await assert.rejects(denied.part(url,4,true),/unavailable/);
  assert.equal(get.mock.callCount(),1);

  const cache = {
    async match(){ throw Error("read"); },
    async put(){ throw Error("quota"); },
  };
  Object.defineProperty(globalThis, "caches", {
    configurable:true, value:{ async open(){return cache;}, async keys(){throw Error("read");} },
  });
  const limited = bankCache(key);
  assert.equal(await (await limited.part(url,4)).text(),"part");
  await assert.rejects(limited.part(url,4,true),/quota/);
  await assert.rejects(limited.part(url,8),/Incomplete/);
});

