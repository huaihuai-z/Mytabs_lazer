import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const runtime=spawnSync(resolve(process.argv[2]),['--version'],{windowsHide:true,timeout:30000,encoding:'utf8'});
if(runtime.error)throw runtime.error;
if(runtime.status!==0){
    const hex=(runtime.status>>>0).toString(16).padStart(8,'0');
    throw Error('Electron runtime failed before loading MyTabs (0x'+hex+'). Test on a standard Windows x64 desktop.');
}
console.log('Electron runtime probe passed');
