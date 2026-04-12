import { AnimatePresence, motion } from 'framer-motion'
import { Clock, Loader2, MapPin, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useToast } from '../../../components/ui/Toast'
import { useDashboardStore } from '../../../store/dashboardStore'
import { deleteHistory, fetchHistory } from '../../../services/dbService'
import type { HistoryItem } from '../../../services/dbService'

const scoreColor = (s: number | null) =>
  s == null ? 'text-ui-muted' :
  s >= 70   ? 'text-emerald-400' :
  s >= 40   ? 'text-amber-400'  : 'text-rose-400'

const scoreBg = (s: number | null) =>
  s == null ? 'bg-ui-surface-hover/50' :
  s >= 70   ? 'bg-emerald-400' :
  s >= 40   ? 'bg-amber-400'   : 'bg-rose-400'

function relativeTime(iso: string) {
  if (!iso) return ''
  try {
    const diff = Date.now() - new Date(iso).getTime()
    const mins  = Math.floor(diff / 60_000)
    if (mins < 1)   return 'just now'
    if (mins < 60)  return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24)   return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  } catch { return '' }
}

export function RecentsPanel() {
  const [items,   setItems]   = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  const loadHistoryLocation = useDashboardStore((s) => s.loadHistoryLocation)
  const isAuthenticated     = useDashboardStore((s) => s.user.isAuthenticated)

  const load = async () => {
    setLoading(true)
    const data = await fetchHistory(30)
    setItems(data)
    setLoading(false)
  }

  useEffect(() => { if (isAuthenticated) load() }, [isAuthenticated])

  const handleDelete = async (item: HistoryItem) => {
    try {
      await deleteHistory(item.id)
      setItems((prev) => prev.filter((x) => x.id !== item.id))
    } catch (e: any) {
      toast(`Error: ${e.message}`)
    }
  }

  if (!isAuthenticated) {
    return <p className="py-8 text-center text-xs text-ui-muted">Sign in to see recent locations.</p>
  }

  return (
    <div className="space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <p className="text-[10px] text-ui-muted">
          {loading ? 'Loading…' : `${items.length} recent location${items.length !== 1 ? 's' : ''}`}
        </p>
        <motion.button
          type="button"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          onClick={load}
          disabled={loading}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-ui-muted transition hover:bg-ui-surface-hover hover:text-ui-text"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </motion.button>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-ui-surface-hover/40" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-ui-muted">
          <Clock className="h-8 w-8 opacity-30" />
          <p className="text-xs">No recent locations.</p>
          <p className="text-[10px]">Click the map to analyse a location.</p>
        </div>
      ) : (
        <ul className="space-y-1.5">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.li
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ delay: i * 0.03 }}
                className="group"
              >
                <div className="flex items-center gap-2 rounded-xl border border-ui-border bg-ui-glass/50 px-3 py-2.5 transition hover:border-ui-accent/30 hover:bg-ui-accent/5">
                  {/* Score dot */}
                  <span className={`h-2 w-2 shrink-0 rounded-full ${scoreBg(item.score)}`} />
                  {/* Main button */}
                  <button
                    type="button"
                    onClick={() => loadHistoryLocation({
                      id: item.id, name: item.name,
                      coordinates: { lat: item.lat, lng: item.lng },
                    })}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <p className="truncate text-xs font-medium text-ui-text">{item.name}</p>
                      {item.score != null && (
                        <span className={`shrink-0 text-[10px] font-bold tabular-nums ${scoreColor(item.score)}`}>
                          {item.score.toFixed(0)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <MapPin className="h-2.5 w-2.5 shrink-0 text-ui-muted" />
                      <p className="text-[10px] tabular-nums text-ui-muted">
                        {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                      </p>
                      <span className="text-[10px] text-ui-muted/60">· {relativeTime(item.created_at)}</span>
                    </div>
                  </button>
                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="shrink-0 rounded-lg p-1 text-ui-muted opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}
