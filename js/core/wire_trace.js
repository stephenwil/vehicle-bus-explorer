// Wire traces: turn a decoded frame into voltage samples (scope) and labelled spans (logic analyser).
// Pure and DOM-free. Samples are a step plot: each sample holds its voltage until the next sample.
// Every constant-level segment contributes a sample at its start and one at its midpoint, so a
// reader looking inside a time window always finds a sample.
// Bit layouts follow js/ui/decoder_view.js (1553 word fields, 429 bit ranges, CAN field colouring).

const hex = (v, w) => v.toString(16).toUpperCase().padStart(w, '0');

function makeBuilder() {
  const samples = [];
  const fields = [];
  return {
    samples, fields,
    level(t0, t1, v) { samples.push({ tUs: t0, v }, { tUs: (t0 + t1) / 2, v }); },
    field(startUs, endUs, lane, label, value, error) {
      const f = { startUs, endUs, lane, label, value: String(value) };
      if (error) f.error = true;
      fields.push(f);
    },
  };
}

function finish(b, kind, durationUs, endV = 0) {
  b.samples.push({ tUs: durationUs, v: endV });
  return { kind, durationUs, unit: 'V', samples: b.samples, fields: b.fields };
}

// ── MIL-STD-1553B family ────────────────────────────────────────────────────
// Appends the words and gaps of a 1553 transaction to builder b starting at t0; returns end time.
function add1553(b, d, t0) {
  const gapAfter = new Map();
  for (const g of d.gaps || []) gapAfter.set(g.afterWord, g);
  let t = t0;
  d.words.forEach((w, i) => {
    const hi = 1, lo = -1;
    const [s1, s2] = w.type === 'DATA' ? [lo, hi] : [hi, lo]; // data sync is low-high, cmd/status high-low
    b.level(t, t + 1.5, s1); b.level(t + 1.5, t + 3, s2);
    for (let k = 0; k < 16; k++) { // Manchester II: 1 = high then low, 0 = low then high; MSB first
      const bit = (w.word16 >> (15 - k)) & 1;
      const a = t + 3 + k;
      b.level(a, a + 0.5, bit ? hi : lo); b.level(a + 0.5, a + 1, bit ? lo : hi);
    }
    const pa = t + 19; // parity bit
    b.level(pa, pa + 0.5, w.parity ? hi : lo); b.level(pa + 0.5, pa + 1, w.parity ? lo : hi);

    const bad = !!w.flipped || !w.parityOk;
    b.field(t, t + 20, 'word', w.type, w.hex, bad);
    const bitF = (from, n, label, value, err) => b.field(t + 3 + from, t + 3 + from + n, 'field', label, value, err);
    const v = w.word16;
    if (w.type === 'DATA') {
      bitF(0, 16, 'DATA', hex(v, 4), w.flipped);
    } else if (w.type === 'CMD') {
      const isModeCmd = i === 0 && d.modeCode !== null && d.modeCode !== undefined;
      bitF(0, 5, 'RT', (v >> 11) & 31);
      bitF(5, 1, 'T/R', (v >> 10) & 1 ? 'TX' : 'RX');
      bitF(6, 5, 'SA', (v >> 5) & 31);
      bitF(11, 5, isModeCmd ? 'MC' : 'WC', v & 31);
    } else {
      bitF(0, 5, 'RT', (v >> 11) & 31);
      bitF(5, 11, 'STATUS', hex(v & 0x7FF, 3));
    }
    b.field(t + 19, t + 20, 'field', 'P', w.parity, !w.parityOk);
    t += 20;
    const g = gapAfter.get(i);
    if (g) {
      b.level(t, t + g.us, 0);
      b.field(t, t + g.us, 'gap', g.label, `${g.us} µs`);
      t += g.us;
    }
  });
  return t;
}

function trace1553(d) {
  const b = makeBuilder();
  const end = add1553(b, d, 0);
  return finish(b, 'bits', Math.max(end, d.wireUs || 0));
}

function traceStanag(d) {
  const b = makeBuilder();
  const lsEnd = add1553(b, d.lsCmd, 0);
  const optUs = d.hsUs; // encoder value is the single source of truth
  b.level(lsEnd, lsEnd + optUs, 0); // no electrical activity while the optical burst runs
  if (optUs > 0) b.field(lsEnd, lsEnd + optUs, 'optical', 'HS burst', `${d.hsWordCount} words`, d.fcsOk === false);
  return finish(b, 'bits', lsEnd + optUs);
}

// ── ARINC 429 ───────────────────────────────────────────────────────────────
function trace429(d) {
  const b = makeBuilder();
  const bitUs = d.wireUs / 36; // 32 data bits + 4 bit-times of null gap
  for (let i = 0; i < 32; i++) { // bit 1 (LSB, label) is transmitted first
    const t = i * bitUs;
    const bit = (d.word32 >>> i) & 1;
    b.level(t, t + bitUs / 2, bit ? 10 : -10);
    b.level(t + bitUs / 2, t + bitUs, 0);
  }
  b.level(32 * bitUs, d.wireUs, 0);
  // Bit numbers are 1-based as in the decoder: label 1-8, SDI 9-10, data 11-29, SSM 30-31, parity 32.
  const span = (from, to, lane, label, value, err) => b.field((from - 1) * bitUs, to * bitUs, lane, label, value, err);
  span(1, 8, 'label', 'Label', d.labelOctal);
  span(9, 10, 'sdi', 'SDI', d.sdi);
  span(11, 29, 'data', 'Data', hex(d.data19, 5));
  span(30, 31, 'ssm', 'SSM', d.ssmName, d.ssm !== 3);
  span(32, 32, 'parity', 'P', d.parity, !d.parityOk);
  return finish(b, 'bits', d.wireUs);
}

// ── CAN (J1939, CAN11, error frames) ────────────────────────────────────────
// Differential CAN-H minus CAN-L: dominant (0) = 2 V, recessive (1) = 0 V.
function drawCanBits(b, bits, bitUs) {
  let i = 0;
  while (i < bits.length) {
    let j = i;
    while (j < bits.length && bits[j] === bits[i]) j++;
    b.level(i * bitUs, j * bitUs, bits[i] ? 0 : 2);
    i = j;
  }
}

function traceCan(d) {
  const b = makeBuilder();
  const n = d.wireBits.length;
  const bitUs = d.wireUs / n;
  drawCanBits(b, d.wireBits, bitUs);

  const extended = d.protocol === 'J1939';
  const dataBits = d.dlc * 8;
  const dataHex = d.dataBytes.map(x => hex(x, 2)).join(' ');
  // Logical (un-stuffed) layout: [length, label, value, error]
  const layout = extended
    ? [[1, 'SOF', 0], [11, 'ID', d.idHex], [2, 'RTR/IDE', 'SRR=1 IDE=1'], [18, 'ID', d.idHex], [3, 'RTR/IDE', 'RTR=0']]
    : [[1, 'SOF', 0], [11, 'ID', d.idHex], [3, 'RTR/IDE', 'RTR=0 IDE=0']];
  layout.push([4, 'DLC', d.dlc]);
  if (dataBits) layout.push([dataBits, 'data', dataHex]);
  layout.push([15, 'CRC', hex(d.crc15, 4), !d.crcOk], [3, 'ACK', 'delim/slot/delim'], [7, 'EOF', '1111111']);

  const stuffSet = new Set(d.stuffIdx);
  const wireOfLogical = [];
  for (let w = 0; w < n; w++) if (!stuffSet.has(w)) wireOfLogical.push(w);
  let li = 0;
  for (const [len, label, value, err] of layout) {
    const first = wireOfLogical[li];
    const last = wireOfLogical[li + len - 1];
    b.field(first * bitUs, (last + 1) * bitUs, 'field', label, value, err);
    li += len;
  }
  for (const w of d.stuffIdx) b.field(w * bitUs, (w + 1) * bitUs, 'stuff', 'stuff', d.wireBits[w]);
  return finish(b, 'bits', d.wireUs);
}

function traceCanError(d) {
  const b = makeBuilder();
  const bitUs = d.wireUs / d.wireBits.length;
  drawCanBits(b, d.wireBits, bitUs);
  const flagEnd = d.flagBits * bitUs;
  b.field(0, flagEnd, 'field', 'flag', d.passive ? 'passive (recessive)' : 'active (dominant)', true);
  b.field(flagEnd, d.wireUs, 'field', 'delimiter', `${d.delimiterBits} recessive`);
  return finish(b, 'bits', d.wireUs);
}

// ── Packet / envelope protocols ─────────────────────────────────────────────
function traceEnvelope(d, parts) {
  const b = makeBuilder();
  const total = parts.reduce((a, p) => a + p.bytes, 0) || 1;
  b.level(0, d.wireUs, 1); // activity marker only
  let t = 0;
  for (const p of parts) {
    const dt = d.wireUs * p.bytes / total;
    b.field(t, t + dt, 'packet', p.label, `${p.bytes} B`, p.error);
    t += dt;
  }
  return finish(b, 'envelope', d.wireUs);
}

const ENVELOPES = {
  AS5643: d => [
    { label: 'header', bytes: 8 },
    { label: 'payload', bytes: d.totalBytes - 12, error: !d.vpcOk },
    { label: 'crc', bytes: 4, error: !d.crcOk },
  ],
  FC: d => [
    { label: 'header', bytes: 28 }, // SOF + 24-byte frame header
    { label: 'payload', bytes: d.frameBytes - 36 },
    { label: 'crc', bytes: 4, error: !d.crcOk },
    { label: 'eof', bytes: 4 },
  ],
  GBE: d => [
    { label: 'header', bytes: 46 }, // Ethernet+VLAN, IPv4, UDP
    { label: 'payload', bytes: d.frameBytes - 50 },
    { label: 'crc', bytes: 4, error: !d.fcsOk },
  ],
  ARINC818: d => [
    { label: 'header', bytes: 6 },
    { label: 'payload', bytes: d.lineCount * 2560 - 10 },
    { label: 'crc', bytes: 4, error: !d.crcOk },
  ],
};

// Entry point. `frame` is a log entry; its `decoded.protocol` is authoritative (CAN error entries
// carry the bus protocol on the entry but 'CAN_ERR' on the decoded record).
export function frameToTrace(frame) {
  const d = frame && frame.decoded;
  if (!d) return { kind: 'envelope', durationUs: 0, unit: 'V', samples: [], fields: [] };
  const proto = d.protocol || frame.protocol;
  switch (proto) {
    case '1553B': case '1760E': return trace1553(d);
    case 'STANAG3910': return traceStanag(d);
    case 'ARINC429': return trace429(d);
    case 'J1939': case 'CAN11': return traceCan(d);
    case 'CAN_ERR': return traceCanError(d);
    default:
      if (ENVELOPES[proto]) return traceEnvelope(d, ENVELOPES[proto](d));
      return { kind: 'envelope', durationUs: d.wireUs || 0, unit: 'V', samples: [], fields: [] };
  }
}
