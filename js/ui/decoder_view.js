// Protocol-Aware Bit / Word / Field Frame Decoder
// Supports all 10 protocols: MIL-STD-1553B, ARINC 429, SAE J1939, ISO 11898 11-bit CAN,
// MIL-STD-1760E, STANAG 3910 (EFAbus), SAE AS5643 (IEEE 1394b), 2GFC Fibre Channel,
// GbE/VICTORY, and ARINC 818.

import {
  BUS_META,
  hex,
  encode1553,
  encodeArinc429,
  encodeJ1939,
  encodeCan11,
  encode1760,
  encodeStanag3910,
  encodeAs5643,
  encodeFibreChannel,
  encodeVictoryGbE,
  encodeArinc818,
} from '../core/bus_protocols.js';

let flipActive = false;

export function resetDecoderFlip() {
  flipActive = false;
}

export function renderFrameDecoder(container, frame, onRerender) {
  if (!frame || !frame.decoded) {
    container.innerHTML = '<div class="note">Click any frame row in the <b>Bus Log</b> to inspect its exact wire bits, parity/CRC, and decoded fields.</div>';
    return;
  }

  let d = frame.decoded;
  // Interactive "Flip 1 wire bit" verification across all 10 protocols
  if (flipActive) {
    if (d.protocol === '1553B') {
      const dataWords = d.words.filter(w => w.type === 'DATA').map(w => w.word16);
      d = encode1553({ rt: d.rt, tr: d.tr, sa: d.sa, dataWords, busChannel: d.busChannel, corruptWordIdx: 0, corruptBitIdx: 7 });
    } else if (d.protocol === 'ARINC429') {
      d = encodeArinc429({ labelOctal: d.labelByte, sdi: d.sdi, bnrValue: d.data19, ssm: d.ssm, corruptBitIdx: 15 });
    } else if (d.protocol === 'J1939') {
      d = encodeJ1939({ priority: d.priority, pgn: d.pgn, sa: d.sa, dataBytes: d.dataBytes, corruptBitIdx: 44 });
    } else if (d.protocol === 'CAN11') {
      d = encodeCan11({ id11: d.id11, dataBytes: d.dataBytes, bitrate: d.bitrate, corruptBitIdx: 24 });
    } else if (d.protocol === '1760E') {
      const rxData = d.words.filter(w => w.type === 'DATA').map(w => w.word16);
      d = encode1760({
        station: d.station, sa: d.sa, storeType: d.storeType,
        headerWord: rxData[0] || 0xA101, payloadWords: rxData.slice(1, -1),
        interlocks: d.interlocks, busChannel: d.busChannel, corruptWordIdx: 1, corruptBitIdx: 6,
      });
    } else if (d.protocol === 'STANAG3910') {
      d = encodeStanag3910({
        lsRt: d.lsRt, lsSa: d.lsSa, hsWordCount: d.hsWordCount, hsFc: d.hsFc,
        hsDa: d.hsDa, hsSa: d.hsSa, hsWords: d.hsWords, busChannel: d.busChannel, corruptHs: true,
      });
    } else if (d.protocol === 'AS5643') {
      d = encodeAs5643({
        channel: d.channel, msgId: d.msgId, health: d.health, payloadQuads: d.payloadQuads,
        branch: d.branch, isStof: d.isStof, corruptCrc: true, corruptVpc: true,
      });
    } else if (d.protocol === 'FC') {
      d = encodeFibreChannel({
        dId: d.dId, sId: d.sId, oxId: d.oxId, streamName: d.streamName,
        payloadText: d.payloadText, fabric: d.fabric, corruptCrc: true,
      });
    } else if (d.protocol === 'GBE') {
      d = encodeVictoryGbE({ vlan: d.vlan, pcp: d.pcp, srcIp: d.srcIp, dstIp: d.dstIp, udpPort: d.udpPort, service: d.service, payloadText: d.payloadText, rateGbps: d.rateGbps, corruptByteIdx: 2 });
    } else if (d.protocol === 'ARINC818') {
      d = encodeArinc818({ objectId: d.objectId, streamName: d.streamName, resolution: d.resolution, rateGbps: d.rateGbps, frameSeq: d.frameSeq, lineCount: d.lineCount, corruptCrc: true });
    }
  }

  const meta = BUS_META[d.protocol] || { name: d.protocol, color: '#94a3b8' };
  const statusPill = d.ok
    ? '<span class="st ok">INTEGRITY PASS</span>'
    : '<span class="st err">INTEGRITY FAIL</span>';

  let bodyHtml = '';

  if (d.protocol === '1553B' || d.protocol === '1760E') {
    const cmdBits = d.words[0].bits;
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">20-Bit Command Word Anatomy (Sync 3µs + 16-bit Payload + Odd Parity)</div>
        <div class="bit-fields">
          <span class="bf bf-sync">SYNC<br><b>HI-LO 3µs</b></span>
          <span class="bf bf-a">RT Addr (5b)<br><b>${cmdBits.slice(0, 5)} (${d.rt})</b></span>
          <span class="bf bf-b">T/R (1b)<br><b>${cmdBits[5]} (${d.tr ? 'TX' : 'RX'})</b></span>
          <span class="bf bf-c">Subaddr (5b)<br><b>${cmdBits.slice(6, 11)} (${d.sa})</b></span>
          <span class="bf bf-d">WC (5b)<br><b>${cmdBits.slice(11, 16)} (${d.wc})</b></span>
          <span class="bf ${d.words[0].parityOk ? 'bf-ok' : 'bf-err'}">P (1b)<br><b>${d.words[0].parity} ${d.words[0].parityOk ? '✓' : '✗'}</b></span>
        </div>
      </div>
      <table class="t">
        <thead><tr><th>#</th><th>Type</th><th>Sync</th><th>Hex</th><th>16-Bit Binary</th><th>Odd Parity</th></tr></thead>
        <tbody>
          ${d.words.map((w, i) => `<tr class="${!w.parityOk ? 'err' : ''}">
            <td>${i}</td><td><b>${w.type}</b></td><td>${w.sync}</td>
            <td class="mono">${w.hex}</td><td class="mono">${w.bits}</td>
            <td>${w.parity} <span class="st ${w.parityOk ? 'ok' : 'err'}">${w.parityOk ? 'OK' : 'PARITY ERR'}</span></td>
          </tr>`).join('')}
        </tbody>
      </table>`;

    if (d.protocol === '1760E') {
      bodyHtml += `
        <div class="dec-sec">
          <div class="dec-lbl">MIL-STD-1760E Stores Verification & Hardware Interlocks</div>
          <div class="kv">
            <span>Store Class / Station</span><span>${d.storeType} (RT ${d.station})</span>
            <span>Word 31 2's-Comp Checkword</span><span>${hex(d.checkword, 4)} · <b style="color:${d.checkwordOk ? '#22c55e' : '#ef4444'}">${d.checkwordOk ? 'SUM=0x0000 PASS' : 'CHECKWORD FAIL'}</b></span>
            <span>Master Arm Interlock</span><span>${d.interlocks.masterArm ? 'ARMED (28V)' : 'SAFE (OPEN)'}</span>
            <span>Weight-on-Wheels (WOW)</span><span>${d.interlocks.wow ? 'ON GROUND (INHIBIT)' : 'AIRBORNE / CLEAR'}</span>
          </div>
        </div>`;
    }
  } else if (d.protocol === 'STANAG3910') {
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">Hybrid Dual-Speed EFAbus (1 Mbps 1553B Copper LS → 20 Mbps Optical HS Star ${d.busChannel})</div>
        <div class="bit-fields">
          <span class="bf bf-a">LS 1553B Action<br><b>RT${d.lsRt} SA${d.lsSa} (${d.lsCmd.words[0].hex})</b></span>
          <span class="bf bf-sync">HS Preamble<br><b>850nm Manchester</b></span>
          <span class="bf bf-b">HS FC / DA / SA<br><b>${hex(d.hsFc, 2)} / ${hex(d.hsDa, 2)} / ${hex(d.hsSa, 2)}</b></span>
          <span class="bf bf-c">Optical Burst<br><b>${d.hsWordCount} Words (${d.hsUs.toFixed(1)} µs)</b></span>
          <span class="bf ${d.fcsOk ? 'bf-ok' : 'bf-err'}">CRC-16 CCITT<br><b>${hex(d.fcs, 4)} ${d.fcsOk ? '✓' : '✗'}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>HS Sample Words</span><span>${d.hsWords.map(w => hex(w, 4)).join(' ')}</span>
          <span>Optical Star Coupler</span><span>Dual Star Channel ${d.busChannel} (${d.wireUs.toFixed(1)} µs total)</span>
          <span>CRC-16 (0x1021) Check</span><span style="color:${d.fcsOk ? '#22c55e' : '#ef4444'}">${d.fcsOk ? 'PASS (' + hex(d.fcs, 4) + ')' : 'MISMATCH (rx ' + hex(d.rxFcs, 4) + ' ≠ ' + hex(d.fcs, 4) + ')'}</span>
        </div>
      </div>`;
  } else if (d.protocol === 'AS5643') {
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">SAE AS5643 / IEEE 1394b S400b Async Stream Packet (tcode = 0xA · Branch ${d.branch})</div>
        <div class="bit-fields">
          <span class="bf bf-a">Q0 Stream Hdr<br><b>${hex(d.q0, 8)} (CH${d.channel})</b></span>
          <span class="bf bf-b">Hdr CRC-32<br><b>${hex(d.hdrCrc, 8)}</b></span>
          <span class="bf bf-c">AS5643 Msg ID<br><b>${hex(d.msgId, 4)} ${d.isStof ? '(STOF)' : ''}</b></span>
          <span class="bf ${d.vpcOk ? 'bf-ok' : 'bf-err'}">VPC XOR-32<br><b>${hex(d.vpc, 8)} ${d.vpcOk ? '✓' : '✗'}</b></span>
          <span class="bf ${d.crcOk ? 'bf-ok' : 'bf-err'}">Data CRC-32<br><b>${hex(d.rxDataCrc, 8)} ${d.crcOk ? '✓' : '✗'}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>Payload Quadlets</span><span>${d.payloadQuads.map(q => hex(q, 8)).join(' ')}</span>
          <span>Vertical Parity Check (VPC)</span><span style="color:${d.vpcOk ? '#22c55e' : '#ef4444'}">${d.vpcOk ? 'PASS (XOR match ' + hex(d.calcVpc, 8) + ')' : 'VPC CORRUPT (rx ' + hex(d.vpc, 8) + ' ≠ calc ' + hex(d.calcVpc, 8) + ')'}</span>
          <span>IEEE 1394 CRC-32 (0x04C11DB7)</span><span style="color:${d.crcOk ? '#22c55e' : '#ef4444'}">${d.crcOk ? 'PASS (' + hex(d.dataCrc, 8) + ')' : 'CRC-32 FAIL (rx ' + hex(d.rxDataCrc, 8) + ')'}</span>
          <span>Packet Size / Wire Time</span><span>${d.totalBytes} bytes (${d.wireUs.toFixed(2)} µs @ 393.2 Mbps)</span>
        </div>
      </div>`;
  } else if (d.protocol === 'FC') {
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">2GFC Fibre Channel Frame (FC-PH 2.125 GBd 8b/10b · Fabric ${d.fabric})</div>
        <div class="bit-fields">
          <span class="bf bf-sync">SOF<br><b>SOFi3</b></span>
          <span class="bf bf-a">S_ID → D_ID<br><b>${hex(d.sId, 6)} → ${hex(d.dId, 6)}</b></span>
          <span class="bf bf-b">OX_ID<br><b>${hex(d.oxId, 4)}</b></span>
          <span class="bf bf-c">Stream<br><b>${d.streamName}</b></span>
          <span class="bf ${d.crcOk ? 'bf-ok' : 'bf-err'}">FC CRC-32<br><b>${hex(d.rxFcs, 8)} ${d.crcOk ? '✓' : '✗'}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>Frame Size / Wire Time</span><span>${d.frameBytes} bytes (${d.wireUs.toFixed(2)} µs @ 2GFC)</span>
          <span>CRC-32 Verification</span><span style="color:${d.crcOk ? '#22c55e' : '#ef4444'}">${d.crcOk ? 'PASS (' + hex(d.fcs, 8) + ')' : 'CRC-32 MISMATCH'}</span>
        </div>
        <pre class="code-box">${d.payloadText}</pre>
      </div>`;
  } else if (d.protocol === 'ARINC429') {
    const b = d.bits; // MSB bit 32 first -> bit 1 last
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">32-Bit Simplex Word (Bipolar ±10V RZ · ${d.wireUs.toFixed(0)} µs)</div>
        <div class="bit-fields">
          <span class="bf ${d.parityOk ? 'bf-ok' : 'bf-err'}">P (b32)<br><b>${b[0]} ${d.parityOk ? '✓' : '✗'}</b></span>
          <span class="bf bf-b">SSM (b31-30)<br><b>${b.slice(1, 3)}</b></span>
          <span class="bf bf-c">BNR Data (b29-11)<br><b>${b.slice(3, 22)}</b></span>
          <span class="bf bf-d">SDI (b10-9)<br><b>${b.slice(22, 24)} (${d.sdi})</b></span>
          <span class="bf bf-a">Label Octal (b8-1)<br><b>${d.labelOctal}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>Full 32-bit Word</span><span>${d.hex}</span>
          <span>Sign/Status Matrix (SSM)</span><span>${d.ssmName}</span>
          <span>Odd Parity Check</span><span style="color:${d.parityOk ? '#22c55e' : '#ef4444'}">${d.parityOk ? 'PASS (Odd 1s)' : 'PARITY VIOLATION'}</span>
        </div>
      </div>`;
  } else if (d.protocol === 'J1939' || d.protocol === 'CAN11') {
    const stuffSet = new Set(d.stuffIdx);
    const bitChips = d.wireBits.map((bit, i) => {
      const isStuff = stuffSet.has(i);
      const cls = isStuff ? 'b-stuff' : (i === 0 ? 'b-sof' : i >= d.wireBits.length - 10 ? 'b-eof' : 'b-dat');
      return `<span class="bc ${cls}" title="Wire bit ${i}${isStuff ? ' (ISO 11898 stuff bit)' : ''}">${bit}</span>`;
    }).join('');

    const hdrFields = d.protocol === 'J1939'
      ? `
          <span class="bf bf-a">Priority (3b)<br><b>${d.priority}</b></span>
          <span class="bf bf-b">PGN (18b)<br><b>${d.pgnHex} (${d.pgn})</b></span>
          <span class="bf bf-c">Source Addr (8b)<br><b>${d.saHex}</b></span>
          <span class="bf bf-d">DLC / Bytes<br><b>${d.dlc}B</b></span>
          <span class="bf ${d.crcOk ? 'bf-ok' : 'bf-err'}">CRC-15 (0x4599)<br><b>${hex(d.crc15, 4)} ${d.crcOk ? '✓' : '✗'}</b></span>`
      : `
          <span class="bf bf-sync">SOF / IDE<br><b>0 / Base 11b</b></span>
          <span class="bf bf-a">11-bit Arb ID<br><b>${d.idHex} (${d.id11})</b></span>
          <span class="bf bf-b">Bitrate<br><b>${Math.round(d.bitrate / 1000)} kbps</b></span>
          <span class="bf bf-d">DLC / Bytes<br><b>${d.dlc}B</b></span>
          <span class="bf ${d.crcOk ? 'bf-ok' : 'bf-err'}">CRC-15 (0x4599)<br><b>${hex(d.crc15, 4)} ${d.crcOk ? '✓' : '✗'}</b></span>`;

    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">${d.protocol === 'J1939' ? '29-Bit Extended SAE J1939 Arbitration Header' : '11-Bit Base ISO 11898 Automotive CAN Frame'}</div>
        <div class="bit-fields">${hdrFields}</div>
        <div class="kv" style="margin-top:8px">
          <span>${d.protocol === 'J1939' ? '29-bit CAN ID' : '11-bit Base ID'}</span><span>${d.idHex}</span>
          <span>Payload Bytes</span><span>${d.dataBytes.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</span>
          <span>ISO 11898 Bit Stuffing</span><span>${d.rawBitCount} raw + <b>${d.stuffCount} stuff</b> = ${d.totalBits} wire bits (${d.wireUs.toFixed(1)} µs)</span>
          <span>CRC-15 Verification</span><span style="color:${d.crcOk ? '#22c55e' : '#ef4444'}">${d.crcOk ? 'MATCH (' + hex(d.calcCrc15, 4) + ')' : 'MISMATCH (rx ' + hex(d.crc15, 4) + ' ≠ calc ' + hex(d.calcCrc15, 4) + ')'}</span>
        </div>
      </div>
      <div class="dec-sec">
        <div class="dec-lbl">Exact Wire Bit Stream (Yellow = Inserted ISO 11898 Stuff Bits)</div>
        <div class="bit-strip">${bitChips}</div>
      </div>`;
  } else if (d.protocol === 'GBE') {
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">IEEE 802.3 / 802.1Q / VICTORY Data Bus Frame (${d.rateGbps} Gbps)</div>
        <div class="bit-fields">
          <span class="bf bf-a">VLAN / QoS<br><b>VID ${d.vlan} · PCP ${d.pcp}</b></span>
          <span class="bf bf-b">IPv4 / UDP<br><b>${d.srcIp} → :${d.udpPort}</b></span>
          <span class="bf bf-c">VICTORY Service<br><b>${d.service}</b></span>
          <span class="bf ${d.fcsOk ? 'bf-ok' : 'bf-err'}">FCS CRC-32<br><b>${hex(d.fcs, 8)} ${d.fcsOk ? '✓' : '✗'}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>Frame Size / Wire Time</span><span>${d.frameBytes} bytes (${d.wireUs.toFixed(2)} µs @ ${d.rateGbps} Gbps)</span>
          <span>CRC-32 Verification</span><span style="color:${d.fcsOk ? '#22c55e' : '#ef4444'}">${d.fcsOk ? 'PASS' : 'FCS CORRUPT (' + hex(d.rxFcs, 8) + ')'}</span>
        </div>
        <pre class="code-box">${d.payloadText}</pre>
      </div>`;
  } else if (d.protocol === 'ARINC818') {
    bodyHtml += `
      <div class="dec-sec">
        <div class="dec-lbl">ARINC 818 ADVP Optical Video / Radar Container (${d.rateGbps} Gbps)</div>
        <div class="bit-fields">
          <span class="bf bf-sync">SOF<br><b>0xBC (K28.5)</b></span>
          <span class="bf bf-a">Object ID<br><b>${hex(d.objectId, 2)}</b></span>
          <span class="bf bf-b">Resolution<br><b>${d.resolution}</b></span>
          <span class="bf bf-c">Frame Seq<br><b>#${d.frameSeq}</b></span>
          <span class="bf ${d.crcOk ? 'bf-ok' : 'bf-err'}">ADVP CRC-32<br><b>${hex(d.fcs, 8)} ${d.crcOk ? '✓' : '✗'}</b></span>
        </div>
        <div class="kv" style="margin-top:8px">
          <span>Stream</span><span>${d.streamName}</span>
          <span>Line Count / Wire Time</span><span>${d.lineCount} lines (${(d.wireUs / 1000).toFixed(2)} ms/frame)</span>
        </div>
      </div>`;
  }

  // Decoded engineering signals
  const sigEntries = Object.values(frame.signals || {});
  const sigHtml = sigEntries.length
    ? `<div class="dec-sec"><div class="dec-lbl">Decoded Engineering Signals</div><div class="kv">${sigEntries.map(s => `<span>${s.label}</span><span>${s.formatted}</span>`).join('')}</div></div>`
    : '';

  container.innerHTML = `
    <div class="dec-head">
      <div>
        <span class="badge" style="border-color:${meta.color};color:${meta.color}">${meta.name}</span>
        ${statusPill}
      </div>
      <button id="btnFlipBit" class="b ${flipActive ? 'on' : ''}" type="button">${flipActive ? '↺ Restore Wire Bit' : '⚡ Flip 1 Wire Bit'}</button>
    </div>
    <div class="kv" style="margin-bottom:8px">
      <span>Timestamp / Seq</span><span>t = ${frame.ts.toFixed(3)}s (#${frame.seq})</span>
      <span>Route</span><span>${frame.src} → ${(frame.dst || []).join(', ') || 'ALL'}</span>
      <span>Summary</span><span>${frame.summary}</span>
    </div>
    ${bodyHtml}
    ${sigHtml}
  `;

  const btn = container.querySelector('#btnFlipBit');
  if (btn) {
    btn.onclick = () => {
      flipActive = !flipActive;
      onRerender();
    };
  }
}
