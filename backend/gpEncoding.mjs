// GP3-5 files store bytes in length-prefixed metadata fields. Detect UTF-8
// using all of the score header fields, including Music and Tabber in GP5.
// Use the actual one-byte length (alphaTab skips the four-byte legacy size).
export function isUtf8GP(bytes) {
    if(bytes.length<36)return false;
    const version=new TextDecoder().decode(bytes.subarray(1,31));
    const match=version.match(/^FICHIER GUITAR PRO v([345])\./i);
    if(!match)return false;
    let offset=31,nonAscii=false;
    for(let i=0;i<(match[1]==="5"?9:8);i++){
        if(offset+5>bytes.length)return false;
        const length=bytes[offset+4];
        if(offset+5+length>bytes.length)return false;
        try{
            const field=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(offset+5,offset+5+length));
            if(/[^\x00-\x7f]/.test(field))nonAscii=true;
        }catch{return false}
        offset+=5+length;
    }
    return nonAscii;
}
// Reverse a Windows-1252 / Latin-1 misread of UTF-8 without guessing a new
// title. The caller must compare the result with the newly decoded original.
const cp1252=new Map();
for(let i=128;i<160;i++)cp1252.set(new TextDecoder("windows-1252").decode(Uint8Array.of(i)),i);
export function recoverUtf8Mojibake(text){
    if(typeof text!=="string"||!/[\u0080-\uffff]/.test(text))return null;
    const bytes=[];
    for(const c of text){
        const cp=c.codePointAt(0);
        if(cp<=255)bytes.push(cp);
        else if(cp1252.has(c)&&c!=="\ufffd")bytes.push(cp1252.get(c));
        else return null;
    }
    try{
        const decoded=new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(bytes));
        return decoded!==text&&/[^\x00-\x7f]/.test(decoded)?decoded:null;
    }catch{return null}
}
