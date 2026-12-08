import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { ModelSlot } from './Model.jsx'

// =====================================================================
//  Steam coming out of the two cooling towers of the power station.
//  Everything for the effect lives in this file.
//
//  1) Put your smoke picture in the public folder, for example:
//        public/effects/steam.png
//     (any name/folder works, just change STEAM_URL below)
//  2) In CityScene.jsx:   <PowerStationSteam nightFactor={nightFactor} />
// =====================================================================

const STEAM_URL = `${import.meta.env.BASE_URL}effects/steam.png`

// ---- tweak these ----
const PUFFS_PER_TOWER = 7      // more = thicker steam (each puff is one sprite)
const RISE_HEIGHT = 3.4        // how high the steam climbs before it vanishes
const LIFETIME = 7             // seconds for one puff to rise and fade
const START_SIZE = 1.1         // puff size at the tower top
const END_SIZE = 3.6           // puff size when it has spread out
const MAX_OPACITY = 0.5        // 0.2 = very light, 0.8 = heavy
const WIND = [0.55, 0.3]       // sideways drift [x, z] while rising

// Same place as the procedural PowerStation in CityScene (block at 11.5, -6.5)
const DEFAULT_ORIGIN = [11.5, 0.1, -6.5]
// cooling tower centres relative to the station, and the height of their rim
const TOWER_OFFSETS = [[-2, -1.8], [-2, 1.6]]
const TOWER_TOP_Y = 3.55

// tiny deterministic random so the puffs look different but never change between renders
function rnd(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
}

// The picture has a white background and no transparency, so turn
// "white" into transparent and "grey smoke" into soft white-grey steam.
function useSteamTexture() {
    const src = useLoader(THREE.TextureLoader, STEAM_URL)
    return useMemo(() => {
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
            const dark = 255 - Math.min(px[i], px[i + 1], px[i + 2])          // 0 = pure white background
            const a = Math.min(255, dark * 3.2) * (px[i + 3] / 255)           // also respects real alpha if the PNG has any
            const shade = 255 - dark * 0.7                                    // denser smoke = slightly greyer
            px[i] = px[i + 1] = px[i + 2] = shade
            px[i + 3] = a
        }
        g.putImageData(data, 0, 0)
        const tex = new THREE.CanvasTexture(c)
        tex.colorSpace = THREE.SRGBColorSpace
        return tex
    }, [src])
}

const _dayCol = new THREE.Color('#f4f6f8')
const _nightCol = new THREE.Color('#5d6a85')
const _tmp = new THREE.Color()

function Plume({ origin, tex, nightFactor, seed }) {
    const refs = useRef([])
    const puffs = useMemo(
        () => Array.from({ length: PUFFS_PER_TOWER }, (_, i) => ({
            phase: i / PUFFS_PER_TOWER + rnd(seed + i) * 0.05,
            rot: rnd(seed * 3 + i) * Math.PI * 2,
            spin: (rnd(seed * 5 + i) - 0.5) * 0.5,
            ox: (rnd(seed * 7 + i) - 0.5) * 0.5,
            oz: (rnd(seed * 11 + i) - 0.5) * 0.5,
            sway: 0.2 + rnd(seed * 13 + i) * 0.3,
            size: 0.85 + rnd(seed * 17 + i) * 0.4,
        })),
        [seed],
    )

    useFrame((state) => {
        const t = state.clock.elapsedTime
        _tmp.copy(_dayCol).lerp(_nightCol, nightFactor)
        for (let i = 0; i < puffs.length; i++) {
            const s = refs.current[i]
            if (!s) continue
            const p = puffs[i]
            const life = (t / LIFETIME + p.phase) % 1
            const ease = life * life * (3 - 2 * life)
            s.position.set(
                p.ox + WIND[0] * life * life * 2.5 + Math.sin(t * 0.6 + p.phase * 9) * p.sway * life,
                life * RISE_HEIGHT,
                p.oz + WIND[1] * life * life * 2.5,
            )
            const size = (START_SIZE + (END_SIZE - START_SIZE) * ease) * p.size
            s.scale.set(size, size, 1)
            const fadeIn = Math.min(1, life / 0.12)
            const fadeOut = Math.pow(1 - life, 1.3)
            s.material.opacity = fadeIn * fadeOut * MAX_OPACITY
            s.material.rotation = p.rot + life * p.spin
            s.material.color.copy(_tmp)
        }
    })

    return (
        <group position={origin}>
            {puffs.map((_, i) => (
                // raycast disabled: steam must never block clicks/hover on the power station
                <sprite key={i} ref={(el) => { refs.current[i] = el }} raycast={() => null} renderOrder={5}>
                    <spriteMaterial map={tex} transparent opacity={0} depthWrite={false} toneMapped={false} />
                </sprite>
            ))}
        </group>
    )
}

function Plumes({ origin, nightFactor }) {
    const tex = useSteamTexture()
    return (
        <>
            {TOWER_OFFSETS.map(([dx, dz], i) => (
                <Plume
                    key={i}
                    tex={tex}
                    nightFactor={nightFactor}
                    seed={i + 1}
                    origin={[origin[0] + dx, origin[1] + TOWER_TOP_Y, origin[2] + dz]}
                />
            ))}
        </>
    )
}

// If the picture is missing or fails to load, nothing is drawn and the scene keeps working.
export default function PowerStationSteam({ origin = DEFAULT_ORIGIN, nightFactor = 0 }) {
    return (
        <ModelSlot id={STEAM_URL} fallback={null}>
            <Plumes origin={origin} nightFactor={nightFactor} />
        </ModelSlot>
    )
}