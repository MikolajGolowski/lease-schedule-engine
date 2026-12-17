/**
 * Zero-dependency ZIP builder (Store mode, CRC-32, UTF-8) and reader (Store + Deflate-Raw via Web Streams).
 * Compatible with Cloudflare Workers and Node 24+.
 */

                               
               
                            
 

const UTF8_ENC = new TextEncoder();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes            )         {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date())                                       {
  const yr = Math.max(1980, date.getUTCFullYear());
  const mo = date.getUTCMonth() + 1;
  const da = date.getUTCDate();
  const hr = date.getUTCHours();
  const mi = date.getUTCMinutes();
  const sc = Math.floor(date.getUTCSeconds() / 2);
  return {
    dosTime: ((hr & 0x1f) << 11) | ((mi & 0x3f) << 5) | (sc & 0x1f),
    dosDate: (((yr - 1980) & 0x7f) << 9) | ((mo & 0x0f) << 5) | (da & 0x1f),
  };
}

/**
 * Builds a standards-compliant Store-mode ZIP archive verified by Python zipfile.testzip().
 */
export function buildZip(files                , timestamp = new Date())             {
  const { dosTime, dosDate } = dosDateTime(timestamp);
  const localChunks               = [];
  const centralChunks               = [];
  let offset = 0;

  for (const file of files) {
    const cleanName = file.name.replace(/^\/+/, "").replace(/\\/g, "/");
    const nameBytes = UTF8_ENC.encode(cleanName);
    const dataBytes = typeof file.data === "string" ? UTF8_ENC.encode(file.data) : file.data;
    const sum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // General purpose flag: UTF-8 filename
    lv.setUint16(8, 0, true); // Compression method: 0 (Store)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central directory file header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal attributes
    cv.setUint32(38, 0, true); // External attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of localChunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  output.set(eocd, pos);
  return output;
}

async function inflateRawBytes(compressed            , maxUncompressedBytes        )                      {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream is required to read deflate-compressed XLSX/ZIP files.");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks               = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxUncompressedBytes) {
        throw new Error("Decompressed ZIP entry exceeds safety limit.");
      }
      chunks.push(value);
    }
  }
  const result = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    result.set(c, pos);
    pos += c.byteLength;
  }
  return result;
}

/**
 * Extracts entries from a ZIP archive (Store method 0 or Deflate method 8) with zip-bomb caps.
 */
export async function readZipEntries(
  zipBytes            ,
  maxEntries = 100,
  maxTotalUncompressed = 8 * 1024 * 1024
)                                   {
  if (zipBytes.byteLength < 22) {
    throw new Error("Invalid ZIP archive: file too small.");
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  // Locate EOCD signature 0x06054b50 scanning backwards up to 65KB
  const minPos = Math.max(0, zipBytes.byteLength - 65_557);
  let eocdPos = -1;
  for (let i = zipBytes.byteLength - 22; i >= minPos; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error("Invalid ZIP archive: End of Central Directory not found.");
  }

  const entryCount = view.getUint16(eocdPos + 10, true);
  const cdOffset = view.getUint32(eocdPos + 16, true);
  if (entryCount > maxEntries) {
    throw new Error(`ZIP archive contains too many entries (${entryCount} > ${maxEntries}).`);
  }

  const dec = new TextDecoder("utf-8");
  const out = new Map                    ();
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < entryCount; idx += 1) {
    if (pos + 46 > zipBytes.byteLength || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error("Corrupted ZIP central directory.");
    }
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);

    const name = dec.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (uncompSize > maxTotalUncompressed || totalUncompressed + uncompSize > maxTotalUncompressed) {
      throw new Error("ZIP archive exceeds uncompressed size safety cap.");
    }

    if (localOffset + 30 > zipBytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error("Corrupted ZIP local file header.");
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > zipBytes.byteLength) {
      throw new Error("Truncated ZIP entry data.");
    }

    const slice = zipBytes.subarray(dataStart, dataEnd);
    let entryBytes            ;
    if (method === 0) {
      entryBytes = new Uint8Array(slice);
    } else if (method === 8) {
      entryBytes = await inflateRawBytes(slice, maxTotalUncompressed - totalUncompressed);
    } else {
      throw new Error(`Unsupported ZIP compression method: ${method}`);
    }
    totalUncompressed += entryBytes.byteLength;
    out.set(name, entryBytes);
  }

  return out;
}
