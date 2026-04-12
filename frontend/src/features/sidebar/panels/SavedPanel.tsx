import { AnimatePresence, motion } from 'framer-motion'
import { BookmarkPlus, Loader2, MapPin, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useToast } from '../../../components/ui/Toast'
import { useDashboardStore } from '../../../store/dashboardStore'
import { deleteSaved, fetchSaved, saveLocation } from '../../../services/dbService'
import type { SavedItem } from '../../../services/dbService'

const TAG_COLORS: Record<string, string> = {
  Commercial:  'bg-blue-500/15 text-blue-400 ring-blue-500/30',
  Retail:      'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30',
  Tech:        'bg-violet-500/15 text-violet-400 ring-violet-500/30',
  Industrial:  'bg-orange-500/15 text-orange-400 ring-orange-500/30',
  Healthcare:  'bg-rose-500/15 text-rose-400 ring-rose-500/30',
  Education:   'bg-amber-500/15 text-amber-400 ring-amber-500/30',
}
const tagCls = (tag: string) =>
  TAG_COLORS[tag] ?? 'bg-ui-surface-hover/60 text-ui-muted ring-ui-border'

const scoreColor = (s: number | null) =>
  s == null ? 'text-ui-muted' :
  s >= 70   ? 'text-emerald-400' :
  s >= 40   ? 'text-amber-400'   : 'text-rose-400'

export function SavedPanel() {
  const [items,   setItems]   = useState<SavedItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const { toast } = useToast()

  const selectedCoordinates  = useDashboardStore((s) => s.selectedCoordinates)
  const selectedLocationLabel = useDashboardStore((s) => s.selectedLocationLabel)
  const score                = useDashboardStore((s) => s.score)
  const loadHistoryLocation  = useDashboardStore((s) => s.loadHistoryLocation)
  const isAuthenticated      = useDashboardStore((s) => s.user.isAuthenticated)

  const load = async () => {
    setLoading(true)
    const data = await fetchSaved()
    setItems(data)
    setLoading(false)
  }

  useEffect(() => { if (isAuthenticated) load() }, [isAuthenticated])

  const handleSaveCurrent = async () => {
    if (!selectedCoordinates) { toast('Select a location on the map first'); return }
    setSaving(true)
    try {
      const id = await saveLocation({
        name:  selectedLocationLabel ?? `${selectedCoordinates.lat.toFixed(4)}, ${selectedCoordinates.lng.toFixed(4)}`,
        lat:   selectedCoordinates.lat,
        lng:   selectedCoordinates.lng,
        score: score?.totalScore ?? null,
        tag:   'Commercial',
      })
      toast('✓ Location saved!')
      setItems((prev) => [{
        id,
        name:     selectedLocationLabel ?? 'Unknown',
        lat:      selectedCoordinates.lat,
        lng:      selectedCoordinates.lng,
        score:    score?.totalScore ?? null,
        tag:      'Commercial',
        saved_at: new Date().toISOString(),
      }, ...prev])
    } catch (e: any) {
      toast(`Error: ${e.message}`)
    }
    setSaving(false)
  }

  const handleDelete = async (item: SavedItem) => {
    try {
      await deleteSaved(item.id)
      setItems((prev) => prev.filter((x) => x.id !== item.id))
      toast('Removed')
    } catch (e: any) {
      toast(`Error: ${e.message}`)
    }
  }

  if (!isAuthenticated) {
    return <p className="py-8 text-center text-xs text-ui-muted">Sign in to save locations.</p>
  }

  return (
    <div className="space-y-3">
      {/* Action bar */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-ui-muted">
          {loading ? 'Loading…' : `${items.length} saved site${items.length !== 1 ? 's' : ''}`}
        </span>
        <div className="flex items-center gap-1.5">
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
          {selectedCoordinates && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleSaveCurrent}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-ui-accent/20 px-2.5 py-1.5 text-[11px] font-semibold text-ui-accent ring-1 ring-ui-accent/30 transition hover:bg-ui-accent/30 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <BookmarkPlus className="h-3 w-3" />}
              Save current
            </motion.button>
          )}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-ui-surface-hover/40" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-ui-muted">
          <MapPin className="h-8 w-8 opacity-30" />
          <p className="text-xs">No saved sites yet.</p>
          <p className="text-[10px]">Analyse a location and hit "Save current".</p>
        </div>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {items.map((item, i) => (
              <motion.li
                key={item.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ delay: i * 0.04, duration: 0.25 }}
                className="group flex items-start gap-3 rounded-xl border border-ui-border bg-ui-glass/60 p-2.5 transition hover:border-ui-accent/30 hover:bg-ui-accent/5"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ui-accent/15 mt-0.5">
                  <MapPin className="h-3.5 w-3.5 text-ui-accent" />
                </div>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => loadHistoryLocation({
                    id: item.id, name: item.name,
                    coordinates: { lat: item.lat, lng: item.lng },
                  })}
                >
                  <p className="truncate text-xs font-semibold text-ui-text">{item.name}</p>
                  <p className="mt-0.5 truncate text-[10px] tabular-nums text-ui-muted">
                    {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold ring-1 ${tagCls(item.tag)}`}>
                      {item.tag}
                    </span>
                    {item.score != null && (
                      <span className={`text-[10px] font-bold tabular-nums ${scoreColor(item.score)}`}>
                        {item.score.toFixed(0)}/100
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="shrink-0 rounded-lg p-1 text-ui-muted opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}
