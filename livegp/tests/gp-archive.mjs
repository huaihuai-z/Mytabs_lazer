import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, zipSync, Zip, ZipDeflate } from "fflate";
import { inflateGP } from "../src/gp-archive.ts";

test("GP with streaming ZIP descriptors inflates the same score and backing bytes", async () => {
  // Streaming writers put sizes in data descriptors after the compressed
  // bytes. Exercise both large entries without bundling a score or audio.
  const parts = [];
  const writer = new Zip((error, data) => {
    if (error) throw error;
    parts.push(data);
  });
  for (const [name, byte] of [["Content/score.gpif", 65], ["Content/Assets/test.bin", 7]]) {
    const entry = new ZipDeflate(name);
    writer.add(entry);
    entry.push(new Uint8Array(1024 * 1024 + byte).fill(byte), true);
  }
  writer.end();
  const bytes = Buffer.concat(parts);
  assert.ok(bytes.readUInt16LE(6) & 8);
  // Like GP, mark the descriptor in both headers. fflate's Zip sets bit 3
  // only in the local header, which triggers the fallback for mismatched flags.
  for (let pos = bytes.readUInt32LE(bytes.length - 6); pos < bytes.length - 22;) {
    assert.equal(bytes.readUInt32LE(pos), 0x02014b50);
    bytes.writeUInt16LE(bytes.readUInt16LE(pos + 8) | 8, pos + 8);
    pos += 46 + bytes.readUInt16LE(pos + 28) + bytes.readUInt16LE(pos + 30) + bytes.readUInt16LE(pos + 32);
  }
  const expected = Object.values(unzipSync(bytes)).filter(data => data.length >= 1024 * 1024);
  const chunks = await inflateGP(bytes, 128e6, () => true);
  assert.ok(expected.length >= 2);
  assert.equal(chunks?.size, expected.length);
  for (const original of expected) {
    assert.ok([...chunks.values()].some(({data}) => Buffer.compare(data, original) === 0));
  }
});

test("GP fast path honors buffer slices, the byte budget and a newer score choice", async () => {
  const length = 1024 * 1024;
  const zip = zipSync({ first: new Uint8Array(length), second: new Uint8Array(length).fill(2) });
  const buffer = new Uint8Array(zip.length + 12);
  buffer.set(zip, 6);
  const bytes = buffer.subarray(6, 6 + zip.length);
  const chunks = await inflateGP(bytes, length, () => true);
  assert.equal(chunks?.size, 1);
  assert.equal(chunks.get(35).data.length, length);
  assert.equal(await inflateGP(bytes, length - 1, () => true), undefined);
  let calls = 0;
  assert.equal(await inflateGP(bytes, 2 * length, () => ++calls === 1), undefined);
  assert.equal(await inflateGP(zip.subarray(0, -1), length, () => true), undefined);
  assert.equal(await inflateGP(buffer, length, () => true), undefined);
});

