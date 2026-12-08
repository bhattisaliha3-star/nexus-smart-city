import { useEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from 'framer-motion'
import { Droplets, Hospital, LayoutDashboard, Map, Zap } from 'lucide-react'
import CityScene from './CityScene.jsx'
import IncidentPanel from './IncidentPanel.jsx'

const PLACES = [
    { id: 'PWR-1', type: 'power', name: 'Power station', icon: Zap },
    { id: 'WTR-1', type: 'water', name: 'Water facility', icon: Droplets },
    { id: 'HOS-1', type: 'hospital', name: 'Hospital', icon: Hospital },
]

// true = the dashboard shows the glowing night city. The 3D view always uses the real Java time.
const NIGHT_DASHBOARD = true

// One shared glass style: see-through fill, strong blur, thin light edge, soft shadow
const GLASS = 'border border-white/15 bg-gradient-to-br from-white/[0.12] via-slate-900/35 to-slate-950/50 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_8px_32px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]'

const colorOf = (status) => (status === 'OPERATIONAL' ? '#34d399' : status === 'OFFLINE' ? '#f87171' : '#fde047')

// Activity is derived from real changes between Java snapshots
function useActivity(state) {
    const prev = useRef({})
    const [log, setLog] = useState([])
    useEffect(() => {
        if (!state) return
        const now = {}
        for (const o of state.infrastructure ?? []) now[o.id] = { label: o.name, status: o.status }
        for (const i of state.emergency?.active ?? []) now[`i-${i.id}`] = { label: `${i.type ?? 'Incident'} ${i.id}`, status: i.status, incident: true }
        const add = []
        for (const [k, v] of Object.entries(now)) {
            const old = prev.current[k]
            if (old ? old.status !== v.status : v.incident) add.push(`${v.label}: ${v.status}`)
        }
        for (const [k, v] of Object.entries(prev.current)) if (v.incident && !now[k]) add.push(`${v.label}: cleared`)
        prev.current = now
        if (add.length) setLog((l) => [...add.map((text) => ({ text, time: state.formattedTime, key: `${state.tick}${text}` })), ...l].slice(0, 5))
    }, [state])
    return log
}

// Keeps the last 40 real values of one number, one per Java tick
function useHistory(tick, value) {
    const [points, setPoints] = useState([])
    const lastTick = useRef(null)
    useEffect(() => {
        if (value == null || tick === lastTick.current) return
        lastTick.current = tick
        setPoints((p) => [...p, Number(value)].slice(-40))
    }, [tick, value])
    return points
}

function Panel({ title, children }) {
    return (
        <section className={`${GLASS} shrink-0 rounded-2xl p-3.5`}>
            <h2 className="mb-2.5 flex items-center gap-2 text-[11px] font-medium tracking-[0.18em] text-white/70">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_2px_rgba(103,232,249,0.7)]" />
                {title}
            </h2>
            {children}
        </section>
    )
}

function Trend({ points }) {
    if (points.length < 2) return <p className="text-xs text-white/45">Collecting readings...</p>
    const max = Math.max(100, ...points)
    const line = points.map((v, i) => `${(i / (points.length - 1)) * 200},${60 - (v / max) * 56}`).join(' ')
    return (
        <svg viewBox="0 0 200 60" preserveAspectRatio="none" className="h-16 w-full">
            {[4, 32, 60].map((y) => <line key={y} x1="0" x2="200" y1={y} y2={y} stroke="rgba(255,255,255,0.12)" strokeWidth="0.5" />)}
            <polygon points={`0,60 ${line} 200,60`} fill="rgba(34,211,238,0.18)" />
            <polyline points={line} fill="none" stroke="#22d3ee" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
    )
}

// slices: [{ label, value, color }]
function Donut({ slices, center }) {
    const total = slices.reduce((sum, s) => sum + s.value, 0)
    let used = 0
    return (
        <div className="flex items-center gap-4">
            <svg viewBox="0 0 42 42" className="h-20 w-20 shrink-0 drop-shadow-[0_0_8px_rgba(56,189,248,0.35)]">
                <circle cx="21" cy="21" r="15.9" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="5" />
                {total > 0 && slices.map((s) => {
                    const size = (s.value / total) * 100
                    const offset = 25 - used
                    used += size
                    return <circle key={s.label} cx="21" cy="21" r="15.9" fill="none" stroke={s.color} strokeWidth="5"
                                   pathLength="100" strokeDasharray={`${size} ${100 - size}`} strokeDashoffset={offset} />
                })}
                <text x="21" y="23.5" textAnchor="middle" fill="#e0f2fe" fontSize="7">{center}</text>
            </svg>
            <ul className="flex-1 space-y-1 text-xs">
                {slices.map((s) => (
                    <li key={s.label} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                        <span className="flex-1 text-slate-300">{s.label}</span>
                        <span>{s.value}</span>
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default function Nexus({ state, error, selected, setSelected, inspector, api }) {
    const [immersive, setImmersive] = useState(false)
    const p = useMotionValue(0) // 0 = dashboard, 1 = inside the city

    useMotionValueEvent(p, 'change', (v) => {
        const next = v > 0.92
        if (next === immersive) return
        setImmersive(next)
        if (!next) setSelected(null)
    })

    const go = (end) => {
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        animate(p, end ? 1 : 0, { duration: calm ? 0 : 0.8 })
    }
    const visit = (place) => { setSelected({ kind: 'static', ...place, icon: undefined }); go(true) }

    const fade = useTransform(p, [0.15, 0.6], [1, 0])
    const top = useTransform(p, [0.1, 0.5], [0, -90])
    const left = useTransform(p, [0.15, 0.6], [0, -360])
    const right = useTransform(p, [0.15, 0.6], [0, 360])
    const scrim = useTransform(p, [0.1, 0.75], [1, 0])
    const dashVisibility = useTransform(p, (v) => (v > 0.65 ? 'hidden' : 'visible'))
    const hud = useTransform(p, [0.75, 0.92], [0, 1])
    const hudVisibility = useTransform(p, (v) => (v < 0.75 ? 'hidden' : 'visible'))

    const infra = state?.infrastructure ?? []
    const incidents = state?.emergency?.active ?? []
    const log = useActivity(state)
    const find = (type) => infra.find((o) => o.type === type)
    const power = find('POWER_STATION')
    const water = find('WATER_FACILITY')
    const hosp = find('HOSPITAL')
    const history = useHistory(state?.tick, power?.loadPercent)
    const faults = infra.filter((o) => o.status !== 'OPERATIONAL')
    const openList = incidents.filter((i) => i.status !== 'RESOLVED')
    const open = openList.length
    const headline = error ? 'Simulation offline' : !state ? 'Connecting to the city'
        : open ? `${open} active incident${open > 1 ? 's' : ''}` : faults.length ? `${faults.length} facilities need attention` : 'The city is running normally'
    const metrics = [
        ['Active incidents', state ? open : '--'],
        ['Power load', power ? `${power.loadPercent}%` : '--'],
        ['Reservoir level', water ? `${water.reservoirLevel}%` : '--'],
        ['Free hospital beds', hosp ? hosp.totalBeds - hosp.occupiedBeds : '--'],
    ]
    const statusSlices = [
        { label: 'Operational', color: '#34d399', value: infra.filter((o) => o.status === 'OPERATIONAL').length },
        { label: 'Offline', color: '#f87171', value: infra.filter((o) => o.status === 'OFFLINE').length },
        { label: 'Other', color: '#fde047', value: faults.filter((o) => o.status !== 'OFFLINE').length },
    ]
    const bedSlices = hosp ? [
        { label: 'Occupied', color: '#38bdf8', value: hosp.occupiedBeds },
        { label: 'Free', color: '#1d4ed8', value: hosp.totalBeds - hosp.occupiedBeds },
    ] : []
    const alerts = [
        ...openList.map((i) => ({ key: `i-${i.id}`, text: `${i.type ?? 'Incident'} ${i.id}`, status: i.status, color: '#f87171' })),
        ...faults.map((o) => ({ key: o.id, text: o.name, status: o.status, color: colorOf(o.status) })),
    ]
    const nav = [
        { name: 'Command center', icon: LayoutDashboard, run: () => go(false) },
        { name: '3D city', icon: Map, run: () => go(true) },
        ...PLACES.map((x) => ({ name: x.name, icon: x.icon, run: () => visit(x) })),
    ]
    const realTime = state?.timeOfDay ?? 21.5
    const column = 'absolute bottom-3 top-[5.5rem] flex w-[calc(50%-1rem)] flex-col gap-3 overflow-y-auto [scrollbar-width:none] lg:w-72 2xl:w-80'

    return (
        <div className="relative h-dvh overflow-hidden bg-[#020817] text-slate-100"
            // On the outer div, so it hears the wheel from every layer. Wheel forward = zoom in.
             onWheel={(e) => { if (!immersive && e.deltaY < 0 && !e.target.closest('aside')) go(true) }}>
            <div className="absolute inset-0">
                <CityScene lights={state?.lights ?? []} incidents={incidents} selectedId={selected?.id ?? null}
                           onSelect={setSelected} timeOfDay={NIGHT_DASHBOARD && !immersive ? 21.5 : realTime}
                           progress={p} immersive={immersive} onExit={() => go(false)} />
            </div>
            {/* Blocks the camera while the dashboard is showing */}
            {!immersive && <div className="absolute inset-0 z-30" />}
            {/* Darkens only the edges, so the city in the middle stays bright */}
            <motion.div style={{ opacity: scrim }} className="pointer-events-none absolute inset-0 z-30 bg-[linear-gradient(90deg,rgba(2,8,23,0.65),transparent_30%,transparent_70%,rgba(2,8,23,0.65))]" />

            <motion.main style={{ visibility: dashVisibility }} className="absolute inset-0 z-40">
                <motion.header style={{ y: top, opacity: fade }} className={`${GLASS} absolute inset-x-3 top-3 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl px-5 text-xs text-white/70`}>
                    <span>{state ? `${state.isNight ? 'Night' : 'Day'} ${state.formattedTime} · tick ${state.tick}` : '--'}</span>
                    <div className="text-center">
                        <h1 className="bg-gradient-to-r from-white via-cyan-200 to-sky-400 bg-clip-text text-base font-semibold tracking-[0.3em] text-transparent md:text-xl">NEXUS SMART CITY</h1>
                        <p className="text-[11px] text-white/60">{headline}</p>
                    </div>
                    <span className={`text-right ${error ? 'text-red-400' : state ? 'text-emerald-400' : 'text-yellow-300'}`}>
                        ● {error ? 'Engine offline' : state ? 'Engine live' : 'Connecting'}
                    </span>
                </motion.header>

                <motion.aside style={{ x: left, opacity: fade }} className={`${column} left-3`}>
                    <Panel title="CITY OVERVIEW">
                        <div className="grid grid-cols-2 gap-2">
                            {metrics.map(([label, value]) => (
                                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.06] p-2.5">
                                    <div className="text-2xl font-extralight tabular-nums text-white">{value}</div>
                                    <div className="text-[11px] text-white/55">{label}</div>
                                </div>
                            ))}
                        </div>
                    </Panel>
                    <Panel title="POWER LOAD TREND"><Trend points={history} /></Panel>
                    <Panel title="FACILITY STATUS"><Donut slices={statusSlices} center={infra.length || '--'} /></Panel>
                </motion.aside>

                <motion.aside style={{ x: right, opacity: fade }} className={`${column} right-3`}>
                    <Panel title="ALERTS">
                        <div className="max-h-32 overflow-y-auto">
                            {alerts.map((a) => (
                                <div key={a.key} className="flex items-center gap-2 py-1 text-xs">
                                    <span style={{ color: a.color }}>▲</span>
                                    <span className="flex-1">{a.text}</span>
                                    <span style={{ color: a.color }}>{a.status?.toLowerCase()}</span>
                                </div>
                            ))}
                            {!alerts.length && <p className="text-xs text-white/45">{state ? 'No alerts.' : 'Waiting for data.'}</p>}
                        </div>
                    </Panel>
                    <Panel title="HOSPITAL BEDS">
                        {hosp ? <Donut slices={bedSlices} center={`${Math.round((hosp.occupiedBeds / (hosp.totalBeds || 1)) * 100)}%`} />
                            : <p className="text-xs text-white/45">Waiting for data.</p>}
                    </Panel>
                    <Panel title="INFRASTRUCTURE">
                        <div className="max-h-36 overflow-y-auto">
                            {infra.map((o) => (
                                <button key={o.id} onClick={() => visit(PLACES.find((x) => x.id === o.id) ?? { id: o.id, name: o.name })}
                                        className="flex w-full justify-between gap-2 py-1 text-left text-xs hover:text-cyan-300">
                                    <span>{o.name}</span>
                                    <span style={{ color: colorOf(o.status) }}>{o.status.toLowerCase()}</span>
                                </button>
                            ))}
                            {!infra.length && <p className="text-xs text-white/45">Run Main in IntelliJ to load facilities.</p>}
                        </div>
                    </Panel>
                    <Panel title="RECENT ACTIVITY">
                        {log.map((e) => (
                            <div key={e.key} className="flex gap-3 py-1 text-xs"><span className="text-white/45">{e.time}</span>{e.text}</div>
                        ))}
                        {!log.length && <p className="text-xs text-white/45">No changes yet.</p>}
                    </Panel>
                </motion.aside>
            </motion.main>

            {/* Dashboard: dock at the bottom. 3D city: icon rail on the left. */}
            <nav className={`${GLASS} absolute z-50 flex gap-1 rounded-2xl p-1.5 ${immersive
                ? 'left-2 top-1/2 -translate-y-1/2 flex-col md:left-4'
                : 'bottom-3 left-1/2 -translate-x-1/2'}`}>
                {nav.map(({ name, icon: Icon, run }) => (
                    <button key={name} onClick={run} aria-label={name} className="group relative rounded-xl p-2.5 text-white/75 transition hover:bg-white/15 hover:text-white">
                        <Icon size={18} />
                        <span className={`pointer-events-none absolute hidden whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs group-hover:block group-focus-visible:block ${immersive
                            ? 'left-full top-2 ml-3' : 'bottom-full left-1/2 mb-3 -translate-x-1/2'}`}>{name}</span>
                    </button>
                ))}
            </nav>

            <motion.div style={{ opacity: hud, visibility: hudVisibility }} className="pointer-events-none absolute inset-0 z-40 [&>*]:pointer-events-auto">
                <IncidentPanel emergency={state?.emergency ?? null} api={api} />
                {inspector}
                <div className="!pointer-events-none absolute bottom-3 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-lg bg-slate-950/80 px-3 py-1.5 text-center text-xs text-slate-400">
                    Drag to rotate. Scroll or pinch to zoom. {error ? 'Java engine offline.' : 'Zoom all the way out for the command center.'}
                </div>
            </motion.div>
        </div>
    )
}