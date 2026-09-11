import { zipBytes, crc32, dataUrlToBytes } from '../zip';

/**
 * The archive is read by whatever unzip tool the person on the other end
 * happens to have - Windows Explorer, the Files app on a phone, a specialist's
 * mail client - none of which this app controls. So these tests read the bytes
 * back the way those tools do, off the central directory, rather than trusting
 * the writer to agree with itself.
 *
 * The generated archive has also been opened with Windows' own Expand-Archive,
 * which is the check no test in here can make.
 */

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;

/** Read an archive the way an unzip tool does: end record, then directory. */
const readZip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(SIG_END);

  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const entries = [];

  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(SIG_CENTRAL);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));

    // Follow the offset into the body and take the data out.
    expect(view.getUint32(offset, true)).toBe(SIG_LOCAL);
    const localNameLength = view.getUint16(offset + 26, true);
    const localExtraLength = view.getUint16(offset + 28, true);
    const dataAt = offset + 30 + localNameLength + localExtraLength;

    entries.push({ name, flags, method, crc, size, data: bytes.subarray(dataAt, dataAt + size) });
    at += 46 + nameLength;
  }

  return entries;
};

const bytesOf = (text) => new TextEncoder().encode(text);

describe('crc32', () => {
  it('matches the value every other zip tool computes', () => {
    // The check value from the CRC-32 specification.
    expect(crc32(bytesOf('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('zipBytes', () => {
  it('round-trips each file, byte for byte', () => {
    const files = [
      { name: 'first.txt', data: bytesOf('hello from the clinic') },
      { name: 'second.bin', data: new Uint8Array([0, 1, 2, 253, 254, 255]) },
    ];

    const entries = readZip(zipBytes(files));

    expect(entries.map((e) => e.name)).toEqual(['first.txt', 'second.bin']);
    expect(new TextDecoder().decode(entries[0].data)).toBe('hello from the clinic');
    expect(Array.from(entries[1].data)).toEqual([0, 1, 2, 253, 254, 255]);
  });

  it('records a checksum an unzip tool will accept', () => {
    const data = bytesOf('an x-ray, more or less');
    const [entry] = readZip(zipBytes([{ name: 'x.bin', data }]));

    expect(entry.crc).toBe(crc32(data));
    expect(entry.size).toBe(data.length);
  });

  it('stores rather than compresses, which is method 0', () => {
    const [entry] = readZip(zipBytes([{ name: 'x.bin', data: bytesOf('x') }]));
    expect(entry.method).toBe(0);
  });

  it('keeps an Arabic name intact by flagging it as UTF-8', () => {
    // Half this clinic's patients have Arabic names. Without the flag their
    // images arrive at the far end as mojibake.
    const arabic = 'صورة - عبد الرحمن - 2026-09-10.png';
    const [entry] = readZip(zipBytes([{ name: arabic, data: bytesOf('x') }]));

    expect(entry.name).toBe(arabic);
    // Bit 11 is what tells the reader the name is UTF-8.
    expect(entry.flags & 0x0800).toBe(0x0800);
  });

  it('writes an empty archive rather than something malformed', () => {
    expect(readZip(zipBytes([]))).toEqual([]);
  });

  it('does not let a name climb out of the archive', () => {
    const [entry] = readZip(zipBytes([{ name: '/etc/passwd', data: bytesOf('x') }]));
    expect(entry.name).toBe('etc/passwd');
  });

  it('refuses more files than the format can address, instead of writing a lie', () => {
    const many = Array.from({ length: 65536 }, (_, i) => ({
      name: `f${i}`,
      data: new Uint8Array(0),
    }));
    expect(() => zipBytes(many)).toThrow(/too many files/i);
  });
});

describe('dataUrlToBytes', () => {
  it('recovers the bytes a stored image was encoded from', () => {
    const png = 'iVBORw0KGgo=';
    const bytes = dataUrlToBytes(`data:image/png;base64,${png}`);

    expect(Array.from(bytes)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it('gives nothing back for something that is not a data URL', () => {
    expect(dataUrlToBytes('')).toHaveLength(0);
    expect(dataUrlToBytes(null)).toHaveLength(0);
  });
});
