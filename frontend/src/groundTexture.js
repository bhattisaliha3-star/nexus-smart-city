import { useEffect, useState } from 'react'
import * as THREE from 'three'

// ====================== ground texture settings ======================
// file lives in frontend/public/effects/ground.png  (served by Vite as /effects/ground.png)
export const GROUND_TEXTURE_URL = '/effects/ground.png'
// how many world units ONE copy of the picture covers. Bigger = stones look bigger, smaller = more repeats
export const GROUND_TILE = 5

// load the image only ONCE for the whole app (every box below clones it)
let basePromise = null
function loadBase() {
    if (!basePromise) {
        basePromise = new Promise((resolve) => {
            new THREE.TextureLoader().load(
                GROUND_TEXTURE_URL,
                resolve,
                undefined,
                () => resolve(null),   // file missing -> null, the scene just keeps its plain colours
            )
        })
    }
    return basePromise
}

// one cloned texture per size, so a 38x30 slab and a 8.9x8.9 pad each get the right number of repeats
const cache = new Map()

// returns null until the picture has loaded (or forever if the file is missing)
export function useGroundTexture(width, depth) {
    const [tex, setTex] = useState(null)
    useEffect(() => {
        let dead = false
        loadBase().then((base) => {
            if (dead || !base) return
            const key = `${width}x${depth}`
            if (!cache.has(key)) {
                const t = base.clone()
                t.wrapS = t.wrapT = THREE.RepeatWrapping
                t.repeat.set(width / GROUND_TILE, depth / GROUND_TILE)
                t.colorSpace = THREE.SRGBColorSpace
                t.anisotropy = 8
                t.needsUpdate = true   // a clone must be flagged so the GPU uploads it
                cache.set(key, t)
            }
            setTex(cache.get(key))
        })
        return () => { dead = true }
    }, [width, depth])
    return tex
}