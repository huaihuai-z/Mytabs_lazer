import {deflateRawSync} from "node:zlib";
import {crc32} from "../backend/scoreArchive.mjs";
// Small original fixtures: ZIP store/deflate, optional data descriptor and
// intentionally malformed headers. No external score collection is needed.
export function makeZip(items){
    const chunks=[],central=[];let offset=0;
    for(const item of items){
        const name=Buffer.isBuffer(item.name)?item.name:Buffer.from(item.name);
        const data=Buffer.from(item.bytes??"");
        const method=item.method??8,flags=(item.flags??0x800)|(item.descriptor?8:0);
        const packed=method===8?deflateRawSync(data):data;
        const checksum=item.crc??crc32(data),length=item.declared??data.length;
        const head=Buffer.alloc(30);head.writeUInt32LE(0x04034b50,0);head.writeUInt16LE(20,4);head.writeUInt16LE(flags,6);head.writeUInt16LE(method,8);
        if(!item.descriptor){head.writeUInt32LE(checksum,14);head.writeUInt32LE(packed.length,18);head.writeUInt32LE(length,22)}
        head.writeUInt16LE(name.length,26);
        const entry=Buffer.alloc(46);entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(item.madeBy??0x314,4);entry.writeUInt16LE(20,6);
        entry.writeUInt16LE(flags,8);entry.writeUInt16LE(method,10);entry.writeUInt32LE(checksum,16);entry.writeUInt32LE(packed.length,20);entry.writeUInt32LE(length,24);
        entry.writeUInt16LE(name.length,28);entry.writeUInt32LE(item.attrs??0,38);entry.writeUInt32LE(offset,42);
        chunks.push(head,name,packed);central.push(entry,name);offset+=head.length+name.length+packed.length;
        if(item.descriptor){const dd=Buffer.alloc(16);dd.writeUInt32LE(0x08074b50,0);dd.writeUInt32LE(checksum,4);dd.writeUInt32LE(packed.length,8);dd.writeUInt32LE(length,12);chunks.push(dd);offset+=dd.length}
    }
    const directory=Buffer.concat(central),end=Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(items.length,8);end.writeUInt16LE(items.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
    return Buffer.concat([...chunks,directory,end]);
}
