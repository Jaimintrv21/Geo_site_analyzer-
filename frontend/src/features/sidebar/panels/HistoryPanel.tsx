import { AnimatePresence, motion } from 'framer-motion'
import { BarChart3, Clock, Loader2, MapPin, RefreshCw, Trash2 } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { useToast } from '../../../components/ui/Toast'
import { useDashboardStore } from '../../../store/dashboardStore'
import { deleteHistory, fetchHistory } from '../../../services/dbService'
import type { HistoryItem } from '../../../services/dbService'

const scoreColor = (s: number | null) =>
  s == null ? 'text-ui-muted' :
  s >= 70   ? 'text-emerald-400' :
  s >= 40   ? 'text-amber-400'  : 'text-rose-400'

const scoreBg = (s: number | null) =>
  s == null ? 'bg-ui-border'   :
  s >= 70   ? 'bg-emerald-400' :
  s >= 40   ? 'bg-amber-400'   : 'bg-rose-400'

function relativeTime(iso: string) {
  if (!iso) return ''
  try {
    const diff = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(diff / 60_000)
    if (mins < 1)   return 'just now'
    if (mins < 60)  return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24)   return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  } catch { return '' }
}

export const HistoryPanel = memo(function HistoryPanel() {
  const [items,   setItems]   = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  const loadHistoryLocation = useDashboardStore((s) => s.loadHistoryLocation)
  const isAuthenticated     = useDashboardStore((s) => s.user.isAuthenticated)

  const load = async () => {
    setLoading(true)
    const data = await fetchHistory(50)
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
    return <p className="py-8 text-center text-xs text-ui-muted">Sign in to see history.</p>
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1 text-[10px] text-ui-muted">
          <BarChart3 className="h-3 w-3" />
          {loading ? 'Loading…' : `${items.length} analyses`}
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
        <div className="space-y-1.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-ui-surface-hover/40" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-ui-muted">
          <Clock className="h-8 w-8 opacity-30" />
          <p className="text-xs">No analysis history yet.</p>
          <p className="text-[10px]">Analyse a location to see it here.</p>
        </div>
      ) : (
        <div className="max-h-72 space-y-1.5 overflow-y-auto overflow-x-hidden pr-0.5 scrollbar-hide">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ delay: i * 0.03 }}
                className="group flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => loadHistoryLocation({
                    id: item.id, name: item.name,
                    coordinates: { lat: item.lat, lng: item.lng },
                  })}
                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border border-ui-border bg-ui-glass/40 px-3 py-2 text-left text-xs text-ui-text transition hover:bg-ui-surface-hover active:scale-[0.98]"
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${scoreBg(item.score)}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-medium">{item.name}</span>
                      <span className={`shrink-0 text-[11px] font-bold tabular-nums ${scoreColor(item.score)}`}>
                        {item.score != null ? `${item.score.toFixed(0)}/100` : '—'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-ui-muted">
                      <MapPin className="h-2.5 w-2.5 shrink-0" />
                      <span className="tabular-nums">{item.lat.toFixed(4)}, {item.lng.toFixed(4)}</span>
                      <span className="opacity-60">· {relativeTime(item.created_at)}</span>
                    </div>
                  </div>
                </button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.1 }}
                  onClick={() => handleDelete(item)}
                  className="shrink-0 rounded-lg p-1.5 text-ui-muted opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </motion.button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
})
