import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { ModelSlot } from './Model.jsx'

// =====================================================================
//  Slow grey smoke rising above a fire. Uses the same picture as the
//  power-station steam (public/effects/steam.png), just tinted darker.
//
//      <FireSmoke />                 // at the parent's position
//      <FireSmoke size={1.3} />      // bigger / taller smoke
//  Smoke starts above the flames and drifts up and sideways.
// =====================================================================

const SMOKE_URL = `${import.meta.env.BASE_URL}effects/steam.png`

// ---- tweak these ----
const PUFFS = 8                // more = thicker smoke column
const LIFETIME = 6             // seconds for one puff to rise and fade (bigger = slower, smoother)
const START_Y = 1.1            // where smoke begins (just above the flames)
const RISE = 3.2               // how far up it climbs
const START_SIZE = 0.9
const END_SIZE = 3.4
const MAX_OPACITY = 0.5        // 0.25 = thin, 0.8 = heavy black smoke
const WIND = [0.7, 0.35]       // sideways drift [x, z]
const START_UP_TIME = 3.5      // seconds for the smoke to slowly build up when the fire starts
const COLOR = '#5b6270'        // smoke tint: lower values = darker

function rnd(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
}

// white background -> transparent, grey smoke -> soft white-grey (tinted later by COLOR)
const cache = new WeakMap()
function processSmoke(src) {
    if (cache.has(src)) return cache.get(src)
    const img = src.image
    const W = 256
    const H = Math.max(1, Math.round((W * img.height) / img.width))
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0, W, H)
    const data = g.getImageData(0, 0, W, H)
    const px = data.data
    for (let i = 0; i < px.length; i += 4) {
        const dark = 255 - Math.min(px[i], px[i + 1], px[i + 2])
        const a = Math.min(255, dark * 3.2) * (px[i + 3] / 255)
        const shade = 255 - dark * 0.7
        px[i] = px[i + 1] = px[i + 2] = shade
        px[i + 3] = a
    }
    g.putImageData(data, 0, 0)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    cache.set(src, tex)
    return tex
}

function Puffs({ size, color }) {
    const src = useLoader(THREE.TextureLoader, SMOKE_URL)
    const tex = useMemo(() => processSmoke(src), [src])
    const refs = useRef([])
    const age = useRef(0)
    const tint = useMemo(() => new THREE.Color(color), [color])
    const puffs = useMemo(
        () => Array.from({ length: PUFFS }, (_, i) => ({
            phase: i / PUFFS + rnd(i + 1) * 0.04,
            rot: rnd(i * 3 + 2) * Math.PI * 2,
            spin: (rnd(i * 5 + 3) - 0.5) * 0.3,
            ox: (rnd(i * 7 + 4) - 0.5) * 0.5,
            oz: (rnd(i * 11 + 5) - 0.5) * 0.5,
            sway: 0.2 + rnd(i * 13 + 6) * 0.3,
            scale: 0.85 + rnd(i * 17 + 7) * 0.4,
        })),
        [],
    )

    useFrame((state, delta) => {
        const t = state.clock.elapsedTime
        age.current += Math.min(delta, 0.05)
        const k = Math.min(1, age.current / START_UP_TIME)
        const startUp = k * k * (3 - 2 * k)
        for (let i = 0; i < puffs.length; i++) {
            const s = refs.current[i]
            if (!s) continue
            const p = puffs[i]
            const life = (t / LIFETIME + p.phase) % 1
            const ease = life * life * (3 - 2 * life)
            s.position.set(
                p.ox * size + WIND[0] * life * life * 3 + Math.sin(t * 0.5 + p.phase * 9) * p.sway * life,
                (START_Y + life * RISE) * size,
                p.oz * size + WIND[1] * life * life * 3,
            )
            const sc = (START_SIZE + (END_SIZE - START_SIZE) * ease) * p.scale * size
            s.scale.set(sc, sc, 1)
            const fadeIn = Math.min(1, life / 0.2)
            const fadeInS = fadeIn * fadeIn * (3 - 2 * fadeIn)
            s.material.opacity = fadeInS * Math.pow(1 - life, 1.3) * MAX_OPACITY * startUp
            s.material.rotation = p.rot + life * p.spin
            s.material.color.copy(tint)
        }
    })

    return (
        <>
            {puffs.map((_, i) => (
                // raycast disabled: smoke must never block clicks/hover
                <sprite key={i} ref={(el) => { refs.current[i] = el }} raycast={() => null} renderOrder={5}>
                    <spriteMaterial map={tex} transparent opacity={0} depthWrite={false} toneMapped={false} />
                </sprite>
            ))}
        </>
    )
}

// If steam.png is missing or fails to load, nothing is drawn and the scene keeps working.
export default function FireSmoke({ position = [0, 0, 0], size = 1, color = COLOR }) {
    return (
        <group position={position}>
            <ModelSlot id={SMOKE_URL} fallback={null}>
                <Puffs size={size} color={color} />
            </ModelSlot>
        </group>
    )
}