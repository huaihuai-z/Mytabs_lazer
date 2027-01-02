import assert from "node:assert/strict";
const storage=new Map(),properties=new Map();
globalThis.window={localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}};
globalThis.document={createElement:()=>({}),documentElement:{dataset:{},style:{setProperty:(key,value)=>properties.set(key,value)}}};
const {BUILTIN_SKINS,activeSkin,fullPalette,isLightPalette,setBuiltinTheme,setActiveSkin,importSkinFile}=await import("../frontend/src/skins.ts");
for(const kind of ["browse","score"]){
  assert.deepEqual(BUILTIN_SKINS[kind].map(s=>s.name),["暗","亮"]);
  assert.equal(activeSkin(kind).id,"pulse-violet");
  assert.equal(isLightPalette(fullPalette(BUILTIN_SKINS[kind][0])),false);
  assert.equal(isLightPalette(fullPalette(BUILTIN_SKINS[kind][1])),true);
}
const luminance=color=>{
  const [r,g,b]=color.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return r*.2126+g*.7152+b*.0722;
};
const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
const palette=fullPalette(BUILTIN_SKINS.score[1]);
assert(ratio(palette.ink,palette.paper)>=7);
assert(ratio(palette.staffLine,palette.paper)>=1.6);
assert(ratio(palette.text,palette.bg)>=4.5);
assert(ratio(palette.accent,palette.surface)>=4.5);
assert(setBuiltinTheme("pulse-light"));
for(const kind of ["browse","score"]){
  assert.equal(activeSkin(kind).id,"pulse-light");
  assert.equal(JSON.parse(storage.get("mytabs.skin.v1."+kind+".active")),"pulse-light");
}
assert.equal(document.documentElement.dataset.currentSkin,"pulse-light");
assert.equal(properties.get("--sk-paper"),palette.paper);
const saved=importSkinFile(JSON.stringify({kind:"browse",id:"custom-test",name:"Custom",schemaVersion:1,tokens:{bg:"#123456"}}),"browse").skin;
assert(setActiveSkin("browse",saved.id));assert.equal(activeSkin("score").id,"pulse-light");
assert(setBuiltinTheme("pulse-violet","score"));assert.equal(activeSkin("browse").id,"pulse-violet");
assert.equal(document.documentElement.dataset.currentSkin,"pulse-violet");
console.log("PASS: paired light/dark themes, high-contrast paper and interface, persistence, independent custom skins");
