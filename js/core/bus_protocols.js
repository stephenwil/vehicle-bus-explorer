// Military Vehicle Data Bus Protocol Codecs & Timing Mechanics
// Authentic wire-level mechanics (parity, CRC-15, ISO 11898 bit-stuffing,
// Word-31 stores checkword, IEEE 802.3 CRC-32) with illustrative ICD payloads.

export const BUS_META = {
  '1553B': {
    id: '1553B',
    name: 'MIL-STD-1553B',
    short: '1553B',
    layer: 1,
    rateLabel: '1.0 Mbps',
    rateBps: 1_000_000,
    color: '#f59e0b',
    hex: 0xf59e0b,
    medium: 'Shielded twisted pair, transformer-coupled, dual-redundant A/B',
    waveform: 'manchester',
    prov: 'std',
  },
  'ARINC429': {
    id: 'ARINC429',
    name: 'ARINC 429',
    short: 'A429',
    layer: 1,
    rateLabel: '100 kbps',
    rateBps: 100_000,
    color: '#10b981',
    hex: 0x10b981,
    medium: 'Shielded twisted pair, ±10V Bipolar RZ simplex (1 TX → ≤20 RX)',
    waveform: 'bipolar_rz',
    prov: 'std',
  },
  'J1939': {
    id: 'J1939',
    name: 'SAE J1939 (CAN 2.0B)',
    short: 'J1939',
    layer: 1,
    rateLabel: '500 kbps',
    rateBps: 500_000,
    color: '#22c55e',
    hex: 0x22c55e,
    medium: 'Differential twisted pair (CAN-H / CAN-L) with 120Ω terminators',
    waveform: 'can_diff',
    prov: 'std',
  },
  '1760E': {
    id: '1760E',
    name: 'MIL-STD-1760E',
    short: '1760E',
    layer: 2,
    rateLabel: '1 Mbps + RF/FO',
    rateBps: 1_000_000,
    color: '#ef4444',
    hex: 0xef4444,
    medium: 'Stores umbilical: dual 1553B + 115V/28V power + safety interlocks',
    waveform: 'manchester',
    prov: 'std',
  },
  'GBE': {
    id: 'GBE',
    name: 'GbE / VICTORY / CMOSS',
    short: 'GbE/VDB',
    layer: 3,
    rateLabel: '1–10 Gbps',
    rateBps: 1_000_000_000,
    color: '#38bdf8',
    hex: 0x38bdf8,
    medium: 'Ruggedized 1000BASE-T / 10GBASE-SR switched IP Ethernet + 3U OpenVPX',
    waveform: 'nrz_eth',
    prov: 'std',
  },
  'ARINC818': {
    id: 'ARINC818',
    name: 'ARINC 818 / Fiber Optic',
    short: 'A818/FO',
    layer: 2,
    rateLabel: '3.18–10 Gbps',
    rateBps: 3_187_500_000,
    color: '#a855f7',
    hex: 0xa855f7,
    medium: '850nm/1310nm optical fiber (ADVP uncompressed sensor/video containers)',
    waveform: 'optical_eye',
    prov: 'std',
  },
};

export const PROV_META = {
  std: { label: 'STANDARD', css: '#38bdf8', long: 'Defined by published military/aerospace protocol standard (MIL-STD / SAE / ARINC / ISO).' },
  pub: { label: 'PUBLIC', css: '#10b981', long: 'Open-source program documentation, prime contractor fact sheets, or public specs.' },
  mod: { label: 'ILLUSTRATIVE', css: '#f59e0b', long: 'Illustrative message ID, schedule, scaling, or node layout modelled for engineering education (not a real ICD).' },
};

// ── Utility helpers ──────────────────────────────────────────────────────────
export function oddParity(val, bits) {
  let ones = 0;
  for (let i = 0; i < bits; i++) ones += (val >>> i) & 1;
  return ones % 2 === 0 ? 1 : 0; // odd total number of 1s
}

export function hex(val, width = 4) {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

export function bin(val, width = 16) {
  return (val >>> 0).toString(2).padStart(width, '0');
}

// IEEE 802.3 CRC-32
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// ISO 11898 CAN CRC-15 (polynomial x^15 + x^14 + x^10 + x^8 + x^7 + x^4 + x^3 + 1 => 0x4599)
export function canCrc15(bitArray) {
  let crc = 0;
  for (let i = 0; i < bitArray.length; i++) {
    const bit = bitArray[i] & 1;
    const nxt = bit ^ ((crc >>> 14) & 1);
    crc = (crc << 1) & 0x7FFF;
    if (nxt) crc ^= 0x4599;
  }
  return crc & 0x7FFF;
}

// ISO 11898 Bit Stuffing (inserts complementary bit after 5 identical consecutive bits)
export function canBitStuff(bitArray) {
  const out = [];
  const stuffIdx = [];
  let runBit = -1;
  let runLen = 0;
  for (let i = 0; i < bitArray.length; i++) {
    const b = bitArray[i] & 1;
    out.push(b);
    if (b === runBit) {
      runLen++;
      if (runLen === 5) {
        const sb = b ^ 1;
        stuffIdx.push(out.length);
        out.push(sb);
        runBit = sb;
        runLen = 1;
      }
    } else {
      runBit = b;
      runLen = 1;
    }
  }
  return { stuffed: out, stuffIdx, stuffCount: stuffIdx.length };
}

export function canBitDestuff(stuffedBits) {
  const out = [];
  let runBit = -1;
  let runLen = 0;
  for (let i = 0; i < stuffedBits.length; i++) {
    const b = stuffedBits[i] & 1;
    if (runLen === 5) {
      if (b === runBit) throw new Error('CAN bit-stuff error at bit ' + i);
      runBit = b;
      runLen = 1;
      continue; // discard stuff bit
    }
    out.push(b);
    if (b === runBit) runLen++;
    else { runBit = b; runLen = 1; }
  }
  return out;
}

// ── 1. MIL-STD-1553B Codec ───────────────────────────────────────────────────
export function encode1553({
  rt = 1,
  tr = 1, // 1 = RT->BC transmit, 0 = BC->RT receive
  sa = 1,
  dataWords = [0x0000],
  busChannel = 'A',
  statusFlags = 0, // 11-bit flags (ME=0x400, SRQ=0x100, BUSY=0x008, SSF=0x004, TF=0x001)
  corruptWordIdx = -1,
  corruptBitIdx = -1,
}) {
  const wc = dataWords.length & 31;
  const cmd16 = ((rt & 31) << 11) | ((tr & 1) << 10) | ((sa & 31) << 5) | wc;
  const sts16 = ((rt & 31) << 11) | (statusFlags & 0x7FF);

  const words = [];
  const makeWord = (type, w16, idx) => {
    let val = w16 & 0xFFFF;
    const expectedP = oddParity(val, 16);
    let p = expectedP;
    let flipped = false;
    if (idx === corruptWordIdx && corruptBitIdx >= 0) {
      if (corruptBitIdx === 16) p ^= 1;
      else val ^= (1 << (15 - corruptBitIdx));
      flipped = true;
    }
    const actualP = oddParity(val, 16);
    const parityOk = (p === actualP);
    return {
      type, // 'CMD' | 'DATA' | 'STS'
      sync: type === 'DATA' ? 'LO-HI (3µs)' : 'HI-LO (3µs)',
      word16: val,
      parity: p,
      parityOk,
      flipped,
      hex: hex(val, 4),
      bits: bin(val, 16),
    };
  };

  words.push(makeWord('CMD', cmd16, 0));
  if (tr === 0) {
    // BC -> RT: Command, Data..., Gap, Status
    dataWords.forEach((dw, i) => words.push(makeWord('DATA', dw, i + 1)));
    words.push(makeWord('STS', sts16, dataWords.length + 1));
  } else {
    // RT -> BC: Command, Gap, Status, Data...
    words.push(makeWord('STS', sts16, 1));
    dataWords.forEach((dw, i) => words.push(makeWord('DATA', dw, i + 2)));
  }

  const allParityOk = words.every(w => w.parityOk);
  const wireUs = words.length * 20 + 8; // 20µs/word + 8µs RT response time

  return {
    protocol: '1553B',
    busChannel,
    rt: rt & 31,
    tr: tr & 1,
    sa: sa & 31,
    wc: dataWords.length,
    cmdWord: cmd16,
    statusWord: sts16,
    words,
    parityOk: allParityOk,
    ok: allParityOk && !(statusFlags & 0x400),
    wireUs,
    headerLabel: `RT${String(rt).padStart(2, '0')} ${tr ? 'TX' : 'RX'} SA${String(sa).padStart(2, '0')} (${dataWords.length}W) [${busChannel}]`,
  };
}

// ── 2. ARINC 429 Codec ───────────────────────────────────────────────────────
export function encodeArinc429({
  labelOctal = 0o203,
  sdi = 0, // 0..3
  bnrValue = 0, // signed 19-bit integer
  ssm = 3, // 0=FW, 1=NCD, 2=FT, 3=NO (Normal Operation)
  speedKbps = 100,
  corruptBitIdx = -1,
}) {
  const lbl = labelOctal & 0xFF;
  const data19 = (Math.round(bnrValue) & 0x7FFFF);
  // ARINC 429 32-bit layout (bits 1..32):
  // bits 1-8: Label, 9-10: SDI, 11-29: Data, 30-31: SSM, 32: Odd Parity
  let low31 = (lbl) | ((sdi & 3) << 8) | (data19 << 10) | ((ssm & 3) << 29);
  let parity = oddParity(low31 >>> 0, 31);
  let word32 = ((parity << 31) | (low31 >>> 0)) >>> 0;

  if (corruptBitIdx >= 0 && corruptBitIdx < 32) {
    word32 = (word32 ^ (1 << corruptBitIdx)) >>> 0;
  }

  const rxParity = (word32 >>> 31) & 1;
  const calcParity = oddParity(word32 & 0x7FFFFFFF, 31);
  const parityOk = rxParity === calcParity;
  const ssmNames = ['Failure Warning (00)', 'No Computed Data (01)', 'Functional Test (10)', 'Normal Operation (11)'];
  const wireUs = (36 / speedKbps) * 1000; // 32 bits + 4-bit NULL inter-word gap

  return {
    protocol: 'ARINC429',
    labelOctal: lbl.toString(8).padStart(3, '0'),
    labelByte: lbl,
    sdi: (word32 >>> 8) & 3,
    data19: (word32 >>> 10) & 0x7FFFF,
    ssm: (word32 >>> 29) & 3,
    ssmName: ssmNames[(word32 >>> 29) & 3],
    parity: rxParity,
    parityOk,
    ok: parityOk && (((word32 >>> 29) & 3) === 3),
    word32,
    hex: hex(word32, 8),
    bits: bin(word32, 32),
    wireUs,
    headerLabel: `L${lbl.toString(8).padStart(3, '0')} SDI${sdi} ${((word32 >>> 29) & 3) === 3 ? 'NO' : 'WARN'}`,
  };
}

// ── 3. SAE J1939 (CAN 2.0B 29-bit Extended) Codec ───────────────────────────
export function encodeJ1939({
  priority = 3, // 0..7
  pgn = 0xF004, // 18-bit PGN (e.g. EEC1 = 61444 = 0xF004)
  sa = 0x00, // Source Address (0x00 = Engine #1)
  dataBytes = [0, 0, 0, 0, 0, 0, 0, 0],
  bitrate = 500_000,
  corruptBitIdx = -1,
}) {
  const prio = priority & 0x7;
  const dp = (pgn >>> 16) & 1;
  const pf = (pgn >>> 8) & 0xFF;
  const ps = pgn & 0xFF;
  const id29 = ((prio << 26) | (0 << 25) | (dp << 24) | (pf << 16) | (ps << 8) | (sa & 0xFF)) >>> 0;
  const id11 = (id29 >>> 18) & 0x7FF;
  const id18 = id29 & 0x3FFFF;
  const dlc = Math.min(8, dataBytes.length);

  const pushBits = (arr, val, n) => {
    for (let i = n - 1; i >= 0; i--) arr.push((val >>> i) & 1);
  };

  const preCrc = [];
  const fields = [];
  const addField = (name, val, n) => {
    const start = preCrc.length;
    pushBits(preCrc, val, n);
    fields.push({ name, start, len: n, val });
  };

  addField('SOF', 0, 1);
  addField('ID-A (11b)', id11, 11);
  addField('SRR', 1, 1);
  addField('IDE', 1, 1);
  addField('ID-B (18b)', id18, 18);
  addField('RTR', 0, 1);
  addField('r1/r0', 0, 2);
  addField('DLC', dlc, 4);
  for (let i = 0; i < dlc; i++) {
    addField(`D${i}`, dataBytes[i] & 0xFF, 8);
  }

  const crc = canCrc15(preCrc);
  const crcStart = preCrc.length;
  const crcInput = [...preCrc];
  pushBits(crcInput, crc, 15);
  fields.push({ name: 'CRC-15', start: crcStart, len: 15, val: crc });

  let bitCorrupted = false;
  if (corruptBitIdx >= 0 && corruptBitIdx < crcInput.length) {
    crcInput[corruptBitIdx] ^= 1;
    bitCorrupted = true;
  }

  const rxCrc = canCrc15(crcInput.slice(0, crcStart));
  let storedCrc = 0;
  for (let i = 0; i < 15; i++) storedCrc = (storedCrc << 1) | crcInput[crcStart + i];
  const crcOk = (rxCrc === storedCrc);

  const { stuffed, stuffIdx, stuffCount } = canBitStuff(crcInput);
  // Fixed unstuffed trailer: CRCDel(1), ACK(0), ACKDel(1), EOF(7x1)
  const trailer = [1, 0, 1, 1, 1, 1, 1, 1, 1, 1];
  const wireBits = [...stuffed, ...trailer];
  const wireUs = (wireBits.length / bitrate) * 1e6;

  return {
    protocol: 'J1939',
    priority: prio,
    pgn,
    pgnHex: hex(pgn, 4),
    sa: sa & 0xFF,
    saHex: hex(sa & 0xFF, 2),
    id29,
    idHex: hex(id29, 8),
    dlc,
    dataBytes: dataBytes.slice(0, dlc).map(b => b & 0xFF),
    crc15: storedCrc,
    calcCrc15: rxCrc,
    crcOk,
    ok: crcOk && !bitCorrupted,
    rawBitCount: crcInput.length + trailer.length,
    stuffCount,
    stuffIdx,
    totalBits: wireBits.length,
    wireBits,
    fields,
    wireUs,
    headerLabel: `PGN ${hex(pgn, 4)} SA ${hex(sa & 0xFF, 2)} P${prio}`,
  };
}

// ── 4. MIL-STD-1760E Stores Codec ───────────────────────────────────────────
export function encode1760({
  station = 1, // RT address for pylon/bay
  sa = 12,
  storeType = 'AGM-114R',
  headerWord = 0xA101,
  payloadWords = [0x0100, 0x0200, 0x0040],
  interlocks = { masterArm: true, wow: false, consent: true },
  busChannel = 'A',
  corruptWordIdx = -1,
  corruptBitIdx = -1,
}) {
  // Word 31 Checkword: 16-bit 2's complement checksum over header + payload
  const body = [headerWord & 0xFFFF, ...payloadWords.map(w => w & 0xFFFF)];
  const sum = body.reduce((a, b) => (a + b) & 0xFFFF, 0);
  const checkword = ((~sum + 1) & 0xFFFF);
  const allData = [...body, checkword];

  const base = encode1553({
    rt: station,
    tr: 0,
    sa,
    dataWords: allData,
    busChannel,
    corruptWordIdx,
    corruptBitIdx,
  });

  // Verify Word 31 checksum on the actual (possibly corrupted) data words
  const rxData = base.words.filter(w => w.type === 'DATA').map(w => w.word16);
  const rxSum = rxData.reduce((a, b) => (a + b) & 0xFFFF, 0);
  const checkwordOk = (rxSum === 0);

  return {
    ...base,
    protocol: '1760E',
    station,
    storeType,
    headerWord,
    checkword,
    checkwordOk,
    interlocks,
    ok: base.parityOk && checkwordOk,
    headerLabel: `STA${station} ${storeType} W31=${hex(checkword, 4)}`,
  };
}

// ── 5. GbE / VICTORY / CMOSS Codec ──────────────────────────────────────────
export function encodeVictoryGbE({
  vlan = 20,
  pcp = 5, // 802.1Q QoS priority
  srcIp = '10.42.1.10',
  dstIp = '239.42.1.255',
  udpPort = 5001,
  service = 'SharedPNT.Position',
  payloadText = '{}',
  rateGbps = 1,
  corruptByteIdx = -1,
}) {
  const enc = new TextEncoder();
  const payloadBytes = Array.from(enc.encode(payloadText));
  const fcs = crc32(payloadBytes);
  const rxPayload = [...payloadBytes];
  if (corruptByteIdx >= 0 && corruptByteIdx < rxPayload.length) {
    rxPayload[corruptByteIdx] ^= 0x01;
  }
  const rxFcs = crc32(rxPayload);
  const fcsOk = (fcs === rxFcs);
  const frameBytes = Math.max(64, 18 + 20 + 8 + payloadBytes.length + 4); // Eth+VLAN+IP+UDP+Payload+FCS
  const wireUs = ((frameBytes * 8) / (rateGbps * 1e9)) * 1e6;

  return {
    protocol: 'GBE',
    vlan,
    pcp,
    srcIp,
    dstIp,
    udpPort,
    service,
    payloadText,
    frameBytes,
    fcs,
    rxFcs,
    fcsOk,
    ok: fcsOk,
    rateGbps,
    wireUs,
    headerLabel: `VLAN${vlan} :${udpPort} ${service}`,
  };
}

// ── 6. ARINC 818 / Fiber Optic Video/Radar Codec ────────────────────────────
export function encodeArinc818({
  objectId = 0x01,
  streamName = 'EO/IR FLIR',
  resolution = '1280×1024 @ 60Hz',
  rateGbps = 3.1875,
  frameSeq = 1,
  lineCount = 1024,
  corruptCrc = false,
}) {
  const hdrBytes = [0xBC, objectId & 0xFF, (frameSeq >> 8) & 0xFF, frameSeq & 0xFF, (lineCount >> 8) & 0xFF, lineCount & 0xFF];
  const fcs = crc32(hdrBytes);
  const rxFcs = corruptCrc ? (fcs ^ 0x80000001) >>> 0 : fcs;
  const crcOk = (fcs === rxFcs);
  const frameBytes = lineCount * 2560; // 16-bit pixels approx container size
  const wireUs = ((frameBytes * 8) / (rateGbps * 1e9)) * 1e6;

  return {
    protocol: 'ARINC818',
    objectId,
    streamName,
    resolution,
    rateGbps,
    frameSeq,
    lineCount,
    fcs,
    rxFcs,
    crcOk,
    ok: crcOk,
    wireUs,
    headerLabel: `OBJ${hex(objectId, 2)} #${frameSeq} ${streamName}`,
  };
}
