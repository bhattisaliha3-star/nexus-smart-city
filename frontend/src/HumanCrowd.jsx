import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

const HUMAN_URLS = ['/humans/casual-man.glb', '/humans/casual-woman.glb']
const HUMAN_HEIGHT = 0.6    // bigger number = taller people
const WALKER_COUNT = 28
const SPEED = 1.8           // MASTER SPEED: raise = everyone faster, lower = slower

// people who walk in a loop around a block (your blue line)
// cx/cz = block center, half = how far from the center the sidewalk is
const LOOPS = [
    { cx: 0, cz: 6.5, half: 4.6 },   // hospital block
    // { cx: -11.5, cz: 6.5, half: 4.6 },  // park block (uncomment to add)
]
const LOOP_COUNT = 10       // how many of the walkers use the loops

const SHIRT_COLORS = [
    '#ef4444', '#3b82f6', '#22c55e', '#facc15', '#a855f7', '#f97316',
    '#14b8a6', '#ec4899', '#e2e8f0', '#1e293b', '#84cc16', '#0ea5e9',
]

// materials with these names are NOT tinted (skin, hair, shoes, etc.)
const SKIP_TINT = /skin|hair|eye|face|head|shoe|boot|sole|teeth|lash|brow|pant|jean|trouser|short|skirt/i

// straight sidewalks along the roads
const WALK_PATHS = [
    { axis: 'x', fixed: 1.55, min: -16, max: 16, speed: 0.75 },
    { axis: 'x', fixed: -1.55, min: -16, max: 16, speed: 0.65 },
    { axis: 'z', fixed: -7.55, min: -13, max: 13, speed: 0.6 },
    { axis: 'z', fixed: 7.55, min: -13, max: 13, speed: 0.7 },
]

let _logged = false

function Walker({ url, w, shirt, nightFactor }) {
    const root = useRef()
    const { scene, animations } = useGLTF(url)

    const { clone, scale, yOff } = useMemo(() => {
        const c = cloneSkinned(scene)
        c.traverse((o) => {
            if (!o.isMesh) return
            o.castShadow = true
            o.frustumCulled = false
            // give every person their own material copy so colors don't leak between people
            const mats = Array.isArray(o.material) ? o.material : [o.material]
            const copies = mats.map((m) => {
                const mc = m.clone()
                if (!_logged) console.log('[HumanCrowd] material:', m.name, '| mesh:', o.name)
                if (mc.color && !SKIP_TINT.test(m.name + ' ' + o.name)) mc.color.set(shirt)
                return mc
            })
            o.material = Array.isArray(o.material) ? copies : copies[0]
        })
        _logged = true
        const box = new THREE.Box3().setFromObject(c)
        const size = box.getSize(new THREE.Vector3())
        const s = HUMAN_HEIGHT / (size.y || 1)
        return { clone: c, scale: s, yOff: -box.min.y * s }
    }, [scene, shirt])

    const { actions, names } = useAnimations(animations, clone)

    useEffect(() => {
        const name = names.find((n) => /walk/i.test(n)) || names[0]
        const action = name && actions[name]
        if (!action) return undefined
        action.reset().play()
        action.time = Math.random() * action.getClip().duration
        action.timeScale = (0.9 + Math.random() * 0.3) * Math.max(1, SPEED * 0.7)  // legs keep up with the speed
        return () => { action.fadeOut(0.2) }
    }, [actions, names])

    useFrame((state, delta) => {
        const g = root.current
        if (!g) return
        const dt = Math.min(delta, 0.05)
        const tt = state.clock.elapsedTime

        // speed drifts slowly so people speed up / slow down naturally
        const sp = w.speed * SPEED * (0.55 + (1 - nightFactor) * 0.45) * (0.85 + 0.3 * Math.sin(tt * 0.4 + w.phase))
        const sway = Math.sin(tt * 0.5 + w.phase) * w.swayAmp

        if (w.kind === 'loop') {
            // walk around the rectangle forever (follows your blue line)
            w.pos = (w.pos + w.dir * sp * dt + w.P) % w.P
            const L = w.half * 2
            const seg = Math.floor(w.pos / L) % 4
            const t = w.pos - seg * L
            const h = w.half
            let x, z, tx, tz
            if (seg === 0) { x = -h + t; z = -h; tx = 1; tz = 0 }
            else if (seg === 1) { x = h; z = -h + t; tx = 0; tz = 1 }
            else if (seg === 2) { x = h - t; z = h; tx = -1; tz = 0 }
            else { x = -h; z = h - t; tx = 0; tz = -1 }

            x += tz * sway      // sideways drift
            z += -tx * sway

            const target = Math.atan2(tx * w.dir, tz * w.dir)
            if (w.heading === undefined) w.heading = target
            let d = target - w.heading
            d = Math.atan2(Math.sin(d), Math.cos(d))
            w.heading += d * Math.min(1, dt * 8)    // smooth turn at corners

            g.position.set(w.cx + x, 0.14, w.cz + z)
            g.rotation.y = w.heading
            return
        }

        // straight sidewalk walkers
        w.pos += w.dir * sp * dt
        if (w.pos > w.max) w.pos = w.min
        if (w.pos < w.min) w.pos = w.max

        const turn = Math.cos(tt * 0.5 + w.phase) * w.swayAmp * 0.5

        if (w.axis === 'x') {
            g.position.set(w.pos, 0.14, w.fixed + sway)
            g.rotation.y = (w.dir === 1 ? Math.PI / 2 : -Math.PI / 2) - turn * w.dir
        } else {
            g.position.set(w.fixed + sway, 0.14, w.pos)
            g.rotation.y = (w.dir === 1 ? 0 : Math.PI) + turn * w.dir
        }
    })

    return (
        <group ref={root} dispose={null}>
            <group scale={scale} position-y={yOff}>
                <primitive object={clone} />
            </group>
        </group>
    )
}

export function HumanCrowd({ nightFactor = 0, count = WALKER_COUNT }) {
    const walkers = useMemo(() => Array.from({ length: count }, (_, i) => {
        const common = {
            phase: Math.random() * Math.PI * 2,
            url: HUMAN_URLS[i % HUMAN_URLS.length],
            shirt: SHIRT_COLORS[(i * 5) % SHIRT_COLORS.length],
            dir: Math.random() < 0.5 ? 1 : -1,
        }

        if (i < LOOP_COUNT && LOOPS.length) {
            const lp = LOOPS[i % LOOPS.length]
            const half = lp.half + (Math.random() - 0.5) * 0.4     // each person gets their own lane
            const P = half * 8
            return {
                ...common,
                kind: 'loop',
                cx: lp.cx, cz: lp.cz, half, P,
                pos: Math.random() * P,
                speed: 0.7 + Math.random() * 0.5,
                swayAmp: 0.03 + Math.random() * 0.06,
            }
        }

        const p = WALK_PATHS[i % WALK_PATHS.length]
        return {
            ...p,
            ...common,
            kind: 'line',
            fixed: p.fixed + (Math.random() - 0.5) * 0.5,
            pos: p.min + Math.random() * (p.max - p.min),
            speed: p.speed * (0.7 + Math.random() * 0.7),
            swayAmp: 0.05 + Math.random() * 0.1,
        }
    }), [count])

    return (
        <Suspense fallback={null}>
            {walkers.map((w, i) => <Walker key={i} url={w.url} w={w} shirt={w.shirt} nightFactor={nightFactor} />)}
        </Suspense>
    )
}

export default HumanCrowd

HUMAN_URLS.forEach((u) => useGLTF.preload(u))