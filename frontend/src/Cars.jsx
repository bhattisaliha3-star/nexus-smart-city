import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'

// ====================== settings ======================
const CARS_PATH = '/cars/'                 // files live in frontend/public/cars
const MODEL_FRONT_YAW = Math.PI / 2        // the GLBs face +Z; the sim drives along +X. If cars drive BACKWARDS, change to -Math.PI / 2
const CAST_SHADOWS = true                  // false = a bit faster on weak GPUs
const CAR_SIZE = 1.4                       // 1 = old size, 1.4 = 40% bigger. Change this one number to resize every vehicle
const HEADLIGHT_Y = 0.16                   // height of the two front headlight lamps above the road
const HEADLIGHT_SPREAD = 0.13              // left/right spacing of the two front headlights

// length = how long the car is in the city (the model is scaled to this; width/height follow automatically)
const CAR_SPECS = [
    { file: '1970s-compact-hatchback.glb', length: 1.15, color: '#cbd5e1' },
    { file: '1990s-luxury-sedan.glb', length: 1.45, color: '#94a3b8' },
    { file: '1970s-two-door-suv.glb', length: 1.3, color: '#f97316' },
    { file: 'copper-coupe-car.glb', length: 1.3, color: '#c2703d' },
    { file: '1990s-boxy-suv.glb', length: 1.35, color: '#38bdf8' },
]
const TRUCK_SPEC = { file: 'aerial-ladder-fire-truck.glb', length: 1.75, color: '#ef4444', truck: true }

// start downloading everything as soon as this file is imported, so the cars are ready when the scene opens
;[...CAR_SPECS, TRUCK_SPEC].forEach((s) => useGLTF.preload(CARS_PATH + s.file))

// ====================== driving feel (tweak these) ======================
const ACCEL = 2.0          // how fast cars speed up
const BRAKE = 6.0          // how hard cars can brake
const PITCH_AMOUNT = 0.012 // nose-dive when braking / squat when accelerating (0 = off)

// ====================== one car model ======================
// Geometry + materials + textures are shared between every copy (clone), so 22 cars cost about the same GPU memory as 6.
function CarModel({ spec, length }) {
    const { scene } = useGLTF(CARS_PATH + spec.file)
    const { clone, scale, offset } = useMemo(() => {
        const box = new THREE.Box3().setFromObject(scene)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const copy = scene.clone(true)
        copy.traverse((o) => {
            if (o.isMesh) {
                o.castShadow = CAST_SHADOWS
                o.receiveShadow = false
            }
        })
        return {
            clone: copy,
            scale: length / Math.max(size.z, 1e-3),            // fit the long side to `length`
            offset: [-center.x, -box.min.y, -center.z],             // centre it, wheels exactly on the road
        }
    }, [scene, length])

    return (
        <group rotation-y={MODEL_FRONT_YAW}>
            <group scale={scale}>
                <primitive object={clone} position={offset} />
            </group>
        </group>
    )
}

// shown for a split second while a GLB downloads (or if the file is missing) so nothing pops in
function CarPlaceholder({ spec, length }) {
    return (
        <mesh position={[0, 0.15, 0]}>
            <boxGeometry args={[length, 0.28, length * 0.46]} />
            <meshStandardMaterial color={spec.color} metalness={0.4} roughness={0.5} />
        </mesh>
    )
}

// ====================== traffic setup ======================
function makeCars() {
    const cars = []
    let n = 0
    const add = (car) => {
        const spec = car.truck ? TRUCK_SPEC : CAR_SPECS[n++ % CAR_SPECS.length]
        cars.push({ ...car, spec })
    }
    for (let k = 0; k < 5; k++) {
        add({ axis: 'x', dir: 1, lane: 0.55, pos: -17 + k * 7.4, truck: k === 0 })
        add({ axis: 'x', dir: -1, lane: -0.55, pos: 16 - k * 7.4 })
    }
    for (const ax of [-6, 6]) {
        for (let k = 0; k < 3; k++) {
            add({ axis: 'z', dir: 1, lane: ax - 0.55, pos: -13 + k * 8.7 })
            add({ axis: 'z', dir: -1, lane: ax + 0.55, pos: 12 - k * 8.7 })
        }
    }
    return cars.map((car, i) => ({
        ...car,
        id: i,
        length: car.spec.length * CAR_SIZE,
        speed: 0,
        accel: 0,   // smoothed acceleration, only used for the body tilt
        max: car.truck ? 3.3 : 2.6 + (i % 3) * 0.35,
    }))
}

// ====================== cars + fire truck (visual only; obeys the Java traffic lights) ======================
export default function Cars({ signalsRef, hasActiveIncident, nightFactor }) {
    const cars = useMemo(makeCars, [])
    const carRefs = useRef([])
    const bodyRefs = useRef([])
    const sirenRefs = useRef([])
    const incidentRef = useRef(hasActiveIncident)
    const nightRef = useRef(nightFactor)
    incidentRef.current = hasActiveIncident
    nightRef.current = nightFactor

    // small front headlight lenses only—no cones, no ground pools, no circles
    const lampGeo = useMemo(() => new THREE.SphereGeometry(0.025, 10, 10), [])
    const lampMat = useMemo(() => new THREE.MeshStandardMaterial({
        color: '#fffbe6',
        emissive: '#ffe699',
        emissiveIntensity: 0.5,
        toneMapped: false,
    }), [])
    const sirenGeo = useMemo(() => new THREE.BoxGeometry(0.1, 0.05, 0.14), [])
    const redMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 5, toneMapped: false }), [])
    const blueMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 5, toneMapped: false }), [])

    useEffect(() => () => {
        lampGeo.dispose()
        lampMat.dispose()
        sirenGeo.dispose()
        redMat.dispose()
        blueMat.dispose()
    }, [lampGeo, lampMat, sirenGeo, redMat, blueMat])

    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.05)
        const signals = signalsRef.current
        const incident = incidentRef.current
        const night = nightRef.current
        const incidentSlowdown = incident ? 0.78 : 1.0

        for (const car of cars) {
            const emergency = car.spec.truck && incident
            let target = car.max * (emergency ? 1.15 : incidentSlowdown)

            // traffic lights (the truck ignores them while it is answering an incident)
            if (!emergency) {
                const ints = car.axis === 'x' ? [['L1', -6], ['L2', 6]] : [[car.lane < 0 ? 'L1' : 'L2', 0]]
                for (const [lid, c] of ints) {
                    const light = signals[lid]
                    if (!light) continue
                    if (light.status === 'OFFLINE') { target = Math.min(target, car.max * 0.45); continue }
                    const stopAt = c - car.dir * (1.95 + car.length / 2)   // front bumper stops before the crosswalk
                    const distAhead = (stopAt - car.pos) * car.dir
                    if (distAhead < -0.05 || distAhead > 6) continue
                    const sig = light.signal
                    const mustStop = car.axis === 'x'
                        ? sig === 'RED' || (sig === 'YELLOW' && distAhead > 1.3)
                        : sig === 'GREEN' || sig === 'YELLOW'
                    if (mustStop) target = Math.min(target, Math.max(0, distAhead * 2.2))
                }
            }

            // keep a gap to the car in front (same lane, same direction)
            for (const other of cars) {
                if (other === car || other.axis !== car.axis || other.dir !== car.dir || other.lane !== car.lane) continue
                const gap = (other.pos - car.pos) * car.dir - (car.length + other.length) / 2 - 0.2
                if (gap > -0.5 && gap < 3.2) target = Math.min(target, Math.max(0, gap * 2))
            }

            // smooth speed change + smoothed acceleration for the body tilt
            const diff = target - car.speed
            const maxStep = (diff > 0 ? ACCEL : BRAKE) * dt
            const step = Math.max(-maxStep, Math.min(maxStep, diff))
            car.speed = Math.max(0, car.speed + step)
            car.accel = THREE.MathUtils.damp(car.accel, step / dt, 6, dt)
            car.pos += car.dir * car.speed * dt
            const limit = car.axis === 'x' ? 18.4 : 14.4
            if (car.pos * car.dir > limit) car.pos = -car.dir * limit

            const g = carRefs.current[car.id]
            if (g) {
                if (car.axis === 'x') {
                    g.position.set(car.pos, 0.14, car.lane)
                    g.rotation.y = car.dir === 1 ? 0 : Math.PI
                } else {
                    g.position.set(car.lane, 0.14, car.pos)
                    g.rotation.y = car.dir === 1 ? -Math.PI / 2 : Math.PI / 2
                }
            }
            const body = bodyRefs.current[car.id]
            if (body) body.rotation.z = Math.max(-0.05, Math.min(0.05, car.accel * PITCH_AMOUNT))
        }

        // front headlight glow scales with nightFactor
        lampMat.emissiveIntensity = 0.5 + night * 6.5

        // siren: red and blue flash alternately while an incident is active
        const flash = Math.sin(state.clock.elapsedTime * 14) > 0
        redMat.emissiveIntensity = flash ? 6 : 0.3
        blueMat.emissiveIntensity = flash ? 0.3 : 6
        for (const s of sirenRefs.current) if (s) s.visible = incident
    })

    return (
        <group>
            {cars.map((car) => (
                <group key={car.id} ref={(el) => { carRefs.current[car.id] = el }}>
                    <group ref={(el) => { bodyRefs.current[car.id] = el }}>
                        <Suspense fallback={<CarPlaceholder spec={car.spec} length={car.length} />}>
                            <CarModel spec={car.spec} length={car.length} />
                        </Suspense>

                        {[-1, 1].map((side) => (
                            <mesh
                                key={side}
                                geometry={lampGeo}
                                material={lampMat}
                                position={[car.length * 0.49, HEADLIGHT_Y, side * HEADLIGHT_SPREAD * car.length / 1.4]}
                            />
                        ))}

                        {car.spec.truck && (
                            <group ref={(el) => { sirenRefs.current[car.id] = el }} position={[car.length * 0.28, 0.66 * CAR_SIZE, 0]} visible={false}>
                                <mesh geometry={sirenGeo} material={redMat} position={[0, 0, -0.12]} />
                                <mesh geometry={sirenGeo} material={blueMat} position={[0, 0, 0.12]} />
                            </group>
                        )}
                    </group>
                </group>
            ))}
        </group>
    )
}