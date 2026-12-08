// All .glb paths and tunables in one place.
// Put your files in:  public/models/<folder>/<file>.glb   (same folders as models.csv)

const m = (p) => `${import.meta.env.BASE_URL}models/${p}`

// Residential blocks (9 houses). Kept to the light models (3k-7k triangles).
export const HOUSE_MODELS = [
    'buildings/type-residential-cottage.glb',
    'buildings/type-residential-townhouse.glb',
    'buildings/type-residential-villa.glb',
].map(m)

// Commercial block (9 towers, index = item.n - 1; the centre tower is n = 5).
export const TOWER_MODELS = [
    'buildings/type-skyscraper-setback.glb',
    'buildings/type-office-corporate.glb',
    'buildings/type-skyscraper-flatiron.glb',
    'buildings/type-hotel-business.glb',
    'buildings/type-skyscraper-pinnacle.glb',
    'buildings/type-skyscraper-broadcast.glb',
    'buildings/type-office-professional.glb',
    'buildings/type-skyscraper-skygarden.glb',
    'buildings/type-skyscraper-setback.glb',
].map(m)

export const HOSPITAL_MODEL = m('buildings/type-hospital-general.glb')
export const LAMP_MODEL = m('street-kit/asset-props-lamp-post.glb')

// Park
export const PARK_CONIFERS = ['parks-nature/asset-landscape-conifer.glb', 'parks-nature/asset-landscape-cypress.glb'].map(m)
export const PARK_BROADLEAF = [
    'parks-nature/asset-landscape-oak.glb',
    'parks-nature/asset-landscape-birch.glb',
    'parks-nature/asset-landscape-tree.glb',
    'parks-nature/asset-landscape-blossom.glb',
].map(m)
export const FOUNTAIN_MODEL = m('street-kit/asset-props-fountain.glb')
export const BENCH_MODEL = m('street-kit/asset-props-bench.glb')

// Vehicles
const SEDANS = [
    'street-kit/asset-vehicles-sedan.glb',
    'street-kit/asset-vehicles-hatchback.glb',
    'street-kit/asset-vehicles-suv.glb',
    'street-kit/asset-vehicles-taxi.glb',
    'street-kit/asset-vehicles-pickup.glb',
].map(m)
const VAN = m('street-kit/asset-vehicles-van.glb')
const AMBULANCE = m('street-kit/asset-vehicles-ambulance.glb')

// Most glTF cars face +Z. Your cars drive along +X at rotation 0, so +PI/2 is the usual fix.
// If they drive sideways or backwards, try -Math.PI / 2, 0 or Math.PI.
export const VEHICLE_YAW = Math.PI / 2
export const HOSPITAL_YAW = 0
export const AMBULANCE_SIREN_Y = 0.6 // height of the flashing light above the road

export function vehicleSpec(car, isAmbulance) {
    if (isAmbulance) return { url: AMBULANCE, length: 1.1 }
    if (car.kind === 'van') return { url: VAN, length: 1.1 }
    return { url: SEDANS[car.id % SEDANS.length], length: 0.95 }
}

// Static sidewalk props. rot = yaw in radians; fit.* are scene units.
export const STREET_PROPS = [
    { file: 'street-kit/asset-props-bench.glb', x: -8.5, z: 2.35, rot: Math.PI, fit: { longest: 1.0 } },
    { file: 'street-kit/asset-props-bench.glb', x: 8.5, z: -2.35, rot: 0, fit: { longest: 1.0 } },
    { file: 'street-kit/asset-props-hydrant.glb', x: -7.4, z: 2.3, rot: 0, fit: { h: 0.5 } },
    { file: 'street-kit/asset-props-hydrant.glb', x: 7.4, z: -2.3, rot: 0, fit: { h: 0.5 } },
    { file: 'street-kit/asset-props-bin.glb', x: -3.8, z: 2.3, rot: 0, fit: { h: 0.5 } },
    { file: 'street-kit/asset-props-bin.glb', x: 3.8, z: -2.3, rot: 0, fit: { h: 0.5 } },
    { file: 'street-kit/asset-props-bus-shelter.glb', x: 4.6, z: 2.5, rot: Math.PI, fit: { longest: 1.8 } },
    { file: 'street-kit/asset-props-planter.glb', x: -13, z: -2.3, rot: 0, fit: { longest: 0.9 } },
    { file: 'street-kit/asset-props-planter.glb', x: 13, z: 2.3, rot: 0, fit: { longest: 0.9 } },
].map((p) => ({ ...p, url: m(p.file) }))

export const ALL_MODELS = [
    ...HOUSE_MODELS, ...TOWER_MODELS, HOSPITAL_MODEL, LAMP_MODEL,
    ...PARK_CONIFERS, ...PARK_BROADLEAF, FOUNTAIN_MODEL, BENCH_MODEL,
    ...SEDANS, VAN, AMBULANCE,
    ...STREET_PROPS.map((p) => p.url),
]