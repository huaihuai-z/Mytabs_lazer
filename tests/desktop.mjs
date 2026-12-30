import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdirSync, mkdtempSync, existsSync } from 'node:fs';

import assert from 'node:assert/strict';
mkdirSync('out',{recursive:true});
if (!process.argv[2]) throw Error('Pass the packaged MyTabs-Pulse.exe path');
const profile=mkdtempSync(resolve('out','pulse-profile-'));
const p=spawn(resolve(process.argv[2]),['--user-data-dir='+profile,'--disable-gpu','--enable-logging=stderr','--disable-breakpad'],{
    windowsHide:true, env:{...process.env,MYTABS_SMOKE:'1',MYTABS_PORT:'48263',APPDATA:profile,MYTABS_TEST_PROFILE:profile}});
let output='';
p.stdout.on('data',d=>output+=d);
p.stderr.on('data',d=>process.stderr.write(d));
const timer=setTimeout(()=>p.kill(),65000);
p.on('exit',code=>{
    clearTimeout(timer);
    console.log(output);
    if(code!==0){
        const hex=code===null?'timeout or signal':'0x'+(code>>>0).toString(16).padStart(8,'0');
        const reachedMain=existsSync(resolve(profile,'main.started'));
        throw Error('Electron '+hex+' / '+(reachedMain?'main process started':'before main script')+
            '. Recheck electron.exe --version with a clean runtime in a Windows desktop session. Profile: '+profile);
    }
    assert(existsSync(resolve(profile,'smoke.ok')));
});
