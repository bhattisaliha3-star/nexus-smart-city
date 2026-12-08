import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { ModelSlot } from './Model.jsx'

// =====================================================================
//  Fast, flickering fire made from your picture (public/effects/fire.png).
//  Everything for the effect lives in this file.
//
//  Use it anywhere inside the 3D scene:
//      <FireEffect position={[x, 0, z]} />
//      <FireEffect position={[x, 0, z]} size={1.4} />   // bigger fire
//  The fire's base sits at `position` and flames rise upward from it.
// =====================================================================

const FIRE_URL = `${import.meta.env.BASE_URL}effects/fire.png`

// ---- tweak these ----
const FLAMES = 12            // more = fuller fire
const LIFETIME = 1.85        // seconds per flame. SMALLER = FASTER fire (0.5 = very fast, 1.2 = calm)
const RISE = 1.45            // how far a flame climbs before it dies out
const FLAME_HEIGHT = 1.5     // flame height at its biggest
const SPREAD = 0.34          // how wide the base of the fire is
const FLICKER = 4.5          // side-to-side shaking speed
const MAX_OPACITY = 0.78
const START_UP_TIME = 2.0    // seconds for the fire to slowly grow in when an incident starts

function rnd(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
}

function smooth(t) {
    const c = Math.max(0, Math.min(1, t))
    return c * c * (3 - 2 * c)
}

// Turns dark/light/alpha PNGs into clean transparent flame textures with
// feathered edges so no straight/hard border line ever shows at the bottom.
const cache = new WeakMap()
function processFire(src) {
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

    const corners = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].map(([x, y]) => {
        const i = (y * W + x) * 4
        return [px[i], px[i + 1], px[i + 2], px[i + 3]]
    })
    const hasAlpha = corners.some((k) => k[3] < 240)
    const cornerLum = corners.reduce((sum, k) => sum + (k[0] + k[1] + k[2]) / 3, 0) / 4
    const mode = hasAlpha ? 'alpha' : cornerLum < 110 ? 'dark' : 'light'

    if (mode !== 'alpha') {
        for (let i = 0; i < px.length; i += 4) {
            if (mode === 'dark') {
                const maxCh = Math.max(px[i], px[i + 1], px[i + 2])
                // suppress very faint near-black noise so there's no rectangular box
                const alphaNorm = Math.max(0, (maxCh - 10) / 245)
                px[i + 3] = Math.min(255, alphaNorm * alphaNorm * 255 * 1.45)
            } else {
                const a = (255 - Math.min(px[i], px[i + 1], px[i + 2])) / 255
                if (a > 0.004) {
                    px[i] = Math.min(255, (px[i] - 255 * (1 - a)) / a)
                    px[i + 1] = Math.min(255, (px[i + 1] - 255 * (1 - a)) / a)
                    px[i + 2] = Math.min(255, (px[i + 2] - 255 * (1 - a)) / a)
                }
                px[i + 3] = Math.min(255, a * 255 * 1.5)
            }
        }
    }

    // Feather all 4 edges (especially the bottom edge) so straight/cut lines vanish
    const bottomFadeRows = Math.max(1, Math.round(H * 0.28))
    const topFadeRows = Math.max(1, Math.round(H * 0.14))
    const sideFadeCols = Math.max(1, Math.round(W * 0.14))

    for (let y = 0; y < H; y++) {
        const fromBottom = H - 1 - y
        const bottomMask = fromBottom < bottomFadeRows ? smooth(fromBottom / bottomFadeRows) : 1
        const topMask = y < topFadeRows ? smooth(y / topFadeRows) : 1
        const yMask = bottomMask * topMask

        for (let x = 0; x < W; x++) {
            const fromLeft = x
            const fromRight = W - 1 - x
            const leftMask = fromLeft < sideFadeCols ? smooth(fromLeft / sideFadeCols) : 1
            const rightMask = fromRight < sideFadeCols ? smooth(fromRight / sideFadeCols) : 1
            const xMask = leftMask * rightMask

            const idx = (y * W + x) * 4 + 3
            px[idx] *= yMask * xMask
        }
    }

    g.putImageData(data, 0, 0)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const out = { tex, aspect: W / H }
    cache.set(src, out)
    return out
}

function Flames({ size }) {
    const src = useLoader(THREE.TextureLoader, FIRE_URL)
    const { tex, aspect } = useMemo(() => processFire(src), [src])
    const refs = useRef([])
    const flames = useMemo(
        () => Array.from({ length: FLAMES }, (_, i) => ({
            phase: i / FLAMES + rnd(i + 1) * 0.04,
            ox: (rnd(i * 3 + 2) - 0.5) * 2 * SPREAD,
            oz: (rnd(i * 5 + 3) - 0.5) * 2 * SPREAD,
            speed: 0.9 + rnd(i * 7 + 4) * 0.25,
            tilt: (rnd(i * 11 + 5) - 0.5) * 0.3,
            scale: 0.75 + rnd(i * 13 + 6) * 0.5,
        })),
        [],
    )

    const age = useRef(0)
    useFrame((state, delta) => {
        const t = state.clock.elapsedTime
        age.current += Math.min(delta, 0.05)
        const k = smooth(age.current / START_UP_TIME)
        const sz = size * (0.35 + 0.65 * k)

        for (let i = 0; i < flames.length; i++) {
            const s = refs.current[i]
            if (!s) continue
            const f = flames[i]
            const life = (t * f.speed / LIFETIME + f.phase) % 1
            const grow = Math.sin(Math.PI * Math.pow(life, 0.7))
            const h = FLAME_HEIGHT * sz * f.scale * (0.4 + 0.75 * grow)
            const sway = Math.sin(t * FLICKER + f.phase * 12) * 0.05 * sz
            s.position.set(
                f.ox * sz * (1 - life * 0.5) + sway,
                life * RISE * sz + h * 0.5,
                f.oz * sz * (1 - life * 0.5),
            )
            s.scale.set(h * aspect, h, 1)
            const fadeIn = smooth(life / 0.22)
            const fadeOut = Math.pow(1 - life, 1.1)
            const soft = 0.93 + 0.07 * Math.sin(t * 6 + i * 2.3)
            s.material.opacity = fadeIn * fadeOut * MAX_OPACITY * soft * k
            s.material.rotation = f.tilt + Math.sin(t * 2.5 + f.phase * 10) * 0.05
        }
    })

    return (
        <>
            {flames.map((_, i) => (
                <sprite key={i} ref={(el) => { refs.current[i] = el }} raycast={() => null} renderOrder={6}>
                    <spriteMaterial map={tex} transparent opacity={0} depthWrite={false}
                                    blending={THREE.AdditiveBlending} toneMapped={false} />
                </sprite>
            ))}
        </>
    )
}

// If fire.png is missing or fails to load, nothing is drawn and the scene keeps working.
export default function FireEffect({ position = [0, 0, 0], size = 1 }) {
    return (
        <group position={position}>
            <ModelSlot id={FIRE_URL} fallback={null}>
                <Flames size={size} />
            </ModelSlot>
        </group>
    )
}