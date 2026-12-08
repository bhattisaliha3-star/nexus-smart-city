// Detailed textured grass: ground using the supplied grass/clover texture + real 3D blades, tufts and clover leaves
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NodeIO } from '@gltf-transform/core';
import fs from 'fs';
import path from 'path';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend && this.onloadend(); }); }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(b).toString('base64');
      this.onloadend && this.onloadend();
    });
  }
};

const OUT = process.argv[2] || './out/grass';
const TEX = process.argv[3] || './grass_tex.jpg';
fs.mkdirSync(OUT, { recursive: true });

const rng = (seed) => {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
};

// ---- materials ----
const groundMat = new THREE.MeshStandardMaterial({ name: 'grass_ground', color: 0xffffff, roughness: 0.95, metalness: 0 });
const bladeMat = new THREE.MeshStandardMaterial({ name: 'grass_blades', color: 0xffffff, roughness: 0.7, metalness: 0, vertexColors: true, side: THREE.FrontSide });
const cloverMat = new THREE.MeshStandardMaterial({ name: 'clover_leaves', color: 0xffffff, roughness: 0.6, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
const dirtMat = new THREE.MeshStandardMaterial({ name: 'soil_edge', color: 0x5a3a24, roughness: 1 });

// ---- blade builder: pushes into shared buffers ----
class BladeBuf {
  constructor() { this.p = []; this.c = []; this.u = []; this.i = []; this.n = 0; }
  add(x, z, h, w, bend, rot, c1, c2, rows = 3) {
    const base = this.n;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const a = new THREE.Color(), b = new THREE.Color(), t = new THREE.Color();
    a.set(c1); b.set(c2);
    for (let r = 0; r <= rows; r++) {
      const k = r / rows;
      const y = k * h;
      const fwd = bend * k * k * h; // curve forward
      const half = (w / 2) * (1 - k * k * 0.97) * (r === rows ? 0 : 1);
      t.copy(a).lerp(b, Math.pow(k, 0.8));
      const sides = r === rows ? [0] : [-1, 1];
      for (const s of sides) {
        const lx = s * half, lz = fwd;
        this.p.push(x + lx * cr + lz * sr, y, z - lx * sr + lz * cr);
        this.c.push(t.r, t.g, t.b);
        this.u.push(s === 1 ? 1 : 0, k);
        this.n++;
      }
    }
    // indices (front)
    const front = [];
    for (let r = 0; r < rows; r++) {
      const i0 = base + r * 2;
      if (r < rows - 1) front.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      else front.push(i0, i0 + 1, i0 + 2);
    }
    this.i.push(...front);
    // real back face (own verts, reversed winding) so shading stays correct from both sides
    const count = this.n - base, base2 = this.n;
    for (let k = 0; k < count; k++) {
      const s = (base + k) * 3, uu = (base + k) * 2;
      this.p.push(this.p[s], this.p[s + 1], this.p[s + 2]);
      this.c.push(this.c[s], this.c[s + 1], this.c[s + 2]);
      this.u.push(this.u[uu], this.u[uu + 1]);
    }
    this.n += count;
    for (let k = 0; k < front.length; k += 3) {
      this.i.push(front[k] - base + base2, front[k + 2] - base + base2, front[k + 1] - base + base2);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    // soften: blend normals toward up so the lawn shades like a cartoon carpet
    const nn = g.attributes.normal;
    const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < nn.count; i++) {
      v.fromBufferAttribute(nn, i).multiplyScalar(0.4).addScaledVector(up, 0.6).normalize();
      nn.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }
}

// colour palette sampled to match the reference texture
const BASE = [0x178a00, 0x1a9a00, 0x137f00, 0x1fa505];
const TIP = [0x52d800, 0x5fe30a, 0x46cc00, 0x6cec1c];

function scatterBlades(buf, rand, count, area, hMin, hMax, wMin, wMax, clump = 0) {
  for (let i = 0; i < count; i++) {
    const x = (rand() - 0.5) * area, z = (rand() - 0.5) * area;
    const h = hMin + rand() * (hMax - hMin);
    const ci = Math.floor(rand() * 4);
    buf.add(x, z, h, wMin + rand() * (wMax - wMin), 0.15 + rand() * 0.55, rand() * Math.PI * 2, BASE[ci], TIP[Math.floor(rand() * 4)], 2);
  }
}

function tuftBlades(buf, rand, cx, cz, n, radius, hMin, hMax) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * radius;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const h = hMin + (1 - r / radius) * 0.35 * (hMax - hMin) + rand() * (hMax - hMin) * 0.65;
    // lean outward from clump centre
    buf.add(x, z, h, 0.05 + rand() * 0.04, 0.45 + rand() * 0.8, -a + Math.PI / 2 + (rand() - 0.5) * 0.7,
      BASE[Math.floor(rand() * 4)], TIP[Math.floor(rand() * 4)], 3);
  }
}

// ---- clover ----
function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0.25, 0.25);
  s.bezierCurveTo(0.25, 0.25, 0.2, 0, 0, 0);
  s.bezierCurveTo(-0.3, 0, -0.3, 0.35, -0.3, 0.35);
  s.bezierCurveTo(-0.3, 0.55, -0.1, 0.77, 0.25, 0.95);
  s.bezierCurveTo(0.6, 0.77, 0.8, 0.55, 0.8, 0.35);
  s.bezierCurveTo(0.8, 0.35, 0.8, 0, 0.5, 0);
  s.bezierCurveTo(0.35, 0, 0.25, 0.25, 0.25, 0.25);
  return s;
}
const HEART = heartShape();

function cloverLeaf(size, rot, x, y, z, tilt, cIn, cOut) {
  const g = new THREE.ShapeGeometry(HEART, 10);
  g.translate(-0.25, 0, 0);
  g.scale(size, size, size);
  g.rotateX(-Math.PI / 2); // lie flat, leaf tip toward -z
  g.rotateX(tilt);          // cup upward slightly
  g.rotateY(rot);
  g.translate(x, y, z);
  // radial colour: darker toward centre, lighter at rim
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color(cIn), b = new THREE.Color(cOut), t = new THREE.Color();
  const cx = x, cz = z;
  for (let i = 0; i < p.count; i++) {
    const d = Math.min(1, Math.hypot(p.getX(i) - cx, p.getZ(i) - cz) / (size * 0.9));
    t.copy(a).lerp(b, d);
    col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // flatten normals to up-ish for consistency
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}

function cloverCluster(geos, buf, rand, x, z, leaves = 4) {
  const stemH = 0.12 + rand() * 0.06;
  buf.add(x, z, stemH, 0.012, 0.0, 0, 0x178a00, 0x2fc010, 2);
  const base = rand() * Math.PI * 2;
  const size = 0.17 + rand() * 0.07;
  for (let k = 0; k < leaves; k++) {
    const rot = base + (k * Math.PI * 2) / leaves + (rand() - 0.5) * 0.25;
    geos.push(cloverLeaf(size, rot, x, stemH, z, 0.22, 0x1fa81a, 0x4fe03a));
  }
}

// ---- models ----
function groundSlab(size, repU) {
  const repV = repU * (2048 / 1152); // keep texels square (texture is 16:9)
  const geo = new THREE.BoxGeometry(size, 0.12, size);
  geo.translate(0, 0.06 - 0.02, 0); // top face at y = 0.10
  const uv = geo.attributes.uv;
  // scale ALL uvs; top face (index 2: +y) is what matters
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
  const m = new THREE.Mesh(geo, groundMat);
  m.name = 'grass_ground';
  return m;
}

function tileModel() {
  const g = new THREE.Group(); g.name = 'grass_textured_tile';
  const rand = rng(1234);
  g.add(groundSlab(10, 2));
  const buf = new BladeBuf();
  const Y = 0.1;
  scatterBlades(buf, rand, 4800, 10, 0.12, 0.32, 0.04, 0.07);
  for (let i = 0; i < 70; i++) tuftBlades(buf, rand, (rand() - 0.5) * 9.4, (rand() - 0.5) * 9.4, 30, 0.26, 0.3, 0.62);
  const bm = new THREE.Mesh(buf.geometry(), bladeMat); bm.position.y = Y; bm.name = 'grass_blades'; g.add(bm);
  const cg = [], stems = new BladeBuf();
  for (let i = 0; i < 46; i++) {
    const x = (rand() - 0.5) * 9.2, z = (rand() - 0.5) * 9.2;
    cloverCluster(cg, stems, rand, x, z, rand() > 0.8 ? 3 : 4);
    if (rand() > 0.5) cloverCluster(cg, stems, rand, x + (rand() - 0.5) * 0.4, z + (rand() - 0.5) * 0.4, 4);
  }
  const cm = new THREE.Mesh(mergeGeometries(cg, false), cloverMat); cm.position.y = Y; cm.name = 'clover_leaves'; g.add(cm);
  const sm = new THREE.Mesh(stems.geometry(), bladeMat); sm.position.y = Y; sm.name = 'clover_stems'; g.add(sm);
  return g;
}

function tuftModel() {
  const g = new THREE.Group(); g.name = 'grass_tuft';
  const rand = rng(77);
  const buf = new BladeBuf();
  tuftBlades(buf, rand, 0, 0, 90, 0.38, 0.45, 1.05);
  const bm = new THREE.Mesh(buf.geometry(), bladeMat); bm.name = 'grass_blades'; g.add(bm);
  const cg = [], stems = new BladeBuf();
  cloverCluster(cg, stems, rand, 0.42, 0.18, 4);
  cloverCluster(cg, stems, rand, -0.38, -0.3, 4);
  const cm = new THREE.Mesh(mergeGeometries(cg, false), cloverMat); cm.name = 'clover_leaves'; g.add(cm);
  const sm = new THREE.Mesh(stems.geometry(), bladeMat); sm.name = 'clover_stems'; g.add(sm);
  return g;
}

function cloverPatchModel() {
  const g = new THREE.Group(); g.name = 'clover_patch';
  const rand = rng(5);
  const buf = new BladeBuf();
  tuftBlades(buf, rand, 0, 0, 160, 0.9, 0.2, 0.45);
  const bm = new THREE.Mesh(buf.geometry(), bladeMat); bm.name = 'grass_blades'; g.add(bm);
  const cg = [], stems = new BladeBuf();
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.85;
    cloverCluster(cg, stems, rand, Math.cos(a) * r, Math.sin(a) * r, 4);
  }
  const cm = new THREE.Mesh(mergeGeometries(cg, false), cloverMat); cm.name = 'clover_leaves'; g.add(cm);
  const sm = new THREE.Mesh(stems.geometry(), bladeMat); sm.name = 'clover_stems'; g.add(sm);
  return g;
}

const models = { grass_textured_tile: tileModel, grass_tuft: tuftModel, clover_patch: cloverPatchModel };
const io = new NodeIO();
const manifest = [];
for (const [name, fn] of Object.entries(models)) {
  const root = fn();
  const buf = await new GLTFExporter().parseAsync(root, { binary: true });
  const tmp = path.join(OUT, name + '.tmp.glb');
  fs.writeFileSync(tmp, Buffer.from(buf));
  // embed the grass texture into the ground material
  const doc = await io.read(tmp);
  const mat = doc.getRoot().listMaterials().find((m) => m.getName() === 'grass_ground');
  if (mat) {
    const tex = doc.createTexture('grass_clover_albedo').setImage(fs.readFileSync(TEX)).setMimeType('image/jpeg');
    mat.setBaseColorTexture(tex).setBaseColorFactor([1, 1, 1, 1]);
    mat.getBaseColorTextureInfo().setMagFilter(9729).setMinFilter(9987).setWrapS(10497).setWrapT(10497);
  }
  const final = path.join(OUT, name + '.glb');
  await io.write(final, doc);
  fs.unlinkSync(tmp);
  let tris = 0;
  root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const kb = Math.round(fs.statSync(final).size / 1024);
  manifest.push({ category: 'grass', name, file: 'grass/' + name + '.glb', triangles: Math.round(tris), bytes: kb * 1024 });
  console.log(name.padEnd(24), String(Math.round(tris)).padStart(7), 'tris', String(kb).padStart(6), 'KB', mat ? '(textured)' : '(NO ground material!)');
}
fs.writeFileSync(path.join(OUT, '..', 'manifest_grass.json'), JSON.stringify(manifest, null, 2));
