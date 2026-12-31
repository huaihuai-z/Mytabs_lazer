type Chunk = { packed: number, data: Uint8Array };

// The GP7/8 importer reads a ZIP synchronously. Use the browser's streaming
// inflater for large entries, especially embedded recordings. Leave names,
// metadata, small entries and unsupported ZIP variants to the existing reader.
export async function inflateGP(bytes: Uint8Array<ArrayBuffer>, limit: number, current: () => boolean) {
  if (typeof DecompressionStream !== "function" || bytes.length < 22 || !current() || !limit) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  // GP writes sizes in the central directory, often leaving the local header
  // empty (bit 3). Other ZIP variants, including ZIP64, keep the normal path.
  const end = bytes.length - 22;
  if (u32(0) !== 0x04034b50 || u32(end) !== 0x06054b50 || u32(end + 4) || u16(end + 20)) return;
  const directory = u32(end + 16);
  if (directory + u32(end + 12) !== end) return;
  const chunks = new Map<number, Chunk>();
  let remaining = limit;
  try {
    for (let pos = directory; pos + 46 <= end && u32(pos) === 0x02014b50;) {
      const flags = u16(pos + 8), method = u16(pos + 10);
      const packed = u32(pos + 20), size = u32(pos + 24), local = u32(pos + 42);
      pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
      if (flags & 1 || method !== 8 || size < 1024 * 1024 || size > remaining || !packed || packed > limit) continue;
      if (local + 30 > directory || u32(local) !== 0x04034b50 || u16(local + 6) !== flags || u16(local + 8) !== method) continue;
      const start = local + 30 + u16(local + 26) + u16(local + 28);
      if (start + packed > directory || chunks.has(start)) continue;
      if (!(flags & 8) && (u32(local + 18) !== packed || u32(local + 22) !== size)) continue;
      remaining -= size;
      const source = new Response(bytes.subarray(start, start + packed)).body;
      const reader = source.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const data = new Uint8Array(size);
      let offset = 0;
      while (true) {
        const block = await reader.read();
        if (block.done) break;
        if (!current() || block.value.length > size - offset) {
          await reader.cancel();
          return;
        }
        data.set(block.value, offset);
        offset += block.value.length;
      }
      if (offset === size) chunks.set(start, { packed, data });
    }
  } catch {
    // Older WebViews may only support zlib-wrapped deflate. The original
    // importer also remains responsible for reporting malformed archives.
  }
  return chunks.size ? chunks : undefined;
}

