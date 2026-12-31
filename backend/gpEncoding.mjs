// Legacy GP files can use a local codepage. Only override alphaTab's
// fallback when a length-prefixed metadata field contains valid UTF-8.
export function isUtf8GP(bytes) {
  if (bytes.length < 36 || !new TextDecoder().decode(bytes.subarray(1,25)).startsWith("FICHIER GUITAR PRO")) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let offset = 31;
  for (let i=0;i<4 && offset+5<=bytes.length;i++) {
    const n=view.getInt32(offset,true);
    if (n<1 || n>4096 || offset+4+n>bytes.length) break;
    try {
      const field=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(offset+5,offset+4+n));
      if (/[^\x00-\x7f]/.test(field)) return true;
    } catch { return false; }
    offset+=n+4;
  }
  return false;
}
