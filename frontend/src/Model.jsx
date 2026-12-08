import { Component, Suspense, useLayoutEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Measure each loaded GLTF scene ONCE (size, footprint centre, lowest point).
// Every clone of that scene reuses these numbers.
// ---------------------------------------------------------------------------
const metricsCache = new WeakMap()
function getMetrics(scene) {
    let m = metricsCache.get(scene)
    if (m) return m
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    m = { size, cx: center.x, cz: center.z, minY: box.min.y }
    metricsCache.set(scene, m)
    return m
}

// fit = { w, d, h, longest }  (any combination, in scene units).
// The model is scaled uniformly so it fits ALL given limits (aspect ratio is kept).
function fitScale(size, w, d, h, longest) {
    const r = []
    if (w) r.push(w / Math.max(size.x, 1e-6))
    if (d) r.push(d / Math.max(size.z, 1e-6))
    if (h) r.push(h / Math.max(size.y, 1e-6))
    if (longest) r.push(longest / Math.max(size.x, size.z, 1e-6))
    return r.length ? Math.min(...r) : 1
}

// ---------------------------------------------------------------------------
// Model: loads, clones, scales, centres on its footprint and sits it on y = 0.
// MUST be rendered inside <ModelSlot> (or use <SafeModel>) so a missing file
// can never crash the Canvas.
// ---------------------------------------------------------------------------
export function Model({
                          url,
                          fit,
                          scale = 1,
                          rotationY = 0,
                          yOffset = 0,
                          shadows = true,
                          glow = 0,          // 0 = off. ~0.15 gives dark GLBs a faint self-lit look at night
                          nightFactor = 1,
                      }) {
    const { scene } = useGLTF(url)
    const { w, d, h, longest } = fit || {}

    // Object3D.clone shares geometry + materials, so extra instances are cheap.
    const object = useMemo(() => scene.clone(true), [scene])
    const metrics = useMemo(() => getMetrics(scene), [scene])
    const s = useMemo(() => fitScale(metrics.size, w, d, h, longest) * scale, [metrics, w, d, h, longest, scale])

    useLayoutEffect(() => {
        object.traverse((o) => {
            if (o.isMesh) {
                o.castShadow = shadows
                o.receiveShadow = shadows
            }
        })
    }, [object, shadows])

    // Materials are shared between clones of the same file, which is fine here
    // because night lighting is global.
    useLayoutEffect(() => {
        if (!glow) return
        object.traverse((o) => {
            if (!o.isMesh) return
            for (const m of [].concat(o.material)) {
                if (!m || !m.emissive) continue
                m.emissive.copy(m.color)
                if (m.map && !m.emissiveMap) {
                    m.emissiveMap = m.map
                    m.needsUpdate = true
                }
                m.emissiveIntensity = glow * nightFactor
            }
        })
    }, [object, glow, nightFactor])

    return (
        <group position-y={yOffset} rotation-y={rotationY} scale={s}>
            <primitive object={object} position={[-metrics.cx, -metrics.minY, -metrics.cz]} />
        </group>
    )
}

// ---------------------------------------------------------------------------
// Error boundary + Suspense. If the .glb 404s, fails to parse, or is still
// loading, the `fallback` (usually your old procedural mesh) is shown instead.
// ---------------------------------------------------------------------------
class ModelBoundary extends Component {
    state = { failed: false }
    static getDerivedStateFromError() {
        return { failed: true }
    }
    componentDidCatch(err) {
        if (import.meta.env.DEV) console.warn(`[Model] could not load ${this.props.id}`, err)
    }
    render() {
        return this.state.failed ? this.props.fallback : this.props.children
    }
}

export function ModelSlot({ id, fallback = null, children }) {
    return (
        <ModelBoundary key={id} id={id} fallback={fallback}>
            <Suspense fallback={fallback}>{children}</Suspense>
        </ModelBoundary>
    )
}

// Convenience for simple props: <SafeModel url=... fit={{ h: 0.5 }} fallback={null} />
export function SafeModel({ fallback = null, ...props }) {
    return (
        <ModelSlot id={props.url} fallback={fallback}>
            <Model {...props} />
        </ModelSlot>
    )
}

export function preloadModels(urls) {
    for (const u of new Set(urls)) {
        try { useGLTF.preload(u) } catch { /* missing file: the fallback will handle it */ }
    }
}

export default Model