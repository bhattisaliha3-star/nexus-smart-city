import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Building2, Droplets, Home, Hospital, Lightbulb, Trees, X, Zap, TrafficCone } from 'lucide-react'
import Nexus from './Nexus.jsx'

const API = 'https://nexus-smart-city-0f578.containers.snapdeploy.app'

const ICONS = {
    residential: Home,
    commercial: Building2,
    power: Zap,
    water: Droplets,
    hospital: Hospital,
    park: Trees,
    streetlight: Lightbulb,
    light: TrafficCone,
}

const SIGNAL_TEXT = { RED: 'text-red-400', GREEN: 'text-green-400', YELLOW: 'text-yellow-300' }

const STATUS_STYLE = {
    OPERATIONAL: 'bg-green-500/15 text-green-400',
    DEGRADED: 'bg-yellow-500/15 text-yellow-300',
    OFFLINE: 'bg-red-500/15 text-red-400',
}

function Row({ label, children }) {
    return (
        <div className="flex items-center justify-between">
            <span className="text-slate-400">{label}</span>
            <span>{children}</span>
        </div>
    )
}

// inverse = true means a LOW value is the dangerous one (e.g. water level)
function Bar({ percent, inverse = false }) {
    const p = Math.max(0, Math.min(100, percent))
    const danger = inverse ? 100 - p : p
    const color = danger >= 85 ? 'bg-red-400' : danger >= 65 ? 'bg-yellow-300' : 'bg-cyanx'
    return (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700/60">
            <div className={`h-full ${color} transition-all duration-500`} style={{ width: `${p}%` }} />
        </div>
    )
}

// Shows the fields that belong to each type of Java object
function LiveDetails({ live }) {
    switch (live.type) {
        case 'TRAFFIC_LIGHT':
            return (
                <Row label="Signal">
                    <span className={SIGNAL_TEXT[live.signal]}>{live.signal}</span>
                </Row>
            )
        case 'HOSPITAL':
            return (
                <>
                    <Row label="Beds">{live.occupiedBeds} / {live.totalBeds}</Row>
                    <Bar percent={(live.occupiedBeds / live.totalBeds) * 100} />
                    <Row label="Ambulances free">{live.availableAmbulances} / {live.totalAmbulances}</Row>
                    <Row label="Patients turned away">{live.patientsTurnedAway}</Row>
                </>
            )
        case 'POWER_STATION':
            return (
                <>
                    <Row label="Load">{live.loadMw} / {live.capacityMw} MW</Row>
                    <Bar percent={live.loadPercent} />
                    <Row label="Utilisation">{live.loadPercent}%</Row>
                </>
            )
        case 'WATER_FACILITY':
            return (
                <>
                    <Row label="Reservoir">{live.reservoirLevel}%</Row>
                    <Bar percent={live.reservoirLevel} inverse />
                </>
            )
        default:
            return null
    }
}

export default function App() {
    const [state, setState] = useState(null)
    const [error, setError] = useState(false)
    const [selected, setSelected] = useState(null)

    const load = useCallback(() => {
        fetch(`${API}/api/state`)
            .then((r) => r.json())
            .then((d) => { setState(d); setError(false) })
            .catch(() => setError(true))
    }, [])

    useEffect(() => {
        load()
        const timer = setInterval(load, 1000)
        return () => clearInterval(timer)
    }, [load])

    const toggle = (id) => fetch(`${API}/api/toggle/${id}`, { method: 'POST' }).then(load)

    const lights = state ? state.lights : []
    const infrastructure = state && state.infrastructure ? state.infrastructure : []
    const liveById = Object.fromEntries(infrastructure.map((o) => [o.id, o]))
    const incidents = state && state.emergency ? state.emergency.active : []

    // A selected thing is "live" when the Java engine has an object with the same id
    const live = selected ? liveById[selected.id] : null
    const Icon = selected ? ICONS[selected.kind === 'light' ? 'light' : selected.type] : null

    return (
        <Nexus state={state} error={error} selected={selected} setSelected={setSelected} api={API}
            inspector={(
                <AnimatePresence>
                    {selected && (
                        <motion.aside
                            key={selected.id}
                            initial={{ opacity: 0, x: 40 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 40 }}
                            transition={{ duration: 0.25 }}
                            className="absolute right-4 top-4 z-30 w-80 rounded-2xl border border-cyanx/30 bg-charcoal/85 p-5 shadow-2xl shadow-cyanx/10 backdrop-blur"
                        >
                            <div className="flex items-start justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="rounded-lg bg-cyanx/10 p-2 text-cyanx">{Icon && <Icon size={20} />}</div>
                                    <div>
                                        <div className="text-base text-slate-100">
                                            {live ? live.name : (selected.name || selected.id)}
                                        </div>
                                        <div className="font-mono text-xs text-slate-500">{selected.id}</div>
                                    </div>
                                </div>
                                <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-slate-200">
                                    <X size={18} />
                                </button>
                            </div>

                            {live && (
                                <div className="mt-4 space-y-3 text-sm">
                                    <div className="inline-block rounded-full bg-electric/20 px-2 py-0.5 text-xs text-electric">LIVE from Java engine</div>
                                    <Row label="Status">
                                        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[live.status] || ''}`}>{live.status}</span>
                                    </Row>
                                    <LiveDetails live={live} />
                                    <button
                                        onClick={() => toggle(live.id)}
                                        className="w-full rounded-lg bg-electric px-4 py-2 text-sm hover:opacity-90"
                                    >
                                        {live.status === 'OFFLINE' ? 'Restore power' : 'Cut power'}
                                    </button>
                                </div>
                            )}

                            {!live && selected.kind === 'static' && (
                                <div className="mt-4 space-y-3 text-sm">
                                    <div className="inline-block rounded-full bg-slate-700/60 px-2 py-0.5 text-xs capitalize text-slate-300">{selected.type}</div>
                                    <p className="text-slate-300">{selected.desc}</p>
                                    <p className="text-xs text-slate-500">
                                        Layout only for now. This building has no Java object yet, so there is no live data or controls.
                                    </p>
                                </div>
                            )}
                        </motion.aside>
                    )}
                </AnimatePresence>
            )}
        />
    )
}
