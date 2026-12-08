import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

// fence line sits just inside the glowing cyan edge of the slab (slab is 38 x 30)
const HX = 18.8
const HZ = 14.8
const GATE = 1.6          // half-width of each road opening
const TOP = 0.1           // top of the ground slab
const SPACING = 4         // distance between pillars
const BAR_GAP = 0.3       // distance between iron bars

// each side: which axis it runs along, where it sits, and where the roads leave the city
const SIDES = [
    { axis: 'x', fixed: -HZ, from: -HX, to: HX, gaps: [-6, 6] },
    { axis: 'x', fixed: HZ, from: -HX, to: HX, gaps: [-6, 6] },
    { axis: 'z', fixed: -HX, from: -HZ, to: HZ, gaps: [0] },
    { axis: 'z', fixed: HX, from: -HZ, to: HZ, gaps: [0] },
]

function buildFence() {
    const pillars = []
    const bars = []
    const pieces = []   // wall + rails between two pillars
    for (const side of SIDES) {
        // split the side into solid runs, skipping the road openings
        const runs = []
        let start = side.from
        for (const g of side.gaps) {
            runs.push([start, g - GATE])
            start = g + GATE
        }
        runs.push([start, side.to])

        for (const [a, b] of runs) {
            const n = Math.max(1, Math.ceil((b - a) / SPACING))
            const step = (b - a) / n
            const at = (t) => (side.axis === 'x' ? { x: t, z: side.fixed } : { x: side.fixed, z: t })
            for (let i = 0; i <= n; i++) pillars.push(at(a + i * step))
            for (let i = 0; i < n; i++) {
                const p0 = a + i * step
                const mid = at(p0 + step / 2)
                pieces.push({ ...mid, len: step - 0.38, rot: side.axis === 'z' ? Math.PI / 2 : 0 })
                for (let t = p0 + 0.3; t < p0 + step - 0.25; t += BAR_GAP) bars.push(at(t))
            }
        }
    }
    return { pillars, bars, pieces }
}

export default function BoundaryFence() {
    const { pillars, bars, pieces } = useMemo(buildFence, [])
    const pillarRef = useRef()
    const capRef = useRef()
    const barRef = useRef()

    useLayoutEffect(() => {
        const d = new THREE.Object3D()
        pillars.forEach((p, i) => {
            d.position.set(p.x, TOP + 0.65, p.z); d.updateMatrix(); pillarRef.current.setMatrixAt(i, d.matrix)
            d.position.set(p.x, TOP + 1.36, p.z); d.updateMatrix(); capRef.current.setMatrixAt(i, d.matrix)
        })
        bars.forEach((p, i) => {
            d.position.set(p.x, TOP + 0.75, p.z); d.updateMatrix(); barRef.current.setMatrixAt(i, d.matrix)
        })
        pillarRef.current.instanceMatrix.needsUpdate = true
        capRef.current.instanceMatrix.needsUpdate = true
        barRef.current.instanceMatrix.needsUpdate = true
    }, [pillars, bars])

    return (
        <group>
            {/* concrete base + top and bottom rails between pillars */}
            {pieces.map((p, i) => (
                <group key={i} position={[p.x, TOP, p.z]} rotation-y={p.rot}>
                    <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
                        <boxGeometry args={[p.len, 0.3, 0.34]} />
                        <meshStandardMaterial color="#9ca3ad" roughness={0.9} />
                    </mesh>
                    <mesh position={[0, 0.42, 0]}>
                        <boxGeometry args={[p.len, 0.05, 0.05]} />
                        <meshStandardMaterial color="#1f2430" metalness={0.6} roughness={0.4} />
                    </mesh>
                    <mesh position={[0, 1.12, 0]}>
                        <boxGeometry args={[p.len, 0.05, 0.05]} />
                        <meshStandardMaterial color="#1f2430" metalness={0.6} roughness={0.4} />
                    </mesh>
                </group>
            ))}

            {/* iron bars (one instanced mesh = cheap) */}
            <instancedMesh key={`b${bars.length}`} ref={barRef} args={[null, null, bars.length]}>
                <boxGeometry args={[0.04, 0.78, 0.04]} />
                <meshStandardMaterial color="#1f2430" metalness={0.6} roughness={0.4} />
            </instancedMesh>

            {/* sandstone pillars + caps */}
            <instancedMesh key={`p${pillars.length}`} ref={pillarRef} args={[null, null, pillars.length]} castShadow receiveShadow>
                <boxGeometry args={[0.38, 1.3, 0.38]} />
                <meshStandardMaterial color="#c9b48a" roughness={0.85} />
            </instancedMesh>
            <instancedMesh key={`c${pillars.length}`} ref={capRef} args={[null, null, pillars.length]} castShadow>
                <boxGeometry args={[0.52, 0.12, 0.52]} />
                <meshStandardMaterial color="#d8c59d" roughness={0.85} />
            </instancedMesh>
        </group>
    )
}