// Sculptural Procedural Three.js r170 3D Vehicle Models (all 12 platforms)
// Coordinate convention: +X = Nose/Front, +Y = Up, +Z = Starboard/Right.
// Uses multi-station lofted bodies, beveled side/top silhouettes, swept airfoil wings,
// wrapped continuous tank tracks, and detailed spoked wheels for crisp X-Ray & Solid outlines.
// Every model returns { root, hullMeshes, materials, anim: { rotors, props, turret, gun, wheels, reheat, stores }, camDist }.

import * as THREE from 'three';

function makeMaterials(domain, accentHex) {
  const hullColor = domain === 'air' ? 0x4b6278 : domain === 'civil' ? 0x9c6632 : 0x5c6852;
  const darkColor = 0x1e293b;
  const glassColor = 0x38bdf8;
  const edgeColor = domain === 'air' ? 0x7dd3fc : domain === 'civil' ? 0xfbbf24 : 0x94a3b8;
  return {
    hull: new THREE.MeshStandardMaterial({
      color: hullColor,
      roughness: 0.52,
      metalness: 0.28,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: accentHex || (domain === 'civil' ? 0x334155 : 0x3a4d60),
      roughness: 0.58,
      metalness: 0.32,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: darkColor,
      roughness: 0.72,
      metalness: 0.35,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: glassColor,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
    store: new THREE.MeshStandardMaterial({
      color: 0xd4dbe3,
      roughness: 0.5,
      metalness: 0.3,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
    edge: new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.48 }),
    rib: new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.26 }),
  };
}

function addPart(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], edgeMat = null, hullList = null, edgeAngle = 18) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  if (hullList) hullList.push(m);
  if (edgeMat) {
    const edges = new THREE.EdgesGeometry(geo, edgeAngle);
    m.add(new THREE.LineSegments(edges, edgeMat));
  }
  return m;
}

// ── Sculptural Geometry Helpers ──────────────────────────────────────────────

// 1. Multi-station lofted fuselage/pod along X with automatic blueprint rib & chine lines.
// stations: Array of { x, y, w, ht, hb, chine? }
// profile: 'round' | 'chine' | 'oval' | 'canopy'
function addLoftedBody(parent, stations, mat, edgeMat, ribMat, hullList, profile = 'round', radialSegs = 16) {
  const ringPts = (st) => {
    const pts = [];
    const w = Math.max(0.015, st.w);
    const ht = Math.max(0.015, st.ht);
    const hb = Math.max(0.015, st.hb);
    if (profile === 'chine') {
      // Crisp 8-point stealth hexagonal chined cross-section (F-35!)
      const c = st.chine ?? 0.42;
      const flat = st.flat ?? 0.46;
      return [
        [st.x, st.y + ht, 0],
        [st.x, st.y + ht * 0.84, w * flat],
        [st.x, st.y + ht * 0.16, w * 0.86],
        [st.x, st.y - hb * 0.04, w],          // sharp stealth chine edge!
        [st.x, st.y - hb * 0.72, w * (1 - c)],
        [st.x, st.y - hb, 0],
        [st.x, st.y - hb * 0.72, -w * (1 - c)],
        [st.x, st.y - hb * 0.04, -w],         // sharp stealth chine edge!
        [st.x, st.y + ht * 0.16, -w * 0.86],
        [st.x, st.y + ht * 0.84, -w * flat],
      ];
    }
    if (profile === 'canopy') {
      // Rounded dome canopy sitting cleanly on sill
      for (let i = 0; i < radialSegs; i++) {
        const a = (i / radialSegs) * Math.PI * 2;
        const cz = Math.sin(a) * w;
        const cy = Math.cos(a) >= 0 ? Math.cos(a) * ht : Math.cos(a) * hb;
        pts.push([st.x, st.y + cy, cz]);
      }
      return pts;
    }
    // Smooth elliptical / flattened-belly fuselage cross-section
    for (let i = 0; i < radialSegs; i++) {
      const a = (i / radialSegs) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const flatBot = st.flatBot ?? 0;
      if (st.n) {
        // Superellipse section (|y/h|^n + |z/w|^n = 1): squarer, slab-sided fighter fuselage
        const e = 2 / st.n;
        const cy = Math.sign(cosA) * Math.abs(cosA) ** e;
        const sz = Math.sign(sinA) * Math.abs(sinA) ** e;
        pts.push([st.x, st.y + cy * (cosA >= 0 ? ht : hb), sz * w]);
        continue;
      }
      let py = cosA >= 0 ? cosA * ht : cosA * hb;
      if (flatBot > 0 && cosA < -0.55) py = -hb * (1 - flatBot * 0.18);
      pts.push([st.x, st.y + py, sinA * w]);
    }
    return pts;
  };

  const rings = stations.map(ringPts);
  const segs = rings[0].length;
  const positions = [];
  const indices = [];

  for (const r of rings) {
    for (const p of r) positions.push(p[0], p[1], p[2]);
  }
  for (let s = 0; s < rings.length - 1; s++) {
    const a0 = s * segs;
    const b0 = (s + 1) * segs;
    for (let i = 0; i < segs; i++) {
      const i2 = (i + 1) % segs;
      indices.push(a0 + i, b0 + i, b0 + i2);
      indices.push(a0 + i, b0 + i2, a0 + i2);
    }
  }
  // End caps
  const capRing = (ringIdx, flip) => {
    const base = ringIdx * segs;
    const cIdx = positions.length / 3;
    const st = stations[ringIdx];
    positions.push(st.x, st.y, 0);
    for (let i = 0; i < segs; i++) {
      const i2 = (i + 1) % segs;
      if (flip) indices.push(cIdx, base + i2, base + i);
      else indices.push(cIdx, base + i, base + i2);
    }
  };
  capRing(0, false);
  capRing(rings.length - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  parent.add(mesh);
  if (hullList) hullList.push(mesh);

  // Blueprint silhouette spine, belly, chine longitudinal lines + key bulkhead station rings
  if (edgeMat) {
    const keyVerts = profile === 'chine'
      ? [0, 3, 5, 7] // dorsal ridge, port/stbd chines, keel
      : [0, Math.floor(segs / 4), Math.floor(segs / 2), Math.floor((3 * segs) / 4)];
    for (const vi of keyVerts) {
      const linePts = rings.map(r => new THREE.Vector3(r[vi][0], r[vi][1], r[vi][2]));
      const lg = new THREE.BufferGeometry().setFromPoints(linePts);
      mesh.add(new THREE.Line(lg, edgeMat));
    }
  }
  if (ribMat) {
    const step = Math.max(1, Math.floor(rings.length / 6));
    for (let s = 1; s < rings.length - 1; s += step) {
      const loopPts = [...rings[s], rings[s][0]].map(p => new THREE.Vector3(p[0], p[1], p[2]));
      const rg = new THREE.BufferGeometry().setFromPoints(loopPts);
      mesh.add(new THREE.Line(rg, ribMat));
    }
  }
  return mesh;
}

// 2. Extrude a 2D side-profile (x, y) symmetrically across Z (-width/2 .. +width/2)
function makeSideExtrude(ptsXY, width, bevel = 0.04) {
  const shape = new THREE.Shape();
  ptsXY.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -(width - bevel * 2) * 0.5);
  return geo;
}

// 3. Extrude a 2D top-planform (x, z) vertically along Y (0 .. height)
function makeTopExtrude(ptsXZ, height, bevel = 0.04) {
  const shape = new THREE.Shape();
  // Note: rotateX(Math.PI / 2) maps shape (x, y) -> world (x, 0, +y) and depth -> -Y!
  ptsXZ.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, z) : shape.lineTo(x, z)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height * 0.5, 0);
  return geo;
}

// 4. Swept, tapered 3D airfoil-section wing (mirrored left & right automatically)
function addSweptWingPair(parent, spec, mat, edgeMat, hullList) {
  // spec: { xRootLe, xRootTe, zRoot, yRoot, xTipLe, xTipTe, zTip, yTip, tRoot, tTip }
  const buildSide = (sign) => {
    const rLen = spec.xRootLe - spec.xRootTe;
    const tLen = spec.xTipLe - spec.xTipTe;
    // 6-point airfoil profile (sharp LE, high camber at 30%, trailing edge)
    const airfoil = (xLe, chord, yMid, z, t) => [
      [xLe, yMid, z],
      [xLe - chord * 0.25, yMid + t * 0.62, z],
      [xLe - chord * 0.65, yMid + t * 0.42, z],
      [xLe - chord, yMid, z],
      [xLe - chord * 0.65, yMid - t * 0.28, z],
      [xLe - chord * 0.25, yMid - t * 0.38, z],
    ];
    const r0 = airfoil(spec.xRootLe, rLen, spec.yRoot, sign * spec.zRoot, spec.tRoot);
    const r1 = airfoil(spec.xTipLe, tLen, spec.yTip, sign * spec.zTip, spec.tTip);
    const positions = [...r0.flat(), ...r1.flat()];
    const indices = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const i2 = (i + 1) % n;
      if (sign > 0) {
        indices.push(i, n + i, n + i2, i, n + i2, i2);
      } else {
        indices.push(i, n + i2, n + i, i, i2, n + i2);
      }
    }
    // Tip cap
    const tc = positions.length / 3;
    positions.push((spec.xTipLe + spec.xTipTe) * 0.5, spec.yTip, sign * spec.zTip);
    for (let i = 0; i < n; i++) {
      const i2 = (i + 1) % n;
      if (sign > 0) indices.push(tc, n + i2, n + i);
      else indices.push(tc, n + i, n + i2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    addPart(parent, geo, mat, [0, 0, 0], [0, 0, 0], edgeMat, hullList, 16);
  };
  buildSide(1);
  buildSide(-1);
}

// 5. Detailed tire + alloy rim / hub wheel (axis along Z, rolls around Z)
function makeDetailedWheel(radius, width, tireMat, rimMat, edgeMat, hullList) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
  tire.rotation.x = Math.PI / 2;
  g.add(tire);
  if (hullList) hullList.push(tire);
  if (edgeMat) tire.add(new THREE.LineSegments(new THREE.EdgesGeometry(tire.geometry, 24), edgeMat));

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 1.03, 12), rimMat);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  if (hullList) hullList.push(rim);
  if (edgeMat) rim.add(new THREE.LineSegments(new THREE.EdgesGeometry(rim.geometry, 24), edgeMat));

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width * 1.07, 8), tireMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  if (hullList) hullList.push(hub);
  return g;
}

// 6. Authentic sloped-front / sloped-rear wrapped continuous tank track assembly
function makeWrappedTrack(xFront, xRear, yBot, yTop, zOff, width, roadCount, mat, rimMat, edgeMat, hullList) {
  const g = new THREE.Group();
  const h = yTop - yBot;
  // Classic armored track silhouette: raised front drive sprocket + sloped toe + flat ground run + raised rear idler
  const trackPts = [
    [xFront, yTop - h * 0.12],
    [xFront - h * 0.36, yBot],
    [xRear + h * 0.34, yBot],
    [xRear, yTop - h * 0.16],
    [xRear + h * 0.15, yTop],
    [xFront - h * 0.15, yTop],
  ];
  const geo = makeSideExtrude(trackPts, width, 0.03);
  addPart(g, geo, mat, [0, 0, zOff], [0, 0, 0], edgeMat, hullList, 20);

  // Road wheels along bottom run + elevated front sprocket & rear idler
  const rwR = h * 0.34;
  const xStart = xRear + h * 0.52;
  const xEnd = xFront - h * 0.52;
  for (let i = 0; i < roadCount; i++) {
    const x = xStart + (i / Math.max(1, roadCount - 1)) * (xEnd - xStart);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(rwR, rwR, width * 1.04, 14), rimMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, yBot + rwR + 0.03, zOff);
    g.add(w);
    if (hullList) hullList.push(w);
    if (edgeMat) w.add(new THREE.LineSegments(new THREE.EdgesGeometry(w.geometry, 26), edgeMat));
  }
  for (const [sx, sy] of [[xFront - h * 0.18, yTop - rwR * 0.95], [xRear + h * 0.18, yTop - rwR * 0.98]]) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(rwR * 0.88, rwR * 0.88, width * 1.05, 12), rimMat);
    sp.rotation.x = Math.PI / 2;
    sp.position.set(sx, sy, zOff);
    g.add(sp);
    if (hullList) hullList.push(sp);
  }
  return g;
}

// 7. Swept-tip helicopter rotor or scimitar propeller
function makeRotor(blades, radius, hubMat, bladeMat, chord = 0.2, sweptTip = false) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.2, 12), hubMat);
  g.add(hub);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.y = -a;
    const b = new THREE.Mesh(new THREE.BoxGeometry(radius * (sweptTip ? 0.86 : 1.0), 0.035, chord), bladeMat);
    b.position.set(radius * (sweptTip ? 0.43 : 0.5), 0, 0);
    arm.add(b);
    if (sweptTip) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.16, 0.035, chord * 0.85), bladeMat);
      tip.position.set(radius * 0.92, -0.02, 0.05);
      tip.rotation.y = -0.32;
      arm.add(tip);
    }
    g.add(arm);
  }
  return g;
}

// 8. Typhoon external stores (ported from avionics-databus-sim typhoon_3d.html).
// Store sizes are in the old repo's frame and scaled by K; each store's origin is its axis centre.
function storeMissile(K, len, r, mat) {
  const g = new THREE.Group();
  len *= K; r *= K;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len * 0.85, 12), mat);
  body.rotation.z = Math.PI / 2;
  body.position.x = -len * 0.075;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(r, len * 0.15, 12), mat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = len * 0.425;
  g.add(nose);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(len * 0.12, 0.006, r * 3.2), mat);
    f.position.x = -len * 0.38;
    f.rotation.x = i * Math.PI / 2 + Math.PI / 4;
    g.add(f);
  }
  g.userData.r = r;
  return g;
}
function storeBomb(K, mat, seekerMat) { // Paveway IV: body, seeker nose, tail kit + canards
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(K * 0.15, K * 0.13, K * 2.3, 14), mat);
  b.rotation.z = Math.PI / 2;
  g.add(b);
  const n = new THREE.Mesh(new THREE.ConeGeometry(K * 0.15, K * 0.55, 14), seekerMat);
  n.rotation.z = -Math.PI / 2;
  n.position.x = K * 1.42;
  g.add(n);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const f = new THREE.Mesh(new THREE.BoxGeometry(K * 0.45, 0.006, K * 0.5), mat);
    f.position.x = -K * 1.0; f.rotation.x = a; g.add(f);
    const c = new THREE.Mesh(new THREE.BoxGeometry(K * 0.16, 0.006, K * 0.34), mat);
    c.position.x = K * 0.95; c.rotation.x = a; g.add(c);
  }
  g.userData.r = K * 0.15;
  return g;
}
function storeCruise(K, mat) { // Storm Shadow: flat-sided body, chisel nose, folded wing, tail fins
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(K * 4.2, K * 0.46, K * 0.62), mat));
  const n = new THREE.Mesh(new THREE.ConeGeometry(K * 0.4, K * 0.9, 4), mat);
  n.rotation.set(Math.PI / 4, 0, -Math.PI / 2);
  n.scale.set(1, 1, 0.75);
  n.position.x = K * 2.55;
  g.add(n);
  const w = new THREE.Mesh(new THREE.BoxGeometry(K * 1.0, 0.02, K * 0.6), mat);
  w.position.set(K * 0.2, K * 0.25, 0);
  g.add(w);
  for (const z of [-0.25, 0.25]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(K * 0.4, K * 0.42, 0.012), mat);
    f.position.set(-K * 1.9, -K * 0.1, K * z);
    f.rotation.x = z > 0 ? -0.5 : 0.5;
    g.add(f);
  }
  g.userData.r = K * 0.25;
  return g;
}
function storePod(K, mat, headMat) { // Litening targeting pod with sensor ball
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(K * 0.2, K * 0.2, K * 2.0, 14), mat);
  b.rotation.z = Math.PI / 2;
  g.add(b);
  const h = new THREE.Mesh(new THREE.SphereGeometry(K * 0.2, 14, 10), headMat);
  h.position.x = K * 1.0;
  g.add(h);
  g.userData.r = K * 0.2;
  return g;
}
function storeTank(K, mat) { // 1000-litre drop tank
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(K * 0.28, K * 2.6, 6, 14), mat);
  m.rotation.z = Math.PI / 2;
  g.add(m);
  g.userData.r = K * 0.28;
  return g;
}

// Station layout from the old repo (x, z in its frame). Fuselage stations sit against the
// belly; S7 is moved aft of the chin intake so the centreline tank no longer cuts through it.
const TYPHOON_STATIONS = {
  S1: { x: -4.35, z: -4.45, wing: true }, S2: { x: -3.75, z: -3.8, wing: true },
  S3: { x: -3.1, z: -3.15, wing: true }, S4: { x: -2.4, z: -2.4, wing: true },
  S5: { x: 0.8, z: -0.92, belly: -0.47 }, S6: { x: -4.5, z: -0.92, belly: -0.45 },
  S7: { x: -2.45, z: 0, belly: -0.47 },
  S8: { x: -4.5, z: 0.92, belly: -0.45 }, S9: { x: 0.8, z: 0.92, belly: -0.47 },
  S10: { x: -2.4, z: 2.4, wing: true }, S11: { x: -3.1, z: 3.15, wing: true },
  S12: { x: -3.75, z: 3.8, wing: true }, S13: { x: -4.35, z: 4.45, wing: true },
};
// Representative loadouts (not official configurations), one per variant.
const TYPHOON_LOADOUTS = {
  // Swing-role: 4 Paveway IV, 3 Meteor, 2 ASRAAM, Litening pod, 2 tanks
  tranche3a: {
    S1: 'ASRAAM', S13: 'ASRAAM', S2: 'Paveway IV', S3: 'Paveway IV', S11: 'Paveway IV', S12: 'Paveway IV',
    S5: 'Meteor', S6: 'Meteor', S8: 'Meteor', S9: 'Litening', S4: 'Tank 1000L', S10: 'Tank 1000L',
  },
  // Deep strike: 2 Storm Shadow, 3 Meteor, 2 ASRAAM, Litening pod, centreline tank
  tranche4_ecrs: {
    S1: 'ASRAAM', S13: 'ASRAAM', S4: 'Storm Shadow', S10: 'Storm Shadow', S7: 'Tank 1000L',
    S5: 'Meteor', S6: 'Meteor', S8: 'Meteor', S9: 'Litening',
  },
  // Ferry / conversion sortie: 3 tanks, 2 ASRAAM
  twin_seat: { S1: 'ASRAAM', S13: 'ASRAAM', S4: 'Tank 1000L', S10: 'Tank 1000L', S7: 'Tank 1000L' },
};

function buildTyphoonStores(variantId, TX, K, wingY, M) {
  const g = new THREE.Group();
  g.name = 'stores';
  const loadout = TYPHOON_LOADOUTS[variantId] || TYPHOON_LOADOUTS.tranche3a;
  const make = {
    'Meteor': () => storeMissile(K, 3.65, 0.09, M.store),
    'ASRAAM': () => storeMissile(K, 2.9, 0.083, M.store),
    'Paveway IV': () => storeBomb(K, M.store, M.dark),
    'Storm Shadow': () => storeCruise(K, M.store),
    'Litening': () => storePod(K, M.store, M.glass),
    'Tank 1000L': () => storeTank(K, M.store),
  };
  const wingUnderside = wingY - 0.05;
  for (const [id, sp] of Object.entries(TYPHOON_STATIONS)) {
    const x = TX(sp.x), z = K * sp.z;
    if (sp.wing) {
      // Fixed wing pylon (fitted whether or not the station is loaded)
      const pLen = K * (Math.abs(sp.z) > 4 ? 0.9 : 1.2);
      addPart(g, new THREE.BoxGeometry(pLen, 0.09, 0.035), M.dark, [x, wingUnderside - 0.045, z], [0, 0, 0], M.edge);
    }
    const type = loadout[id];
    if (!type) continue;
    const s = make[type]();
    const r = s.userData.r;
    const y = sp.wing ? wingUnderside - 0.09 - r : sp.belly - r * 0.6; // belly stations are semi-recessed
    s.position.set(x, y, z);
    s.userData.station = id;
    s.userData.store = type;
    g.add(s);
  }
  return g;
}

// ── Main Builder (All 12 Vehicles) ───────────────────────────────────────────
export function buildVehicleModel(modelType, variantId) {
  const root = new THREE.Group();
  const hullMeshes = [];
  const anim = { rotors: [], props: [], turret: null, gun: null, wheels: [], reheat: [], stores: null };
  const isAir = ['uh60', 'c17', 'c130j', 'ch47', 'typhoon', 'f35'].includes(modelType);
  const domain = isAir ? 'air' : (modelType === 'ranger' ? 'civil' : 'ground');
  const M = makeMaterials(domain);
  let camDist = 11.5;

  // ── 1. EUROFIGHTER TYPHOON ─────────────────────────────────────────────────
  // Dimensions come from the standalone avionics-databus-sim Typhoon (typhoon_3d.html), which
  // matches the real 15.96 m length / 10.95 m span. Its metre-ish frame is mapped into this
  // viewer by TX(x) = 0.66·x + 0.37 and K = 0.66 on Y/Z, so the nose stays at x = 5.75 and the
  // pack's LRU node positions keep lining up with the airframe.
  if (modelType === 'typhoon') {
    camDist = 11.4;
    const K = 0.66;
    const TX = (x) => K * x + 0.37;
    // Old-repo station rows: [x, half-width, half-height, centre-y] on a superellipse (n = 2.6)
    const st = (rows) => rows.map(([x, w, h, yc]) => ({ x: TX(x), y: K * yc, w: K * w, ht: K * h, hb: K * h, n: 2.6 }));

    // Radome + forward fuselage + centre/aft fuselage as one lofted body (18 old-repo stations)
    addLoftedBody(root, st([
      [8.15, 0.01, 0.01, 0], [7.8, 0.2, 0.19, 0], [7.3, 0.36, 0.34, 0.01], [6.7, 0.49, 0.46, 0.03],
      [6.2, 0.57, 0.54, 0.04], [5.9, 0.62, 0.58, 0.05], [5.0, 0.7, 0.68, 0.08], [4.0, 0.75, 0.72, 0.1],
      [3.0, 0.82, 0.72, 0.05], [2.0, 0.95, 0.7, 0], [1.0, 1.05, 0.68, -0.02], [0, 1.12, 0.66, -0.04],
      [-2, 1.15, 0.64, -0.05], [-4, 1.12, 0.62, -0.05], [-5.5, 1.05, 0.58, -0.08], [-6.8, 0.98, 0.52, -0.1],
      [-7.3, 0.95, 0.5, -0.1],
    ]), M.hull, M.edge, M.rib, hullMeshes, 'round', 24);

    // Bubble canopy. The old model used a squashed half-sphere; this keeps the lofted teardrop
    // but sizes it from the old canopy (0.30 high, 0.29 half-width), stretched for the T3 two-seater.
    const twin = variantId === 'twin_seat';
    const cy = 0.44;
    addLoftedBody(root, [
      { x: 3.75, y: cy, w: 0.04, ht: 0.03, hb: 0.02 },
      { x: 3.45, y: cy, w: 0.24, ht: 0.20, hb: 0.04 },
      { x: twin ? 2.95 : 3.05, y: cy, w: 0.30, ht: 0.31, hb: 0.05 },
      { x: twin ? 2.05 : 2.55, y: cy, w: 0.30, ht: 0.31, hb: 0.05 },
      { x: twin ? 1.45 : 2.05, y: cy - 0.02, w: 0.24, ht: 0.20, hb: 0.04 },
      { x: twin ? 1.05 : 1.70, y: cy - 0.04, w: 0.10, ht: 0.06, hb: 0.03 },
    ], M.glass, M.edge, null, hullMeshes, 'canopy', 16);

    // Chin intake: old repo's 4.6 × 0.72 × 1.5 box (x 3.05 → -1.55), kept as a side profile with
    // the raked splitter lip and a ramp blending back into the belly.
    const intakePts = [
      [TX(3.05), -0.34], [TX(2.85), -0.81], [TX(0.2), -0.81], [TX(-1.55), -0.47], [TX(3.0), -0.32],
    ];
    addPart(root, makeSideExtrude(intakePts, K * 1.5, 0.03), M.dark, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.PlaneGeometry(K * 1.36, K * 0.58), M.dark, [TX(3.06) - 0.01, -0.57, 0], [0, Math.PI / 2, 0]);

    // Compound delta wing from the old planform [1.6,.9] [-4.55,5.45] [-6.25,5.45] [-6.65,.9]:
    // 53° leading-edge sweep, span 7.2 vs length 10.7 (real ratio 0.69).
    const wingY = -0.2;
    addSweptWingPair(root, {
      xRootLe: TX(1.6), xRootTe: TX(-6.65), zRoot: K * 0.9, yRoot: wingY,
      xTipLe: TX(-4.55), xTipTe: TX(-6.25), zTip: K * 5.45, yTip: wingY,
      tRoot: 0.2, tTip: 0.06,
    }, M.accent, M.edge, hullMeshes);

    // Praetorian DASS ESM/ECM wingtip pods (old capsule r 0.12, length 1.74 at x -5.3)
    for (const s of [1, -1]) {
      const px = TX(-5.3), half = K * 0.87, r = K * 0.12;
      const pod = addLoftedBody(root, [
        { x: px + half, y: wingY, w: 0.01, ht: 0.01, hb: 0.01 },
        { x: px + half - 0.08, y: wingY, w: r, ht: r, hb: r },
        { x: px - half + 0.10, y: wingY, w: r, ht: r, hb: r },
        { x: px - half, y: wingY, w: 0.03, ht: 0.03, hb: 0.03 },
      ], M.dark, M.edge, null, hullMeshes, 'round', 10);
      pod.position.z = s * K * 5.45;
    }

    // All-moving canards from the old planform [4.35,.7] [3.4,2.05] [3.0,2.05] [3.2,.7]
    addSweptWingPair(root, {
      xRootLe: TX(4.35), xRootTe: TX(3.2), zRoot: K * 0.7, yRoot: K * 0.12,
      xTipLe: TX(3.4), xTipTe: TX(3.0), zTip: K * 2.05, yTip: K * 0.12,
      tRoot: 0.06, tTip: 0.03,
    }, M.accent, M.edge, hullMeshes);

    // Single swept fin from the old side profile [-3.7,.55] [-6.55,3.35] [-7.45,3.35] [-7.55,.55]
    const finPts = [[TX(-3.7), K * 0.55], [TX(-6.55), K * 3.35], [TX(-7.45), K * 3.35], [TX(-7.55), K * 0.55]];
    addPart(root, makeSideExtrude(finPts, K * 0.12, 0.02), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);

    // Twin EJ200 con-di nozzles (old r 0.40/0.44, length 0.9 at x -7.65, z ±0.48) with dark cores
    // and afterburner plumes that the viewport lights up when throttle passes the reheat gate.
    for (const z of [K * 0.48, -K * 0.48]) {
      addPart(root, new THREE.CylinderGeometry(K * 0.4, K * 0.44, K * 0.9, 20, 1, true), M.dark,
        [TX(-7.65), K * -0.12, z], [0, 0, Math.PI / 2], M.edge, hullMeshes);
      addPart(root, new THREE.CircleGeometry(K * 0.36, 20), M.dark, [TX(-7.5), K * -0.12, z], [0, -Math.PI / 2, 0]);
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xff8a3d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(K * 0.34, K * 2.6, 20, 1, true), flameMat);
      flame.rotation.z = Math.PI / 2;
      flame.position.set(TX(-9.4), K * -0.12, z);
      root.add(flame);
      anim.reheat.push(flame);
    }

    // Retractable air-to-air refuelling probe, starboard forward fuselage (shown retracted, as in the old repo)
    addPart(root, new THREE.CylinderGeometry(K * 0.035, K * 0.035, K * 1.3, 10), M.dark,
      [TX(4.9), K * 0.62, K * 0.5], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.SphereGeometry(K * 0.06, 10, 8), M.dark, [TX(4.9) + K * 0.65, K * 0.62, K * 0.5]);

    // External stores on the 13 hardpoints, with a representative loadout per variant.
    anim.stores = buildTyphoonStores(variantId, TX, K, wingY, M);
    root.add(anim.stores);

  // ── 2. F-35 LIGHTNING II (A / B STOVL / C CARRIER) ─────────────────────────
  } else if (modelType === 'f35') {
    camDist = 11.4;
    const isB = variantId === 'f35b';
    const isC = variantId === 'f35c';
    const span = isC ? 4.95 : 4.05;

    // 13-station true stealth CHINED hexagonal fuselage (sharp side chines nose-to-tail!)
    addLoftedBody(root, [
      { x: 5.55, y: -0.04, w: 0.03, ht: 0.03, hb: 0.03 },
      { x: 4.85, y: -0.04, w: 0.36, ht: 0.25, hb: 0.22 },
      { x: 3.85, y: -0.02, w: 0.68, ht: 0.42, hb: 0.34 },
      { x: 2.75, y: 0.00,  w: 0.92, ht: 0.52, hb: 0.44 },
      { x: 1.75, y: 0.02,  w: 1.24, ht: 0.62, hb: 0.54 }, // DSI intake widening
      { x: 0.55, y: 0.04,  w: 1.32, ht: isB ? 0.72 : 0.64, hb: 0.58 }, // F-35B deeper LiftFan spine
      { x: -0.95, y: 0.04, w: 1.28, ht: 0.62, hb: 0.56 },
      { x: -2.45, y: 0.03, w: 1.15, ht: 0.56, hb: 0.48 },
      { x: -3.55, y: 0.02, w: 0.96, ht: 0.46, hb: 0.40 },
      { x: -4.05, y: 0.01, w: 0.64, ht: 0.38, hb: 0.36 },
    ], M.hull, M.edge, M.rib, hullMeshes, 'chine');

    // Frameless gold-tinted teardrop stealth canopy
    addLoftedBody(root, [
      { x: 3.72, y: 0.42, w: 0.06, ht: 0.06, hb: 0.02 },
      { x: 3.20, y: 0.46, w: 0.38, ht: 0.40, hb: 0.06 },
      { x: 2.55, y: 0.48, w: 0.42, ht: 0.44, hb: 0.06 },
      { x: 1.85, y: 0.46, w: 0.34, ht: 0.30, hb: 0.04 },
      { x: 1.25, y: 0.44, w: 0.10, ht: 0.08, hb: 0.02 },
    ], M.glass, M.edge, null, hullMeshes, 'canopy', 14);

    // Faceted sapphire EOTS chin targeting housing
    addPart(root, new THREE.OctahedronGeometry(0.22, 0), M.glass, [3.98, -0.44, 0], [0, Math.PI / 4, 0], M.edge, hullMeshes);

    // Twin forward-swept DSI (Diverterless Supersonic Inlet) cheek intake cowls
    for (const s of [1, -1]) {
      const dsiPts = [
        [2.28, s * 0.78], [1.85, s * 1.24], [0.75, s * 1.28], [0.75, s * 0.88],
      ];
      addPart(root, makeTopExtrude(dsiPts, 0.44, 0.025), M.accent, [0, -0.02, 0], [0, 0, 0], M.edge, hullMeshes);
    }

    // F-35B STOVL dorsal LiftFan clam-shell hatch door hinged open behind canopy
    if (isB) {
      addPart(root, new THREE.BoxGeometry(1.32, 0.09, 1.04), M.dark, [0.92, 0.90, 0], [0, 0, 0.36], M.edge, hullMeshes);
      addPart(root, new THREE.CylinderGeometry(0.44, 0.44, 0.14, 16), M.accent, [0.95, 0.64, 0], [0, 0, 0], M.edge, hullMeshes);
    }

    // Authentic stealth trapezoidal diamond wings (extra span on F-35C)
    addSweptWingPair(root, {
      xRootLe: 1.35, xRootTe: -2.25, zRoot: 1.15, yRoot: 0.02,
      xTipLe: -0.58, xTipTe: -1.88, zTip: span, yTip: 0.00,
      tRoot: 0.22, tTip: 0.07,
    }, M.accent, M.edge, hullMeshes);

    // Sawtooth-aligned stealth horizontal stabilators
    addSweptWingPair(root, {
      xRootLe: -2.65, xRootTe: -3.95, zRoot: 0.92, yRoot: 0.04,
      xTipLe: -3.45, xTipTe: -4.25, zTip: isC ? 2.85 : 2.55, yTip: 0.02,
      tRoot: 0.12, tTip: 0.05,
    }, M.accent, M.edge, hullMeshes);

    // Twin 26° outward-canted stealth trapezoidal vertical tails (hinged right at tail root!)
    const f35Fin = [
      [-2.35, 0.0], [-3.52, 1.66], [-4.22, 1.66], [-3.88, 0.0],
    ];
    addPart(root, makeSideExtrude(f35Fin, 0.11, 0.02), M.accent, [0, 0.34, 0.72], [0.44, 0, 0], M.edge, hullMeshes);
    addPart(root, makeSideExtrude(f35Fin, 0.11, 0.02), M.accent, [0, 0.34, -0.72], [-0.44, 0, 0], M.edge, hullMeshes);

    // Single massive F135 serrated nozzle (angled down on F-35B 3BSM)
    addPart(root, new THREE.CylinderGeometry(0.42, 0.48, 0.92, 12), M.dark, [-4.38, isB ? -0.10 : 0.0, 0], [0, 0, isB ? Math.PI / 2 - 0.26 : Math.PI / 2], M.edge, hullMeshes);

  // ── 3. FORD RANGER WILDTRAK (PX2 / PX3 / NEXT-GEN) ─────────────────────────
  } else if (modelType === 'ranger') {
    camDist = 7.4;
    // Authentic double-cab pickup side silhouette with front/rear wheel-arch cutouts & sloped hood!
    const bodyPts = [
      [-2.52, -0.18], [-2.52, 0.62], [-0.72, 0.64],  // Rear tailgate & open load tub rail
      [-0.72, 1.24], [0.58, 1.26], [1.14, 0.66],     // Double-cab roof + raked windshield A-pillar
      [2.28, 0.56], [2.48, 0.34], [2.46, -0.16],     // Sculpted hood + Ford grille nose + front bumper
      [2.16, -0.22], [2.04, 0.18], [1.80, 0.30], [1.46, 0.30], [1.22, 0.18], [1.10, -0.24], // Front wheel arch
      [-1.02, -0.24], [-1.14, 0.18], [-1.38, 0.30], [-1.72, 0.30], [-1.96, 0.18], [-2.08, -0.22], // Rear wheel arch
    ];
    addPart(root, makeSideExtrude(bodyPts, 1.84, 0.06), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 22);

    // Recessed cab windshield + wraparound side glasshouse
    const glassPts = [
      [-0.64, 0.70], [-0.62, 1.18], [0.54, 1.20], [1.08, 0.68],
    ];
    addPart(root, makeSideExtrude(glassPts, 1.72, 0.02), M.glass, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);

    // Wildtrak aerodynamic swept sports bar sailplane behind cab
    const barPts = [
      [-0.74, 0.64], [-0.74, 1.24], [-0.94, 1.24], [-1.36, 0.64],
    ];
    addPart(root, makeSideExtrude(barPts, 1.74, 0.03), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);

    // Trapezoidal Ford Wildtrak front grille + twin headlamp lenses + front skid plate + rear step bumper
    addPart(root, new THREE.BoxGeometry(0.14, 0.36, 1.12), M.dark, [2.45, 0.24, 0], [0, 0, -0.08], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.12, 0.16, 0.30), M.glass, [2.42, 0.36, 0.72], [0, 0.18, 0], null, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.12, 0.16, 0.30), M.glass, [2.42, 0.36, -0.72], [0, -0.18, 0], null, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.24, 0.18, 1.86), M.dark, [-2.54, -0.14, 0], [0, 0, 0], M.edge, hullMeshes);

    // Wildtrak roof rails + side running-board steps
    for (const s of [1, -1]) {
      addPart(root, new THREE.BoxGeometry(1.26, 0.06, 0.07), M.dark, [-0.08, 1.31, s * 0.70], [0, 0, 0], M.edge, hullMeshes);
      addPart(root, new THREE.BoxGeometry(1.98, 0.07, 0.22), M.dark, [0.04, -0.26, s * 0.98], [0, 0, 0], M.edge, hullMeshes);
    }

    // 4× detailed Wildtrak 18" wheels (rubber tire + alloy rim + center hub)
    for (const [x, z] of [[1.63, 0.94], [1.63, -0.94], [-1.55, 0.94], [-1.55, -0.94]]) {
      const w = makeDetailedWheel(0.45, 0.30, M.dark, M.accent, M.edge, hullMeshes);
      w.position.set(x, -0.36, z);
      root.add(w);
      anim.wheels.push(w);
    }

  // ── 4. UH-60 BLACK HAWK / MH-60M DAP ───────────────────────────────────────
  } else if (modelType === 'uh60') {
    camDist = 11.4;
    // Authentic sculpted Black Hawk side profile (drooped radome nose -> stepped cockpit -> flat cabin -> tapered tail boom)
    const cabinPts = [
      [4.75, -0.22], [4.30, 0.10], [3.55, 0.22], [2.75, 0.94], [1.75, 1.04],
      [-1.05, 0.96], [-1.95, 0.62], [-2.50, 0.56], [-2.50, -0.12],
      [-1.65, -0.52], [3.60, -0.54], [4.55, -0.40],
    ];
    addPart(root, makeSideExtrude(cabinPts, 1.72, 0.14), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 22);

    // Stepped panoramic armored cockpit windshield + side glass
    const glassPts = [
      [3.52, 0.22], [2.78, 0.90], [2.05, 0.90], [2.05, 0.22],
    ];
    addPart(root, makeSideExtrude(glassPts, 1.62, 0.03), M.glass, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);

    // Slender tapered tail boom (multi-station loft from aft cabin to tail pylon)
    addLoftedBody(root, [
      { x: -1.85, y: 0.28, w: 0.54, ht: 0.44, hb: 0.42 },
      { x: -3.20, y: 0.34, w: 0.36, ht: 0.34, hb: 0.32 },
      { x: -4.85, y: 0.42, w: 0.25, ht: 0.26, hb: 0.24 },
      { x: -6.15, y: 0.48, w: 0.19, ht: 0.22, hb: 0.20 },
    ], M.hull, M.edge, M.rib, hullMeshes, 'round', 12);

    // Twin contoured T700 engine nacelles + IR exhausts + central transmission doghouse
    for (const s of [1, -1]) {
      addLoftedBody(root, [
        { x: 1.55, y: 1.08, w: 0.20, ht: 0.20, hb: 0.18 },
        { x: 0.65, y: 1.12, w: 0.34, ht: 0.30, hb: 0.26 },
        { x: -0.75, y: 1.08, w: 0.32, ht: 0.28, hb: 0.24 },
        { x: -1.45, y: 1.04, w: 0.18, ht: 0.18, hb: 0.16 },
      ], M.accent, M.edge, null, hullMeshes, 'round', 10);
      root.children[root.children.length - 1].position.z = s * 0.56;
    }

    // Swept 20°-canted Black Hawk vertical tail fin + low-mounted tapered horizontal stabilator
    const tailFin = [
      [-5.35, 0.42], [-6.25, 2.08], [-6.85, 2.08], [-6.35, 0.38],
    ];
    addPart(root, makeSideExtrude(tailFin, 0.16, 0.025), M.accent, [0, 0, 0], [0.22, 0, 0], M.edge, hullMeshes);
    addSweptWingPair(root, {
      xRootLe: -5.85, xRootTe: -6.68, zRoot: 0.15, yRoot: 0.36,
      xTipLe: -6.05, xTipTe: -6.65, zTip: 1.58, yTip: 0.34,
      tRoot: 0.10, tTip: 0.05,
    }, M.accent, M.edge, hullMeshes);

    // Kneeling trailing-arm main landing gear struts + tires + tailwheel
    for (const s of [1, -1]) {
      addPart(root, new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8), M.dark, [1.75, -0.68, s * 0.96], [s * 0.42, 0, 0.28], null, hullMeshes);
      const w = makeDetailedWheel(0.32, 0.22, M.dark, M.accent, M.edge, hullMeshes);
      w.position.set(1.55, -0.92, s * 1.18);
      root.add(w);
    }
    const tw = makeDetailedWheel(0.18, 0.14, M.dark, M.accent, M.edge, hullMeshes);
    tw.position.set(-5.72, -0.45, 0);
    root.add(tw);

    // MH-60M DAP ESSS stub wings + quad Hellfire rails
    if (variantId === 'mh60m_dap') {
      addSweptWingPair(root, {
        xRootLe: 1.05, xRootTe: 0.05, zRoot: 0.82, yRoot: 0.22,
        xTipLe: 0.72, xTipTe: -0.05, zTip: 2.65, yTip: 0.14,
        tRoot: 0.18, tTip: 0.09,
      }, M.accent, M.edge, hullMeshes);
    }

    // 4-blade swept-tip main rotor + canted 4-blade tail rotor
    const mr = makeRotor(4, 5.2, M.dark, M.dark, 0.22, true);
    mr.position.set(0.65, 1.62, 0);
    root.add(mr);
    anim.rotors.push({ obj: mr, axis: 'y', speed: 8.5 });
    const tr = makeRotor(4, 1.25, M.dark, M.dark, 0.14, false);
    tr.position.set(-6.45, 1.68, 0.34);
    tr.rotation.set(Math.PI / 2 - 0.22, 0, 0);
    root.add(tr);
    anim.rotors.push({ obj: tr, axis: 'y', speed: 15 });

  // ── 5. C-17 GLOBEMASTER III ────────────────────────────────────────────────
  } else if (modelType === 'c17') {
    camDist = 17.5;
    // 13-station widebody lofted fuselage (rounded radome -> stepped flight deck -> upswept beaver-tail cargo ramp)
    addLoftedBody(root, [
      { x: 7.95, y: -0.15, w: 0.06, ht: 0.06, hb: 0.06 },
      { x: 7.45, y: -0.12, w: 0.68, ht: 0.58, hb: 0.56 },
      { x: 6.45, y: 0.02,  w: 1.24, ht: 1.15, hb: 1.02 },
      { x: 5.15, y: 0.18,  w: 1.50, ht: 1.48, hb: 1.32, flatBot: 0.6 },
      { x: 2.20, y: 0.20,  w: 1.54, ht: 1.52, hb: 1.36, flatBot: 0.6 },
      { x: -1.80, y: 0.20, w: 1.54, ht: 1.52, hb: 1.36, flatBot: 0.6 },
      { x: -4.25, y: 0.38, w: 1.42, ht: 1.38, hb: 1.05, flatBot: 0.8 },
      { x: -6.35, y: 0.72, w: 1.05, ht: 0.98, hb: 0.64 },
      { x: -7.95, y: 1.08, w: 0.42, ht: 0.42, hb: 0.32 },
    ], M.hull, M.edge, M.rib, hullMeshes, 'round', 18);

    // Cockpit wraparound glass + main landing-gear fuselage cheek sponsons
    addPart(root, new THREE.BoxGeometry(1.15, 0.56, 1.72), M.glass, [5.85, 0.88, 0], [0, 0, -0.28], M.edge, hullMeshes);
    for (const s of [1, -1]) {
      addLoftedBody(root, [
        { x: 1.8, y: -0.75, w: 0.18, ht: 0.22, hb: 0.20 },
        { x: 0.6, y: -0.78, w: 0.46, ht: 0.48, hb: 0.42 },
        { x: -2.2, y: -0.78, w: 0.46, ht: 0.48, hb: 0.42 },
        { x: -3.4, y: -0.70, w: 0.18, ht: 0.20, hb: 0.18 },
      ], M.accent, M.edge, null, hullMeshes, 'round', 10);
      root.children[root.children.length - 1].position.z = s * 1.46;
    }

    // Swept 25° supercritical high wing + tall blended canted winglets (hinged flush at wingtips)
    addSweptWingPair(root, {
      xRootLe: 2.35, xRootTe: -0.55, zRoot: 1.25, yRoot: 1.42,
      xTipLe: -1.15, xTipTe: -2.25, zTip: 7.05, yTip: 1.08,
      tRoot: 0.38, tTip: 0.14,
    }, M.accent, M.edge, hullMeshes);
    const wletPts = [
      [-1.15, 0.0], [-1.72, 1.32], [-2.28, 1.32], [-2.25, 0.0],
    ];
    addPart(root, makeSideExtrude(wletPts, 0.10, 0.015), M.accent, [0, 1.06, 7.05], [0.22, 0, 0], M.edge, hullMeshes);
    addPart(root, makeSideExtrude(wletPts, 0.10, 0.015), M.accent, [0, 1.06, -7.05], [-0.22, 0, 0], M.edge, hullMeshes);

    // 4× forward-hung PW2040 high-bypass turbofan nacelles on wing pylons
    for (const [x, z, y] of [[2.15, 2.75, 0.72], [2.15, -2.75, 0.72], [0.95, 4.95, 0.62], [0.95, -4.95, 0.62]]) {
      addPart(root, new THREE.BoxGeometry(1.35, 0.52, 0.14), M.accent, [x - 0.55, y + 0.42, z], [0, 0, 0.12], M.edge, hullMeshes);
      addPart(root, new THREE.CylinderGeometry(0.46, 0.40, 1.85, 14), M.dark, [x, y, z], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    }

    // Tall swept T-tail vertical fin + swept tapered high horizontal tailplane
    const tFin = [
      [-5.15, 1.22], [-7.05, 4.78], [-8.45, 4.78], [-7.75, 1.05],
    ];
    addPart(root, makeSideExtrude(tFin, 0.24, 0.03), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    addSweptWingPair(root, {
      xRootLe: -6.85, xRootTe: -8.35, zRoot: 0.12, yRoot: 4.76,
      xTipLe: -8.15, xTipTe: -8.88, zTip: 3.15, yTip: 4.68,
      tRoot: 0.20, tTip: 0.08,
    }, M.accent, M.edge, hullMeshes);

  // ── 6. C-130J SUPER HERCULES / AC-130J GHOSTRIDER ──────────────────────────
  } else if (modelType === 'c130j') {
    camDist = 15.5;
    // 12-station circular Hercules fuselage (bulbous nose radome -> stepped flight deck -> upswept rear ramp)
    addLoftedBody(root, [
      { x: 7.15, y: -0.08, w: 0.06, ht: 0.06, hb: 0.06 },
      { x: 6.72, y: -0.06, w: 0.52, ht: 0.46, hb: 0.46 },
      { x: 5.85, y: 0.06,  w: 0.98, ht: 0.92, hb: 0.84 },
      { x: 4.75, y: 0.16,  w: 1.18, ht: 1.18, hb: 1.05, flatBot: 0.7 },
      { x: 1.85, y: 0.18,  w: 1.20, ht: 1.20, hb: 1.08, flatBot: 0.7 },
      { x: -1.95, y: 0.18, w: 1.20, ht: 1.20, hb: 1.08, flatBot: 0.7 },
      { x: -4.15, y: 0.36, w: 1.08, ht: 1.04, hb: 0.78 },
      { x: -5.85, y: 0.62, w: 0.72, ht: 0.72, hb: 0.48 },
      { x: -7.10, y: 0.86, w: 0.28, ht: 0.32, hb: 0.24 },
    ], M.hull, M.edge, M.rib, hullMeshes, 'round', 16);

    // Stepped C-130 cockpit greenhouse + main-gear cheek sponsons
    addPart(root, new THREE.BoxGeometry(1.05, 0.52, 1.48), M.glass, [5.15, 0.78, 0], [0, 0, -0.24], M.edge, hullMeshes);
    for (const s of [1, -1]) {
      addPart(root, new THREE.BoxGeometry(3.2, 0.65, 0.46), M.accent, [0.1, -0.58, s * 1.24], [0, 0, 0], M.edge, hullMeshes);
    }

    // Classic straight-leading-edge, tapered-trailing-edge high Hercules wing
    addSweptWingPair(root, {
      xRootLe: 1.85, xRootTe: -0.35, zRoot: 1.05, yRoot: 1.22,
      xTipLe: 1.35, xTipTe: 0.25, zTip: 6.35, yTip: 1.15,
      tRoot: 0.30, tTip: 0.11,
    }, M.accent, M.edge, hullMeshes);

    // 4× streamlined AE 2100D3 nacelles + nose spinners + 6-blade props
    for (const z of [-4.2, -2.15, 2.15, 4.2]) {
      addPart(root, new THREE.CylinderGeometry(0.28, 0.34, 2.05, 12), M.dark, [1.55, 1.04, z], [0, 0, Math.PI / 2], M.edge, hullMeshes);
      addPart(root, new THREE.ConeGeometry(0.24, 0.48, 10), M.accent, [2.78, 1.04, z], [0, 0, -Math.PI / 2], M.edge, hullMeshes);
      const prop = makeRotor(6, 1.28, M.dark, M.dark, 0.12, false);
      prop.position.set(2.68, 1.04, z);
      prop.rotation.z = Math.PI / 2;
      root.add(prop);
      anim.props.push({ obj: prop, axis: 'y', speed: 14 });
    }

    // Iconic tall Hercules vertical tail with dorsal fillet + tapered horizontal tailplane
    const c130Fin = [
      [-4.15, 1.02], [-5.25, 1.38], [-5.95, 3.85], [-6.95, 3.85], [-6.90, 0.85],
    ];
    addPart(root, makeSideExtrude(c130Fin, 0.20, 0.025), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    addSweptWingPair(root, {
      xRootLe: -5.45, xRootTe: -6.85, zRoot: 0.35, yRoot: 0.94,
      xTipLe: -5.85, xTipTe: -6.72, zTip: 2.55, yTip: 0.94,
      tRoot: 0.16, tTip: 0.07,
    }, M.accent, M.edge, hullMeshes);

    if (variantId === 'ac130j') {
      // Side-firing 105mm M102 howitzer & 30mm GAU-23/A barrels on port flank
      addPart(root, new THREE.CylinderGeometry(0.08, 0.09, 1.65, 8), M.dark, [-2.2, -0.22, -1.45], [Math.PI / 2, 0, 0], null, hullMeshes);
      addPart(root, new THREE.CylinderGeometry(0.045, 0.055, 1.25, 8), M.dark, [-0.5, -0.24, -1.35], [Math.PI / 2, 0, 0], null, hullMeshes);
    }

  // ── 7. CH-47 CHINOOK ───────────────────────────────────────────────────────
  } else if (modelType === 'ch47') {
    camDist = 13.5;
    // Iconic sculpted Chinook tandem fuselage silhouette (rounded nose -> stepped cockpit -> long flat cargo bay -> rear ramp)
    const chPts = [
      [6.35, -0.22], [6.15, 0.24], [5.48, 0.84], [4.55, 1.05],
      [-4.45, 1.05], [-5.35, 0.72], [-5.35, 0.05], [-4.35, -0.58],
      [5.25, -0.60], [6.15, -0.45],
    ];
    addPart(root, makeSideExtrude(chPts, 2.02, 0.16), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 22);

    // Wraparound curved flight-deck glass
    const chGlass = [
      [6.18, 0.12], [5.52, 0.80], [4.75, 0.80], [4.75, 0.12],
    ];
    addPart(root, makeSideExtrude(chGlass, 1.88, 0.03), M.glass, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);

    // Long contoured side fuel/gear sponsons
    for (const s of [1, -1]) {
      const spPts = [
        [4.25, -0.20], [3.65, 0.02], [-3.45, 0.02], [-4.15, -0.26], [-3.95, -0.68], [3.95, -0.68],
      ];
      addPart(root, makeSideExtrude(spPts, 0.56, 0.05), M.accent, [0, 0, s * 1.24], [0, 0, 0], M.edge, hullMeshes);
    }

    // Swept forward & tall aft tandem rotor pylons + twin external T55 turbine pods
    const fwdPylon = [
      [4.55, 0.96], [4.05, 2.05], [3.15, 2.05], [2.55, 0.96],
    ];
    addPart(root, makeSideExtrude(fwdPylon, 1.05, 0.06), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    const aftPylon = [
      [-2.75, 0.96], [-3.55, 2.72], [-4.85, 2.72], [-5.25, 0.65],
    ];
    addPart(root, makeSideExtrude(aftPylon, 1.18, 0.06), M.accent, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    for (const s of [1, -1]) {
      addLoftedBody(root, [
        { x: -2.85, y: 1.25, w: 0.22, ht: 0.22, hb: 0.20 },
        { x: -3.55, y: 1.25, w: 0.34, ht: 0.32, hb: 0.30 },
        { x: -4.85, y: 1.25, w: 0.30, ht: 0.28, hb: 0.26 },
        { x: -5.45, y: 1.25, w: 0.16, ht: 0.16, hb: 0.16 },
      ], M.dark, M.edge, null, hullMeshes, 'round', 10);
      root.children[root.children.length - 1].position.z = s * 1.04;
    }

    // Quad twin-wheel landing gear
    for (const [x, z] of [[2.8, 1.28], [2.8, -1.28], [-3.1, 1.18], [-3.1, -1.18]]) {
      const w = makeDetailedWheel(0.28, 0.24, M.dark, M.accent, M.edge, hullMeshes);
      w.position.set(x, -0.82, z);
      root.add(w);
    }

    // Counter-rotating tandem 3-blade rotors
    const rFwd = makeRotor(3, 5.0, M.dark, M.dark, 0.24, false);
    rFwd.position.set(3.6, 2.15, 0);
    root.add(rFwd);
    anim.rotors.push({ obj: rFwd, axis: 'y', speed: 7.5 });
    const rAft = makeRotor(3, 5.0, M.dark, M.dark, 0.24, false);
    rAft.position.set(-4.15, 2.82, 0);
    root.add(rAft);
    anim.rotors.push({ obj: rAft, axis: 'y', speed: -7.5 });

  // ── 8. HMMWV (HUMVEE M1151 SLANTBACK / AVENGER) ────────────────────────────
  } else if (modelType === 'hmmwv') {
    camDist = 7.4;
    const slant = variantId !== 'm1152_cargo';
    // Authentic Humvee side silhouette (low wide sloped hood + wheel arches + armored cab + 45° slantback)
    const hmPts = slant
      ? [
          [-2.28, -0.14], [-2.28, 0.42], [-1.85, 0.56], [-0.95, 1.22], // Iconic 45° armored slantback!
          [0.64, 1.22], [0.80, 0.66], [2.22, 0.54], [2.36, 0.30], [2.32, -0.14],
          [1.96, -0.14], [1.82, 0.24], [1.56, 0.34], [1.26, 0.34], [1.02, 0.22], [0.88, -0.18], // Front arch
          [-0.95, -0.18], [-1.08, 0.22], [-1.32, 0.34], [-1.62, 0.34], [-1.88, 0.22], [-2.02, -0.14], // Rear arch
        ]
      : [
          [-2.28, -0.14], [-2.28, 0.46], [-0.45, 0.48], [-0.45, 1.22],
          [0.64, 1.22], [0.80, 0.66], [2.22, 0.54], [2.36, 0.30], [2.32, -0.14],
          [1.96, -0.14], [1.82, 0.24], [1.56, 0.34], [1.26, 0.34], [1.02, 0.22], [0.88, -0.18],
          [-0.95, -0.18], [-1.08, 0.22], [-1.32, 0.34], [-1.62, 0.34], [-1.88, 0.22], [-2.02, -0.14],
        ];
    addPart(root, makeSideExtrude(hmPts, 2.08, 0.05), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 20);

    // Armored recessed split windshield + front brush guard + louvered hood grille
    addPart(root, new THREE.BoxGeometry(0.12, 0.46, 1.72), M.glass, [0.74, 0.90, 0], [0, 0, -0.18], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.14, 0.42, 1.54), M.dark, [2.42, 0.22, 0], [0, 0, 0], M.edge, hullMeshes);

    // 4× heavy armored beadlock run-flat wheels
    for (const [x, z] of [[1.44, 1.06], [1.44, -1.06], [-1.48, 1.06], [-1.48, -1.06]]) {
      const w = makeDetailedWheel(0.49, 0.34, M.dark, M.accent, M.edge, hullMeshes);
      w.position.set(x, -0.34, z);
      root.add(w);
      anim.wheels.push(w);
    }

    // Roof turret: CROWS II RWS or M1097 Avenger Stinger dual-pod turret
    if (variantId !== 'm998_base') {
      const tur = new THREE.Group();
      tur.position.set(-0.22, 1.24, 0);
      addPart(tur, new THREE.CylinderGeometry(0.48, 0.54, 0.16, 12), M.dark, [0, 0.08, 0], [0, 0, 0], M.edge, hullMeshes);
      if (variantId === 'm1097_avenger') {
        addPart(tur, new THREE.BoxGeometry(1.15, 0.48, 0.54), M.accent, [-0.1, 0.44, 0.65], [0, 0, 0.22], M.edge, hullMeshes);
        addPart(tur, new THREE.BoxGeometry(1.15, 0.48, 0.54), M.accent, [-0.1, 0.44, -0.65], [0, 0, 0.22], M.edge, hullMeshes);
        addPart(tur, new THREE.BoxGeometry(0.75, 0.58, 0.62), M.glass, [-0.15, 0.42, 0], [0, 0, 0], M.edge, hullMeshes);
      } else {
        addPart(tur, new THREE.BoxGeometry(0.62, 0.42, 0.52), M.accent, [0, 0.34, 0], [0, 0, 0], M.edge, hullMeshes);
        const gun = new THREE.Group();
        gun.position.set(0.24, 0.38, 0);
        addPart(gun, new THREE.CylinderGeometry(0.045, 0.06, 1.45, 8), M.dark, [0.72, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
        tur.add(gun);
        anim.gun = gun;
      }
      root.add(tur);
      anim.turret = tur;
    }

  // ── 9. M113 / AMPV (ARMORED MULTI-PURPOSE VEHICLE) ─────────────────────────
  } else if (modelType === 'm113') {
    camDist = 8.4;
    // Authentic sloped-glacis beveled aluminum APC / AMPV hull silhouette
    const m113Pts = [
      [-2.48, -0.18], [-2.56, 0.96], [-2.18, 1.16], [1.45, 1.16],
      [2.68, 0.48], [2.78, 0.22], [2.35, -0.22],
    ];
    addPart(root, makeSideExtrude(m113Pts, 2.38, 0.06), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 20);
    // Front swim trim vane + beveled side ballistic skirts
    addPart(root, new THREE.BoxGeometry(0.10, 0.42, 2.26), M.accent, [2.75, 0.38, 0], [0, 0, -0.35], M.edge, hullMeshes);
    for (const s of [1, -1]) {
      addPart(root, new THREE.BoxGeometry(4.65, 0.46, 0.10), M.accent, [0.05, 0.04, s * 1.32], [0, 0, 0], M.edge, hullMeshes);
    }
    // Wrapped sloped continuous tracks with 5 road wheels per side
    root.add(makeWrappedTrack(2.42, -2.38, -0.78, 0.14, 1.12, 0.44, 5, M.dark, M.accent, M.edge, hullMeshes));
    root.add(makeWrappedTrack(2.42, -2.38, -0.78, 0.14, -1.12, 0.44, 5, M.dark, M.accent, M.edge, hullMeshes));

    // Commander's armored cupola / CROWS turret
    const tur = new THREE.Group();
    tur.position.set(0.28, 1.18, 0);
    addPart(tur, new THREE.CylinderGeometry(0.46, 0.56, 0.42, 10), M.accent, [0, 0.20, 0], [0, 0, 0], M.edge, hullMeshes);
    const gun = new THREE.Group();
    gun.position.set(0.32, 0.32, 0);
    addPart(gun, new THREE.CylinderGeometry(0.04, 0.055, 1.18, 8), M.dark, [0.58, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;

  // ── 10. STRYKER 8×8 DVH / M-SHORAD ─────────────────────────────────────────
  } else if (modelType === 'stryker') {
    camDist = 10.2;
    // Authentic faceted angular Stryker Double-V Hull (DVH) side profile with 4 wheel-well arches
    const strykerPts = [
      [-3.18, 0.14], [-3.28, 1.08], [-2.85, 1.22], [1.75, 1.22],
      [3.58, 0.58], [3.68, 0.30], [3.15, -0.06],
      [2.65, -0.06], [2.46, 0.34], [1.84, 0.34], [1.65, -0.06], // Wheel 1 arch
      [1.18, -0.06], [0.99, 0.34], [0.37, 0.34], [0.18, -0.06], // Wheel 2 arch
      [-0.30, -0.06], [-0.49, 0.34], [-1.11, 0.34], [-1.30, -0.06], // Wheel 3 arch
      [-1.78, -0.06], [-1.97, 0.34], [-2.59, 0.34], [-2.78, -0.06], // Wheel 4 arch
    ];
    addPart(root, makeSideExtrude(strykerPts, 2.38, 0.07), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 20);

    // Sloped upper tumblehome armor cap + driver periscope block
    const capPts = [
      [-2.95, 1.02], [1.65, 1.02], [2.65, 0.68], [1.65, 1.24], [-2.75, 1.24],
    ];
    addPart(root, makeSideExtrude(capPts, 2.02, 0.04), M.accent, [0, 0.04, 0], [0, 0, 0], M.edge, hullMeshes);

    // 8× heavy armored wheels with central tire-inflation hubs
    for (const x of [2.15, 0.68, -0.80, -2.28]) {
      for (const z of [1.18, -1.18]) {
        const w = makeDetailedWheel(0.54, 0.38, M.dark, M.accent, M.edge, hullMeshes);
        w.position.set(x, -0.34, z);
        root.add(w);
        anim.wheels.push(w);
      }
    }

    // Faceted unmanned turret / RIwP M-SHORAD
    const tur = new THREE.Group();
    tur.position.set(-0.25, 1.26, 0);
    const turPlan = [
      [0.85, 0.42], [0.45, 0.72], [-0.88, 0.64], [-0.88, -0.64], [0.45, -0.72], [0.85, -0.42],
    ];
    addPart(tur, makeTopExtrude(turPlan, 0.62, 0.04), M.accent, [0, 0.31, 0], [0, 0, 0], M.edge, hullMeshes);
    if (variantId === 'mshorad') {
      // 4× angled RPS-42 AESA radar faces on hull corners + Stinger & Hellfire pods on RIwP
      for (const [rx, rz, ry] of [[2.15, 1.15, 0.55], [2.15, -1.15, -0.55], [-2.45, 1.15, 2.55], [-2.45, -1.15, -2.55]]) {
        addPart(root, new THREE.BoxGeometry(0.46, 0.34, 0.10), M.glass, [rx, 1.12, rz], [0, ry, 0], M.edge, hullMeshes);
      }
      addPart(tur, new THREE.BoxGeometry(1.18, 0.44, 0.42), M.dark, [-0.08, 0.52, 0.94], [0, 0, 0.24], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(1.18, 0.44, 0.42), M.dark, [-0.08, 0.52, -0.94], [0, 0, 0.24], M.edge, hullMeshes);
    }
    const gun = new THREE.Group();
    gun.position.set(0.75, 0.36, 0);
    addPart(gun, new THREE.CylinderGeometry(0.048, 0.062, 2.25, 8), M.dark, [1.12, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;

  // ── 11. M2 BRADLEY IFV / M270A2 MLRS ───────────────────────────────────────
  } else if (modelType === 'bradley') {
    camDist = 9.8;
    // Authentic high-freeboard Bradley IFV sloped-glacis hull silhouette
    const bradPts = [
      [-3.02, -0.14], [-3.12, 0.98], [-2.68, 1.14], [1.65, 1.14],
      [3.32, 0.58], [3.42, 0.24], [2.88, -0.18],
    ];
    addPart(root, makeSideExtrude(bradPts, 2.74, 0.07), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 20);
    // Side spaced-armor skirts
    for (const s of [1, -1]) {
      addPart(root, new THREE.BoxGeometry(5.85, 0.52, 0.12), M.accent, [0.05, 0.04, s * 1.54], [0, 0, 0], M.edge, hullMeshes);
    }
    // Wrapped continuous tracks with 6 road wheels per side
    root.add(makeWrappedTrack(2.96, -2.92, -0.82, 0.16, 1.32, 0.52, 6, M.dark, M.accent, M.edge, hullMeshes));
    root.add(makeWrappedTrack(2.96, -2.92, -0.82, 0.16, -1.32, 0.52, 6, M.dark, M.accent, M.edge, hullMeshes));

    const tur = new THREE.Group();
    tur.position.set(-0.22, 1.16, 0);
    if (variantId === 'm270a2') {
      // Armored M270A2 MLRS 12-rocket pod box launcher elevated on turntable
      const podPts = [
        [-2.35, 0.12], [-2.35, 1.38], [1.05, 1.38], [1.05, 0.12],
      ];
      addPart(tur, makeSideExtrude(podPts, 2.12, 0.05), M.accent, [0, 0.15, 0], [0, 0, 0.26], M.edge, hullMeshes);
    } else {
      // Iconic asymmetrical faceted Bradley turret + dual TOW-2B launcher box + CIV sight + 25mm Bushmaster
      const bTurPlan = [
        [1.15, 0.52], [0.55, 0.96], [-1.18, 0.88], [-1.18, -0.88], [0.55, -0.96], [1.15, -0.52],
      ];
      addPart(tur, makeTopExtrude(bTurPlan, 0.82, 0.05), M.accent, [0, 0.41, 0], [0, 0, 0], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(1.32, 0.48, 0.52), M.dark, [-0.08, 0.52, -1.16], [0, 0, 0.08], M.edge, hullMeshes);
      addPart(tur, new THREE.CylinderGeometry(0.18, 0.20, 0.34, 10), M.glass, [0.32, 0.94, 0.42], [0, 0, 0], M.edge, hullMeshes);
      const gun = new THREE.Group();
      gun.position.set(1.08, 0.44, 0);
      addPart(gun, new THREE.CylinderGeometry(0.048, 0.072, 2.55, 10), M.dark, [1.28, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
      tur.add(gun);
      anim.gun = gun;
    }
    root.add(tur);
    anim.turret = tur;

  // ── 12. M1A2 SEPv3 ABRAMS (+ TROPHY APS) ───────────────────────────────────
  } else if (modelType === 'abrams') {
    camDist = 11.6;
    // Iconic low-slung M1A2 Abrams MBT hull silhouette (razor-sharp 82° composite glacis + raised rear turbine deck!)
    const abramsHull = [
      [-3.88, -0.04], [-4.02, 0.72], [-1.65, 0.78], [-1.15, 0.62],
      [2.15, 0.62], [4.18, 0.24], [4.32, 0.04], [3.55, -0.34], [-3.55, -0.34],
    ];
    addPart(root, makeSideExtrude(abramsHull, 3.38, 0.06), M.hull, [0, 0, 0], [0, 0, 0], M.edge, hullMeshes, 20);

    // Heavy 7-panel composite side ballistic skirts
    for (const s of [1, -1]) {
      const skirtPts = [
        [-3.75, -0.20], [-3.75, 0.48], [3.65, 0.42], [3.95, 0.04], [3.55, -0.26],
      ];
      addPart(root, makeSideExtrude(skirtPts, 0.16, 0.02), M.accent, [0, 0, s * 1.76], [0, 0, 0], M.edge, hullMeshes);
    }

    // Wrapped continuous tracks with 7 road wheels per side
    root.add(makeWrappedTrack(3.72, -3.72, -0.82, 0.14, 1.52, 0.62, 7, M.dark, M.accent, M.edge, hullMeshes));
    root.add(makeWrappedTrack(3.72, -3.72, -0.82, 0.14, -1.52, 0.62, 7, M.dark, M.accent, M.edge, hullMeshes));

    // Unmistakable wedge-shaped faceted Abrams composite turret + rear bustle rack
    const tur = new THREE.Group();
    tur.position.set(-0.12, 0.68, 0);
    const abTurPlan = [
      [2.15, 0.62], [1.18, 1.38], [-1.75, 1.24], [-2.55, 1.08],
      [-2.55, -1.08], [-1.75, -1.24], [1.18, -1.38], [2.15, -0.62],
    ];
    addPart(tur, makeTopExtrude(abTurPlan, 0.78, 0.05), M.accent, [0, 0.39, 0], [0, 0, 0], M.edge, hullMeshes);
    // Rear bustle storage rack + commander CITV thermal sight + low-profile CROWS
    addPart(tur, new THREE.BoxGeometry(0.68, 0.44, 2.02), M.dark, [-2.85, 0.48, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(tur, new THREE.CylinderGeometry(0.22, 0.24, 0.36, 10), M.glass, [0.65, 0.94, -0.58], [0, 0, 0], M.edge, hullMeshes);
    addPart(tur, new THREE.BoxGeometry(0.55, 0.34, 0.46), M.dark, [0.35, 0.94, 0.56], [0, 0, 0], M.edge, hullMeshes);

    // Trophy APS radar panels + twin countermeasure launchers on M1A2 SEPv3 + Trophy
    if (variantId === 'm1a2_sepv3_trophy') {
      for (const s of [1, -1]) {
        addPart(tur, new THREE.BoxGeometry(0.92, 0.54, 0.44), M.glass, [-1.05, 0.50, s * 1.48], [0, s * 0.12, 0], M.edge, hullMeshes);
      }
    }

    // Stepped 120mm M256 smoothbore cannon + concentric bore evacuator + gun mantlet
    const gun = new THREE.Group();
    gun.position.set(1.98, 0.40, 0);
    addPart(gun, new THREE.BoxGeometry(0.55, 0.44, 0.62), M.dark, [0.15, 0, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(gun, new THREE.CylinderGeometry(0.082, 0.112, 5.25, 14), M.dark, [2.65, 0, 0], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(gun, new THREE.CylinderGeometry(0.165, 0.165, 0.78, 14), M.accent, [2.15, 0, 0], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;
  }

  return { root, hullMeshes, materials: M, anim, camDist };
}
