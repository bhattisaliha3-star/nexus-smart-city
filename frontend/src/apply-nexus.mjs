// Run once from the folder that holds App.jsx:  node apply-nexus.mjs
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const swap = (src, find, put) => {
    if (!(typeof find === 'string' ? src.includes(find) : find.test(src))) throw new Error('Not found, nothing written: ' + find)
    return src.replace(find, () => put)
}
let app = read('App.jsx')
let city = read('CityScene.jsx')

const inspector = app.match(/<AnimatePresence>[\s\S]*<\/AnimatePresence>/)?.[0]
if (!inspector) throw new Error('Inspector panel not found, nothing written')
app = swap(app, /\n[ \t]*return \(\s*<div className="flex h-screen[\s\S]*$/, `
    return (
        <Nexus state={state} error={error} selected={selected} setSelected={setSelected} api={API}
            inspector={(
                ${inspector}
            )}
        />
    )
}
`)
app = swap(app, "import CityScene from './CityScene.jsx'\nimport IncidentPanel from './IncidentPanel.jsx'", "import Nexus from './Nexus.jsx'")

const rig = `// Scroll drives the camera until the city is fully open, then OrbitControls takes over
function CameraRig({ progress, immersive }) {
    const first = useRef(true)
    const s = useMemo(() => new THREE.Spherical(), [])
    useFrame(({ camera, controls }, dt) => {
        if (immersive) return
        const t = THREE.MathUtils.smoothstep(progress.get(), 0, 0.92)
        const k = first.current ? 1 : 1 - Math.exp(-5 * dt)
        first.current = false
        s.setFromVector3(camera.position)
        s.radius += (THREE.MathUtils.lerp(62, 43.6, t) - s.radius) * k
        s.phi += (THREE.MathUtils.lerp(0.72, 1.07, t) - s.phi) * k
        const turn = THREE.MathUtils.lerp(0.1, Math.PI / 4, t) - s.theta
        s.theta += Math.atan2(Math.sin(turn), Math.cos(turn)) * k
        camera.position.setFromSpherical(s)
        controls?.target.lerp(new THREE.Vector3(), k)
        camera.lookAt(0, 0, 0)
    })
    return null
}

`
city = swap(city, 'export default function CityScene', rig + 'export default function CityScene')
city = swap(city, 'timeOfDay: timeOfDayTarget = 21.5 }', 'timeOfDay: timeOfDayTarget = 21.5, progress, immersive = true }')
city = swap(city, '<HoverLight />\n', '<HoverLight />\n            {progress && <CameraRig progress={progress} immersive={immersive} />}\n')
city = swap(city, 'autoRotate={!selectedId}', 'makeDefault\n                enabled={immersive}\n                autoRotate={immersive && !selectedId}')
// stray line with a missing "<" (HumanCrowd already draws the people)
city = city.replace(/\n[ \t]*Pedestrians nightFactor=\{nightFactor\} \/>/, '')

fs.copyFileSync('App.jsx', 'App.jsx.bak')
fs.copyFileSync('CityScene.jsx', 'CityScene.jsx.bak')
fs.writeFileSync('App.jsx', app)
fs.writeFileSync('CityScene.jsx', city)
console.log('Done. Backups: App.jsx.bak, CityScene.jsx.bak')