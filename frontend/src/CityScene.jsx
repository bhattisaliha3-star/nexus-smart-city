import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Environment, Html, Lightformer, OrbitControls } from '@react-three/drei'
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, SMAA, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import IncidentLayer from './IncidentLayer.jsx'
import PowerStationSteam from './PowerStationSteam.jsx'
import ParkGrass from './ParkGrass.jsx'
import BoundaryFence from './BoundaryFence.jsx'
import HospitalGarden from './HospitalGarden.jsx'
import { HumanCrowd } from './HumanCrowd.jsx'
import { Model, ModelSlot, SafeModel, preloadModels } from './Model.jsx'

import { useGroundTexture } from './groundTexture.js'
import {
    ALL_MODELS, HOUSE_MODELS, TOWER_MODELS, HOSPITAL_MODEL, LAMP_MODEL,
    PARK_CONIFERS, PARK_BROADLEAF, FOUNTAIN_MODEL, BENCH_MODEL,
    VEHICLE_YAW, HOSPITAL_YAW, AMBULANCE_SIREN_Y, STREET_PROPS, vehicleSpec,
} from './modelCatalog.js'

// ====================== sky settings ======================
const SKY_MODE = 'image'        // 'image' = single sky picture (no seams)  |  'png' = old 6-face skybox  |  'dome' = procedural sky
// --- image mode: ONE picture wrapped around the sky (put it in public/skybox/) ---
const SKY_IMAGE = '/skybox/' + encodeURIComponent('Bright Blue Sky with Fluffy Clouds.png')
const SKY_TILES = 2             // how many times the picture repeats around you. MUST be an even number (2, 4, 6). Higher = less stretched clouds
const SKY_CURVE = 0.7           // lower = more of the picture squeezed near the horizon, higher = more near the top
// --- png mode (files live in /public/skybox) ---
const SKYBOX_PATH = '/skybox/'
const SKYBOX_FILES = ['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png']
const SKYBOX_NIGHT_BRIGHTNESS = 0.14   // how bright the skybox stays at night (1 = unchanged)
const SKYBOX_EDGE_CROP = 0.012          // trims this fraction off every face edge (hides border lines)
const SKYBOX_BLUR = 0.02               // 0 = sharp. Raise (0.05-0.15) to smooth the seams between faces
// --- dome mode ---
const SKY_EXTRAS = false        // true = also draw procedural stars + moon on top of the sky dome
const ENDLESS_GROUND = false    // true = big ground plane so the city doesn't look like a floating island
const CLOUD_AMOUNT = 0.9        // 0 = clear sky, 1 = very cloudy

const SIGNAL_COLOR = { RED: '#ef4444', GREEN: '#22c55e', YELLOW: '#facc15' }

// Where each Java TrafficLight (by id) sits in the 3D city
const LIGHT_POS = { L1: [-6, 0], L2: [6, 0] }

// ====================== colour helper (night hex -> day hex) ======================
const _ca = new THREE.Color()
const _cb = new THREE.Color()
function mixHex(night, day, f) {
    return '#' + _ca.set(night).lerp(_cb.set(day), Math.max(0, Math.min(1, f))).getHexString()
}

// ====================== day / night helper ======================
function rawDaylight(timeOfDay = 21.5) {
    // 0 = full night, 1 = bright day (full brightness 07:30 - 17:30)
    const h = ((timeOfDay % 24) + 24) % 24
    if (h < 5.5 || h > 19.5) return 0
    if (h < 7.5) return (h - 5.5) / 2.0
    if (h <= 17.5) return 1
    return 1 - (h - 17.5) / 2.0
}
// smoothstep so the day/night curve has no sharp corners
function getDaylightFactor(timeOfDay = 21.5) {
    const d = rawDaylight(timeOfDay)
    return d * d * (3 - 2 * d)
}

// ====================== static city layout (deterministic) ======================
const BLOCK_X = [-11.5, 0, 11.5]
const BLOCK_Z = [-6.5, 6.5]
const SPECIAL = { '11.5,-6.5': 'power', '11.5,6.5': 'water', '0,6.5': 'hospital', '-11.5,6.5': 'park' }
const TINTS = ['#e2e8f0', '#e8d9bf', '#c3d0e4', '#dcc6da']

function buildLayout() {
    const items = []
    let res = 0
    let com = 0
    let blockIndex = 0
    for (const bz of BLOCK_Z) {
        for (const bx of BLOCK_X) {
            const special = SPECIAL[`${bx},${bz}`]
            if (special === 'power') {
                items.push({ id: 'PWR-1', type: 'power', name: 'Central Power Station', x: bx, z: bz, radius: 4.6,
                    desc: 'Main electricity source for the city. Overload and outage rules will be handled by the Java EnergySystem.' })
            } else if (special === 'water') {
                items.push({ id: 'WTR-1', type: 'water', name: 'Water Treatment Facility', x: bx, z: bz, radius: 4.6,
                    desc: 'Stores and supplies water. Reservoir levels will come from the Java WaterSystem.' })
            } else if (special === 'hospital') {
                items.push({ id: 'HOS-1', type: 'hospital', name: 'City General Hospital', x: bx, z: bz, radius: 4,
                    desc: 'Emergency service. It will be dispatched to incidents by the Java EmergencyService classes.' })
            } else if (special === 'park') {
                items.push({ id: 'PRK-1', type: 'park', name: 'Central Park', x: bx, z: bz, radius: 4.6,
                    desc: 'Green space. It will later affect air quality in the Environment system.' })
            } else {
                const commercial = bx === 0 && bz < 0
                for (let i = -1; i <= 1; i++) {
                    for (let j = -1; j <= 1; j++) {
                        const x = bx + i * 2.8
                        const z = bz + j * 2.8
                        if (commercial) {
                            com++
                            const h = 3 + (((i + 1) * 7 + (j + 1) * 2 + blockIndex) % 5) * 1.1 + (i === 0 && j === 0 ? 3.5 : 0)
                            items.push({ id: `COM-${com}`, type: 'commercial', name: `Commercial Tower ${com}`, n: com,
                                x, z, size: [1.9, 1.9, h],
                                desc: 'Office and retail tower. Its electricity demand will feed the EnergySystem.' })
                        } else {
                            res++
                            const h = 1.3 + (((i + 1) * 5 + (j + 1) * 3 + blockIndex) % 4) * 0.6
                            items.push({ id: `RES-${res}`, type: 'residential', name: `Residential Building ${res}`, n: res,
                                x, z, size: [2.0, 2.0, h],
                                desc: 'Homes. Population, water use and power demand will come from the zone this building belongs to.' })
                        }
                    }
                }
            }
            blockIndex++
        }
    }
    let sl = 0
    for (const x of [-14.5, -10, -2.5, 2.5, 10, 14.5]) {
        for (const z of [-1.7, 1.7]) {
            sl++
            items.push({ id: `SL-${sl}`, type: 'streetlight', name: `Streetlight ${sl}`, x, z, radius: 0.6, side: z > 0 ? 1 : -1,
                desc: 'Street lighting. It will draw power from the grid once the EnergySystem models it.' })
        }
    }
    return items
}
const LAYOUT = buildLayout()
preloadModels(ALL_MODELS)

// ====================== window textures (cached) ======================
const baseCanvases = {}
function getCanvases(kind) {
    if (baseCanvases[kind]) return baseCanvases[kind]
    const S = 64
    const N = 4
    const cell = S / N
    const P = kind === 'glass'
        ? { wall: '#a9bdd6', win: '#122338', lit: ['#7dd3fc', '#bae6fd', '#38bdf8'] }
        : { wall: '#dde3ec', win: '#26354b', lit: ['#fcd34d', '#fde68a', '#fdba74'] }
    const wall = document.createElement('canvas')
    const emi = document.createElement('canvas')
    wall.width = wall.height = emi.width = emi.height = S
    const gw = wall.getContext('2d')
    const ge = emi.getContext('2d')
    gw.fillStyle = P.wall
    gw.fillRect(0, 0, S, S)
    ge.fillStyle = '#000'
    ge.fillRect(0, 0, S, S)
    for (let cy = 0; cy < N; cy++) {
        for (let cx = 0; cx < N; cx++) {
            const x = cx * cell + 3
            const y = cy * cell + 4
            gw.fillStyle = P.win
            gw.fillRect(x, y, cell - 6, cell - 8)
            if ((cx * 3 + cy * 5 + cx * cy) % 7 < 4) {
                ge.fillStyle = P.lit[(cx + cy * 2) % 3]
                ge.fillRect(x, y, cell - 6, cell - 8)
            }
        }
    }
    baseCanvases[kind] = { wall, emi }
    return baseCanvases[kind]
}

const texCache = new Map()
function getTex(kind, rx, ry) {
    const key = `${kind}-${rx}-${ry}`
    if (texCache.has(key)) return texCache.get(key)
    const { wall, emi } = getCanvases(kind)
    const mk = (c) => {
        const t = new THREE.CanvasTexture(c)
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(rx, ry)
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 4
        return t
    }
    const out = { map: mk(wall), emi: mk(emi) }
    texCache.set(key, out)
    return out
}

function WindowBox({ size, position = [0, 0, 0], kind = 'warm', color = '#ffffff', boost = 1, nightFactor = 1 }) {
    const [w, h, d] = size
    const tex = getTex(kind, Math.max(1, Math.round(((w + d) / 2) / 1.0)), Math.max(1, Math.round(h / 1.0)))
    const windowGlow = (0.25 + 0.75 * nightFactor) * 0.9 * boost
    return (
        <mesh position={position} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            {[0, 1, 4, 5].map((i) => (
                <meshStandardMaterial key={i} attach={`material-${i}`} color={color} map={tex.map} emissive="#ffffff"
                                      emissiveMap={tex.emi} emissiveIntensity={windowGlow} roughness={kind === 'glass' ? 0.25 : 0.8}
                                      metalness={kind === 'glass' ? 0.5 : 0.1} />
            ))}
            <meshStandardMaterial attach="material-2" color="#232d3f" roughness={0.9} />
            <meshStandardMaterial attach="material-3" color="#0b111c" />
        </mesh>
    )
}

// ====================== hover / selection effect ======================
let _glowTex = null
function getGlowTex() {
    if (_glowTex) return _glowTex
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, 'rgba(255,255,255,0.08)')
    grd.addColorStop(0.7, 'rgba(255,255,255,0.22)')
    grd.addColorStop(0.9, 'rgba(255,255,255,0.55)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    _glowTex = new THREE.CanvasTexture(c)
    return _glowTex
}

let _beamTex = null
function getBeamTex() {
    if (_beamTex) return _beamTex
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 128
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 128)
    grd.addColorStop(0, '#000000')
    grd.addColorStop(1, '#ffffff')
    g.fillStyle = grd
    g.fillRect(0, 0, 4, 128)
    _beamTex = new THREE.CanvasTexture(c)
    return _beamTex
}

const FX_CYAN = new THREE.Color('#22d3ee')
const FX_ICE = new THREE.Color('#a5f3fc')
const fxState = { active: false, selected: false, pos: new THREE.Vector3() }

function SelectionFX({ radius, selected }) {
    const amt = useRef(0)
    const colH = useRef(0)
    const root = useRef()
    const glow = useRef()
    const ring = useRef()
    const ripple = useRef()
    const column = useRef()
    const brackets = useRef()
    const glowTex = useMemo(getGlowTex, [])
    const beamTex = useMemo(getBeamTex, [])
    const base = selected ? FX_ICE : FX_CYAN
    const hot = useMemo(() => base.clone().multiplyScalar(1.5), [base])
    const mid = useMemo(() => base.clone().multiplyScalar(1.0), [base])
    const s = radius * 0.95
    const L = Math.max(0.45, radius * 0.28)
    const T = 0.045

    useEffect(() => () => { fxState.active = false }, [])

    useFrame((state, dt) => {
        amt.current = THREE.MathUtils.damp(amt.current, 1, 7, dt)
        const a = amt.current
        const t = state.clock.elapsedTime

        if (root.current) root.current.getWorldPosition(fxState.pos)
        fxState.active = true
        fxState.selected = selected

        if (glow.current) glow.current.material.opacity = a * (selected ? 0.3 : 0.18)
        if (ring.current) ring.current.material.opacity = a * 0.95
        if (ripple.current) {
            const p = (t * 0.65) % 1
            ripple.current.scale.setScalar(1 + p * 0.6)
            ripple.current.material.opacity = a * (1 - p) * (1 - p) * (selected ? 0.45 : 0.25)
        }
        if (brackets.current) {
            const k = 1.12 - 0.12 * a
            brackets.current.scale.set(k, 1, k)
        }
        if (column.current) {
            colH.current = THREE.MathUtils.damp(colH.current, selected ? 6 : 1.4, 5, dt)
            const h = Math.max(0.001, colH.current * a)
            column.current.scale.y = h
            column.current.position.y = h / 2
            column.current.material.opacity = selected ? a * 0.12 : 0
        }
    })

    return (
        <group ref={root} position-y={0.08}>
            <group rotation-x={-Math.PI / 2}>
                <mesh ref={glow} position-z={-0.01}>
                    <planeGeometry args={[radius * 2.6, radius * 2.6]} />
                    <meshBasicMaterial map={glowTex} color={mid} transparent opacity={0} depthWrite={false}
                                       blending={THREE.AdditiveBlending} toneMapped={false} />
                </mesh>
                <mesh ref={ring}>
                    <ringGeometry args={[radius * 1.0, radius * 1.0 + 0.045, 128]} />
                    <meshBasicMaterial color={hot} transparent opacity={0} depthWrite={false} toneMapped={false} />
                </mesh>
                <mesh ref={ripple}>
                    <ringGeometry args={[radius * 0.98, radius * 1.02, 128]} />
                    <meshBasicMaterial color={mid} transparent opacity={0} depthWrite={false}
                                       blending={THREE.AdditiveBlending} toneMapped={false} />
                </mesh>
            </group>

            <group ref={brackets} position-y={0.015}>
                {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
                    <group key={i}>
                        <mesh position={[sx * (s - L / 2), 0, sz * s]}>
                            <boxGeometry args={[L, 0.02, T]} />
                            <meshBasicMaterial color={hot} toneMapped={false} />
                        </mesh>
                        <mesh position={[sx * s, 0, sz * (s - L / 2)]}>
                            <boxGeometry args={[T, 0.02, L]} />
                            <meshBasicMaterial color={hot} toneMapped={false} />
                        </mesh>
                    </group>
                ))}
            </group>

            <mesh ref={column}>
                <cylinderGeometry args={[radius * 0.92, radius * 0.92, 1, 48, 1, true]} />
                <meshBasicMaterial color={mid} alphaMap={beamTex} transparent opacity={0} depthWrite={false}
                                   side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
            </mesh>
        </group>
    )
}

function HoverLight() {
    const ref = useRef()
    useFrame((_, dt) => {
        const l = ref.current
        if (!l) return
        const target = fxState.active ? (fxState.selected ? 26 : 14) : 0
        l.intensity = THREE.MathUtils.damp(l.intensity, target, 8, dt)
        if (fxState.active) l.position.lerp(_tmpV.copy(fxState.pos).setY(fxState.pos.y + 2.6), 1 - Math.exp(-14 * dt))
    })
    return <pointLight ref={ref} color="#22d3ee" intensity={0} distance={13} decay={2} />
}
const _tmpV = new THREE.Vector3()

const HOVER_TAG_Y = { commercial: 7.5, residential: 3.8, streetlight: 2.4 }

// ====================== clickable wrapper ======================
function Pickable({ item, selectedId, onSelect, children }) {
    const [hover, setHover] = useState(false)
    const selected = selectedId === item.id
    const r = item.radius || Math.max(item.size[0], item.size[1]) * 0.85
    return (
        <group
            position={[item.x, 0.1, item.z]}
            onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'static', ...item }) }}
            onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
            onPointerOut={() => { setHover(false); document.body.style.cursor = 'auto' }}
        >
            {children(hover || selected)}
            {(selected || hover) && <SelectionFX radius={r} selected={selected} />}
            {hover && !selected && HOVER_TAG_Y[item.type] && (
                <Html position={[0, HOVER_TAG_Y[item.type], 0]} center distanceFactor={18} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
                    <div className="flex flex-col items-center gap-0.5 whitespace-nowrap rounded-xl border border-cyan-300/30 bg-slate-900/70 px-3 py-1.5 shadow-[0_0_24px_rgba(34,211,238,0.3)] backdrop-blur-md">
                        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-white">{item.name}</span>
                        <span className="font-mono text-[9px] tracking-wider text-cyan-300">{item.id}</span>
                    </div>
                </Html>
            )}
        </group>
    )
}

function Label({ y, children }) {
    return (
        <Html position={[0, y, 0]} center distanceFactor={18} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className="flex items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-gradient-to-b from-white/15 to-white/5 px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-white shadow-[0_0_24px_rgba(34,211,238,0.35)] backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#22d3ee]" />
                {children}
            </div>
        </Html>
    )
}

// ====================== buildings (procedural versions = fallbacks) ======================
function TowerProcedural({ item, nightFactor, ...rest }) {
    const [w, d, h] = item.size
    const tall = h > 7
    return (
        <Pickable item={item} {...rest}>
            {(active) => {
                const boost = active ? 1.8 : 1
                return (
                    <group>
                        <WindowBox size={[w + 0.5, 0.8, d + 0.5]} position={[0, 0.4, 0]} kind="warm" color="#8794ab" boost={boost} nightFactor={nightFactor} />
                        <WindowBox size={[w, h, d]} position={[0, 0.8 + h / 2, 0]} kind="glass" color="#8fb2d9" boost={boost} nightFactor={nightFactor} />
                        <WindowBox size={[w * 0.66, h * 0.26, d * 0.66]} position={[0, 0.8 + h + h * 0.13, 0]} kind="glass" color="#a3c3e6" boost={boost} nightFactor={nightFactor} />
                        <mesh position={[0, 0.8 + h, 0]}>
                            <boxGeometry args={[w * 1.03, 0.07, d * 1.03]} />
                            <meshStandardMaterial color="#0f172a" emissive="#22d3ee" emissiveIntensity={active ? 3.5 : 1.5} toneMapped={false} />
                        </mesh>
                        <mesh position={[0, 0.8 + h * 1.26 + 0.4, 0]}>
                            <cylinderGeometry args={[0.025, 0.04, 0.8, 6]} />
                            <meshStandardMaterial color="#94a3b8" />
                        </mesh>
                        {tall && (
                            <mesh position={[0, 0.8 + h * 1.26 + 0.85, 0]}>
                                <sphereGeometry args={[0.07, 8, 8]} />
                                <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={4} toneMapped={false} />
                            </mesh>
                        )}
                        {[[-1, -1], [1, 1]].map(([sx, sz], i) => (
                            <mesh key={i} position={[sx * (w / 2 + 0.05), 0.9, sz * (d / 2 + 0.05)]} castShadow>
                                <boxGeometry args={[0.3, 0.2, 0.3]} />
                                <meshStandardMaterial color="#64748b" />
                            </mesh>
                        ))}
                    </group>
                )
            }}
        </Pickable>
    )
}

function HouseProcedural({ item, nightFactor, ...rest }) {
    const [w, d, h] = item.size
    const style = item.n % 3
    const tint = TINTS[item.n % TINTS.length]
    return (
        <Pickable item={item} {...rest}>
            {(active) => {
                const boost = active ? 1.8 : 1
                return (
                    <group>
                        <WindowBox size={[w, h, d]} position={[0, h / 2, 0]} kind="warm" color={tint} boost={boost} nightFactor={nightFactor} />
                        {style === 0 && (
                            <group position={[0, h, 0]}>
                                <mesh position={[0, 0.06, 0]}>
                                    <boxGeometry args={[w + 0.12, 0.12, d + 0.12]} />
                                    <meshStandardMaterial color="#475569" />
                                </mesh>
                                <mesh position={[0.5, 0.45, 0.4]} castShadow>
                                    <cylinderGeometry args={[0.25, 0.25, 0.6, 12]} />
                                    <meshStandardMaterial color="#64748b" />
                                </mesh>
                            </group>
                        )}
                        {style === 1 && (
                            <mesh position={[0, h + 0.38, 0]} rotation-y={Math.PI / 4} castShadow>
                                <coneGeometry args={[Math.max(w, d) * 0.78, 0.76, 4]} />
                                <meshStandardMaterial color="#8a4a33" roughness={0.9} />
                            </mesh>
                        )}
                        {style === 2 && (
                            <WindowBox size={[w * 0.68, 0.7, d * 0.68]} position={[0, h + 0.35, 0]} kind="warm" color={tint} boost={boost} nightFactor={nightFactor} />
                        )}
                        <mesh position={[0, 0.18, d / 2 + 0.02]}>
                            <boxGeometry args={[0.35, 0.36, 0.04]} />
                            <meshStandardMaterial color="#1e293b" emissive="#fbbf24" emissiveIntensity={active ? 3 : 1.5} toneMapped={false} />
                        </mesh>
                    </group>
                )
            }}
        </Pickable>
    )
}

function coolingTowerPoints() {
    const pts = []
    for (let i = 0; i <= 12; i++) {
        const t = i / 12
        const r = 0.8 + 0.55 * Math.pow(1 - t, 1.6) + 0.12 * Math.sin(t * Math.PI) * -1 + 0.1
        pts.push(new THREE.Vector2(r, t * 3.4))
    }
    return pts
}
const TOWER_PTS = coolingTowerPoints()

function PowerStation({ item, nightFactor = 1, ...rest }) {
    const day = 1 - nightFactor
    return (
        <Pickable item={item} {...rest}>
            {(active) => (
                <group>
                    <mesh position={[0, 0.03, 0]} receiveShadow>
                        <boxGeometry args={[8.2, 0.08, 8.2]} />
                        <meshStandardMaterial color={mixHex('#1a2433', '#9aa5b5', day)} />
                    </mesh>
                    {[[-2, -1.8], [-2, 1.6]].map(([x, z], i) => (
                        <group key={i} position={[x, 0, z]}>
                            <mesh position={[0, 0.05, 0]} castShadow>
                                <latheGeometry args={[TOWER_PTS, 32]} />
                                <meshStandardMaterial color="#6b7a90" side={THREE.DoubleSide} roughness={0.85} />
                            </mesh>
                            <mesh position={[0, 3.45, 0]} rotation-x={Math.PI / 2}>
                                <torusGeometry args={[0.8, 0.045, 8, 40]} />
                                <meshStandardMaterial color="#fb923c" emissive="#fb923c" emissiveIntensity={active ? 5 : 3} toneMapped={false} />
                            </mesh>
                        </group>
                    ))}
                    <mesh position={[1.7, 1.0, -1.6]} castShadow receiveShadow>
                        <boxGeometry args={[3, 2, 2.6]} />
                        <meshStandardMaterial color="#334155" roughness={0.8} />
                    </mesh>
                    <mesh position={[1.7, 2.35, -1.6]}>
                        <boxGeometry args={[3.1, 0.12, 2.7]} />
                        <meshStandardMaterial color="#0f172a" emissive="#f59e0b" emissiveIntensity={active ? 1.8 : 0.7} toneMapped={false} />
                    </mesh>
                    <mesh position={[2.7, 2.7, -2.4]} castShadow>
                        <cylinderGeometry args={[0.18, 0.22, 3.2, 12]} />
                        <meshStandardMaterial color="#475569" />
                    </mesh>
                    {[0, 1, 2, 3].map((i) => (
                        <mesh key={i} position={[0.6 + i * 0.85, 0.4, 2.4]} castShadow>
                            <boxGeometry args={[0.6, 0.8, 0.9]} />
                            <meshStandardMaterial color="#3b475b" emissive="#fbbf24" emissiveIntensity={active ? 0.9 : 0.35} />
                        </mesh>
                    ))}
                    <mesh position={[3.4, 1.4, 2.3]} castShadow>
                        <cylinderGeometry args={[0.06, 0.12, 2.8, 8]} />
                        <meshStandardMaterial color="#94a3b8" />
                    </mesh>
                    <mesh position={[3.4, 2.9, 2.3]}>
                        <sphereGeometry args={[0.1, 8, 8]} />
                        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={5} toneMapped={false} />
                    </mesh>
                    <Label y={5}>Power Station</Label>
                </group>
            )}
        </Pickable>
    )
}

function WaterFacility({ item, nightFactor = 1, ...rest }) {
    const day = 1 - nightFactor
    return (
        <Pickable item={item} {...rest}>
            {(active) => (
                <group>
                    <mesh position={[0, 0.03, 0]} receiveShadow>
                        <boxGeometry args={[8.2, 0.08, 8.2]} />
                        <meshStandardMaterial color={mixHex('#1a2433', '#9aa5b5', day)} />
                    </mesh>
                    {[[-1.8, -1.6], [1.8, -1.6]].map(([x, z], i) => (
                        <group key={i} position={[x, 0, z]}>
                            <mesh position={[0, 1.4, 0]} castShadow>
                                <cylinderGeometry args={[1.25, 1.25, 2.8, 32]} />
                                <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.4} />
                            </mesh>
                            {[0.6, 1.4, 2.2].map((y) => (
                                <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
                                    <torusGeometry args={[1.26, 0.03, 8, 40]} />
                                    <meshStandardMaterial color="#0ea5e9" emissive="#38bdf8" emissiveIntensity={active ? 4 : 2} toneMapped={false} />
                                </mesh>
                            ))}
                            <mesh position={[0, 2.8, 0]}>
                                <sphereGeometry args={[1.25, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
                                <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.4} />
                            </mesh>
                        </group>
                    ))}
                    <mesh position={[0, 0.12, 1.8]}>
                        <cylinderGeometry args={[1.7, 1.7, 0.16, 36]} />
                        <meshStandardMaterial color="#1e3a5f" />
                    </mesh>
                    <mesh position={[0, 0.21, 1.8]}>
                        <cylinderGeometry args={[1.55, 1.55, 0.04, 36]} />
                        <meshStandardMaterial color="#0b5d8f" emissive="#38bdf8" emissiveIntensity={active ? 1.0 : 0.45} roughness={0.05} metalness={0.9} toneMapped={false} />
                    </mesh>
                    <mesh position={[0, 0.45, -0.1]} castShadow>
                        <boxGeometry args={[4.2, 0.3, 0.3]} />
                        <meshStandardMaterial color="#475569" />
                    </mesh>
                    <mesh position={[3, 0.8, 2.6]} castShadow>
                        <boxGeometry args={[1.6, 1.6, 1.6]} />
                        <meshStandardMaterial color="#334155" emissive="#0ea5e9" emissiveIntensity={active ? 0.35 : 0.08} />
                    </mesh>
                    <Label y={4.6}>Water Facility</Label>
                </group>
            )}
        </Pickable>
    )
}

function HospitalProcedural({ item, nightFactor, ...rest }) {
    return (
        <Pickable item={item} {...rest}>
            {(active) => {
                const boost = active ? 1.8 : 1
                return (
                    <group>
                        <WindowBox size={[5.2, 2.4, 3.4]} position={[0, 1.2, 0.5]} kind="warm" color="#f1f5f9" boost={boost} nightFactor={nightFactor} />
                        <WindowBox size={[2.2, 4.0, 2.2]} position={[0, 2.0, -1.2]} kind="glass" color="#e2e8f0" boost={boost} nightFactor={nightFactor} />
                        <mesh position={[0, 2.5, 2.23]}>
                            <boxGeometry args={[1.5, 0.4, 0.06]} />
                            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={4} toneMapped={false} />
                        </mesh>
                        <mesh position={[0, 2.5, 2.23]}>
                            <boxGeometry args={[0.4, 1.5, 0.06]} />
                            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={4} toneMapped={false} />
                        </mesh>
                        <mesh position={[0, 4.03, -1.2]}>
                            <cylinderGeometry args={[0.85, 0.85, 0.06, 28]} />
                            <meshStandardMaterial color="#1e293b" />
                        </mesh>
                        <mesh position={[0, 4.08, -1.2]}>
                            <boxGeometry args={[0.1, 0.02, 0.8]} />
                            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={3} toneMapped={false} />
                        </mesh>
                        <mesh position={[-0.3, 4.08, -1.2]}>
                            <boxGeometry args={[0.1, 0.02, 0.8]} />
                            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={3} toneMapped={false} />
                        </mesh>
                        <mesh position={[-0.15, 4.08, -1.2]}>
                            <boxGeometry args={[0.3, 0.02, 0.1]} />
                            <meshStandardMaterial color="#facc15" emissive="#facc15" emissiveIntensity={3} toneMapped={false} />
                        </mesh>
                        <mesh position={[-1.7, 0.45, 2.55]} castShadow>
                            <boxGeometry args={[1.8, 0.1, 1.0]} />
                            <meshStandardMaterial color="#e2e8f0" />
                        </mesh>
                        <mesh position={[1.9, 0.02, 2.4]}>
                            <boxGeometry args={[1.6, 0.02, 0.9]} />
                            <meshStandardMaterial color="#14532d" emissive="#22c55e" emissiveIntensity={1.4} toneMapped={false} />
                        </mesh>
                        <Label y={5.2}>Hospital</Label>
                    </group>
                )
            }}
        </Pickable>
    )
}

const TREES = [
    [-3.3, -3.1, 0], [-0.4, -3.5, 1], [3.1, -3.2, 0], [-3.6, -0.2, 1], [3.5, -0.4, 0],
    [-3.1, 3.2, 1], [0.2, 3.5, 0], [3.2, 3.0, 1], [-1.6, -1.8, 0], [2.0, 1.9, 1], [-2.1, 1.7, 0],
]

const FOUNTAIN_WATER_URL = `${import.meta.env.BASE_URL}effects/fountain-water.png`

function FountainWaterSurface({ radius = 1.65 }) {
    const tex = useLoader(THREE.TextureLoader, FOUNTAIN_WATER_URL)
    const matRef = useRef()

    useMemo(() => {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping
        tex.repeat.set(1.2, 1.2)
    }, [tex])

    useFrame((state) => {
        const t = state.clock.elapsedTime
        tex.offset.set(Math.sin(t * 0.25) * 0.04, Math.cos(t * 0.22) * 0.04)
        if (matRef.current) {
            matRef.current.emissiveIntensity = 0.25 + 0.08 * Math.sin(t * 2.5)
        }
    })

    return (
        <mesh position={[0, 0.12, 0]} rotation-x={-Math.PI / 2} receiveShadow>
            <circleGeometry args={[radius, 48]} />
            <meshStandardMaterial
                ref={matRef}
                map={tex}
                emissiveMap={tex}
                emissive="#38bdf8"
                emissiveIntensity={0.25}
                roughness={0.18}
                metalness={0.15}
            />
        </mesh>
    )
}


const SPRAY_COUNT = 240
const SPRAY_GRAVITY = 4.5

function FountainEffects({ topY = 1.1, waterY = 0.3, rippleR = 0.7, nightFactor = 1, debug = false }) {
    const spray = useRef()
    const rings = useRef([])
    const dummy = useMemo(() => new THREE.Object3D(), [])

    const drops = useMemo(() => Array.from({ length: SPRAY_COUNT }, () => ({
        alive: false, delay: Math.random() * 1.2,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1,
    })), [])

    const spawn = (d) => {
        const a = Math.random() * Math.PI * 2
        const speed = 0.1 + Math.random() * 0.45
        d.x = Math.cos(a) * 0.03
        d.z = Math.sin(a) * 0.03
        d.y = topY
        d.vx = Math.cos(a) * speed
        d.vz = Math.sin(a) * speed
        d.vy = 2.2 + Math.random() * 1.2
        d.size = 0.8 + Math.random() * 0.9
        d.alive = true
    }

    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.05)
        const mesh = spray.current
        if (mesh) {
            for (let i = 0; i < SPRAY_COUNT; i++) {
                const d = drops[i]
                if (!d.alive) {
                    d.delay -= dt
                    if (d.delay <= 0) spawn(d)
                }
                if (d.alive) {
                    d.vy -= SPRAY_GRAVITY * dt
                    d.x += d.vx * dt
                    d.y += d.vy * dt
                    d.z += d.vz * dt
                    if (d.y < waterY) { d.alive = false; d.delay = Math.random() * 0.2 }
                }
                dummy.position.set(d.x, d.y, d.z)
                dummy.scale.setScalar(d.alive ? d.size : 0)
                dummy.updateMatrix()
                mesh.setMatrixAt(i, dummy.matrix)
            }
            mesh.instanceMatrix.needsUpdate = true
        }

        const t = state.clock.elapsedTime
        rings.current.forEach((r, i) => {
            if (!r) return
            const p = (t * 0.35 + i / 3) % 1
            r.scale.setScalar(0.15 + p * rippleR)
            r.material.opacity = Math.pow(1 - p, 1.4) * 0.9
        })
    })

    return (
        <group>
            <instancedMesh ref={spray} args={[null, null, SPRAY_COUNT]} frustumCulled={false} raycast={() => null}>
                <sphereGeometry args={[0.04, 8, 8]} />
                <meshBasicMaterial color="#ffffff" transparent opacity={0.9} depthWrite={false}
                                   blending={THREE.AdditiveBlending} toneMapped={false} />
            </instancedMesh>

            {[0, 1, 2].map((i) => (
                <mesh key={i} ref={(el) => { rings.current[i] = el }}
                      rotation-x={-Math.PI / 2} position-y={waterY + 0.01} raycast={() => null}>
                    <ringGeometry args={[0.9, 1, 64]} />
                    <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false}
                                       blending={THREE.AdditiveBlending} toneMapped={false} />
                </mesh>
            ))}

            <pointLight position={[0, waterY + 0.6, 0]} color="#38bdf8" intensity={nightFactor * 3} distance={5} decay={2} />

            {debug && (
                <>
                    <mesh position={[0, topY, 0]}><sphereGeometry args={[0.08, 12, 12]} /><meshBasicMaterial color="red" toneMapped={false} /></mesh>
                    <mesh position={[0, waterY, 0]} rotation-x={-Math.PI / 2}>
                        <ringGeometry args={[rippleR - 0.03, rippleR, 48]} />
                        <meshBasicMaterial color="lime" side={THREE.DoubleSide} toneMapped={false} />
                    </mesh>
                </>
            )}
        </group>
    )
}
function Park({ item, nightFactor = 1, ...rest }) {
    const day = 1 - nightFactor
    return (
        <Pickable item={item} {...rest}>
            {(active) => (
                <group>
                    <ParkGrass active={active} day={day} />
                    <mesh position={[0, 0.1, 0]}>
                        <boxGeometry args={[8.4, 0.03, 0.8]} />
                        <meshStandardMaterial color={mixHex('#475569', '#d9d4c7', day)} />
                    </mesh>
                    <mesh position={[0, 0.1, 0]}>
                        <boxGeometry args={[0.8, 0.03, 8.4]} />
                        <meshStandardMaterial color={mixHex('#475569', '#d9d4c7', day)} />
                    </mesh>
                    <group position={[1.7, 0.01, -1.5]}>
                        <ModelSlot
                            id={FOUNTAIN_WATER_URL}
                            fallback={
                                <mesh position={[0, 0.1, 0]}>
                                    <cylinderGeometry args={[1.3, 1.3, 0.04, 32]} />
                                    <meshStandardMaterial color="#0ea5e9" emissive="#38bdf8" emissiveIntensity={active ? 1.6 : 0.8} roughness={0.2} toneMapped={false} />
                                </mesh>
                            }
                        >
                            <FountainWaterSurface radius={1.3} />
                        </ModelSlot>
                    </group>
                    <ParkModels />
                    {[[-0.9, -0.9], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9]].map(([x, z], i) => (
                        <mesh key={i} position={[x * 1.6, 0.6, z * 1.6]}>
                            <sphereGeometry args={[0.09, 10, 10]} />
                            <meshStandardMaterial color="#fef3c7" emissive="#fde68a" emissiveIntensity={0.4 + nightFactor * 2.6} toneMapped={false} />
                        </mesh>
                    ))}
                    <Label y={3}>Central Park</Label>
                </group>
            )}
        </Pickable>
    )
}

function StreetlightProcedural({ item, nightFactor, ...rest }) {
    const s = item.side
    const lampIntensity = 0.4 + nightFactor * 4.5
    return (
        <Pickable item={item} {...rest}>
            {(active) => (
                <group>
                    <mesh position={[0, 0.8, 0]}>
                        <cylinderGeometry args={[0.035, 0.05, 1.6, 8]} />
                        <meshStandardMaterial color="#64748b" />
                    </mesh>
                    <mesh position={[0, 1.6, -s * 0.2]}>
                        <boxGeometry args={[0.06, 0.06, 0.5]} />
                        <meshStandardMaterial color="#64748b" />
                    </mesh>
                    <mesh position={[0, 1.55, -s * 0.42]}>
                        <boxGeometry args={[0.18, 0.05, 0.22]} />
                        <meshStandardMaterial
                            color="#fef3c7"
                            emissive="#fde68a"
                            emissiveIntensity={active ? lampIntensity + 1.5 : lampIntensity}
                            toneMapped={false}
                        />
                    </mesh>
                </group>
            )}
        </Pickable>
    )
}

// ====================== GLB-backed components (the *Procedural versions above are the fallbacks) ======================
function Tower(props) {
    const { item, nightFactor, ...rest } = props
    const url = TOWER_MODELS[(item.n - 1) % TOWER_MODELS.length]
    return (
        <ModelSlot id={url} fallback={<TowerProcedural {...props} />}>
            <Pickable item={item} {...rest}>
                {() => <Model url={url} fit={{ w: 2.1, d: 2.1, h: 10 }} glow={0.15} nightFactor={nightFactor} />}
            </Pickable>
        </ModelSlot>
    )
}

function House(props) {
    const { item, nightFactor, ...rest } = props
    const url = HOUSE_MODELS[item.n % HOUSE_MODELS.length]
    return (
        <ModelSlot id={url} fallback={<HouseProcedural {...props} />}>
            <Pickable item={item} {...rest}>
                {() => <Model url={url} fit={{ w: 2.1, d: 2.1, h: 3.2 }} glow={0.15} nightFactor={nightFactor} />}
            </Pickable>
        </ModelSlot>
    )
}

function Hospital(props) {
    const { item, nightFactor, ...rest } = props
    return (
        <ModelSlot id={HOSPITAL_MODEL} fallback={<HospitalProcedural {...props} />}>
            <Pickable item={item} {...rest}>
                {() => (
                    <group>
                        <Model url={HOSPITAL_MODEL} fit={{ w: 6.6, d: 5.6, h: 5 }} rotationY={HOSPITAL_YAW} glow={0.15} nightFactor={nightFactor} />
                        <Label y={5.6}>Hospital</Label>
                    </group>
                )}
            </Pickable>
        </ModelSlot>
    )
}

function Streetlight(props) {
    const { item, nightFactor, ...rest } = props
    const s = item.side
    const lampIntensity = 0.4 + nightFactor * 4.5
    return (
        <ModelSlot id={LAMP_MODEL} fallback={<StreetlightProcedural {...props} />}>
            <Pickable item={item} {...rest}>
                {(active) => (
                    <group>
                        <Model url={LAMP_MODEL} fit={{ h: 1.8 }} rotationY={s > 0 ? Math.PI : 0} shadows={false} />
                        <mesh position={[0, 1.7, -s * 0.2]}>
                            <sphereGeometry args={[0.07, 8, 8]} />
                            <meshStandardMaterial color="#fef3c7" emissive="#fde68a" toneMapped={false}
                                                  emissiveIntensity={active ? lampIntensity + 1.5 : lampIntensity} />
                        </mesh>
                    </group>
                )}
            </Pickable>
        </ModelSlot>
    )
}

function TreeProcedural({ kind }) {
    return (
        <>
            <mesh position={[0, 0.35, 0]}>
                <cylinderGeometry args={[0.08, 0.12, 0.7, 8]} />
                <meshStandardMaterial color="#5b3a1e" />
            </mesh>
            {kind === 0 ? (
                <mesh position={[0, 1.25, 0]} castShadow>
                    <coneGeometry args={[0.62, 1.5, 10]} />
                    <meshStandardMaterial color="#22a05a" emissive="#16a34a" emissiveIntensity={0.25} />
                </mesh>
            ) : (
                <mesh position={[0, 1.05, 0]} castShadow>
                    <icosahedronGeometry args={[0.7, 1]} />
                    <meshStandardMaterial color="#34b36a" emissive="#16a34a" emissiveIntensity={0.25} flatShading />
                </mesh>
            )}
        </>
    )
}

function ParkModels() {
    return (
        <>
            {TREES.map(([x, z, kind], i) => {
                const list = kind === 0 ? PARK_CONIFERS : PARK_BROADLEAF
                const url = list[i % list.length]
                return (
                    <group key={i} position={[x, 0, z]}>
                        <ModelSlot id={url} fallback={<TreeProcedural kind={kind} />}>
                            <Model url={url} fit={{ h: 2.2, w: 1.6, d: 1.6 }} rotationY={i * 1.7} />
                        </ModelSlot>
                    </group>
                )
            })}
            <group position={[1.7, 0.13, -1.5]}>
                <SafeModel url={FOUNTAIN_MODEL} fit={{ w: 1.8, d: 1.8 }} />
            </group>
            {[-1.7, 1.7].map((x) => (
                <group key={x} position={[x, 0.12, 0.9]}>
                    <SafeModel url={BENCH_MODEL} fit={{ longest: 1.0 }} shadows={false} />
                </group>
            ))}
        </>
    )
}

function CarProcedural({ car, isAmbulance, headlightGlow }) {
    const bodyColor = isAmbulance ? '#f8fafc' : car.color
    const bodySize = car.kind === 'van' ? [0.95, 0.25, 0.44] : [0.85, 0.2, 0.42]
    const cabinSize = car.kind === 'van' ? [0.55, 0.22, 0.4] : [0.42, 0.18, 0.36]
    return (
        <>
            <mesh position={[0, bodySize[1] / 2 + 0.02, 0]} castShadow>
                <boxGeometry args={bodySize} />
                <meshStandardMaterial color={bodyColor} metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh position={[-0.08, bodySize[1] + cabinSize[1] / 2, 0]} castShadow>
                <boxGeometry args={cabinSize} />
                <meshStandardMaterial color="#0f1b2e" metalness={0.6} roughness={0.2} />
            </mesh>
            {[-0.14, 0.14].map((z) => (
                <mesh key={z} position={[bodySize[0] / 2 + 0.01, 0.13, z]}>
                    <boxGeometry args={[0.03, 0.06, 0.09]} />
                    <meshStandardMaterial color="#fef9c3" emissive="#fef9c3" emissiveIntensity={headlightGlow} toneMapped={false} />
                </mesh>
            ))}
            {[-0.14, 0.14].map((z) => (
                <mesh key={`t${z}`} position={[-bodySize[0] / 2 - 0.01, 0.13, z]}>
                    <boxGeometry args={[0.03, 0.06, 0.09]} />
                    <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={3} toneMapped={false} />
                </mesh>
            ))}
        </>
    )
}

function StreetProps() {
    return (
        <group>
            {STREET_PROPS.map((p, i) => (
                <group key={i} position={[p.x, 0.12, p.z]} rotation-y={p.rot}>
                    <SafeModel url={p.url} fit={p.fit} shadows={false} />
                </group>
            ))}
        </group>
    )
}

// ====================== live traffic light (state comes from Java) ======================
function TrafficLightMesh({ id, light, selectedId, onSelect }) {
    const [x, z] = LIGHT_POS[id]
    const [hover, setHover] = useState(false)
    const live = !!light
    const offline = !live || light.status === 'OFFLINE'
    const selected = selectedId === id
    const lamps = [['RED', 2.55], ['YELLOW', 2.3], ['GREEN', 2.05]]
    return (
        <group
            position={[x + 1.7, 0.1, z + 1.7]}
            onClick={live ? (e) => { e.stopPropagation(); onSelect({ kind: 'light', id }) } : undefined}
            onPointerOver={live ? (e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={() => { setHover(false); document.body.style.cursor = 'auto' }}
        >
            <mesh position={[0, 1.1, 0]} castShadow>
                <cylinderGeometry args={[0.06, 0.09, 2.2, 10]} />
                <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[0, 2.3, 0]} castShadow>
                <boxGeometry args={[0.42, 0.95, 0.4]} />
                <meshStandardMaterial color="#0b1220" metalness={0.4} roughness={0.5} />
            </mesh>
            {lamps.map(([name, y]) => {
                const on = !offline && light.signal === name
                const c = SIGNAL_COLOR[name]
                return (
                    <mesh key={name} position={[0, y, 0.2]}>
                        <sphereGeometry args={[0.14, 16, 16]} />
                        <meshStandardMaterial color={on ? c : '#1c2433'} emissive={on ? c : '#000000'}
                                              emissiveIntensity={on ? (hover || selected ? 7 : 5) : 0} toneMapped={false} />
                    </mesh>
                )
            })}
            {!offline && (
                <pointLight position={[0, 2.3, 0.7]} color={SIGNAL_COLOR[light.signal]} intensity={2.2} distance={5} />
            )}
            {(selected || hover) && <SelectionFX radius={0.7} selected={selected} />}
        </group>
    )
}

function GroundBox({ size, position, color, texColor, sideColor, roughness = 0.9, receiveShadow = true }) {
    const tex = useGroundTexture(size[0], size[2])
    return (
        <mesh position={position} receiveShadow={receiveShadow}>
            <boxGeometry args={size} />
            {[0, 1, 3, 4, 5].map((i) => (
                <meshStandardMaterial key={i} attach={`material-${i}`} color={tex ? sideColor : color} roughness={roughness} />
            ))}
            <meshStandardMaterial key={tex ? 'tex' : 'plain'} attach="material-2"
                                  color={tex ? texColor : color} map={tex || null} roughness={roughness} />
        </mesh>
    )
}

function Crosswalks({ day }) {
    const color = mixHex('#8aa0bd', '#f4f6f9', day)
    const bars = []
    for (const ix of [-6, 6]) {
        for (const s of [-1, 1]) {
            for (let k = -2; k <= 2; k++) {
                bars.push({ key: `a${ix}${s}${k}`, p: [ix + s * 1.55, 0.135, k * 0.38], size: [0.55, 0.012, 0.16] })
                bars.push({ key: `b${ix}${s}${k}`, p: [ix + k * 0.38, 0.135, s * 1.55], size: [0.16, 0.012, 0.55] })
            }
        }
    }
    return (
        <group>
            {bars.map((b) => (
                <mesh key={b.key} position={b.p}>
                    <boxGeometry args={b.size} />
                    <meshBasicMaterial color={color} />
                </mesh>
            ))}
        </group>
    )
}

function Roads({ day }) {
    const asphalt = mixHex('#141b28', '#454e5e', day)
    const roadTint = mixHex('#5d6b8c', '#a3aab6', day)
    const edge = mixHex('#334766', '#cfd6e0', day)
    const hd = []
    for (let x = -18; x <= 18; x += 1.6) {
        if (Math.abs(x - 6) < 2.2 || Math.abs(x + 6) < 2.2) continue
        hd.push(x)
    }
    const vd = []
    for (let z = -14; z <= 14; z += 1.6) {
        if (Math.abs(z) < 2.2) continue
        vd.push(z)
    }
    return (
        <group>
            <GroundBox size={[38, 0.04, 2.2]} position={[0, 0.12, 0]}
                       color={asphalt} texColor={roadTint} sideColor={asphalt} roughness={0.8} />
            {[-6, 6].map((x) => (
                <GroundBox key={x} size={[2.2, 0.04, 30]} position={[x, 0.12, 0]}
                           color={asphalt} texColor={roadTint} sideColor={asphalt} roughness={0.8} />
            ))}
            {[-1.12, 1.12].map((z) => (
                <mesh key={z} position={[0, 0.135, z]}>
                    <boxGeometry args={[38, 0.02, 0.05]} />
                    <meshStandardMaterial color={edge} />
                </mesh>
            ))}
            {[-6, 6].flatMap((x) => [-1.12, 1.12].map((o) => (
                <mesh key={`${x}${o}`} position={[x + o, 0.135, 0]}>
                    <boxGeometry args={[0.05, 0.02, 30]} />
                    <meshStandardMaterial color={edge} />
                </mesh>
            )))}
            {hd.map((x) => (
                <mesh key={`h${x}`} position={[x, 0.15, 0]}>
                    <boxGeometry args={[0.8, 0.01, 0.07]} />
                    <meshBasicMaterial color="#d4a72c" />
                </mesh>
            ))}
            {[-6, 6].flatMap((x) => vd.map((z) => (
                <mesh key={`v${x}${z}`} position={[x, 0.15, z]}>
                    <boxGeometry args={[0.07, 0.01, 0.8]} />
                    <meshBasicMaterial color="#d4a72c" />
                </mesh>
            )))}
            <Crosswalks day={day} />
        </group>
    )
}

function Ground({ day }) {
    const slab = mixHex('#111c32', '#8d97a6', day)
    const pad = mixHex('#1d2d4a', '#c4ccd6', day)
    const slabTint = mixHex('#6f7f9f', '#d8dde6', day)
    const padTint = mixHex('#8a9cc0', '#ffffff', day)
    const glow = 0.8 + (1 - day) * 1.4
    return (
        <group>
            <GroundBox size={[38, 1.3, 30]} position={[0, -0.55, 0]}
                       color={slab} texColor={slabTint} sideColor={slab} />
            {BLOCK_Z.flatMap((z) => BLOCK_X.map((x) => (
                <GroundBox key={`${x}${z}`} size={[8.9, 0.02, 8.9]} position={[x, 0.11, z]}
                           color={pad} texColor={padTint} sideColor={pad} roughness={0.8} />
            )))}
            {[[0, -15], [0, 15]].map(([x, z]) => (
                <mesh key={z} position={[x, 0.1, z]}>
                    <boxGeometry args={[38.1, 0.05, 0.1]} />
                    <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={glow} toneMapped={false} />
                </mesh>
            ))}
            {[-19, 19].map((x) => (
                <mesh key={x} position={[x, 0.1, 0]}>
                    <boxGeometry args={[0.1, 0.05, 30.1]} />
                    <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={glow} toneMapped={false} />
                </mesh>
            ))}
        </group>
    )
}

function EndlessGround({ day }) {
    return (
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
            <planeGeometry args={[800, 800]} />
            <meshStandardMaterial color={mixHex('#0b1322', '#7d8796', day)} roughness={1} />
        </mesh>
    )
}

// ====================== cars + emergency ambulance (cones removed) ======================
const CAR_COLORS = ['#e2e8f0', '#38bdf8', '#f97316', '#a78bfa', '#f43f5e', '#facc15', '#94a3b8', '#22d3ee']

function makeCars() {
    const cars = []
    let c = 0
    for (let k = 0; k < 5; k++) {
        cars.push({ axis: 'x', dir: 1, lane: 0.55, pos: -17 + k * 7.4, color: CAR_COLORS[c++ % 8], kind: k === 0 ? 'ambulance' : 'sedan' })
        cars.push({ axis: 'x', dir: -1, lane: -0.55, pos: 16 - k * 7.4, color: CAR_COLORS[c++ % 8], kind: k % 4 === 2 ? 'van' : 'sedan' })
    }
    for (const ax of [-6, 6]) {
        for (let k = 0; k < 3; k++) {
            cars.push({ axis: 'z', dir: 1, lane: ax - 0.55, pos: -13 + k * 8.7, color: CAR_COLORS[c++ % 8], kind: 'sedan' })
            cars.push({ axis: 'z', dir: -1, lane: ax + 0.55, pos: 12 - k * 8.7, color: CAR_COLORS[c++ % 8], kind: k === 1 ? 'van' : 'sedan' })
        }
    }
    return cars.map((car, i) => ({
        ...car,
        id: i,
        speed: 0,
        max: car.kind === 'ambulance' ? 3.3 : 2.6 + (i % 3) * 0.35,
    }))
}

function Cars({ signalsRef, hasActiveIncident, nightFactor }) {
    const cars = useMemo(makeCars, [])
    const refs = useRef([])
    const sirenRefs = useRef([])
    const elapsedRef = useRef(0)

    const lampGeo = useMemo(() => new THREE.SphereGeometry(0.025, 10, 10), [])
    const lampMat = useMemo(() => new THREE.MeshStandardMaterial({
        color: '#fffbe6',
        emissive: '#ffe699',
        emissiveIntensity: 0.5,
        toneMapped: false,
    }), [])

    useEffect(() => () => {
        lampGeo.dispose()
        lampMat.dispose()
    }, [lampGeo, lampMat])

    useFrame((_, delta) => {
        const dt = Math.min(delta, 0.05)
        elapsedRef.current += dt
        const signals = signalsRef.current
        const incidentSlowdown = hasActiveIncident ? 0.78 : 1.0

        for (const car of cars) {
            const isAmbulance = car.kind === 'ambulance' && hasActiveIncident
            let target = car.max * (isAmbulance ? 1.15 : incidentSlowdown)

            if (!isAmbulance) {
                const ints = car.axis === 'x' ? [['L1', -6], ['L2', 6]] : [[car.lane < 0 ? 'L1' : 'L2', 0]]
                for (const [lid, c] of ints) {
                    const light = signals[lid]
                    if (!light) continue
                    if (light.status === 'OFFLINE') { target = Math.min(target, car.max * 0.45); continue }
                    const stopAt = c - car.dir * 2.25
                    const distAhead = (stopAt - car.pos) * car.dir
                    if (distAhead < -0.05 || distAhead > 6) continue
                    const sig = light.signal
                    const mustStop = car.axis === 'x'
                        ? sig === 'RED' || (sig === 'YELLOW' && distAhead > 1.3)
                        : sig === 'GREEN' || sig === 'YELLOW'
                    if (mustStop) target = Math.min(target, Math.max(0, distAhead * 2.2))
                }
            }

            for (const other of cars) {
                if (other === car || other.axis !== car.axis || other.dir !== car.dir || other.lane !== car.lane) continue
                const gap = (other.pos - car.pos) * car.dir - 1.05
                if (gap > -0.5 && gap < 3.2) target = Math.min(target, Math.max(0, gap * 2))
            }

            const accel = target > car.speed ? 2.6 * dt : -7 * dt
            car.speed = Math.max(0, car.speed + Math.max(-7 * dt, Math.min(accel, target - car.speed)))
            car.pos += car.dir * car.speed * dt
            const limit = car.axis === 'x' ? 18.4 : 14.4
            if (car.pos * car.dir > limit) car.pos = -car.dir * limit

            const g = refs.current[car.id]
            if (g) {
                if (car.axis === 'x') {
                    g.position.set(car.pos, 0.14, car.lane)
                    g.rotation.y = car.dir === 1 ? 0 : Math.PI
                } else {
                    g.position.set(car.lane, 0.14, car.pos)
                    g.rotation.y = car.dir === 1 ? -Math.PI / 2 : Math.PI / 2
                }
            }
        }

        // glow on the front headlight bulbs only (scales with nightFactor)
        lampMat.emissiveIntensity = 0.5 + nightFactor * 7.5

        const flashRed = Math.sin(elapsedRef.current * 14) > 0
        sirenRefs.current.forEach((siren) => {
            if (!siren) return
            siren.visible = hasActiveIncident
            if (hasActiveIncident) {
                siren.material.color.set(flashRed ? '#ef4444' : '#38bdf8')
                siren.material.emissive.set(flashRed ? '#ef4444' : '#38bdf8')
            }
        })
    })

    const headlightGlow = 1.2 + nightFactor * 3.5

    return (
        <group>
            {cars.map((car, idx) => {
                const isAmbulance = car.kind === 'ambulance' && hasActiveIncident
                const { url, length } = vehicleSpec(car, isAmbulance)
                return (
                    <group key={car.id} ref={(el) => { refs.current[car.id] = el }}>
                        <ModelSlot
                            id={url}
                            fallback={<CarProcedural car={car} isAmbulance={isAmbulance} headlightGlow={headlightGlow} />}
                        >
                            <Model url={url} fit={{ longest: length }} rotationY={VEHICLE_YAW} />
                        </ModelSlot>

                        {/* two small glowing front headlight bulbs (no cones or spreading) */}
                        {[-1, 1].map((side) => (
                            <mesh
                                key={side}
                                geometry={lampGeo}
                                material={lampMat}
                                position={[length * 0.48, 0.13, side * 0.12]}
                            />
                        ))}

                        {car.kind === 'ambulance' && (
                            <mesh ref={(el) => { sirenRefs.current[idx] = el }} position={[0, AMBULANCE_SIREN_Y, 0]} visible={false}>
                                <boxGeometry args={[0.16, 0.08, 0.22]} />
                                <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={5} toneMapped={false} />
                            </mesh>
                        )}
                    </group>
                )
            })}
        </group>
    )
}

// ====================== pedestrians ======================
const PED_COLORS = ['#f87171', '#60a5fa', '#fbbf24', '#a78bfa', '#34d399', '#f472b6', '#e2e8f0', '#fb923c']

function Pedestrians({ nightFactor }) {
    const count = 36
    const meshRef = useRef()
    const dummy = useMemo(() => new THREE.Object3D(), [])
    const walkers = useMemo(() => {
        const paths = [
            { axis: 'x', fixed: 1.55, min: -16, max: 16, speed: 0.75 },
            { axis: 'x', fixed: -1.55, min: -16, max: 16, speed: 0.65 },
            { axis: 'z', fixed: -7.55, min: -13, max: 13, speed: 0.6 },
            { axis: 'z', fixed: 7.55, min: -13, max: 13, speed: 0.7 },
        ]
        return Array.from({ length: count }, (_, i) => {
            const p = paths[i % paths.length]
            return {
                ...p,
                dir: i % 2 === 0 ? 1 : -1,
                pos: p.min + ((i * 7.3) % (p.max - p.min)),
                phase: i * 1.1,
            }
        })
    }, [])

    useLayoutEffect(() => {
        const mesh = meshRef.current
        if (!mesh) return
        const c = new THREE.Color()
        for (let i = 0; i < count; i++) mesh.setColorAt(i, c.set(PED_COLORS[(i * 3) % PED_COLORS.length]))
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }, [])

    useFrame((state, delta) => {
        const mesh = meshRef.current
        if (!mesh) return
        const dt = Math.min(delta, 0.05)
        const activityScale = 0.55 + (1 - nightFactor) * 0.45
        const t = state.clock.elapsedTime

        for (let i = 0; i < count; i++) {
            const w = walkers[i]
            w.pos += w.dir * w.speed * activityScale * dt
            if (w.pos > w.max) w.pos = w.min
            if (w.pos < w.min) w.pos = w.max

            const bob = Math.abs(Math.sin(t * 7 + w.phase)) * 0.04
            if (w.axis === 'x') {
                dummy.position.set(w.pos, 0.24 + bob, w.fixed)
                dummy.rotation.y = w.dir === 1 ? Math.PI / 2 : -Math.PI / 2
            } else {
                dummy.position.set(w.fixed, 0.24 + bob, w.pos)
                dummy.rotation.y = w.dir === 1 ? 0 : Math.PI
            }
            dummy.scale.set(1, 1, 1)
            dummy.updateMatrix()
            mesh.setMatrixAt(i, dummy.matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
    })

    return (
        <instancedMesh ref={meshRef} args={[null, null, count]} castShadow>
            <capsuleGeometry args={[0.07, 0.22, 4, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.7} />
        </instancedMesh>
    )
}

function EnvIntensity({ value }) {
    const scene = useThree((s) => s.scene)
    useEffect(() => { scene.environmentIntensity = value }, [scene, value])
    return null
}

function Moon({ nightFactor }) {
    return (
        <mesh position={[-48, 38, -48]}>
            <sphereGeometry args={[2.6, 24, 24]} />
            <meshBasicMaterial color="#e6eeff" transparent opacity={Math.min(1, nightFactor * 1.4)} toneMapped={false} fog={false} depthWrite={false} />
        </mesh>
    )
}

function NightStars({ nightFactor }) {
    const geo = useMemo(() => {
        const n = 1500
        const pos = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) {
            const u = Math.random()
            const th = Math.random() * Math.PI * 2
            const r = Math.sqrt(1 - u * u)
            const R = 90 + Math.random() * 40
            pos[i * 3] = R * r * Math.cos(th)
            pos[i * 3 + 1] = R * u
            pos[i * 3 + 2] = R * r * Math.sin(th)
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
        return g
    }, [])
    return (
        <points geometry={geo} frustumCulled={false}>
            <pointsMaterial color="#ffffff" size={1.6} sizeAttenuation={false} transparent
                            opacity={nightFactor * nightFactor} depthWrite={false} fog={false} toneMapped={false} />
        </points>
    )
}

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const SKY_FRAG = `
varying vec3 vDir;
uniform float uDay;
uniform float uTime;
uniform float uCloud;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x),
             mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.02; a *= 0.5; }
  return v;
}

void main(){
  vec3 d = normalize(vDir);
  float t = pow(clamp(d.y, 0.0, 1.0), 0.55);
  vec3 dayCol   = mix(vec3(0.66, 0.83, 0.98), vec3(0.10, 0.38, 0.88), t);
  vec3 nightCol = mix(vec3(0.04, 0.08, 0.18), vec3(0.01, 0.02, 0.06), t);
  vec3 col = mix(nightCol, dayCol, uDay);

  vec2 uv = d.xz / (abs(d.y) + 0.35);
  float c = fbm(uv * 1.3 + vec2(uTime * 0.01, 0.0));
  c = smoothstep(0.48, 0.78, c) * smoothstep(0.0, 0.22, d.y);
  vec3 cloudCol = mix(vec3(0.07, 0.09, 0.17), vec3(1.0), uDay);
  col = mix(col, cloudCol, c * uCloud);

  gl_FragColor = vec4(col, 1.0);
}`

function SkyDome({ dayFactor }) {
    const mesh = useRef()
    const uniforms = useMemo(() => ({ uDay: { value: 1 }, uTime: { value: 0 }, uCloud: { value: CLOUD_AMOUNT } }), [])
    useFrame((state) => {
        if (mesh.current) mesh.current.position.copy(state.camera.position)
        uniforms.uDay.value = dayFactor
        uniforms.uTime.value = state.clock.elapsedTime
    })
    return (
        <mesh ref={mesh} renderOrder={-1} frustumCulled={false}>
            <sphereGeometry args={[400, 48, 32]} />
            <shaderMaterial uniforms={uniforms} vertexShader={SKY_VERT} fragmentShader={SKY_FRAG}
                            side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
        </mesh>
    )
}

const SKYIMG_FRAG = `
varying vec3 vDir;
uniform sampler2D uMap;
uniform float uDay;
uniform float uTiles;
uniform float uCurve;
void main(){
  vec3 d = normalize(vDir);
  float u = (atan(d.z, d.x) / 6.2831853 + 0.5) * uTiles;
  u = abs(fract(u * 0.5) * 2.0 - 1.0);
  float v = clamp(pow(abs(d.y), uCurve), 0.0, 1.0);
  vec3 col = texture2D(uMap, vec2(u, v)).rgb;
  col *= mix(vec3(0.05, 0.08, 0.18), vec3(1.0), uDay);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

function SkyImage({ dayFactor }) {
    const mesh = useRef()
    const tex = useLoader(THREE.TextureLoader, SKY_IMAGE)
    useMemo(() => {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 8
        tex.needsUpdate = true
    }, [tex])
    const uniforms = useMemo(() => ({
        uMap: { value: tex }, uDay: { value: 1 }, uTiles: { value: SKY_TILES }, uCurve: { value: SKY_CURVE },
    }), [tex])
    useFrame((state) => {
        if (mesh.current) mesh.current.position.copy(state.camera.position)
        uniforms.uDay.value = dayFactor
    })
    return (
        <mesh ref={mesh} renderOrder={-1} frustumCulled={false}>
            <sphereGeometry args={[400, 64, 48]} />
            <shaderMaterial uniforms={uniforms} vertexShader={SKY_VERT} fragmentShader={SKYIMG_FRAG}
                            side={THREE.BackSide} depthWrite={false} fog={false} toneMapped={false} />
        </mesh>
    )
}

function SkyBox({ dayFactor }) {
    const scene = useThree((s) => s.scene)
    const [tex, setTex] = useState(null)

    useEffect(() => {
        let cancelled = false
        let made = null
        const loader = new THREE.ImageLoader()
        Promise.all(SKYBOX_FILES.map((f) => new Promise((res, rej) => loader.load(SKYBOX_PATH + f, res, undefined, rej))))
            .then((imgs) => {
                if (cancelled) return
                const faces = imgs.map((img) => {
                    const size = Math.min(img.width, 2048)
                    const c = document.createElement('canvas')
                    c.width = c.height = size
                    const cx = Math.round(img.width * SKYBOX_EDGE_CROP)
                    const cy = Math.round(img.height * SKYBOX_EDGE_CROP)
                    c.getContext('2d').drawImage(img, cx, cy, img.width - cx * 2, img.height - cy * 2, 0, 0, size, size)
                    return c
                })
                made = new THREE.CubeTexture(faces)
                made.colorSpace = THREE.SRGBColorSpace
                made.generateMipmaps = false
                made.minFilter = THREE.LinearFilter
                made.magFilter = THREE.LinearFilter
                made.needsUpdate = true
                setTex(made)
            })
            .catch(() => {})
        return () => { cancelled = true; if (made) made.dispose() }
    }, [])

    useLayoutEffect(() => {
        if (!tex) return undefined
        scene.background = tex
        scene.backgroundBlurriness = SKYBOX_BLUR
        return () => { scene.background = null }
    }, [scene, tex])

    useLayoutEffect(() => {
        scene.backgroundIntensity = SKYBOX_NIGHT_BRIGHTNESS + (1 - SKYBOX_NIGHT_BRIGHTNESS) * dayFactor
    }, [scene, dayFactor])
    return null
}

function SkyFog({ sky, fog }) {
    const scene = useThree((s) => s.scene)
    useLayoutEffect(() => {
        if (!scene.background) scene.background = new THREE.Color()
        if (scene.background.isColor) scene.background.set(sky)
        if (!scene.fog) scene.fog = new THREE.Fog(fog, 55, 130)
        scene.fog.color.set(fog)
    }, [scene, sky, fog])
    return null
}

function useSmoothTime(target) {
    const [t, setT] = useState(target)
    const cur = useRef(target)
    useEffect(() => {
        const from = cur.current
        const delta = ((target - from + 36) % 24) - 12
        if (Math.abs(delta) < 1e-4) return undefined
        const start = performance.now()
        const dur = 1000
        let raf = 0
        let last = 0
        const step = (now) => {
            const k = Math.min(1, (now - start) / dur)
            cur.current = (((from + delta * k) % 24) + 24) % 24
            if (k === 1 || now - last > 120) { last = now; setT(cur.current) }
            if (k < 1) raf = requestAnimationFrame(step)
        }
        raf = requestAnimationFrame(step)
        return () => cancelAnimationFrame(raf)
    }, [target])
    return t
}

const StudioEnv = memo(function StudioEnv() {
    return (
        <Environment resolution={64}>
            <Lightformer form="rect" intensity={1.6} color="#dbeafe" position={[0, 10, -12]} scale={[40, 8, 1]} />
            <Lightformer form="rect" intensity={1.2} color="#fff1d6" position={[14, 6, 10]} scale={[16, 6, 1]} />
            <Lightformer form="rect" intensity={0.8} color="#7dd3fc" position={[-14, 5, 8]} scale={[16, 5, 1]} />
            <Lightformer form="rect" intensity={0.6} color="#ffffff" position={[0, 14, 0]} scale={[30, 30, 1]} />
        </Environment>
    )
})

// Scroll drives the camera until the city is fully open, then OrbitControls takes over
function CameraRig({ progress, immersive }) {
    const first = useRef(true)
    const s = useMemo(() => new THREE.Spherical(), [])
    useFrame(({ camera, controls }, dt) => {
        if (immersive) return
        const t = THREE.MathUtils.smoothstep(progress.get(), 0, 0.92)
        const k = first.current ? 1 : 1 - Math.exp(-5 * dt)
        first.current = false
        s.setFromVector3(camera.position)
        s.radius += (THREE.MathUtils.lerp(62, 43.6, t) - s.radius) * k
        s.phi += (THREE.MathUtils.lerp(0.72, 1.07, t) - s.phi) * k
        const turn = THREE.MathUtils.lerp(0.1, Math.PI / 4, t) - s.theta
        s.theta += Math.atan2(Math.sin(turn), Math.cos(turn)) * k
        camera.position.setFromSpherical(s)
        controls?.target.lerp(new THREE.Vector3(), k)
        camera.lookAt(0, 0, 0)
    })
    return null
}

// Opens the dashboard only when the user keeps zooming out at the far limit
function ZoomExit({ immersive, onExit }) {
    const { gl, camera, controls } = useThree()
    const exitRef = useRef(onExit)
    exitRef.current = onExit
    useEffect(() => {
        if (!immersive || !controls) return undefined
        const el = gl.domElement
        const far = () => camera.position.distanceTo(controls.target) > 64
        let pinch = false
        const wheel = (e) => { if (e.deltaY > 0 && far()) exitRef.current?.() }
        const start = (e) => { if (e.touches.length === 2) pinch = true }
        const end = (e) => {
            if (e.touches.length) return
            if (pinch && far()) exitRef.current?.()
            pinch = false
        }
        el.addEventListener('wheel', wheel)
        el.addEventListener('touchstart', start)
        el.addEventListener('touchend', end)
        return () => {
            el.removeEventListener('wheel', wheel)
            el.removeEventListener('touchstart', start)
            el.removeEventListener('touchend', end)
        }
    }, [immersive, gl, camera, controls])
    return null
}

export default function CityScene({ lights, incidents = [], selectedId, onSelect, timeOfDay: timeOfDayTarget = 21.5, progress, immersive = true, onExit }) {
    const timeOfDay = useSmoothTime(timeOfDayTarget)
    const lightById = useMemo(() => Object.fromEntries(lights.map((l) => [l.id, l])), [lights])
    const signalsRef = useRef({})
    signalsRef.current = lightById
    const hasActiveIncident = incidents.some((inc) => inc.status !== 'RESOLVED')

    const dayFactor = getDaylightFactor(timeOfDay)
    const nightFactor = 1 - dayFactor

    const h = ((timeOfDay % 24) + 24) % 24
    const sunA = ((h - 6) / 12) * Math.PI
    const sunElev = Math.sin(sunA)
    const sunLight = [-Math.cos(sunA) * 40, Math.max(sunElev, 0.22) * 40, 18]
    const nightLight = [18, 28, 12]
    const lightPos = sunLight.map((v, i) => v * dayFactor + nightLight[i] * (1 - dayFactor))
    const sunTint = mixHex('#ff8a3d', '#fff1d2', Math.max(0, sunElev) * 2.0)
    const lightColor = mixHex('#bcd4ff', sunTint, Math.min(1, dayFactor * 1.3))

    const skyColor = useMemo(() => mixHex('#0a1126', '#8ec5f7', dayFactor), [dayFactor])
    const fogColor = useMemo(() => mixHex('#0a1126', '#d6e8fa', dayFactor), [dayFactor])

    const common = { selectedId, onSelect, nightFactor }

    return (
        <Canvas
            shadows="soft"
            dpr={[1, 1.75]}
            camera={{ position: [27, 21, 27], fov: 38 }}
            onPointerMissed={() => onSelect(null)}
            gl={{
                antialias: false,
                powerPreference: 'high-performance',
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.0 + dayFactor * 0.15,
            }}
        >
            <SkyFog sky={skyColor} fog={fogColor} />

            {SKY_MODE === 'image' ? (
                <ModelSlot id={SKY_IMAGE} fallback={<SkyDome dayFactor={dayFactor} />}>
                    <SkyImage dayFactor={dayFactor} />
                </ModelSlot>
            ) : SKY_MODE === 'png' ? (
                <Suspense fallback={null}>
                    <SkyBox dayFactor={dayFactor} />
                </Suspense>
            ) : (
                <SkyDome dayFactor={dayFactor} />
            )}
            {SKY_EXTRAS && <NightStars nightFactor={nightFactor} />}
            {SKY_EXTRAS && <Moon nightFactor={nightFactor} />}

            <StudioEnv />
            <EnvIntensity value={0.2 + dayFactor * 0.55} />

            <ambientLight intensity={0.35 + dayFactor * 0.15} />

            <hemisphereLight args={[
                mixHex('#6aa9ff', '#cfe6ff', dayFactor),
                mixHex('#1a2238', '#8a7a5a', dayFactor),
                0.5 + dayFactor * 0.4,
            ]} />

            <directionalLight
                position={lightPos}
                intensity={1.0 + dayFactor * 2.2}
                color={lightColor}
                castShadow
                shadow-mapSize={[4096, 4096]}
                shadow-camera-left={-30}
                shadow-camera-right={30}
                shadow-camera-top={30}
                shadow-camera-bottom={-30}
                shadow-camera-near={1}
                shadow-camera-far={140}
                shadow-bias={-0.0003}
                shadow-normalBias={0.04}
                shadow-radius={3}
            />

            <directionalLight position={[-24, 16, -22]} intensity={0.35 + dayFactor * 0.25} color="#a8c8ff" />

            <pointLight position={[-20, 6, -14]} intensity={90 * (0.05 + 0.95 * nightFactor)} color="#22d3ee" distance={50} />
            <pointLight position={[22, 6, 16]} intensity={70 * (0.05 + 0.95 * nightFactor)} color="#3b82f6" distance={50} />
            <HoverLight />
            <ZoomExit immersive={immersive} onExit={onExit} />
            {progress && <CameraRig progress={progress} immersive={immersive} />}

            {ENDLESS_GROUND && <EndlessGround day={dayFactor} />}
            <Ground day={dayFactor} />
            <Roads day={dayFactor} />
            <BoundaryFence />
            <HospitalGarden />

            <StreetProps />

            {LAYOUT.map((item) => {
                switch (item.type) {
                    case 'residential': return <House key={item.id} item={item} {...common} />
                    case 'commercial': return <Tower key={item.id} item={item} {...common} />
                    case 'power': return <PowerStation key={item.id} item={item} {...common} />
                    case 'water': return <WaterFacility key={item.id} item={item} {...common} />
                    case 'hospital': return <Hospital key={item.id} item={item} {...common} />
                    case 'park': return <Park key={item.id} item={item} {...common} />
                    case 'streetlight': return <Streetlight key={item.id} item={item} {...common} />
                    default: return null
                }
            })}

            {Object.keys(LIGHT_POS).map((id) => (
                <TrafficLightMesh key={id} id={id} light={lightById[id]} {...common} />
            ))}

            <Cars signalsRef={signalsRef} hasActiveIncident={hasActiveIncident} nightFactor={nightFactor} />
            <HumanCrowd nightFactor={nightFactor} />
            <PowerStationSteam nightFactor={nightFactor} />
            <IncidentLayer incidents={incidents} selectedId={selectedId} onSelect={onSelect} />

            <EffectComposer multisampling={0}>
                <Bloom intensity={0.35 + nightFactor * 0.8} luminanceThreshold={0.9 + dayFactor * 0.25} luminanceSmoothing={0.25} mipmapBlur radius={0.75} />
                <HueSaturation saturation={0.12 + dayFactor * 0.1} />
                <BrightnessContrast brightness={0.03 + dayFactor * 0.02} contrast={0.14} />
                <Vignette eskil={false} offset={0.3} darkness={0.45 + nightFactor * 0.3} />
                <SMAA />
            </EffectComposer>

            <OrbitControls
                enableDamping
                maxPolarAngle={Math.PI / 2.15}
                minDistance={8}
                maxDistance={65}
                makeDefault
                enabled={immersive}
                autoRotate={immersive && !selectedId}
                autoRotateSpeed={0.3}
            />
        </Canvas>
    )
}