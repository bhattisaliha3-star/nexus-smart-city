import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

const BASE_Y = 0.12

const COLORS = {
    courtyard: '#26354d',
    grass: '#6fb53d',
    grassEdge: '#5b9c30',
    curb: '#d6d1c4',
    path: '#e2ddd0',
    hedge: '#549934',
    bush: '#46872a',
}

export default function HospitalGarden() {
    const hedgeGeo = useMemo(() => {
        const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2)
        const pos = g.attributes.position
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i)
            const s = y > 0 ? 0.85 : 1.02
            pos.setXYZ(i, pos.getX(i) * s, y, pos.getZ(i) * s)
        }
        g.computeVertexNormals()
        return g
    }, [])

    useEffect(() => () => hedgeGeo.dispose(), [hedgeGeo])

    const outerCurbs = [
        { pos: [0, 0.05, 4.32], size: [8.64, 0.1, 0.14], rot: 0 },
        { pos: [0, 0.05, -4.32], size: [8.64, 0.1, 0.14], rot: 0 },
        { pos: [-4.32, 0.05, 0], size: [0.14, 0.1, 8.5], rot: 0 },
        { pos: [4.32, 0.05, 0], size: [0.14, 0.1, 8.5], rot: 0 },
    ]

    const grassBeds = [
        // Front left & right of entrance path
        { pos: [-2.35, 0.04, 3.65], size: [3.4, 0.08, 1.18] },
        { pos: [2.35, 0.04, 3.65], size: [3.4, 0.08, 1.18] },
        // Back strip
        { pos: [0, 0.04, -3.65], size: [8.3, 0.08, 1.18] },
        // Left & right strips
        { pos: [-3.68, 0.04, 0], size: [1.14, 0.08, 5.9] },
        { pos: [3.68, 0.04, 0], size: [1.14, 0.08, 5.9] },
    ]

    const hedges = [
        { pos: [-2.35, 0.24, 3.65], scale: [2.6, 0.32, 0.32], rot: 0 },
        { pos: [2.35, 0.24, 3.65], scale: [2.6, 0.32, 0.32], rot: 0 },
        { pos: [-2.05, 0.24, -3.65], scale: [3.0, 0.32, 0.32], rot: 0 },
        { pos: [2.05, 0.24, -3.65], scale: [3.0, 0.32, 0.32], rot: 0 },
        { pos: [-3.68, 0.24, -1.45], scale: [0.32, 0.32, 2.2], rot: 0 },
        { pos: [-3.68, 0.24, 1.45], scale: [0.32, 0.32, 2.2], rot: 0 },
        { pos: [3.68, 0.24, -1.45], scale: [0.32, 0.32, 2.2], rot: 0 },
        { pos: [3.68, 0.24, 1.45], scale: [0.32, 0.32, 2.2], rot: 0 },
    ]

    const bushes = [
        [-0.72, 0.18, 3.82, 0.75],
        [0.72, 0.18, 3.82, 0.75],
        [-3.82, 0.18, 2.75, 0.8],
        [3.82, 0.18, 2.75, 0.8],
        [-3.82, 0.18, -2.75, 0.8],
        [3.82, 0.18, -2.75, 0.8],
    ]

    return (
        <group position={[0, BASE_Y, 6.5]}>
            {/* Unified courtyard floor so the building sits on a finished ground */}
            <mesh position={[0, 0.015, 0]} receiveShadow>
                <boxGeometry args={[8.6, 0.03, 8.6]} />
                <meshStandardMaterial color={COLORS.courtyard} roughness={0.85} />
            </mesh>

            {/* Front walkway from outer curb to hospital entrance */}
            <mesh position={[0, 0.045, 2.85]} receiveShadow>
                <boxGeometry args={[1.15, 0.04, 2.75]} />
                <meshStandardMaterial color={COLORS.path} roughness={0.9} />
            </mesh>

            {/* Outer curbs */}
            {outerCurbs.map((c, i) => (
                <mesh key={`c-${i}`} position={c.pos} rotation-y={c.rot} castShadow receiveShadow>
                    <boxGeometry args={c.size} />
                    <meshStandardMaterial color={COLORS.curb} roughness={0.85} />
                </mesh>
            ))}

            {/* Grass strips */}
            {grassBeds.map((g, i) => (
                <mesh key={`g-${i}`} position={g.pos} receiveShadow>
                    <boxGeometry args={g.size} />
                    <meshStandardMaterial color={COLORS.grass} roughness={0.92} flatShading />
                </mesh>
            ))}

            {/* Hedges */}
            {hedges.map((h, i) => (
                <mesh
                    key={`h-${i}`}
                    geometry={hedgeGeo}
                    position={h.pos}
                    scale={h.scale}
                    rotation-y={h.rot}
                    castShadow
                    receiveShadow
                >
                    <meshStandardMaterial color={COLORS.hedge} roughness={0.9} flatShading />
                </mesh>
            ))}

            {/* Small bushes */}
            {bushes.map(([x, y, z, s], i) => (
                <mesh key={`b-${i}`} position={[x, y, z]} scale={s} castShadow receiveShadow>
                    <icosahedronGeometry args={[0.2, 1]} />
                    <meshStandardMaterial color={COLORS.bush} roughness={0.9} flatShading />
                </mesh>
            ))}
        </group>
    )
}