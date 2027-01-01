// Prepare only the explicitly selected local score. No library state or media travels with it.
import {mkdirSync,readFileSync,writeFileSync,existsSync} from "node:fs";
import {join,dirname,basename} from "node:path";
import {importer, Settings} from "../backend/alphaTab.core.mjs";
const [app,file]=process.argv.slice(2);
if(!app||!file||!existsSync(join(app,"Mytabs-lazer.exe")))throw Error("Usage: node installer/seed.mjs <app directory> <Soothsayer.gp5>");
const bytes=readFileSync(file);
const score=importer.ScoreLoader.loadScoreFromBytes(bytes,new Settings());
const config=join(dirname(file),"config.json");
const entry=existsSync(config)?JSON.parse(readFileSync(config,"utf8")).tab:null;
const title=entry?.filename===basename(file)?entry.title:score.title;
if(!/soothsayer/i.test(title)||!score.tracks.length||!bytes.subarray(0,32).toString().includes("GUITAR PRO v5"))throw Error("Expected the Soothsayer GP5 score.");
const collection=join(app,"resources","collection");
mkdirSync(collection);
const dir=join(collection,"1");
mkdirSync(dir);
const tab={id:"1",title:"Soothsayer",artist:"Buckethead",filename:"tab.gp5",originalFilename:"Soothsayer.gp5",
    createdAt:new Date().toISOString(),public:false,fav:false,ratingSource:"manual",difficulty:4.25*16/9};
writeFileSync(join(dir,tab.filename),bytes);
writeFileSync(join(dir,"config.json"),JSON.stringify({tab,audio:[],youtube:[]},null,2));
console.log("Soothsayer",score.tracks.length,"tracks",score.masterBars.length,"bars");
