/**
 * A small ZIP writer, so several files can be handed over as one download.
 *
 * Downloading a dozen X-rays one at a time means a dozen save dialogs on the
 * desktop, and a dozen "this site wants to download multiple files" prompts in
 * a browser. One archive, named after the patient, is what actually gets
 * emailed to a specialist.
 *
 * Files are stored, not compressed. Everything going in here is a JPEG, a PNG
 * or a PDF - already compressed - so deflating would cost time and save
 * nothing, and "store" is the one method every unzip tool has always
 * supported. That keeps this to a few dozen lines with no dependency, which
 * matters more than the last few percent.
 *
 * Names are written as UTF-8 with the language-encoding flag set, so an Arabic
 * patient name survives the round trip instead of arriving as mojibake.
 *
 * Not implemented: zip64. An archive over 4GB, or one with more than 65535
 * files in it, is refused rather than written wrong - see createZip.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** CRC-32 of a byte array, which is the integrity check every zip entry carries. */
export const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

/**
 * A timestamp in the format MS-DOS used in 1980, which is what zip still
 * stores. Seconds have two-second resolution and there is no year before 1980,
 * so both are clamped rather than allowed to wrap into nonsense.
 */
const dosDateTime = (value) => {
  const d = value instanceof Date && !Number.isNaN(value.getTime()) ? value : new Date();
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
};

const encodeName = (name) => new TextEncoder().encode(String(name ?? '').replace(/^\/+/, ''));

/** Little-endian writer, because that is the byte order zip headers use. */
const writer = (size) => {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let at = 0;
  return {
    bytes,
    u16(value) {
      view.setUint16(at, value, true);
      at += 2;
    },
    u32(value) {
      view.setUint32(at, value >>> 0, true);
      at += 4;
    },
    raw(chunk) {
      bytes.set(chunk, at);
      at += chunk.length;
    },
  };
};

const LOCAL_HEADER = 30;
const CENTRAL_HEADER = 46;
const END_OF_DIRECTORY = 22;
// Version 2.0 is what "store, with a UTF-8 name" needs a reader to understand.
const VERSION = 20;
// Bit 11: the name is UTF-8 rather than the ancient IBM code page.
const UTF8_NAME = 0x0800;
const STORED = 0;

const MAX_ENTRIES = 0xffff;
const MAX_BYTES = 0xffffffff;

/**
 * Build a ZIP archive as raw bytes.
 *
 * Separate from createZip because a Blob is a black box - jsdom's does not
 * even offer arrayBuffer() - and the archive is worth being able to inspect,
 * both in a test and by an outside unzip tool.
 *
 * @param {Array<{name: string, data: Uint8Array|ArrayBuffer, date?: Date}>} files
 * @returns {Uint8Array}
 */
export const zipBytes = (files = []) => {
  const entries = files.map((file) => {
    const data =
      file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data || new ArrayBuffer(0));
    return {
      name: encodeName(file.name),
      data,
      crc: crc32(data),
      ...dosDateTime(file.date),
    };
  });

  if (entries.length > MAX_ENTRIES) {
    throw new Error('That is too many files for one archive. Please select fewer.');
  }

  const bodySize = entries.reduce((n, e) => n + LOCAL_HEADER + e.name.length + e.data.length, 0);
  const directorySize = entries.reduce((n, e) => n + CENTRAL_HEADER + e.name.length, 0);
  if (bodySize + directorySize > MAX_BYTES) {
    throw new Error('Those files are too large for one archive. Please select fewer.');
  }

  const out = writer(bodySize + directorySize + END_OF_DIRECTORY);

  // Each file, preceded by its own header.
  let offset = 0;
  entries.forEach((entry) => {
    entry.offset = offset;
    out.u32(0x04034b50);
    out.u16(VERSION);
    out.u16(UTF8_NAME);
    out.u16(STORED);
    out.u16(entry.time);
    out.u16(entry.date);
    out.u32(entry.crc);
    out.u32(entry.data.length);
    out.u32(entry.data.length);
    out.u16(entry.name.length);
    out.u16(0); // no extra fields
    out.raw(entry.name);
    out.raw(entry.data);
    offset += LOCAL_HEADER + entry.name.length + entry.data.length;
  });

  // The central directory: the same details again, plus where each file starts.
  // This is the part an unzip tool actually reads.
  entries.forEach((entry) => {
    out.u32(0x02014b50);
    out.u16(VERSION); // version made by
    out.u16(VERSION); // version needed
    out.u16(UTF8_NAME);
    out.u16(STORED);
    out.u16(entry.time);
    out.u16(entry.date);
    out.u32(entry.crc);
    out.u32(entry.data.length);
    out.u32(entry.data.length);
    out.u16(entry.name.length);
    out.u16(0); // extra
    out.u16(0); // comment
    out.u16(0); // disk number
    out.u16(0); // internal attributes
    out.u32(0); // external attributes
    out.u32(entry.offset);
    out.raw(entry.name);
  });

  out.u32(0x06054b50);
  out.u16(0); // this disk
  out.u16(0); // disk holding the directory
  out.u16(entries.length);
  out.u16(entries.length);
  out.u32(directorySize);
  out.u32(bodySize);
  out.u16(0); // no archive comment

  return out.bytes;
};

/**
 * The same archive, as a file ready for saveBlob.
 *
 * @param {Array<{name: string, data: Uint8Array|ArrayBuffer, date?: Date}>} files
 * @returns {Blob}
 */
export const createZip = (files = []) => new Blob([zipBytes(files)], { type: 'application/zip' });

/** The bytes behind a data: URL, for putting into an archive. */
export const dataUrlToBytes = (dataUrl) => {
  const comma = String(dataUrl ?? '').indexOf(',');
  if (comma < 0) return new Uint8Array(0);
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export default createZip;
