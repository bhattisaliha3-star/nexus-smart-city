import { AlertTriangle } from 'lucide-react'

const STATUS_STYLE = {
    REPORTED: 'bg-slate-700/60 text-slate-300',
    RESPONDING: 'bg-yellow-500/15 text-yellow-300',
    ON_SCENE: 'bg-red-500/15 text-red-400',
}

const BUTTONS = [
    ['ACCIDENT', 'Accident'],
    ['FIRE', 'Fire'],
    ['POWER_OUTAGE', 'Power outage'],
]

export default function IncidentPanel({ emergency, api }) {
    if (!emergency) return null

    const trigger = (type) => fetch(`${api}/api/incidents/${type}`, { method: 'POST' }).catch(() => {})

    return (
        <div className="absolute left-4 top-4 z-30 w-72 rounded-2xl border border-cyanx/30 bg-charcoal/85 p-4 text-sm shadow-2xl shadow-cyanx/10 backdrop-blur">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-100">
                    <AlertTriangle size={16} className="text-yellow-300" />
                    Emergency service
                </div>
                <span className="text-xs text-slate-400">Resolved: <span className="font-mono text-cyanx">{emergency.resolved}</span></span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
                {BUTTONS.map(([type, label]) => (
                    <button
                        key={type}
                        onClick={() => trigger(type)}
                        className="rounded-lg bg-electric/80 px-2 py-1.5 text-xs hover:opacity-90"
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div className="mt-3 space-y-2">
                {emergency.active.length === 0 && <div className="text-xs text-slate-500">No active incidents</div>}
                {emergency.active.map((inc) => (
                    <div key={inc.id} className="flex items-center justify-between rounded-lg bg-slate-800/60 px-3 py-2">
                        <div>
                            <div className="text-slate-100">{inc.label}</div>
                            <div className="font-mono text-xs text-slate-500">{inc.id}</div>
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[inc.status] || ''}`}>{inc.status}</span>
                    </div>
                ))}
            </div>

            {emergency.log.length > 0 && (
                <div className="mt-3 max-h-32 space-y-1 overflow-hidden border-t border-slate-700/60 pt-2 font-mono text-[11px] text-slate-400">
                    {emergency.log.map((line, i) => <div key={i}>{line}</div>)}
                </div>
            )}
        </div>
    )
}