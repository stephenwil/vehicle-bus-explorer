// Three.js r170 3D Bus Explorer Viewport
// Renders X-ray/Solid vehicle hull, clickable LRU boxes with health halos,
// colour-coded 3D bus trunks (with dual A/B channels), live animated packet pulses,
// and crisp HTML node callouts.

import * as THREE from 'three';
import { OrbitControls } from '../../vendor/OrbitControls.js';
import { BUS_META } from '../core/bus_protocols.js';
import { buildVehicleModel } from './model_builder.js';

export class BusViewport3D {
  constructor(canvas, labelLayer, onSelectNode) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.onSelectNode = onSelectNode;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070c15);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
    this.camera.position.set(8.5, 5.2, 9.2);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 42;

    this._setupLightsAndGrid();

    this.vehicleGroup = new THREE.Group();
    this.scene.add(this.vehicleGroup);

    this.nodeMeshes = new Map();     // nodeId -> { mesh, ring, labelEl, pos }
    this.busGroups = new Map();      // busId -> THREE.Group
    this.busCurves = new Map();      // `${busId}:${src}:${dst}` -> THREE.CatmullRomCurve3
    this.packetPool = [];            // reusable glowing packet meshes
    this.packetGroup = new THREE.Group();
    this.scene.add(this.packetGroup);

    this.modelData = null;
    this.xray = true;
    this.showLabels = true;
    this.autoSpin = false;
    this.showStores = true;
    this.selectedNodeId = null;
    this.hiddenProtocols = new Set();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._bindPicking();
  }

  _setupLightsAndGrid() {
    this.scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.95));
    const key = new THREE.DirectionalLight(0xe0f2fe, 1.35);
    key.position.set(12, 16, 10);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-10, 6, -12);
    this.scene.add(rim);

    const grid = new THREE.GridHelper(28, 28, 0x1e3a5f, 0x111c2d);
    grid.position.y = -1.25;
    this.scene.add(grid);
  }

  _bindPicking() {
    let downX = 0, downY = 0;
    this.canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const targets = Array.from(this.nodeMeshes.values()).map(v => v.mesh);
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const nid = hits[0].object.userData.nodeId;
        this.setSelectedNode(nid);
        if (this.onSelectNode) this.onSelectNode(nid);
      }
    });
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(300, parent.clientWidth);
    const h = Math.max(300, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  loadConfig(config) {
    // Clear previous vehicle, nodes, buses, labels
    this.vehicleGroup.clear();
    this.nodeMeshes.clear();
    this.busGroups.clear();
    this.busCurves.clear();
    this.labelLayer.innerHTML = '';
    this.selectedNodeId = null;
    this._config = config;
    this._focus = null;   // new meshes start unfocused, so a vehicle switch never inherits a dimmed state

    // 1. Build 3D vehicle shell
    this.modelData = buildVehicleModel(config.pack.modelType, config.variant.id);
    this.vehicleGroup.add(this.modelData.root);
    this.setXray(this.xray);
    this.setStoresVisible(this.showStores);

    // 2. Build clickable 3D LRU/ECU nodes + floating labels
    for (const n of config.nodes) {
      const pBus = config.buses.find(b => b.id === n.primaryBus);
      const colHex = pBus ? BUS_META[pBus.protocol].hex : 0x94a3b8;
      const colCss = pBus ? BUS_META[pBus.protocol].color : '#94a3b8';

      const geo = new THREE.BoxGeometry(0.46, 0.3, 0.38);
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(n.pos[0], n.pos[1], n.pos[2]);
      mesh.userData.nodeId = n.id;
      this.vehicleGroup.add(mesh);

      // Glowing status halo ring
      const ringGeo = new THREE.RingGeometry(0.32, 0.41, 20);
      const ringMat = new THREE.MeshBasicMaterial({ color: colHex, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(n.pos[0], n.pos[1] - 0.16, n.pos[2]);
      this.vehicleGroup.add(ring);

      // Floating HTML label
      const el = document.createElement('button');
      el.className = 'node-lbl';
      el.type = 'button';
      el.innerHTML = `<i style="background:${colCss}"></i>${n.short || n.id}`;
      el.onclick = () => {
        this.setSelectedNode(n.id);
        if (this.onSelectNode) this.onSelectNode(n.id);
      };
      this.labelLayer.appendChild(el);

      this.nodeMeshes.set(n.id, {
        node: n,
        mesh,
        mat,
        ring,
        ringMat,
        baseRingOpacity: ringMat.opacity,   // originals, so focus(null) restores exactly
        baseHex: colHex,
        labelEl: el,
        pos: new THREE.Vector3(n.pos[0], n.pos[1], n.pos[2]),
      });
    }

    // 3. Build colour-coded 3D bus trunks & curves between connected nodes
    for (const b of config.buses) {
      const grp = new THREE.Group();
      grp.userData.protocol = b.protocol;
      const col = BUS_META[b.protocol].hex;
      const connected = b.nodes.map(id => this.nodeMeshes.get(id)).filter(Boolean);

      // Build star/trunk routing through the first node (controller/hub) or sequential spine
      if (connected.length >= 2) {
        const hub = connected[0];
        for (let i = 1; i < connected.length; i++) {
          const target = connected[i];
          const mid = hub.pos.clone().lerp(target.pos, 0.5);
          // Slight vertical arc offset per layer so overlapping buses remain visually distinct
          mid.y += (b.layer - 2) * 0.24 + (b.protocol === 'GBE' ? 0.18 : b.protocol === 'ARINC818' ? -0.18 : 0.08);
          const curve = new THREE.CatmullRomCurve3([hub.pos.clone(), mid, target.pos.clone()]);
          this._addTube(grp, curve, col, 0.032, 0.72);

          // Dual-redundant Bus B visual parallel line for 1553B & 1760E
          if (b.redundant) {
            const offsetPts = [
              hub.pos.clone().add(new THREE.Vector3(0, -0.07, 0.07)),
              mid.clone().add(new THREE.Vector3(0, -0.09, 0.09)),
              target.pos.clone().add(new THREE.Vector3(0, -0.07, 0.07)),
            ];
            const curveB = new THREE.CatmullRomCurve3(offsetPts);
            this._addTube(grp, curveB, col, 0.016, 0.35);
          }

          // Store bidirectional curves for packet travel
          this.busCurves.set(`${b.id}:${hub.node.id}:${target.node.id}`, curve);
          this.busCurves.set(`${b.id}:${target.node.id}:${hub.node.id}`, new THREE.CatmullRomCurve3([target.pos.clone(), mid.clone(), hub.pos.clone()]));
        }
        // Also ensure pairwise direct lookup for non-hub pairs
        for (let i = 0; i < connected.length; i++) {
          for (let j = 0; j < connected.length; j++) {
            if (i === j) continue;
            const key = `${b.id}:${connected[i].node.id}:${connected[j].node.id}`;
            if (!this.busCurves.has(key)) {
              const p1 = connected[i].pos.clone();
              const p2 = connected[j].pos.clone();
              const m = p1.clone().lerp(p2, 0.5);
              m.y += (b.layer - 2) * 0.2;
              this.busCurves.set(key, new THREE.CatmullRomCurve3([p1, m, p2]));
            }
          }
        }
      }

      grp.visible = !this.hiddenProtocols.has(b.protocol);
      this.vehicleGroup.add(grp);
      this.busGroups.set(b.id, grp);
    }

    this.setCameraPreset('iso');
  }

  _addTube(group, curve, colorHex, radius, opacity) {
    const geo = new THREE.TubeGeometry(curve, 18, radius, 6, false);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity });
    mat.userData.baseOpacity = opacity;
    group.add(new THREE.Mesh(geo, mat));
  }

  hasStores() {
    return !!this.modelData?.anim.stores;
  }

  setStoresVisible(visible) {
    this.showStores = visible;
    if (this.modelData?.anim.stores) this.modelData.anim.stores.visible = visible;
  }

  setXray(enabled) {
    this.xray = enabled;
    if (!this.modelData) return;
    const M = this.modelData.materials;
    M.hull.opacity = enabled ? 0.22 : 0.94;
    M.hull.depthWrite = !enabled;
    M.accent.opacity = enabled ? 0.28 : 0.96;
    M.accent.depthWrite = !enabled;
    M.dark.opacity = enabled ? 0.44 : 0.98;
    M.dark.depthWrite = !enabled;
    M.edge.opacity = enabled ? 0.50 : 0.16;
    if (M.rib) M.rib.opacity = enabled ? 0.26 : 0.0;
    if (M.store) {
      M.store.opacity = enabled ? 0.55 : 0.97;
      M.store.depthWrite = !enabled;
    }
  }

  setProtocolVisible(proto, visible) {
    if (visible) this.hiddenProtocols.delete(proto);
    else this.hiddenProtocols.add(proto);
    for (const grp of this.busGroups.values()) {
      if (grp.userData.protocol === proto) grp.visible = visible;
    }
  }

  setSelectedNode(nodeId) {
    this.selectedNodeId = nodeId;
    for (const [id, info] of this.nodeMeshes.entries()) {
      const sel = id === nodeId;
      info.mesh.scale.setScalar(sel ? 1.38 : 1.0);
      info.labelEl.classList.toggle('sel', sel);
    }
  }

  /**
   * Dim everything outside `{ nodes, buses }` (node boxes to 0.15, bus groups to 0.1); `null` restores the
   * original opacities. A listed bus keeps its member nodes lit and a listed node keeps the buses that touch
   * it, so `{ buses: ['a'] }` or `{ nodes: ['x'] }` alone still reads as a coherent highlight.
   */
  focus(spec) {
    const cfg = this._config;
    const has = (a) => Array.isArray(a) && a.length > 0;
    const active = !!spec && (has(spec.nodes) || has(spec.buses)) && !!cfg;
    this._focus = active ? { nodes: [...(spec.nodes || [])], buses: [...(spec.buses || [])] } : null;
    const litNodes = new Set();
    const litBuses = new Set();
    if (active) {
      for (const id of this._focus.nodes) litNodes.add(id);
      for (const id of this._focus.buses) litBuses.add(id);
      for (const b of cfg.buses) {
        if (litBuses.has(b.id)) b.nodes.forEach(n => litNodes.add(n));
        else if (b.nodes.some(n => this._focus.nodes.includes(n))) litBuses.add(b.id);
      }
    }
    for (const [id, info] of this.nodeMeshes.entries()) {
      const dim = active && !litNodes.has(id);
      info.mat.transparent = dim;
      info.mat.opacity = dim ? 0.15 : 1;
      info.mat.needsUpdate = true;
      info.ringMat.opacity = dim ? 0.15 * info.baseRingOpacity : info.baseRingOpacity;
      info.labelEl.style.opacity = dim ? '0.25' : '';
    }
    for (const [id, grp] of this.busGroups.entries()) {
      const dim = active && !litBuses.has(id);
      grp.traverse(o => {
        if (o.material && o.material.userData.baseOpacity !== undefined) {
          o.material.opacity = dim ? 0.1 : o.material.userData.baseOpacity;
        }
      });
    }
  }

  setCameraPreset(preset) {
    const d = this.modelData?.camDist || 11;
    const presets = {
      iso: [d * 0.72, d * 0.44, d * 0.78],
      top: [0.01, d * 1.18, 0.01],
      side: [0, d * 0.14, d * 1.05],
      front: [d * 1.05, d * 0.24, 0.2],
    };
    const p = presets[preset] || presets.iso;
    this.camera.position.set(p[0], p[1], p[2]);
    this.controls.target.set(0, 0.25, 0);
    this.controls.update();
  }

  _ensurePacketMesh(idx) {
    while (this.packetPool.length <= idx) {
      const geo = new THREE.SphereGeometry(0.085, 10, 10);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const orb = new THREE.Mesh(geo, mat);
      const haloGeo = new THREE.SphereGeometry(0.145, 10, 10);
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      orb.add(halo);
      orb.visible = false;
      this.packetGroup.add(orb);
      this.packetPool.push({ orb, mat, haloMat });
    }
    return this.packetPool[idx];
  }

  render(sim, dt) {
    // 1. Animate moving vehicle mechanical parts (rotors, props, turret, gun, wheels)
    if (this.modelData && sim.config) {
      const pl = sim.plant;
      const runFactor = pl.running ? Math.max(0.15, pl.engineRpm / (sim.config.pack.domain === 'air' ? 100 : 1800)) : 0;
      for (const r of this.modelData.anim.rotors) {
        r.obj.rotation[r.axis] += dt * r.speed * runFactor;
      }
      for (const p of this.modelData.anim.props) {
        p.obj.rotation[p.axis] += dt * p.speed * runFactor;
      }
      if (this.modelData.anim.turret) {
        const targetRad = -(pl.turretAz || 0) * Math.PI / 180;
        this.modelData.anim.turret.rotation.y += (targetRad - this.modelData.anim.turret.rotation.y) * Math.min(1, dt * 6);
      }
      if (this.modelData.anim.gun) {
        const elevRad = (pl.gunElev || 0) * Math.PI / 180;
        this.modelData.anim.gun.rotation.z += (elevRad - this.modelData.anim.gun.rotation.z) * Math.min(1, dt * 6);
      }
      if (this.modelData.anim.wheels.length && pl.speedKph > 0.5) {
        const spin = dt * (pl.speedKph / 12);
        for (const w of this.modelData.anim.wheels) w.rotation.y -= spin;
      }
      // Afterburner plumes: lit past the 85% reheat gate (same gate the EJ200 DECU message reports)
      if (this.modelData.anim.reheat.length) {
        const ab = pl.running && (pl.throttle || 0) > 85;
        const t = performance.now() * 0.02;
        for (const [i, f] of this.modelData.anim.reheat.entries()) {
          f.material.opacity = ab ? 0.5 + 0.12 * Math.sin(t + i * 1.7) : 0;
          f.scale.y = ab ? 1 + 0.06 * Math.sin(t * 1.3 + i) : 1;
        }
      }
    }

    if (this.autoSpin) {
      this.vehicleGroup.rotation.y += dt * 0.25;
      this.packetGroup.rotation.y = this.vehicleGroup.rotation.y;
    }

    // 2. Update LRU node visual health colors (off/shed/isolated/babbling)
    for (const [id, info] of this.nodeMeshes.entries()) {
      const ns = sim.nodeState.get(id);
      if (!ns) continue;
      if (!ns.powered || ns.shed) {
        info.mat.color.setHex(0x334155);
        info.mat.emissive.setHex(0x0f172a);
        info.ringMat.color.setHex(0x475569);
        info.labelEl.classList.add('off');
        info.labelEl.classList.remove('err');
      } else if (ns.isolated || ns.babbling) {
        info.mat.color.setHex(0xef4444);
        info.mat.emissive.setHex(0xdc2626);
        info.ringMat.color.setHex(0xef4444);
        info.labelEl.classList.add('err');
        info.labelEl.classList.remove('off');
      } else {
        info.mat.color.setHex(info.baseHex);
        info.mat.emissive.setHex(info.baseHex);
        info.ringMat.color.setHex(info.baseHex);
        info.labelEl.classList.remove('off', 'err');
      }
    }

    // 3. Position live animated packet orbs along 3D bus splines
    let used = 0;
    for (const pkt of sim.activePackets) {
      if (this.hiddenProtocols.has(pkt.protocol)) continue;
      let curve = this.busCurves.get(`${pkt.busId}:${pkt.src}:${pkt.dst}`);
      if (!curve) {
        const s = this.nodeMeshes.get(pkt.src);
        const d = this.nodeMeshes.get(pkt.dst);
        if (!s || !d) continue;
        curve = new THREE.CatmullRomCurve3([s.pos, s.pos.clone().lerp(d.pos, 0.5).add(new THREE.Vector3(0, 0.2, 0)), d.pos]);
      }
      const slot = this._ensurePacketMesh(used++);
      const pt = curve.getPoint(Math.min(1, Math.max(0, pkt.progress)));
      slot.orb.position.copy(pt);
      slot.mat.color.set(pkt.color);
      slot.haloMat.color.set(pkt.color);
      slot.orb.scale.setScalar(pkt.isError ? 1.45 : pkt.isGateway ? 1.15 : 1.0);
      slot.orb.visible = true;
    }
    for (let i = used; i < this.packetPool.length; i++) {
      this.packetPool[i].orb.visible = false;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // 4. Project floating HTML labels cleanly
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const tmp = new THREE.Vector3();
    for (const info of this.nodeMeshes.values()) {
      if (!this.showLabels) {
        info.labelEl.style.display = 'none';
        continue;
      }
      info.mesh.getWorldPosition(tmp);
      tmp.y += 0.28;
      tmp.project(this.camera);
      if (tmp.z > 1 || tmp.z < -1) {
        info.labelEl.style.display = 'none';
      } else {
        const x = (tmp.x * 0.5 + 0.5) * w;
        const y = (-tmp.y * 0.5 + 0.5) * h;
        info.labelEl.style.display = 'flex';
        info.labelEl.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    }
  }
}
