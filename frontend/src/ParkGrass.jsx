import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { ModelSlot } from './Model.jsx'

// =====================================================================
//  Park grass.
//  USE_TILE = true  -> uses the full grass_textured_tile.glb (all its baked
//                      blades + clover), cut to fit the park, with wind.
//  USE_TILE = false -> the older scattered tufts (grass_tuft / clover_patch).
//
//  Files go in:   public/models/grass/
//      grass_tex.jpg, grass_textured_tile.glb, grass_tuft.glb, clover_patch.glb
//
//  Use inside the Park group in CityScene.jsx:
//      <ParkGrass day={day} active={active} />
// =====================================================================

const BASE = `${import.meta.env.BASE_URL}models/grass/`
const TEX_URL = `${BASE}grass_tex.jpg`
const TILE_URL = `${BASE}grass_textured_tile.glb`
const TUFT_URL = `${BASE}grass_tuft.glb`
const CLOVER_URL = `${BASE}clover_patch.glb`

const USE_TILE = true

// ---- tile model settings ----
const TILE_MODEL_SIZE = 10     // the tile model is 10 x 10 units
const TILE_HEIGHT = 0.4        // 1 = original blade height (0.6), lower = shorter grass
const TILE_DENSITY = 0.85      // 1 = every blade, lower = thinner grass (more of the ground shows)
const TILE_SWAY = 0.08         // wind bend (0 = none)
const TILE_BRIGHT = 0.9       // DAYTIME blade brightness (the model's blades are very dark, this lifts them)
const TILE_NIGHT_BRIGHT = 0.45 // NIGHT blade brightness (so the grass is dark like the rest of the city)
const TILE_TINT = [0.8, 0.98, 0.62]   // r, g, b multiplier on top (lower blue = warmer, less neon)
const TILE_SAT = 0.6          // blade colour saturation baked into the model (1 = original neon, 0 = grey)
const USE_TUFT_LAYER = true    // adds short dense tufts under the blades so the lawn has a thick 'base' (needs grass_tuft.glb)
const LAYER_TUFT_SIZE = 0.26   // size of those tufts
const TILE_BASE_Y = 0.1        // y where the blades start inside the tile model

// ---- scattered tufts settings (only when USE_TILE = false) ----
const TUFT_COUNT = 120
const CLOVER_COUNT = 9
const TUFT_SIZE = 0.36
const CLOVER_SIZE = 0.5
const MIN_GAP = 0.45
const TUFT_SWAY = 0.07
const CLOVER_SWAY = 0.02
const TUFT_DRY = new THREE.Color('#86b862')
const TUFT_FRESH = new THREE.Color('#b4de86')
const CLOVER_DRY = new THREE.Color('#a8c284')
const CLOVER_FRESH = new THREE.Color('#d2e8b8')

// ---- ground texture look ----
const TEXTURE_TILE = 3.2       // world units covered by ONE copy of the ground texture
const TEX_SATURATION = 0.4     // 1 = original neon texture, lower = more natural
const TEX_TINT = [0.74, 0.82, 0.58]

const PARK = 8.4               // size of the park slab (matches CityScene)
const GROUND_TOP = 0.09        // y of the slab's top surface inside the Park group
const EDGE = 3.95              // keep tufts inside the slab
const CLIP = 4.08              // tile grass is cut off outside this

// keep in sync with TREES in CityScene.jsx (grass is not planted on trunks)
const TREE_SPOTS = [
    [-3.3, -3.1], [-0.4, -3.5], [3.1, -3.2], [-3.6, -0.2], [3.5, -0.4],
    [-3.1, 3.2], [0.2, 3.5], [3.2, 3.0], [-1.6, -1.8], [2.0, 1.9], [-2.1, 1.7],
]

function mulberry32(seed) {
    let t = seed >>> 0
    return () => {
        t += 0x6d2b79f5
        let r = Math.imul(t ^ (t >>> 15), 1 | t)
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296
    }
}

// places that must stay clear: the two crossing paths, the pond + fountain, the benches, tree trunks
function blocked(x, z) {
    if (Math.abs(x) < 0.7 || Math.abs(z) < 0.7) return true
    if (Math.hypot(x - 1.7, z + 1.5) < 1.75) return true
    if (Math.hypot(Math.abs(x) - 1.7, z - 0.9) < 0.85) return true
    for (const [tx, tz] of TREE_SPOTS) if (Math.hypot(x - tx, z - tz) < 0.4) return true
    return false
}

// deterministic scatter (same grass every time), clovers placed first so tufts avoid them
function buildScatter() {
    const rand = mulberry32(20240607)
    const placed = []
    const make = (count, gap, sizeLo, sizeHi) => {
        const out = []
        let tries = 0
        while (out.length < count && tries < count * 80) {
            tries++
            const x = (rand() * 2 - 1) * EDGE
            const z = (rand() * 2 - 1) * EDGE
            if (blocked(x, z)) continue
            if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(gap, p.gap))) continue
            const item = {
                x, z, gap,
                rot: rand() * Math.PI * 2,
                s: sizeLo + Math.pow(rand(), 1.5) * (sizeHi - sizeLo),
                tx: (rand() - 0.5) * 0.25,
                tz: (rand() - 0.5) * 0.25,
                tone: rand(),
            }
            placed.push(item)
            out.push(item)
        }
        return out
    }
    const clovers = make(CLOVER_COUNT, 1.0, 0.8, 1.25)
    const tufts = make(TUFT_COUNT, MIN_GAP, 0.55, 1.5)
    return { tufts, clovers }
}

// ---------- ground texture, colour-graded once so it is not neon ----------
function useGradedTexture() {
    const src = useTexture(TEX_URL)
    return useMemo(() => {
        const img = src.image
        const W = 1024
        const H = Math.max(1, Math.round((W * img.height) / img.width))
        const canvas = document.createElement('canvas')
        canvas.width = W
        canvas.height = H
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, W, H)
        const data = ctx.getImageData(0, 0, W, H)
        const px = data.data
        for (let i = 0; i < px.length; i += 4) {
            const r = px[i]
            const g = px[i + 1]
            const b = px[i + 2]
            const lum = 0.3 * r + 0.59 * g + 0.11 * b
            px[i] = (lum + (r - lum) * TEX_SATURATION) * TEX_TINT[0]
            px[i + 1] = (lum + (g - lum) * TEX_SATURATION) * TEX_TINT[1]
            px[i + 2] = (lum + (b - lum) * TEX_SATURATION) * TEX_TINT[2]
        }
        ctx.putImageData(data, 0, 0)

        const t = new THREE.CanvasTexture(canvas)
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(PARK / TEXTURE_TILE, PARK / (TEXTURE_TILE * (H / W)))
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 8
        t.needsUpdate = true
        return t
    }, [src])
}

function TexturedGround({ day, active }) {
    const tex = useGradedTexture()
    const tint = new THREE.Color('#7d9690').lerp(new THREE.Color('#ffffff'), day)
    return (
        <mesh position={[0, 0.04, 0]} receiveShadow>
            <boxGeometry args={[PARK, 0.1, PARK]} />
            {[0, 1, 4, 5].map((i) => (
                <meshStandardMaterial key={i} attach={`material-${i}`} color="#3d6b3a" roughness={1} />
            ))}
            <meshStandardMaterial attach="material-2" map={tex} color={tint} roughness={0.95}
                                  emissive="#3c7a3a" emissiveIntensity={active ? 0.12 : 0} />
            <meshStandardMaterial attach="material-3" color="#1b3d1f" />
        </mesh>
    )
}

// used only if the texture file is missing: the original flat green slab
function FlatGround({ day, active }) {
    const c = new THREE.Color(active ? '#176b3a' : '#14532d').lerp(new THREE.Color(active ? '#5cba55' : '#4aa84a'), day)
    return (
        <mesh position={[0, 0.04, 0]} receiveShadow>
            <boxGeometry args={[PARK, 0.1, PARK]} />
            <meshStandardMaterial color={c} roughness={1} />
        </mesh>
    )
}

// ---------- wind: bends blades more the higher they are ----------
function addSway(mat, timeU, minY, height, amount) {
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = timeU
        shader.uniforms.uMinY = { value: minY }
        shader.uniforms.uH = { value: height }
        shader.uniforms.uAmt = { value: amount }
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
uniform float uTime;
uniform float uMinY;
uniform float uH;
uniform float uAmt;`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
float hn = clamp((position.y - uMinY) / uH, 0.0, 1.0);
float bend = hn * hn * uH * uAmt;
#ifdef USE_INSTANCING
vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
#else
vec2 ip = vec2(0.0);
#endif
float ph = (ip.x + position.x) * 0.9 + (ip.y + position.z) * 0.7;
transformed.x += bend * (sin(uTime * 1.7 + ph) + 0.4 * sin(uTime * 3.1 + ph * 2.0));
transformed.z += bend * 0.6 * cos(uTime * 1.3 + ph * 1.1);`)
    }
    mat.customProgramCacheKey = () => 'park-grass-sway'
}

// ---------- the full tile model: blades + clover, cut to fit the park ----------
// removes triangles that sit on the paths, pond, benches, tree trunks or outside the slab
// the model's vertex colours are pure neon; this pulls them toward natural lawn green (done once)
function softenColors(geo, sat) {
    const col = geo.attributes.color
    if (!col) return
    for (let i = 0; i < col.count; i++) {
        const r = col.getX(i)
        const g = col.getY(i)
        const b = col.getZ(i)
        const lum = 0.3 * r + 0.59 * g + 0.11 * b
        col.setXYZ(i, lum + (r - lum) * sat, lum + (g - lum) * sat, lum + (b - lum) * sat)
    }
    col.needsUpdate = true
}

function cellHash(x, z) {
    const h = Math.sin(Math.floor(x / 0.09) * 127.1 + Math.floor(z / 0.09) * 311.7) * 43758.5453
    return h - Math.floor(h)
}

// works blade by blade (connected pieces of the mesh), so a blade is either fully kept or fully removed
// and never left as floating shards
function clipGeometry(geo, density = 1) {
    const pos = geo.attributes.position
    const idx = geo.index.array
    const n = pos.count
    const parent = new Int32Array(n)
    for (let i = 0; i < n; i++) parent[i] = i
    const find = (a) => {
        while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] }
        return a
    }
    for (let i = 0; i < idx.length; i += 3) {
        const ra = find(idx[i])
        const rb = find(idx[i + 1])
        const rc = find(idx[i + 2])
        parent[rb] = ra
        parent[find(rc)] = ra
    }
    const sx = new Float64Array(n)
    const sz = new Float64Array(n)
    const cnt = new Int32Array(n)
    for (let v = 0; v < n; v++) {
        const r = find(v)
        sx[r] += pos.getX(v)
        sz[r] += pos.getZ(v)
        cnt[r]++
    }
    let pieces = 0
    for (let v = 0; v < n; v++) if (cnt[v] > 0) pieces++

    const keep = []
    for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i]
        const b = idx[i + 1]
        const c = idx[i + 2]
        let cx
        let cz
        if (pieces > 50) {                       // normal case: decide per blade
            const r = find(a)
            cx = sx[r] / cnt[r]
            cz = sz[r] / cnt[r]
        } else {                                 // fallback if the model is one welded mesh: decide per triangle
            cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
            cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
        }
        if (Math.abs(cx) > CLIP || Math.abs(cz) > CLIP) continue
        if (blocked(cx, cz)) continue
        if (density < 1 && cellHash(cx * 7.3, cz * 5.1) > density) continue
        keep.push(a, b, c)
    }
    geo.setIndex(keep)
    return geo
}

function TileGrass({ day = 1 }) {
    const { scene } = useGLTF(TILE_URL)
    const timeU = useMemo(() => ({ value: 0 }), [])
    useFrame((state) => { timeU.value = state.clock.elapsedTime })

    const root = useMemo(() => {
        const group = new THREE.Group()
        group.userData.mats = []
        const sx = PARK / TILE_MODEL_SIZE
        const sy = TILE_HEIGHT
        const M = new THREE.Matrix4()
            .makeTranslation(0, GROUND_TOP - TILE_BASE_Y * sy, 0)
            .multiply(new THREE.Matrix4().makeScale(sx, sy, sx))
        scene.updateMatrixWorld(true)
        scene.traverse((o) => {
            if (!o.isMesh) return
            if (o.name === 'grass_ground') return        // the park uses its own ground slab
            const isBlade = o.name === 'grass_blades'
            const geo = o.geometry.clone()
            geo.applyMatrix4(o.matrixWorld)
            geo.applyMatrix4(M)
            clipGeometry(geo, isBlade ? TILE_DENSITY : 1)
            softenColors(geo, TILE_SAT)
            geo.computeBoundingBox()
            const mat = o.material.clone()
            mat.side = THREE.DoubleSide
            mat.metalness = 0
            group.userData.mats.push(mat)
            if (isBlade && TILE_SWAY > 0) {
                const { min, max } = geo.boundingBox
                addSway(mat, timeU, min.y, Math.max(0.001, max.y - min.y), TILE_SWAY)
            }
            const mesh = new THREE.Mesh(geo, mat)
            mesh.receiveShadow = true
            mesh.frustumCulled = false
            mesh.raycast = () => null        // never test grass triangles on mouse move
            group.add(mesh)
        })
        return group
    }, [scene, timeU])

    // brightness follows the time of day, so the grass goes dark at night with everything else
    useEffect(() => {
        const k = TILE_NIGHT_BRIGHT + (TILE_BRIGHT - TILE_NIGHT_BRIGHT) * day
        root.userData.mats.forEach((m) => m.color.setRGB(k * TILE_TINT[0], k * TILE_TINT[1], k * TILE_TINT[2]))
    }, [root, day])

    return <primitive object={root} />
}

// ---------- scattered tufts (only used when USE_TILE = false) ----------
const _softened = new WeakSet()
function softenOnce(geo) {
    if (_softened.has(geo)) return
    _softened.add(geo)
    softenColors(geo, TILE_SAT)
}

function InstPart({ geo, mat, matrices, colors }) {
    const ref = useRef()
    useLayoutEffect(() => {
        const mesh = ref.current
        if (!mesh) return
        matrices.forEach((m, i) => {
            mesh.setMatrixAt(i, m)
            mesh.setColorAt(i, colors[i])
        })
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }, [matrices, colors])
    return <instancedMesh ref={ref} args={[geo, mat, matrices.length]} frustumCulled={false} receiveShadow raycast={() => null} />
}

function Instances({ url, items, size, sway, dry, fresh, day = 1 }) {
    const { scene } = useGLTF(url)
    const timeU = useMemo(() => ({ value: 0 }), [])
    useFrame((state) => { timeU.value = state.clock.elapsedTime })

    const parts = useMemo(() => {
        scene.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(scene)
        const minY = box.min.y
        const height = Math.max(0.001, box.max.y - box.min.y)
        const out = []
        scene.traverse((o) => {
            if (!o.isMesh) return
            const geo = o.geometry.clone()
            geo.applyMatrix4(o.matrixWorld)
            const mat = o.material.clone()
            mat.side = THREE.DoubleSide
            mat.metalness = 0
            mat.roughness = 0.85
            if (mat.emissive) mat.emissive.set('#000000')
            if (sway > 0) addSway(mat, timeU, minY, height, sway)
            out.push({ geo, mat })
        })
        return out
    }, [scene, sway, timeU])

    const matrices = useMemo(() => {
        const d = new THREE.Object3D()
        return items.map((it) => {
            d.position.set(it.x, GROUND_TOP - 0.005, it.z)
            d.rotation.set(it.tx, it.rot, it.tz)
            d.scale.setScalar(it.s * size)
            d.updateMatrix()
            return d.matrix.clone()
        })
    }, [items, size])

    const colors = useMemo(() => items.map((it) => dry.clone().lerp(fresh, it.tone)), [items, dry, fresh])

    // muted base colour + follows the time of day (dark at night like the rest of the city)
    useEffect(() => {
        const k = 0.45 + 0.55 * day
        parts.forEach((p) => {
            p.mat.color.setRGB(k * 0.85, k * 1.0, k * 0.72)
            if (p.geo.attributes.color) softenOnce(p.geo)
        })
    }, [parts, day])

    return (
        <>
            {parts.map((p, i) => <InstPart key={i} geo={p.geo} mat={p.mat} matrices={matrices} colors={colors} />)}
        </>
    )
}

export default function ParkGrass({ day = 1, active = false }) {
    const { tufts, clovers } = useMemo(buildScatter, [])
    return (
        <group>
            <ModelSlot id={TEX_URL} fallback={<FlatGround day={day} active={active} />}>
                <TexturedGround day={day} active={active} />
            </ModelSlot>
            {USE_TILE ? (
                <>
                    <ModelSlot id={TILE_URL} fallback={null}>
                        <TileGrass day={day} />
                    </ModelSlot>
                    {USE_TUFT_LAYER && (
                        <ModelSlot id={TUFT_URL} fallback={null}>
                            <Instances url={TUFT_URL} items={tufts} size={LAYER_TUFT_SIZE} sway={TUFT_SWAY} dry={TUFT_DRY} fresh={TUFT_FRESH} day={day} />
                        </ModelSlot>
                    )}
                </>
            ) : (
                <>
                    <ModelSlot id={TUFT_URL} fallback={null}>
                        <Instances url={TUFT_URL} items={tufts} size={TUFT_SIZE} sway={TUFT_SWAY} dry={TUFT_DRY} fresh={TUFT_FRESH} day={day} />
                    </ModelSlot>
                    <ModelSlot id={CLOVER_URL} fallback={null}>
                        <Instances url={CLOVER_URL} items={clovers} size={CLOVER_SIZE} sway={CLOVER_SWAY} dry={CLOVER_DRY} fresh={CLOVER_FRESH} day={day} />
                    </ModelSlot>
                </>
            )}
        </group>
    )
}