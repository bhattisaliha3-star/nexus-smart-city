import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const RANGES = [
    { label: '5m', seconds: 300, full: '5 minutes' },
    { label: '15m', seconds: 900, full: '15 minutes' },
    { label: '30m', seconds: 1800, full: '30 minutes' },
    { label: '1h', seconds: 3600, full: '1 hour' },
]
const POLL_MS = 2000
const HIGH = 65
const CRITICAL = 85

const STATUS = {
    normal: { text: 'Normal', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' },
    high: { text: 'High Demand', cls: 'bg-yellow-400/15 text-yellow-200 border-yellow-300/30' },
    critical: { text: 'Critical', cls: 'bg-red-500/15 text-red-300 border-red-400/30' },
    offline: { text: 'Offline', cls: 'bg-red-500/15 text-red-300 border-red-400/30' },
}

function statusOf(latest) {
    if (latest.status === 'OFFLINE') return STATUS.offline
    if (latest.loadPercent >= CRITICAL) return STATUS.critical
    if (latest.loadPercent >= HIGH) return STATUS.high
    return STATUS.normal
}

const clock = (t, withSeconds) =>
    new Date(t).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: withSeconds ? '2-digit' : undefined })

function duration(sec) {
    const s = Math.round(sec)
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

function Stat({ label, value, tone = 'text-white' }) {
    return (
        <div className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1.5">
            <div className={`text-sm font-light tabular-nums ${tone}`}>{value}</div>
            <div className="text-[10px] text-white/50">{label}</div>
        </div>
    )
}

function TrendTooltip({ active, payload }) {
    if (!active || !payload?.length) return null
    const p = payload[0].payload
    const metrics = [
        ['Load', `${p.load}%`],
        typeof p.loadMw === 'number' && ['Demand', `${p.loadMw} MW`],
        typeof p.capacityMw === 'number' && ['Capacity', `${p.capacityMw} MW`],
        p.status && ['Status', String(p.status).toLowerCase()],
    ].filter(Boolean)
    return (
        <div className="rounded-lg border border-cyan-300/30 bg-slate-950/90 px-2.5 py-2 text-[11px] shadow-[0_0_18px_rgba(34,211,238,0.25)] backdrop-blur">
            <div className="font-mono text-cyan-200">{clock(p.t, true)}</div>
            {p.simTime && <div className="mb-1 text-white/45">simulated {p.simTime} · tick {p.tick}</div>}
            {metrics.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                    <span className="text-white/55">{k}</span>
                    <span className="tabular-nums text-white">{v}</span>
                </div>
            ))}
        </div>
    )
}

function LiveDot({ cx, cy }) {
    if (cx == null || cy == null) return null
    return (
        <g>
            <circle cx={cx} cy={cy} r={4} fill="#22d3ee" opacity={0.4}>
                <animate attributeName="r" values="4;10;4" dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.45;0;0.45" dur="2s" repeatCount="indefinite" />
            </circle>
            <circle cx={cx} cy={cy} r={3.2} fill="#e0f2fe" stroke="#22d3ee" strokeWidth={1.5} />
        </g>
    )
}

function yScale(values) {
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    let min = Math.max(0, Math.floor((lo - 5) / 5) * 5)
    let max = Math.min(100, Math.ceil((hi + 5) / 5) * 5)
    if (max - min < 20) max = Math.min(100, min + 20)
    if (max - min < 20) min = Math.max(0, max - 20)
    return [min, max]
}

export default function PowerLoadTrend({ api, online }) {
    const [seconds, setSeconds] = useState(300)
    const [data, setData] = useState(null)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        if (!online) return undefined
        let stop = false
        const ctl = new AbortController()
        const load = () => fetch(`${api}/api/power/history?seconds=${seconds}`, { signal: ctl.signal })
            .then((r) => { if (!r.ok) throw new Error(r.status); return r.json() })
            .then((d) => { if (!stop) { setData(d); setFailed(false) } })
            .catch(() => { if (!stop && !ctl.signal.aborted) setFailed(true) })
        load()
        const id = setInterval(load, POLL_MS)
        return () => { stop = true; ctl.abort(); clearInterval(id) }
    }, [api, seconds, online])

    const rows = useMemo(
        () => (data?.points ?? []).filter((p) => typeof p.loadPercent === 'number').map((p) => ({ ...p, load: p.loadPercent })),
        [data],
    )

    const selector = (
        <div className="mb-2 flex gap-1" role="group" aria-label="Time range">
            {RANGES.map((r) => (
                <button key={r.label} onClick={() => setSeconds(r.seconds)} aria-pressed={seconds === r.seconds}
                        title={`Last ${r.full}`}
                        className={`flex-1 rounded-md border px-2 py-1 text-[11px] transition ${seconds === r.seconds
                            ? 'border-cyan-300/50 bg-cyan-400/15 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.25)]'
                            : 'border-white/10 bg-white/[0.04] text-white/55 hover:text-white'}`}>
                    {r.label}
                </button>
            ))}
        </div>
    )

    let message = null
    if (!online) message = 'Simulation offline. No power readings available.'
    else if (failed) message = 'Power history unavailable. Check that the Java engine is running the updated API.'
    else if (!data) message = 'Loading power history...'
    else if (!rows.length) message = 'Waiting for power station readings...'

    if (message) {
        return (
            <div>
                {selector}
                <p className="py-6 text-center text-xs text-white/45">{message}</p>
            </div>
        )
    }

    const latest = rows[rows.length - 1]
    const status = statusOf(latest)
    const delta = typeof data.previous === 'number' ? Math.round((latest.load - data.previous) * 10) / 10 : null
    const deltaText = delta == null ? '--' : `${delta > 0 ? '+' : ''}${delta} pts`
    const deltaTone = delta == null || delta === 0 ? 'text-white' : delta > 0 ? 'text-yellow-200' : 'text-cyan-200'
    const [yMin, yMax] = yScale(rows.map((r) => r.load))
    const covered = (latest.t - rows[0].t) / 1000
    const partial = covered < seconds * 0.95

    return (
        <div>
            {selector}
            <div className="mb-2 flex items-end justify-between">
                <div className="text-3xl font-extralight tabular-nums text-white drop-shadow-[0_0_10px_rgba(34,211,238,0.45)]">
                    {latest.load}<span className="text-lg text-white/50">%</span>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] ${status.cls}`}>{status.text}</span>
            </div>
            <div className="mb-2 grid grid-cols-3 gap-1.5">
                <Stat label="Change vs last" value={deltaText} tone={deltaTone} />
                <Stat label="Peak" value={typeof data.peak === 'number' ? `${data.peak}%` : '--'} />
                <Stat label="Min" value={typeof data.min === 'number' ? `${data.min}%` : '--'} />
            </div>

            <div className="h-36 w-full [&_.recharts-area-curve]:drop-shadow-[0_0_4px_rgba(34,211,238,0.6)]">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
                        <defs>
                            <linearGradient id="powerFill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.4} />
                                <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(148,163,184,0.14)" strokeDasharray="3 4" vertical={false} />
                        <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickCount={4} minTickGap={28}
                               tickFormatter={(t) => clock(t, seconds <= 300)} stroke="rgba(255,255,255,0.15)"
                               tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 9 }} />
                        <YAxis domain={[yMin, yMax]} tickCount={5} allowDecimals={false} tickFormatter={(v) => `${v}%`}
                               stroke="rgba(255,255,255,0.15)" tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 9 }} />
                        {HIGH > yMin && HIGH < yMax && <ReferenceLine y={HIGH} stroke="#fde047" strokeOpacity={0.35} strokeDasharray="2 4" />}
                        {CRITICAL > yMin && CRITICAL < yMax && <ReferenceLine y={CRITICAL} stroke="#f87171" strokeOpacity={0.4} strokeDasharray="2 4" />}
                        <Tooltip content={<TrendTooltip />} cursor={{ stroke: 'rgba(103,232,249,0.4)', strokeDasharray: '3 3' }} />
                        <Area type="monotone" dataKey="load" stroke="#22d3ee" strokeWidth={2} fill="url(#powerFill)"
                              animationDuration={400}
                              dot={rows.length <= 40 ? { r: 2, fill: '#0b1220', stroke: '#22d3ee', strokeWidth: 1.5 } : false}
                              activeDot={{ r: 4, fill: '#e0f2fe', stroke: '#22d3ee', strokeWidth: 2 }} />
                        <ReferenceDot x={latest.t} y={latest.load} r={4} shape={<LiveDot />} isFront />
                    </AreaChart>
                </ResponsiveContainer>
            </div>

            <p className="mt-1.5 text-[10px] text-white/40">
                {partial ? `Showing ${duration(covered)} collected so far` : `Last ${RANGES.find((r) => r.seconds === seconds).full}`}
                {' · '}{data.count} readings, 1 per tick
            </p>
        </div>
    )
}