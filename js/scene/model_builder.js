// Procedural Three.js r170 3D Vehicle Models (all 9 military platforms)
// Coordinate convention: +X = Nose/Front, +Y = Up, +Z = Starboard/Right.
// Every model returns { root, hullMeshes, anim: { rotors, props, turret, gun, wheels }, camDist }.

import * as THREE from 'three';

function makeMaterials(domain, accentHex) {
  const hullColor = domain === 'air' ? 0x4b5c6b : 0x5c6352;
  const darkColor = 0x1e2631;
  const glassColor = 0x38bdf8;
  return {
    hull: new THREE.MeshStandardMaterial({
      color: hullColor,
      roughness: 0.55,
      metalness: 0.25,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: accentHex || 0x3b4856,
      roughness: 0.6,
      metalness: 0.3,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: darkColor,
      roughness: 0.72,
      metalness: 0.35,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: glassColor,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.18,
      roughness: 0.15,
      metalness: 0.5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
    edge: new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.42 }),
  };
}

function addPart(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], edgeMat = null, hullList = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  if (hullList) hullList.push(m);
  if (edgeMat) {
    const edges = new THREE.EdgesGeometry(geo, 22);
    const line = new THREE.LineSegments(edges, edgeMat);
    m.add(line);
  }
  return m;
}

function makeRotor(blades, radius, hubMat, bladeMat) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 12), hubMat);
  g.add(hub);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(radius, 0.04, 0.22), bladeMat);
    b.position.set(Math.cos(a) * (radius * 0.5), 0, Math.sin(a) * (radius * 0.5));
    b.rotation.y = -a;
    g.add(b);
  }
  return g;
}

function makeTrackAssembly(length, height, width, zOffset, mat, edgeMat, hullList) {
  const g = new THREE.Group();
  addPart(g, new THREE.BoxGeometry(length, height, width), mat, [0, height * 0.5 - 0.65, zOffset], [0, 0, 0], edgeMat, hullList);
  // Road wheels visual disks
  const count = Math.max(5, Math.round(length * 1.1));
  for (let i = 0; i < count; i++) {
    const x = -length * 0.42 + (i / (count - 1)) * length * 0.84;
    const w = new THREE.Mesh(new THREE.CylinderGeometry(height * 0.42, height * 0.42, width * 1.04, 12), mat);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, height * 0.45 - 0.65, zOffset);
    g.add(w);
    hullList.push(w);
  }
  return g;
}

export function buildVehicleModel(modelType, variantId) {
  const root = new THREE.Group();
  const hullMeshes = [];
  const anim = { rotors: [], props: [], turret: null, gun: null, wheels: [] };
  const isAir = ['uh60', 'c17', 'c130j', 'ch47'].includes(modelType);
  const M = makeMaterials(isAir ? 'air' : 'ground');
  let camDist = 11.5;

  if (modelType === 'uh60') {
    camDist = 11.2;
    // Main cabin + tapered nose + tail boom
    addPart(root, new THREE.BoxGeometry(4.6, 1.55, 1.75), M.hull, [0.7, 0.15, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.45, 0.92, 2.0, 6), M.hull, [3.7, -0.05, 0], [0, 0, -Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.5, 0.72, 1.58), M.glass, [3.1, 0.45, 0], [0, 0, -0.22], null, hullMeshes);
    // Twin T700 engine nacelles
    addPart(root, new THREE.CylinderGeometry(0.32, 0.34, 2.3, 10), M.accent, [-0.1, 1.05, 0.62], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.32, 0.34, 2.3, 10), M.accent, [-0.1, 1.05, -0.62], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    // Tail boom + canted vertical fin + stabilator
    addPart(root, new THREE.CylinderGeometry(0.22, 0.5, 5.2, 8), M.hull, [-4.0, 0.3, 0], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.1, 1.8, 0.16), M.accent, [-6.2, 1.0, 0], [0, 0, 0.25], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.75, 0.1, 2.8), M.accent, [-6.3, 0.35, 0], [0, 0, 0], M.edge, hullMeshes);
    // Landing gear
    addPart(root, new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14), M.dark, [1.6, -0.85, 1.15], [Math.PI / 2, 0, 0], null, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14), M.dark, [1.6, -0.85, -1.15], [Math.PI / 2, 0, 0], null, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.2, 0.2, 0.18, 12), M.dark, [-5.6, -0.55, 0], [Math.PI / 2, 0, 0], null, hullMeshes);
    // ESSS stub wings for MH-60M DAP
    if (variantId === 'mh60m_dap') {
      addPart(root, new THREE.BoxGeometry(0.95, 0.18, 5.0), M.accent, [0.45, 0.15, 0], [0, 0, 0], M.edge, hullMeshes);
    }
    // 4-blade main rotor + tail rotor
    const mr = makeRotor(4, 5.2, M.dark, M.dark);
    mr.position.set(0.6, 1.55, 0);
    root.add(mr);
    anim.rotors.push({ obj: mr, axis: 'y', speed: 8.5 });
    const tr = makeRotor(4, 1.2, M.dark, M.dark);
    tr.position.set(-6.35, 1.55, 0.25);
    tr.rotation.x = Math.PI / 2;
    root.add(tr);
    anim.rotors.push({ obj: tr, axis: 'y', speed: 15 });
  } else if (modelType === 'c17') {
    camDist = 17.5;
    // Widebody fuselage + nose cone + upswept rear ramp
    addPart(root, new THREE.CylinderGeometry(1.45, 1.45, 10.6, 14), M.hull, [0.2, 0.15, 0], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.ConeGeometry(1.45, 2.4, 14), M.hull, [6.7, 0.05, 0], [0, 0, -Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.55, 1.42, 3.2, 12), M.hull, [-6.5, 0.45, 0], [0, 0, Math.PI / 2 + 0.14], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.4, 0.65, 1.7), M.glass, [5.4, 0.72, 0], [0, 0, -0.2], null, hullMeshes);
    // High swept wings + winglets
    addPart(root, new THREE.BoxGeometry(2.5, 0.28, 13.4), M.accent, [0.3, 1.15, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.9, 1.35, 0.12), M.accent, [-0.1, 1.8, 6.7], [0.2, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.9, 1.35, 0.12), M.accent, [-0.1, 1.8, -6.7], [-0.2, 0, 0], M.edge, hullMeshes);
    // 4× PW2040 turbofans
    for (const z of [-4.6, -2.5, 2.5, 4.6]) {
      addPart(root, new THREE.CylinderGeometry(0.45, 0.42, 1.9, 12), M.dark, [1.25, 0.52, z], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    }
    // High T-tail
    addPart(root, new THREE.BoxGeometry(2.1, 3.8, 0.24), M.accent, [-6.6, 2.6, 0], [0, 0, 0.22], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.5, 0.2, 5.4), M.accent, [-7.2, 4.45, 0], [0, 0, 0], M.edge, hullMeshes);
  } else if (modelType === 'c130j') {
    camDist = 15.5;
    addPart(root, new THREE.CylinderGeometry(1.15, 1.15, 9.2, 12), M.hull, [0.4, 0.15, 0], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.ConeGeometry(1.15, 2.1, 12), M.hull, [6.0, 0.02, 0], [0, 0, -Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.42, 1.12, 2.8, 10), M.hull, [-5.4, 0.42, 0], [0, 0, Math.PI / 2 + 0.16], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.2, 0.58, 1.45), M.glass, [4.8, 0.65, 0], [0, 0, -0.18], null, hullMeshes);
    // Straight high wing
    addPart(root, new THREE.BoxGeometry(2.1, 0.24, 12.2), M.accent, [0.8, 1.1, 0], [0, 0, 0], M.edge, hullMeshes);
    // 4× AE 2100D3 nacelles + 6-blade props
    for (const z of [-4.1, -2.1, 2.1, 4.1]) {
      addPart(root, new THREE.CylinderGeometry(0.32, 0.34, 1.9, 10), M.dark, [1.5, 0.95, z], [0, 0, Math.PI / 2], M.edge, hullMeshes);
      const prop = makeRotor(6, 1.25, M.dark, M.dark);
      prop.position.set(2.55, 0.95, z);
      prop.rotation.z = Math.PI / 2;
      root.add(prop);
      anim.props.push({ obj: prop, axis: 'y', speed: 14 });
    }
    // Tall single vertical tail + horizontal stab
    addPart(root, new THREE.BoxGeometry(1.8, 3.2, 0.2), M.accent, [-5.7, 2.2, 0], [0, 0, 0.12], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.2, 0.16, 4.6), M.accent, [-5.9, 0.9, 0], [0, 0, 0], M.edge, hullMeshes);
    // AC-130J side-firing 105mm/30mm gun barrels
    if (variantId === 'ac130j') {
      addPart(root, new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), M.dark, [-2.2, -0.25, -1.35], [Math.PI / 2, 0, 0], null, hullMeshes);
    }
  } else if (modelType === 'ch47') {
    camDist = 13.5;
    // Long boxy Chinook fuselage + side fuel sponsons
    addPart(root, new THREE.BoxGeometry(9.6, 1.75, 2.05), M.hull, [0.3, 0.15, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.5, 1.2, 1.85), M.hull, [5.6, 0.0, 0], [0, 0, -0.18], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.4, 0.72, 1.75), M.glass, [5.0, 0.55, 0], [0, 0, -0.25], null, hullMeshes);
    // Fuel sponsons
    addPart(root, new THREE.BoxGeometry(7.2, 0.65, 0.55), M.accent, [0.0, -0.45, 1.25], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(7.2, 0.65, 0.55), M.accent, [0.0, -0.45, -1.25], [0, 0, 0], M.edge, hullMeshes);
    // Forward & aft rotor pylons + twin T55 pods
    addPart(root, new THREE.BoxGeometry(1.5, 1.2, 1.1), M.accent, [3.6, 1.45, 0], [0, 0, 0.1], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.9, 1.85, 1.2), M.accent, [-4.1, 1.75, 0], [0, 0, -0.12], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.32, 0.34, 2.0, 10), M.dark, [-4.1, 1.15, 1.1], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    addPart(root, new THREE.CylinderGeometry(0.32, 0.34, 2.0, 10), M.dark, [-4.1, 1.15, -1.1], [0, 0, Math.PI / 2], M.edge, hullMeshes);
    // Counter-rotating tandem 3-blade rotors
    const rFwd = makeRotor(3, 4.9, M.dark, M.dark);
    rFwd.position.set(3.6, 2.15, 0);
    root.add(rFwd);
    anim.rotors.push({ obj: rFwd, axis: 'y', speed: 7.5 });
    const rAft = makeRotor(3, 4.9, M.dark, M.dark);
    rAft.position.set(-4.1, 2.8, 0);
    root.add(rAft);
    anim.rotors.push({ obj: rAft, axis: 'y', speed: -7.5 });
  } else if (modelType === 'hmmwv') {
    camDist = 7.4;
    // Lower chassis + wide hood + armored slantback cab
    addPart(root, new THREE.BoxGeometry(4.4, 0.62, 2.05), M.hull, [0.1, 0.05, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.7, 0.55, 1.95), M.accent, [1.4, 0.55, 0], [0, 0, -0.05], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(2.5, 0.85, 1.92), M.hull, [-0.55, 0.78, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(0.14, 0.52, 1.75), M.glass, [0.7, 0.82, 0], [0, 0, -0.22], null, hullMeshes);
    // 4 heavy tires
    for (const [x, z] of [[1.5, 1.05], [1.5, -1.05], [-1.5, 1.05], [-1.5, -1.05]]) {
      const w = addPart(root, new THREE.CylinderGeometry(0.48, 0.48, 0.34, 16), M.dark, [x, -0.35, z], [Math.PI / 2, 0, 0], M.edge, hullMeshes);
      anim.wheels.push(w);
    }
    // Rotating CROWS / Avenger roof turret
    if (variantId !== 'm998_base') {
      const tur = new THREE.Group();
      tur.position.set(-0.25, 1.25, 0);
      addPart(tur, new THREE.BoxGeometry(0.7, 0.45, 0.65), M.accent, [0, 0.22, 0], [0, 0, 0], M.edge, hullMeshes);
      const gun = new THREE.Group();
      gun.position.set(0.25, 0.32, 0);
      addPart(gun, new THREE.CylinderGeometry(0.05, 0.06, 1.35, 8), M.dark, [0.65, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
      tur.add(gun);
      root.add(tur);
      anim.turret = tur;
      anim.gun = gun;
    }
  } else if (modelType === 'm113') {
    camDist = 8.4;
    // Iconic sloped-front aluminum box APC / AMPV
    addPart(root, new THREE.BoxGeometry(4.6, 1.45, 2.35), M.hull, [-0.1, 0.35, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.1, 1.15, 2.3), M.accent, [2.3, 0.15, 0], [0, 0, -0.38], M.edge, hullMeshes);
    root.add(makeTrackAssembly(4.8, 0.85, 0.45, 1.15, M.dark, M.edge, hullMeshes));
    root.add(makeTrackAssembly(4.8, 0.85, 0.45, -1.15, M.dark, M.edge, hullMeshes));
    const tur = new THREE.Group();
    tur.position.set(0.2, 1.1, 0);
    addPart(tur, new THREE.CylinderGeometry(0.45, 0.52, 0.45, 10), M.accent, [0, 0.2, 0], [0, 0, 0], M.edge, hullMeshes);
    const gun = new THREE.Group();
    gun.position.set(0.3, 0.32, 0);
    addPart(gun, new THREE.CylinderGeometry(0.04, 0.05, 1.1, 8), M.dark, [0.55, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;
  } else if (modelType === 'stryker') {
    camDist = 10.2;
    // Double-V hull 8x8 armored carrier
    addPart(root, new THREE.BoxGeometry(5.8, 1.35, 2.4), M.hull, [-0.1, 0.45, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.3, 1.05, 2.32), M.accent, [3.0, 0.25, 0], [0, 0, -0.42], M.edge, hullMeshes);
    // 8 wheels (4 per side)
    for (const x of [2.1, 0.7, -0.8, -2.2]) {
      for (const z of [1.22, -1.22]) {
        const w = addPart(root, new THREE.CylinderGeometry(0.54, 0.54, 0.38, 16), M.dark, [x, -0.35, z], [Math.PI / 2, 0, 0], M.edge, hullMeshes);
        anim.wheels.push(w);
      }
    }
    // Turret / RIwP M-SHORAD
    const tur = new THREE.Group();
    tur.position.set(-0.2, 1.18, 0);
    addPart(tur, new THREE.BoxGeometry(1.35, 0.65, 1.25), M.accent, [0, 0.32, 0], [0, 0, 0], M.edge, hullMeshes);
    if (variantId === 'mshorad') {
      // 4x RPS-42 AESA radar panels + Stinger/Hellfire pods
      addPart(tur, new THREE.BoxGeometry(0.55, 0.42, 0.14), M.glass, [0.45, 0.45, 0.72], [0, 0.3, 0], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(0.55, 0.42, 0.14), M.glass, [0.45, 0.45, -0.72], [0, -0.3, 0], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(1.1, 0.45, 0.42), M.dark, [-0.1, 0.55, 0.92], [0, 0, 0.2], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(1.1, 0.45, 0.42), M.dark, [-0.1, 0.55, -0.92], [0, 0, 0.2], M.edge, hullMeshes);
    }
    const gun = new THREE.Group();
    gun.position.set(0.6, 0.36, 0);
    addPart(gun, new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8), M.dark, [1.05, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;
  } else if (modelType === 'bradley') {
    camDist = 9.8;
    // Tall tracked IFV hull + side armor skirts
    addPart(root, new THREE.BoxGeometry(5.7, 1.35, 2.7), M.hull, [-0.1, 0.38, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.3, 1.05, 2.65), M.accent, [2.95, 0.22, 0], [0, 0, -0.35], M.edge, hullMeshes);
    root.add(makeTrackAssembly(6.0, 0.95, 0.55, 1.32, M.dark, M.edge, hullMeshes));
    root.add(makeTrackAssembly(6.0, 0.95, 0.55, -1.32, M.dark, M.edge, hullMeshes));
    const tur = new THREE.Group();
    tur.position.set(-0.2, 1.1, 0);
    if (variantId === 'm270a2') {
      // MLRS 12-rocket pod launcher box
      addPart(tur, new THREE.BoxGeometry(3.4, 1.35, 2.0), M.accent, [-0.8, 0.72, 0], [0, 0, 0.28], M.edge, hullMeshes);
    } else {
      addPart(tur, new THREE.BoxGeometry(1.9, 0.85, 1.65), M.accent, [0, 0.42, 0], [0, 0, 0], M.edge, hullMeshes);
      // TOW-2B side launcher pod
      addPart(tur, new THREE.BoxGeometry(1.25, 0.45, 0.5), M.dark, [-0.1, 0.5, -1.05], [0, 0, 0], M.edge, hullMeshes);
      const gun = new THREE.Group();
      gun.position.set(0.9, 0.45, 0);
      addPart(gun, new THREE.CylinderGeometry(0.055, 0.07, 2.4, 10), M.dark, [1.2, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
      tur.add(gun);
      anim.gun = gun;
    }
    root.add(tur);
    anim.turret = tur;
  } else if (modelType === 'abrams') {
    camDist = 11.4;
    // Low-slung wide MBT hull + heavy composite glacis + side skirts
    addPart(root, new THREE.BoxGeometry(7.2, 1.05, 3.3), M.hull, [-0.2, 0.18, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(root, new THREE.BoxGeometry(1.6, 0.75, 3.25), M.accent, [3.65, 0.02, 0], [0, 0, -0.32], M.edge, hullMeshes);
    root.add(makeTrackAssembly(7.4, 0.92, 0.65, 1.55, M.dark, M.edge, hullMeshes));
    root.add(makeTrackAssembly(7.4, 0.92, 0.65, -1.55, M.dark, M.edge, hullMeshes));
    // Wedge turret + bustle rack + 120mm M256 smoothbore cannon
    const tur = new THREE.Group();
    tur.position.set(-0.2, 0.78, 0);
    addPart(tur, new THREE.BoxGeometry(3.7, 0.82, 2.5), M.accent, [-0.35, 0.42, 0], [0, 0, 0], M.edge, hullMeshes);
    addPart(tur, new THREE.BoxGeometry(1.3, 0.76, 2.1), M.accent, [1.65, 0.38, 0], [0, 0, -0.18], M.edge, hullMeshes);
    // Trophy APS pods on SEPv3 + Trophy
    if (variantId === 'm1a2_sepv3_trophy') {
      addPart(tur, new THREE.BoxGeometry(0.85, 0.55, 0.42), M.glass, [-1.1, 0.52, 1.42], [0, 0, 0], M.edge, hullMeshes);
      addPart(tur, new THREE.BoxGeometry(0.85, 0.55, 0.42), M.glass, [-1.1, 0.52, -1.42], [0, 0, 0], M.edge, hullMeshes);
    }
    const gun = new THREE.Group();
    gun.position.set(1.9, 0.44, 0);
    addPart(gun, new THREE.CylinderGeometry(0.085, 0.105, 5.1, 12), M.dark, [2.55, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    // Bore evacuator
    addPart(gun, new THREE.CylinderGeometry(0.16, 0.16, 0.75, 12), M.accent, [2.1, 0, 0], [0, 0, Math.PI / 2], null, hullMeshes);
    tur.add(gun);
    root.add(tur);
    anim.turret = tur;
    anim.gun = gun;
  }

  return { root, hullMeshes, materials: M, anim, camDist };
}
