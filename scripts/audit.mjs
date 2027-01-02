import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
assert(files.includes('LICENSE') && files.includes('frontend/deno.lock') && files.includes('deno.lock'));
const allowed=new Set(['extra/empty-bass.gp','extra/empty-guitar.gp','frontend/public/soundfont/sonivox.sf2',
  'frontend/public/font/Bravura.woff2','frontend/public/icon.png','frontend/public/favicon.ico',
  'docs/media/tuner.png','docs/media/studio.webp','docs/media/intro.webp','docs/media/fast.webp','docs/media/sections.webp',
  'docs/media/browse.webp','docs/media/collection.png','docs/media/import.png','docs/media/fretboard.webp',
  'livegp/src/icon-192.png','livegp/src/icon-512.png','livegp/src/author.png','docs/media/score.png','docs/media/play.webp','docs/media/rating.webp']);
for(const file of files){
  assert(!/(^|\/)(?:data|node_modules|dist|out|covers|osu|\.env[^/]*|\.cache)(?:\/|$)/i.test(file),file);
  const bytes=readFileSync(file);
  assert(bytes.length<8*1024*1024,file);
  if(allowed.has(file))continue;
  assert(!bytes.includes(0) && !/\.(exe|db|dll|bak|log|gp\d*|zip|pem|key|sf2|ogg|mp3|wav)$/i.test(file),file);
  const text=bytes.toString('utf8');
  assert(!/(?:[A-Z]:[\\/](?:Users|tools)[\\/]|gh[pousr]_[\w]{30,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----)/i.test(text),file);
}
const version=JSON.parse(readFileSync('desktop/package.json')).version;
assert.equal(JSON.parse(readFileSync('deno.jsonc')).version,version);
console.log('Checked '+files.length+' tracked files, candidate '+version);
