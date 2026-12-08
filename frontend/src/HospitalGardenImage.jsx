import { Suspense } from 'react'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'

const GARDEN_IMAGE = '/effects/grassboundry.png'

function GardenSprite() {
    const tex = useTexture(GARDEN_IMAGE)
    tex.colorSpace = THREE.SRGBColorSpace
    return (
        <sprite position={[0, 3.2, 11.5]} scale={[7, 7, 1]}>
            <spriteMaterial map={tex} transparent alphaTest={0.4} depthWrite={false} toneMapped={false} />
        </sprite>
    )
}

export default function HospitalGardenImage() {
    return (
        <Suspense fallback={null}>
            <GardenSprite />
        </Suspense>
    )
}