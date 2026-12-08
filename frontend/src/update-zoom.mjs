// Run once in src, after apply-nexus.mjs:  node update-zoom.mjs
import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
const swap = (src, find, put) => {
    if (!(typeof find === 'string' ? src.includes(find) : find.test(src))) throw new Error('Not found, nothing written: ' + find)
    return src.replace(find, () => put)
}
let nexus = read('Nexus.jsx')
// plain wheel now zooms the city
nexus = swap(nexus, /[ \t]*\/\/ Plain wheel scrolls[\s\S]*?\}, \[\]\)\n/, '')
// no page scrolling inside the city
nexus = swap(nexus, 'className="h-dvh overflow-y-auto ', "className={`h-dvh ${immersive ? 'overflow-hidden' : 'overflow-y-auto'} ")
nexus = swap(nexus, 'bg-[#050b18] text-slate-100">', 'bg-[#050b18] text-slate-100`}>')
nexus = swap(nexus, 'immersive={immersive} />', 'immersive={immersive} onExit={() => go(false)} />')
nexus = swap(nexus, 'Ctrl + scroll or pinch to zoom.', 'Scroll or pinch to zoom.')
nexus = swap(nexus, 'Scroll up for the command center.', 'Zoom all the way out for the command center.')

let city = read('CityScene.jsx')
const exit = `// Opens the dashboard only when the user keeps zooming out at the far limit
function ZoomExit({ immersive, onExit }) {
    const { gl, camera, controls } = useThree()
    const exitRef = useRef(onExit)
    exitRef.current = onExit
    useEffect(() => {
        if (!immersive || !controls) return undefined
        const el = gl.domElement
        const far = () => camera.position.distanceTo(controls.target) > 64
        let pinch = false
        const wheel = (e) => { if (e.deltaY > 0 && far()) exitRef.current?.() }
        const start = (e) => { if (e.touches.length === 2) pinch = true }
        const end = (e) => {
            if (e.touches.length) return
            if (pinch && far()) exitRef.current?.()
            pinch = false
        }
        el.addEventListener('wheel', wheel)
        el.addEventListener('touchstart', start)
        el.addEventListener('touchend', end)
        return () => {
            el.removeEventListener('wheel', wheel)
            el.removeEventListener('touchstart', start)
            el.removeEventListener('touchend', end)
        }
    }, [immersive, gl, camera, controls])
    return null
}

`
city = swap(city, 'export default function CityScene', exit + 'export default function CityScene')
city = swap(city, 'progress, immersive = true }', 'progress, immersive = true, onExit }')
city = swap(city, '<HoverLight />\n', '<HoverLight />\n            <ZoomExit immersive={immersive} onExit={onExit} />\n')

fs.writeFileSync('Nexus.jsx', nexus)
fs.writeFileSync('CityScene.jsx', city)
console.log('Done')