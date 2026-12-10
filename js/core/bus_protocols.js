// Multi-Domain Vehicle Data Bus Protocol Codecs & Timing Mechanics
// Authentic wire-level mechanics across 10 protocols:
//   MIL-STD-1553B, ARINC 429, SAE J1939 (29-bit CAN), MIL-STD-1760E,
//   GbE / VICTORY / CMOSS, ARINC 818 / Fiber,
//   STANAG 3910 (EFAbus), SAE AS5643 (IEEE 1394b), Fibre Channel (2GFC),
//   and ISO 11898 11-bit Automotive CAN (HS-CAN / MS-CAN).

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
  'CAN11': {
    id: 'CAN11',
    name: 'ISO 11898 CAN (11-bit)',
    short: 'CAN-11',
    layer: 1,
    rateLabel: '125–500 kbps',
    rateBps: 500_000,
    color: '#34d399',
    hex: 0x34d399,
    medium: 'Automotive twisted pair (HS-CAN 500k / MS-CAN 125k), 120Ω ends',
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
  'STANAG3910': {
    id: 'STANAG3910',
    name: 'STANAG 3910 (EFAbus)',
    short: 'EFAbus',
    layer: 2,
    rateLabel: '1M LS + 20M HS',
    rateBps: 20_000_000,
    color: '#fb923c',
    hex: 0xfb923c,
    medium: 'Dual 1553B copper control + 850nm 20 Mbps optical star coupler',
    waveform: 'stanag_hs',
    prov: 'std',
  },
  'AS5643': {
    id: 'AS5643',
    name: 'SAE AS5643 (IEEE 1394b)',
    short: 'AS5643',
    layer: 1,
    rateLabel: '400 Mbps (S400b)',
    rateBps: 393_216_000,
    color: '#0ea5e9',
    hex: 0x0ea5e9,
    medium: 'Transformer-isolated 1394b self-healing loop · 12.5ms STOF TDMA',
    waveform: 'as5643_eye',
    prov: 'std',
  },
  'FC': {
    id: 'FC',
    name: 'Fibre Channel (2GFC)',
    short: '2GFC',
    layer: 3,
    rateLabel: '2.125 Gbps',
    rateBps: 2_125_000_000,
    color: '#c084fc',
    hex: 0xc084fc,
    medium: 'Dual-switch optical Fibre Channel fabric (FC-FS SOF/EOF + CRC-32)',
    waveform: 'optical_eye',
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
  std: { label: 'STANDARD', css: '#38bdf8', long: 'Defined by published military/aerospace/automotive protocol standard (MIL-STD / STANAG / SAE / ARINC / ISO).' },
  pub: { label: 'PUBLIC', css: '#10b981', long: 'Open-source program documentation, NASA NTRS papers, prime contractor fact sheets, or public specs.' },
  mod: { label: 'ILLUSTRATIVE', css: '#f59e0b', long: 'Illustrative message ID, schedule, scaling, or node layout modelled for engineering education (not a real ICD/DBC).' },
};

// ── Utility helpers ──────────────────────────────────────────────────────────
export function oddParity(val, bits) {
  let ones = 0;
  for (let i = 0; i < bits; i++) ones += (val >>> i) & 1;
  return ones % 2 === 0 ? 1 : 0;
}

export function hex(val, width = 4) {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(width, '0');
}

export function bin(val, width = 16) {
  return (val >>> 0).toString(2).padStart(width, '0');
}

// IEEE 802.3 Reflected CRC-32 (Ethernet / FC / ARINC 818)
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

// IEEE 1394 / AS5643 MSB-first CRC-32 (poly 0x04C11DB7, matches f35sim/as5643.py byte-for-byte)
const CRC32_1394_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 24;
    for (let k = 0; k < 8; k++) c = (c & 0x80000000) ? ((c << 1) ^ 0x04C11DB7) : (c << 1);
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32_1394(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    c = ((c << 8) ^ CRC32_1394_TABLE[((c >>> 24) ^ bytes[i]) & 0xFF]) >>> 0;
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// CRC-16 CCITT (STANAG 3910 High-Speed Optical FCS, poly 0x1021)
export function crc16Ccitt(bytes) {
  let c = 0xFFFF;
  for (let i = 0; i < bytes.length; i++) {
    c ^= (bytes[i] & 0xFF) << 8;
    for (let k = 0; k < 8; k++) c = (c & 0x8000) ? (((c << 1) ^ 0x1021) & 0xFFFF) : ((c << 1) & 0xFFFF);
  }
  return c & 0xFFFF;
}

// ISO 11898 CAN CRC-15 (poly 0x4599)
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

// ISO 11898 Bit Stuffing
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
      continue;
    }
    out.push(b);
    if (b === runBit) runLen++;
    else { runBit = b; runLen = 1; }
  }
  return out;
}

// ── 1. MIL-STD-1553B Codec ───────────────────────────────────────────────────
export const MODE_CODES = {
  0: 'Dynamic bus control', 1: 'Synchronise', 2: 'Transmit status word', 3: 'Initiate self-test',
  4: 'Transmitter shutdown', 5: 'Override transmitter shutdown', 6: 'Inhibit terminal flag',
  7: 'Override inhibit terminal flag', 8: 'Reset remote terminal', 16: 'Transmit vector word',
  17: 'Synchronise (with data word)', 18: 'Transmit last command', 19: 'Transmit BIT word',
  20: 'Selected transmitter shutdown', 21: 'Override selected transmitter shutdown',
};

export function decode1553Status(sts16) {
  const w = sts16 & 0xFFFF;
  return {
    rt: (w >> 11) & 31,
    messageError: !!(w & 0x400), instrumentation: !!(w & 0x200), serviceRequest: !!(w & 0x100),
    broadcastReceived: !!(w & 0x10), busy: !!(w & 0x8), subsystemFlag: !!(w & 0x4),
    dynamicBusControl: !!(w & 0x2), terminalFlag: !!(w & 0x1),
  };
}

export function encode1553({
  rt = 1, tr = 1, sa = 1, dataWords = [0x0000], busChannel = 'A',
  statusFlags = 0, corruptWordIdx = -1, corruptBitIdx = -1,
  xfer = null, mc = null, rt2 = null, sa2 = null, noResponse = false,
}) {
  if (!xfer) xfer = mc !== null ? 'MODE' : (tr ? 'RT_BC' : 'BC_RT');
  const isMode = mc !== null && (xfer === 'MODE' || xfer === 'BCAST');
  if (xfer === 'BCAST') rt = 31;
  // Mode codes >= 16 carry one data word; the command's WC field holds the mode code itself.
  const data = isMode ? (mc >= 16 ? dataWords.slice(0, 1) : []) : dataWords;
  const wc = data.length;
  if (isMode) tr = (mc === 17 || mc === 20 || mc === 21) ? 0 : 1;
  else if (xfer === 'BC_RT' || xfer === 'RT_RT' || xfer === 'BCAST') tr = 0;
  else if (xfer === 'RT_BC') tr = 1;
  const wcField = isMode ? (mc & 31) : (wc & 31);
  const saField = isMode ? (sa === 31 ? 31 : 0) : (sa & 31);
  const cmd16 = ((rt & 31) << 11) | ((tr & 1) << 10) | ((saField & 31) << 5) | wcField;
  const rtTx = (rt2 ?? rt) & 31;
  const cmd2 = xfer === 'RT_RT' ? ((rtTx << 11) | (1 << 10) | (((sa2 ?? 1) & 31) << 5) | (wc & 31)) : null;
  const sts16 = ((xfer === 'RT_RT' ? rtTx : (rt & 31)) << 11) | (statusFlags & 0x7FF);
  const stsRx16 = ((rt & 31) << 11) | (statusFlags & 0x7FF);

  const words = [];
  const makeWord = (type, w16) => {
    const idx = words.length;
    let val = w16 & 0xFFFF;
    let p = oddParity(val, 16);
    let flipped = false;
    if (idx === corruptWordIdx && corruptBitIdx >= 0) {
      if (corruptBitIdx === 16) p ^= 1;
      else val ^= (1 << (15 - corruptBitIdx));
      flipped = true;
    }
    const parityOk = (p === oddParity(val, 16));
    words.push({
      type, sync: type === 'DATA' ? 'LO-HI (3µs)' : 'HI-LO (3µs)',
      word16: val, parity: p, parityOk, flipped, hex: hex(val, 4), bits: bin(val, 16),
    });
  };
  const gaps = [];
  const gap = (us, label) => gaps.push({ afterWord: words.length - 1, us, label });
  const respond = () => {
    if (noResponse) gap(14, 'No-response timeout');
    else { gap(8, 'RT response gap'); makeWord('STS', sts16); }
  };

  makeWord('CMD', cmd16);
  if (cmd2 !== null) makeWord('CMD', cmd2);
  if (xfer === 'BCAST') {
    data.forEach(dw => makeWord('DATA', dw));
  } else if (xfer === 'RT_RT') {
    respond();
    if (!noResponse) {
      data.forEach(dw => makeWord('DATA', dw));
      gap(8, 'RT response gap'); makeWord('STS', stsRx16);
    }
  } else if (tr === 0) { // BC_RT and receive-type mode codes: BC sends data, RT answers
    data.forEach(dw => makeWord('DATA', dw));
    respond();
  } else { // RT_BC and transmit-type mode codes: RT answers with status, then data
    respond();
    if (!noResponse) data.forEach(dw => makeWord('DATA', dw));
  }

  const allParityOk = words.every(w => w.parityOk);
  const wireUs = words.length * 20 + gaps.reduce((a, g) => a + g.us, 0);
  const status = (xfer === 'BCAST' || noResponse) ? null : decode1553Status(sts16);
  const modeName = isMode ? (MODE_CODES[mc] || `Reserved mode code ${mc}`) : null;
  const pad = n => String(n).padStart(2, '0');
  const label = xfer === 'RT_RT'
    ? `RT${pad(rt)} RX SA${pad(sa)} ← RT${pad(rtTx)} TX SA${pad(sa2 ?? 1)} (${wc}W) [${busChannel}]`
    : isMode
      ? `RT${pad(rt)} MODE ${mc} ${modeName}${xfer === 'BCAST' ? ' (bcast)' : ''} [${busChannel}]`
      : `RT${pad(rt)} ${xfer === 'BCAST' ? 'BCAST RX' : (tr ? 'TX' : 'RX')} SA${pad(sa)} (${wc}W) [${busChannel}]`;

  return {
    protocol: '1553B', busChannel, rt: rt & 31, tr: tr & 1, sa: sa & 31,
    wc, cmdWord: cmd16, statusWord: sts16, words,
    xfer, modeCode: isMode ? mc : null, modeName, cmdWord2: cmd2,
    rt2: xfer === 'RT_RT' ? rtTx : null, sa2: xfer === 'RT_RT' ? (sa2 ?? 1) & 31 : null,
    status, noResponse: !!noResponse, gaps,
    parityOk: allParityOk, ok: allParityOk && !noResponse && !(statusFlags & 0x400), wireUs,
    headerLabel: noResponse ? `${label} NO RESPONSE` : label,
  };
}

// CAN error frame: 6-bit error flag (dominant if error-active, recessive if error-passive) + 8 recessive delimiter bits.
export function encodeCanErrorFrame({ errorType = 'BIT', passive = false, bitrate = 500_000 }) {
  const wireBits = [...Array(6).fill(passive ? 1 : 0), ...Array(8).fill(1)];
  return {
    protocol: 'CAN_ERR', errorType, passive, wireBits, flagBits: 6, delimiterBits: 8,
    wireUs: wireBits.length * (1e6 / bitrate),
    headerLabel: `${passive ? 'PASSIVE' : 'ACTIVE'} ERROR FRAME (${errorType})`,
  };
}

// ── 2. ARINC 429 Codec ───────────────────────────────────────────────────────
export function encodeArinc429({
  labelOctal = 0o203, sdi = 0, bnrValue = 0, ssm = 3, speedKbps = 100, corruptBitIdx = -1,
}) {
  const lbl = labelOctal & 0xFF;
  const data19 = (Math.round(bnrValue) & 0x7FFFF);
  const low31 = (lbl) | ((sdi & 3) << 8) | (data19 << 10) | ((ssm & 3) << 29);
  const parity = oddParity(low31 >>> 0, 31);
  let word32 = ((parity << 31) | (low31 >>> 0)) >>> 0;
  if (corruptBitIdx >= 0 && corruptBitIdx < 32) word32 = (word32 ^ (1 << corruptBitIdx)) >>> 0;

  const rxParity = (word32 >>> 31) & 1;
  const parityOk = rxParity === oddParity(word32 & 0x7FFFFFFF, 31);
  const ssmNames = ['Failure Warning (00)', 'No Computed Data (01)', 'Functional Test (10)', 'Normal Operation (11)'];
  const wireUs = (36 / speedKbps) * 1000;

  return {
    protocol: 'ARINC429', labelOctal: lbl.toString(8).padStart(3, '0'), labelByte: lbl,
    sdi: (word32 >>> 8) & 3, data19: (word32 >>> 10) & 0x7FFFF, ssm: (word32 >>> 29) & 3,
    ssmName: ssmNames[(word32 >>> 29) & 3], parity: rxParity, parityOk,
    ok: parityOk && (((word32 >>> 29) & 3) === 3), word32, hex: hex(word32, 8), bits: bin(word32, 32),
    wireUs, headerLabel: `L${lbl.toString(8).padStart(3, '0')} SDI${sdi} ${((word32 >>> 29) & 3) === 3 ? 'NO' : 'WARN'}`,
  };
}

// ── 3. SAE J1939 (CAN 2.0B 29-bit Extended) Codec ───────────────────────────
export function encodeJ1939({
  priority = 3, pgn = 0xF004, sa = 0x00, dataBytes = [0, 0, 0, 0, 0, 0, 0, 0],
  bitrate = 500_000, corruptBitIdx = -1,
}) {
  const prio = priority & 0x7;
  const dp = (pgn >>> 16) & 1;
  const pf = (pgn >>> 8) & 0xFF;
  const ps = pgn & 0xFF;
  const id29 = ((prio << 26) | (dp << 24) | (pf << 16) | (ps << 8) | (sa & 0xFF)) >>> 0;
  const id11 = (id29 >>> 18) & 0x7FF;
  const id18 = id29 & 0x3FFFF;
  const dlc = Math.min(8, dataBytes.length);

  const pushBits = (arr, val, n) => { for (let i = n - 1; i >= 0; i--) arr.push((val >>> i) & 1); };
  const preCrc = [];
  pushBits(preCrc, 0, 1);     // SOF
  pushBits(preCrc, id11, 11); // ID-A
  pushBits(preCrc, 1, 1);     // SRR
  pushBits(preCrc, 1, 1);     // IDE
  pushBits(preCrc, id18, 18); // ID-B
  pushBits(preCrc, 0, 1);     // RTR
  pushBits(preCrc, 0, 2);     // r1/r0
  pushBits(preCrc, dlc, 4);   // DLC
  for (let i = 0; i < dlc; i++) pushBits(preCrc, dataBytes[i] & 0xFF, 8);

  const crc = canCrc15(preCrc);
  const crcStart = preCrc.length;
  const crcInput = [...preCrc];
  pushBits(crcInput, crc, 15);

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
  const trailer = [1, 0, 1, 1, 1, 1, 1, 1, 1, 1];
  const wireBits = [...stuffed, ...trailer];
  const wireUs = (wireBits.length / bitrate) * 1e6;

  return {
    protocol: 'J1939', priority: prio, pgn, pgnHex: hex(pgn, 4), sa: sa & 0xFF, saHex: hex(sa & 0xFF, 2),
    id29, idHex: hex(id29, 8), dlc, dataBytes: dataBytes.slice(0, dlc).map(b => b & 0xFF),
    crc15: storedCrc, calcCrc15: rxCrc, crcOk, ok: crcOk && !bitCorrupted,
    rawBitCount: crcInput.length + trailer.length, stuffCount, stuffIdx, totalBits: wireBits.length,
    wireBits, wireUs, headerLabel: `PGN ${hex(pgn, 4)} SA ${hex(sa & 0xFF, 2)} P${prio}`,
  };
}

// ── 4. ISO 11898 11-Bit Base Automotive CAN (Ford Ranger HS-CAN / MS-CAN) ───
export function encodeCan11({
  id11 = 0x201, dataBytes = [0, 0, 0, 0, 0, 0, 0, 0], bitrate = 500_000, corruptBitIdx = -1,
}) {
  const id = id11 & 0x7FF;
  const dlc = Math.min(8, dataBytes.length);
  const pushBits = (arr, val, n) => { for (let i = n - 1; i >= 0; i--) arr.push((val >>> i) & 1); };
  const preCrc = [];
  pushBits(preCrc, 0, 1);   // SOF
  pushBits(preCrc, id, 11); // 11-bit Arb ID
  pushBits(preCrc, 0, 1);   // RTR
  pushBits(preCrc, 0, 1);   // IDE (0 = base 11-bit)
  pushBits(preCrc, 0, 1);   // r0
  pushBits(preCrc, dlc, 4); // DLC
  for (let i = 0; i < dlc; i++) pushBits(preCrc, dataBytes[i] & 0xFF, 8);

  const crc = canCrc15(preCrc);
  const crcStart = preCrc.length;
  const crcInput = [...preCrc];
  pushBits(crcInput, crc, 15);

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
  const trailer = [1, 0, 1, 1, 1, 1, 1, 1, 1, 1];
  const wireBits = [...stuffed, ...trailer];
  const wireUs = (wireBits.length / bitrate) * 1e6;

  return {
    protocol: 'CAN11', id11: id, idHex: hex(id, 3), dlc, bitrate,
    dataBytes: dataBytes.slice(0, dlc).map(b => b & 0xFF),
    crc15: storedCrc, calcCrc15: rxCrc, crcOk, ok: crcOk && !bitCorrupted,
    rawBitCount: crcInput.length + trailer.length, stuffCount, stuffIdx, totalBits: wireBits.length,
    wireBits, wireUs, headerLabel: `ID ${hex(id, 3)} [${dlc}B] ${Math.round(bitrate / 1000)}k`,
  };
}

// ── 5. MIL-STD-1760E Stores Codec ───────────────────────────────────────────
export function encode1760({
  station = 1, sa = 12, storeType = 'AGM-114R', headerWord = 0xA101,
  payloadWords = [0x0100, 0x0200, 0x0040],
  interlocks = { masterArm: true, wow: false, consent: true },
  busChannel = 'A', corruptWordIdx = -1, corruptBitIdx = -1, noResponse = false,
}) {
  const body = [headerWord & 0xFFFF, ...payloadWords.map(w => w & 0xFFFF)];
  const sum = body.reduce((a, b) => (a + b) & 0xFFFF, 0);
  const checkword = ((~sum + 1) & 0xFFFF);
  const allData = [...body, checkword];

  const base = encode1553({
    rt: station, tr: 0, sa, dataWords: allData, busChannel, corruptWordIdx, corruptBitIdx, noResponse,
  });

  const rxData = base.words.filter(w => w.type === 'DATA').map(w => w.word16);
  const rxSum = rxData.reduce((a, b) => (a + b) & 0xFFFF, 0);
  const checkwordOk = (rxSum === 0);

  return {
    ...base, protocol: '1760E', station, storeType, headerWord, checkword, checkwordOk,
    interlocks, ok: base.parityOk && checkwordOk && !base.noResponse,
    headerLabel: `STA${station} ${storeType} W31=${hex(checkword, 4)}${base.noResponse ? ' NO RESPONSE' : ''}`,
  };
}

// ── 6. STANAG 3910 (EFAbus — Eurofighter Typhoon) Codec ─────────────────────
export function encodeStanag3910({
  lsRt = 5, lsSa = 26, hsWordCount = 32, hsFc = 0x04, hsDa = 0x01, hsSa = 0x05,
  hsWords = [0x3910, 0x0020, 0xA5A5, 0x1234], busChannel = 'A', corruptHs = false, noResponse = false,
}) {
  // Low-Speed 1553B Action Word triggers the 20 Mbps High-Speed Optical Burst
  const lsCmd = encode1553({ rt: lsRt, tr: 0, sa: lsSa, dataWords: [0x8000 | (hsWordCount & 0xFFF)], busChannel, noResponse });
  const hsBytes = [hsFc & 0xFF, hsDa & 0xFF, hsSa & 0xFF];
  for (const w of hsWords) { hsBytes.push((w >> 8) & 0xFF, w & 0xFF); }
  const fcs = crc16Ccitt(hsBytes);
  const rxBytes = [...hsBytes];
  if (corruptHs && rxBytes.length > 3) rxBytes[3] ^= 0x04;
  const rxFcs = crc16Ccitt(rxBytes);
  const fcsOk = (fcs === rxFcs);
  // no status from the RT means no high-speed burst follows the action word
  const hsUs = noResponse ? 0 : ((hsWordCount * 16 + 72) / 20_000_000) * 1e6;
  const wireUs = lsCmd.wireUs + hsUs;

  return {
    protocol: 'STANAG3910', busChannel, lsCmd, lsRt, lsSa, hsFc, hsDa, hsSa,
    hsWordCount, hsWords, fcs, rxFcs, fcsOk, ok: lsCmd.ok && fcsOk, wireUs, hsUs, noResponse: !!noResponse,
    headerLabel: `LS RT${String(lsRt).padStart(2, '0')} → HS 20M (${hsWordCount}W) [${busChannel}]${noResponse ? ' NO RESPONSE' : ''}`,
  };
}

// ── 7. SAE AS5643 (IEEE 1394b S400b — F-35 Lightning II) Codec ──────────────
export function encodeAs5643({
  channel = 1, msgId = 0x0101, health = 0x00000001, payloadQuads = [0x00000000, 0x00000000],
  branch = 'A', isStof = false, corruptCrc = false, corruptVpc = false,
}) {
  const q2b = (q) => [(q >>> 24) & 255, (q >>> 16) & 255, (q >>> 8) & 255, q & 255];
  const dq = [msgId >>> 0, health >>> 0, ...payloadQuads.map(q => q >>> 0)];
  let vpcVal = 0;
  for (const q of dq) vpcVal = (vpcVal ^ q) >>> 0;
  const txVpc = (corruptVpc ? (vpcVal ^ 0x000000FF) : vpcVal) >>> 0;
  const allDataQuads = [...dq, txVpc];
  const dataBytes = allDataQuads.flatMap(q2b);

  const tcode = 0xA; // Async Stream
  const q0 = ((dataBytes.length << 16) | (1 << 14) | ((channel & 0x3F) << 8) | (tcode << 4)) >>> 0;
  const hdrBytes = q2b(q0);
  const hdrCrc = crc32_1394(hdrBytes);
  const dataCrc = crc32_1394(dataBytes);
  const rxDataCrc = corruptCrc ? ((dataCrc ^ 0x00010000) >>> 0) : dataCrc;

  // Verify VPC and Data CRC independently (matches F-35 AS5643 decoder logic!)
  let checkVpc = 0;
  for (let i = 0; i < allDataQuads.length - 1; i++) checkVpc = (checkVpc ^ allDataQuads[i]) >>> 0;
  const vpcOk = (checkVpc === allDataQuads[allDataQuads.length - 1]);
  const crcOk = (dataCrc === rxDataCrc);
  const totalBytes = 8 + dataBytes.length + 4;
  const wireUs = (totalBytes * 8) / 393.216 + 1.2;

  return {
    protocol: 'AS5643', branch, channel, tcode, msgId, health, payloadQuads,
    q0, hdrCrc, dataCrc, rxDataCrc, vpc: txVpc, calcVpc: checkVpc,
    isStof, vpcOk, crcOk, ok: vpcOk && crcOk, totalBytes, wireUs,
    headerLabel: `${isStof ? 'STOF' : 'CH' + String(channel).padStart(2, '0')} ${hex(msgId, 4)} [Br-${branch}]`,
  };
}

// ── 8. Fibre Channel (2GFC — F-35 ICP Mission Fabric) Codec ─────────────────
export function encodeFibreChannel({
  dId = 0x010200, sId = 0x010100, oxId = 0x0042, streamName = 'ICP Sensor Fusion',
  payloadText = '{}', fabric = 'SW-A', corruptCrc = false,
}) {
  const enc = new TextEncoder();
  const payloadBytes = Array.from(enc.encode(payloadText));
  const fcs = crc32(payloadBytes);
  const rxFcs = corruptCrc ? ((fcs ^ 0x00100000) >>> 0) : fcs;
  const crcOk = (fcs === rxFcs);
  const frameBytes = 36 + payloadBytes.length; // SOF(4) + Hdr(24) + Payload + CRC(4) + EOF(4)
  const wireUs = ((frameBytes * 10) / 2_125_000_000) * 1e6; // 8b/10b @ 2.125 GBd

  return {
    protocol: 'FC', dId, sId, oxId, fabric, streamName, payloadText,
    frameBytes, fcs, rxFcs, crcOk, ok: crcOk, wireUs,
    headerLabel: `2GFC ${hex(sId, 6)}→${hex(dId, 6)} [${fabric}]`,
  };
}

// ── 9. GbE / VICTORY / CMOSS Codec ──────────────────────────────────────────
export function encodeVictoryGbE({
  vlan = 20, pcp = 5, srcIp = '10.42.1.10', dstIp = '239.42.1.255', udpPort = 5001,
  service = 'SharedPNT.Position', payloadText = '{}', rateGbps = 1, corruptByteIdx = -1,
}) {
  const enc = new TextEncoder();
  const payloadBytes = Array.from(enc.encode(payloadText));
  const fcs = crc32(payloadBytes);
  const rxPayload = [...payloadBytes];
  if (corruptByteIdx >= 0 && corruptByteIdx < rxPayload.length) rxPayload[corruptByteIdx] ^= 0x01;
  const rxFcs = crc32(rxPayload);
  const fcsOk = (fcs === rxFcs);
  const frameBytes = Math.max(64, 18 + 20 + 8 + payloadBytes.length + 4);
  const wireUs = ((frameBytes * 8) / (rateGbps * 1e9)) * 1e6;

  return {
    protocol: 'GBE', vlan, pcp, srcIp, dstIp, udpPort, service, payloadText,
    frameBytes, fcs, rxFcs, fcsOk, ok: fcsOk, rateGbps, wireUs,
    headerLabel: `VLAN${vlan} :${udpPort} ${service}`,
  };
}

// ── 10. ARINC 818 / Fiber Optic Video/Radar Codec ───────────────────────────
export function encodeArinc818({
  objectId = 0x01, streamName = 'EO/IR FLIR', resolution = '1280×1024 @ 60Hz',
  rateGbps = 3.1875, frameSeq = 1, lineCount = 1024, corruptCrc = false,
}) {
  const hdrBytes = [0xBC, objectId & 0xFF, (frameSeq >> 8) & 0xFF, frameSeq & 0xFF, (lineCount >> 8) & 0xFF, lineCount & 0xFF];
  const fcs = crc32(hdrBytes);
  const rxFcs = corruptCrc ? ((fcs ^ 0x80000001) >>> 0) : fcs;
  const crcOk = (fcs === rxFcs);
  const frameBytes = lineCount * 2560;
  const wireUs = ((frameBytes * 8) / (rateGbps * 1e9)) * 1e6;

  return {
    protocol: 'ARINC818', objectId, streamName, resolution, rateGbps, frameSeq, lineCount,
    fcs, rxFcs, crcOk, ok: crcOk, wireUs,
    headerLabel: `OBJ${hex(objectId, 2)} #${frameSeq} ${streamName}`,
  };
}
