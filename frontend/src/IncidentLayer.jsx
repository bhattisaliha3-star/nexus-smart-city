import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import FireEffect from './FireEffect.jsx'
import FireSmoke from './FireSmoke.jsx'

const COLOR = { ACCIDENT: '#f97316', FIRE: '#ef4444', POWER_OUTAGE: '#facc15' }
const LABEL = { ACCIDENT: 'Accident', FIRE: 'Fire', POWER_OUTAGE: 'Power Outage' }

let _roadGlowTex = null
function getRoadGlowTex() {
    if (_roadGlowTex) return _roadGlowTex
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    grd.addColorStop(0.0, 'rgba(255, 220, 140, 0.9)')
    grd.addColorStop(0.35, 'rgba(255, 115, 29, 0.55)')
    grd.addColorStop(0.7, 'rgba(239, 68, 68, 0.16)')
    grd.addColorStop(1.0, 'rgba(239, 68, 68, 0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    _roadGlowTex = new THREE.CanvasTexture(c)
    _roadGlowTex.colorSpace = THREE.SRGBColorSpace
    return _roadGlowTex
}

function makePath(route) {
    const segs = []
    let total = 0
    for (let i = 1; i < route.length; i++) {
        const [x0, z0] = route[i - 1]
        const [x1, z1] = route[i]
        const len = Math.abs(x1 - x0) + Math.abs(z1 - z0)
        segs.push({ x0, z0, x1, z1, len })
        total += len
    }
    return { segs, total }
}

function pointAt(path, t) {
    let d = t * path.total
    for (const s of path.segs) {
        if (s.len === 0) continue
        if (d <= s.len) {
            const f = d / s.len
            return {
                x: s.x0 + (s.x1 - s.x0) * f,
                z: s.z0 + (s.z1 - s.z0) * f,
                angle: -Math.atan2(s.z1 - s.z0, s.x1 - s.x0),
            }
        }
        d -= s.len
    }
    const last = path.segs[path.segs.length - 1]
    return last ? { x: last.x1, z: last.z1, angle: -Math.atan2(last.z1 - last.z0, last.x1 - last.x0) } : null
}

// Soft radial light spill on the road + flickering pointLight
function FireGlow() {
    const light = useRef()
    const spill = useRef()
    const glowTex = useMemo(getRoadGlowTex, [])

    useFrame((state) => {
        const t = state.clock.elapsedTime
        const pulse = 1 + Math.sin(t * 17) * 0.15 + Math.sin(t * 29) * 0.09
        if (light.current) light.current.intensity = 9 * pulse
        if (spill.current) {
            spill.current.material.opacity = 0.65 * pulse
            spill.current.scale.setScalar(0.95 + 0.08 * pulse)
        }
    })

    return (
        <group>
            <pointLight ref={light} position={[0, 1.05, 0]} color="#ff7b29" intensity={9} distance={10} decay={2} />
            <mesh ref={spill} position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} renderOrder={4} raycast={() => null}>
                <planeGeometry args={[3.2, 3.2]} />
                <meshBasicMaterial
                    map={glowTex}
                    transparent
                    opacity={0.65}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                    toneMapped={false}
                />
            </mesh>
        </group>
    )
}

// Crisp rising embers & sparks above the fire
function FireEmbers() {
    const count = 18
    const refs = useRef([])
    const sparks = useMemo(
        () =>
            Array.from({ length: count }, (_, i) => ({
                phase: (i * 0.37) % 1,
                speed: 0.8 + (i % 5) * 0.15,
                radius: 0.1 + (i % 4) * 0.11,
                angle: i * 1.9,
                swirl: (i % 2 === 0 ? 1 : -1) * (1.8 + (i % 3) * 0.7),
                size: 0.032 + (i % 3) * 0.014,
            })),
        []
    )

    useFrame((state) => {
        const t = state.clock.elapsedTime
        for (let i = 0; i < count; i++) {
            const m = refs.current[i]
            if (!m) continue
            const s = sparks[i]
            const life = (t * s.speed + s.phase) % 1
            const ang = s.angle + life * s.swirl
            const r = s.radius * (0.35 + life * 1.15)
            m.position.set(Math.cos(ang) * r, 0.25 + life * 2.3, Math.sin(ang) * r)
            const fade = Math.sin(Math.PI * life)
            m.scale.setScalar(fade)
            m.material.opacity = fade * 0.95
        }
    })

    return (
        <group>
            {sparks.map((s, i) => (
                <mesh key={i} ref={(el) => { refs.current[i] = el }} raycast={() => null}>
                    <sphereGeometry args={[s.size, 8, 8]} />
                    <meshBasicMaterial color="#fdba74" transparent opacity={0} depthWrite={false} toneMapped={false} />
                </mesh>
            ))}
        </group>
    )
}

// High-visibility crash scene: collided cars, pulsing hazard + strobe beacon, glowing road flares, and hood smoke
function AccidentScene() {
    const hazardRef = useRef()
    const beaconRef = useRef()
    const lightRef = useRef()
    const spillRef = useRef()
    const smokeRefs = useRef([])
    const glowTex = useMemo(getRoadGlowTex, [])

    const wisps = useMemo(
        () => [
            { phase: 0.0, ox: -0.18, oz: -0.12 },
            { phase: 0.33, ox: -0.1, oz: -0.05 },
            { phase: 0.66, ox: -0.22, oz: -0.18 },
        ],
        []
    )

    useFrame((state) => {
        const t = state.clock.elapsedTime
        const blink = Math.sin(t * 11) > 0
        const strobe = Math.sin(t * 16)

        if (hazardRef.current) {
            hazardRef.current.emissiveIntensity = blink ? 7 : 0.3
        }
        if (beaconRef.current) {
            const isRed = strobe > 0
            beaconRef.current.color.set(isRed ? '#ef4444' : '#f97316')
            beaconRef.current.emissive.set(isRed ? '#ef4444' : '#f97316')
            beaconRef.current.emissiveIntensity = 5 + Math.abs(strobe) * 4
        }
        if (lightRef.current) {
            lightRef.current.intensity = blink ? 7.5 : 2.5
            lightRef.current.color.set(strobe > 0 ? '#ff5722' : '#ff9800')
        }
        if (spillRef.current) {
            spillRef.current.material.opacity = blink ? 0.55 : 0.25
        }

        // Light engine smoke rising from the crashed hood
        for (let i = 0; i < wisps.length; i++) {
            const m = smokeRefs.current[i]
            if (!m) continue
            const w = wisps[i]
            const life = (t * 0.45 + w.phase) % 1
            m.position.set(w.ox + Math.sin(t * 2 + i) * 0.08, 0.3 + life * 1.35, w.oz)
            const s = 0.6 + life * 1.4
            m.scale.setScalar(s)
            m.material.opacity = Math.sin(Math.PI * life) * 0.35
        }
    })

    return (
        <group>
            {/* Soft amber-red hazard pool on the road (no hard ring) */}
            <pointLight ref={lightRef} position={[0, 0.9, 0]} color="#ff7b29" intensity={6} distance={8.5} decay={2} />
            <mesh ref={spillRef} position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} renderOrder={4} raycast={() => null}>
                <planeGeometry args={[3.1, 3.1]} />
                <meshBasicMaterial
                    map={glowTex}
                    color="#fb923c"
                    transparent
                    opacity={0.45}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                    toneMapped={false}
                />
            </mesh>

            {/* Damaged Car 1 (angled in collision) */}
            <group position={[-0.28, 0.08, -0.18]} rotation-y={0.55}>
                <mesh position={[0, 0.1, 0]} castShadow>
                    <boxGeometry args={[0.92, 0.2, 0.44]} />
                    <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.35} />
                </mesh>
                <mesh position={[-0.06, 0.24, 0]}>
                    <boxGeometry args={[0.48, 0.16, 0.38]} />
                    <meshStandardMaterial color="#0f172a" />
                </mesh>
                {/* Flashing front/rear hazard bar */}
                <mesh position={[0.45, 0.12, 0]}>
                    <boxGeometry args={[0.05, 0.08, 0.38]} />
                    <meshStandardMaterial ref={hazardRef} color="#f97316" emissive="#f97316" emissiveIntensity={6} toneMapped={false} />
                </mesh>
                {/* Roof emergency beacon so it's readable from above */}
                <mesh position={[-0.06, 0.35, 0]}>
                    <cylinderGeometry args={[0.07, 0.08, 0.06, 12]} />
                    <meshStandardMaterial ref={beaconRef} color="#ef4444" emissive="#ef4444" emissiveIntensity={7} toneMapped={false} />
                </mesh>
            </group>

            {/* Damaged Car 2 (T-boned / spun out) */}
            <group position={[0.32, 0.08, 0.2]} rotation-y={-1.05}>
                <mesh position={[0, 0.1, 0]} castShadow>
                    <boxGeometry args={[0.92, 0.2, 0.44]} />
                    <meshStandardMaterial color="#f43f5e" metalness={0.55} roughness={0.35} />
                </mesh>
                <mesh position={[-0.06, 0.24, 0]}>
                    <boxGeometry args={[0.48, 0.16, 0.38]} />
                    <meshStandardMaterial color="#0f172a" />
                </mesh>
                {/* Broken headlights still glowing */}
                <mesh position={[0.45, 0.12, 0.12]}>
                    <boxGeometry args={[0.04, 0.06, 0.1]} />
                    <meshStandardMaterial color="#fef08a" emissive="#fef08a" emissiveIntensity={5} toneMapped={false} />
                </mesh>
            </group>

            {/* Glowing Traffic Cones + Road Flares */}
            {[
                [-0.78, 0.52],
                [0.78, -0.52],
                [-0.68, -0.58],
                [0.68, 0.58],
            ].map(([cx, cz], i) => (
                <group key={i} position={[cx, 0.1, cz]}>
                    <mesh>
                        <coneGeometry args={[0.08, 0.24, 8]} />
                        <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={2.8} toneMapped={false} />
                    </mesh>
                    <mesh position={[0, -0.07, 0]}>
                        <sphereGeometry args={[0.045, 8, 8]} />
                        <meshBasicMaterial color="#fb923c" toneMapped={false} />
                    </mesh>
                </group>
            ))}

            {/* Light engine smoke wisps */}
            {wisps.map((_, i) => (
                <mesh key={i} ref={(el) => { smokeRefs.current[i] = el }} raycast={() => null}>
                    <sphereGeometry args={[0.16, 10, 10]} />
                    <meshBasicMaterial color="#cbd5e1" transparent opacity={0} depthWrite={false} />
                </mesh>
            ))}
        </group>
    )
}

function IncidentHoverCard({ inc, accent }) {
    const title = inc.title || inc.name || LABEL[inc.type] || 'Incident'
    const statusText = (inc.status || 'ACTIVE').replaceAll('_', ' ')

    return (
        <Html position={[0, inc.type === 'FIRE' ? 2.5 : 1.55, 0]} center distanceFactor={18} zIndexRange={[25, 0]} style={{ pointerEvents: 'none' }}>
            <div
                className="flex min-w-[148px] flex-col gap-1 whitespace-nowrap rounded-xl border bg-slate-950/85 px-3 py-2 text-left shadow-xl backdrop-blur-md"
                style={{ borderColor: `${accent}66`, boxShadow: `0 0 22px ${accent}33` }}
            >
                <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
                        {LABEL[inc.type] || inc.type}
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                        {inc.id}
                    </span>
                </div>
                <div className="text-[11px] font-medium text-white">
                    {title}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[9px] uppercase tracking-wider text-slate-300">
                    <span>Status</span>
                    <span className="font-mono text-white/90">{statusText}</span>
                </div>
            </div>
        </Html>
    )
}

function Marker({ inc, selectedId, onSelect }) {
    const [hover, setHover] = useState(false)
    const accent = COLOR[inc.type] || '#f97316'
    const selected = selectedId === inc.id

    return (
        <group
            position={[inc.x, 0.16, inc.z]}
            onClick={onSelect ? (e) => { e.stopPropagation(); onSelect({ kind: 'incident', ...inc }) } : undefined}
            onPointerOver={(e) => {
                e.stopPropagation()
                setHover(true)
                document.body.style.cursor = onSelect ? 'pointer' : 'auto'
            }}
            onPointerOut={() => {
                setHover(false)
                document.body.style.cursor = 'auto'
            }}
        >
            <mesh position={[0, 0.65, 0]}>
                <cylinderGeometry args={[1.05, 1.05, 1.3, 16]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {inc.type === 'FIRE' && (
                <>
                    <FireEffect size={1.45} />
                    <FireSmoke size={1.3} />
                    <FireEmbers />
                    <FireGlow />
                </>
            )}
            {inc.type === 'ACCIDENT' && <AccidentScene />}

            {(hover || selected) && <IncidentHoverCard inc={inc} accent={accent} />}
        </group>
    )
}

function Ambulance({ inc }) {
    const group = useRef()
    const red = useRef()
    const blue = useRef()
    const shown = useRef(0)
    const routeKey = JSON.stringify(inc.route)
    const path = useMemo(() => makePath(inc.route), [routeKey]) // eslint-disable-line react-hooks/exhaustive-deps

    useFrame((state, delta) => {
        shown.current += (inc.progress - shown.current) * Math.min(1, delta * 2.5)
        const p = pointAt(path, shown.current)
        if (group.current && p) {
            group.current.position.set(p.x, 0.14, p.z)
            group.current.rotation.y = p.angle
        }
        const flip = Math.sin(state.clock.elapsedTime * 14) > 0
        if (red.current) red.current.emissiveIntensity = flip ? 7 : 0.3
        if (blue.current) blue.current.emissiveIntensity = flip ? 0.3 : 7
    })

    return (
        <group ref={group}>
            {/* 4 Wheels */}
            {[-0.31, 0.31].flatMap((wx) =>
                [-0.23, 0.23].map((wz, wi) => (
                    <mesh key={`${wx}${wi}`} position={[wx, 0.08, wz]} rotation-x={Math.PI / 2}>
                        <cylinderGeometry args={[0.08, 0.08, 0.06, 12]} />
                        <meshStandardMaterial color="#0f172a" roughness={0.9} />
                    </mesh>
                ))
            )}
            {/* Main Emergency Box */}
            <mesh position={[-0.12, 0.24, 0]} castShadow>
                <boxGeometry args={[0.72, 0.28, 0.46]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            {/* Red Medical Stripe */}
            <mesh position={[-0.12, 0.22, 0]}>
                <boxGeometry args={[0.73, 0.05, 0.47]} />
                <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.2} />
            </mesh>
            {/* Cab & Windshield */}
            <mesh position={[0.34, 0.21, 0]} castShadow>
                <boxGeometry args={[0.24, 0.22, 0.42]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            <mesh position={[0.45, 0.23, 0]} rotation-z={-0.2}>
                <boxGeometry args={[0.04, 0.14, 0.38]} />
                <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.15} />
            </mesh>
            {/* Dual Flashing Lightbars */}
            <mesh position={[0.24, 0.36, 0.1]}>
                <boxGeometry args={[0.1, 0.06, 0.12]} />
                <meshStandardMaterial ref={red} color="#ef4444" emissive="#ef4444" emissiveIntensity={5} toneMapped={false} />
            </mesh>
            <mesh position={[0.24, 0.36, -0.1]}>
                <boxGeometry args={[0.1, 0.06, 0.12]} />
                <meshStandardMaterial ref={blue} color="#3b82f6" emissive="#3b82f6" emissiveIntensity={5} toneMapped={false} />
            </mesh>
            {/* Headlights */}
            {[-0.14, 0.14].map((hz) => (
                <mesh key={hz} position={[0.47, 0.14, hz]}>
                    <boxGeometry args={[0.03, 0.05, 0.09]} />
                    <meshStandardMaterial color="#fef9c3" emissive="#fef9c3" emissiveIntensity={4} toneMapped={false} />
                </mesh>
            ))}
        </group>
    )
}

export default function IncidentLayer({ incidents = [], selectedId, onSelect }) {
    return (
        <group>
            {incidents.map((inc) => (
                <group key={inc.id}>
                    <Marker inc={inc} selectedId={selectedId} onSelect={onSelect} />
                    {inc.route?.length > 0 && (inc.status === 'RESPONDING' || inc.status === 'ON_SCENE') && (
                        <Ambulance inc={inc} />
                    )}
                </group>
            ))}
        </group>
    )
}