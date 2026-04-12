import { AnimatePresence, motion } from 'framer-motion'
import { Clock, GitCompareArrows, Loader2, MapPin, Save, X } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { getScore } from '../../../services/api'
import { fetchCompareHistory, saveCompare } from '../../../services/dbService'
import type { CompareItem } from '../../../services/dbService'
import type { ScoreResponse } from '../../../types/geo'
import { useDashboardStore } from '../../../store/dashboardStore'
import { useToast } from '../../../components/ui/Toast'

function relativeTime(iso: string) {
  if (!iso) return ''
  try {
    const diff = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(diff / 60_000)
    if (mins < 1)  return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24)  return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  } catch { return '' }
}

// ── Sub-component: Comparison meter ──────────────────────────────────────
function ScoreMeter({
  label, valA, valB,
}: { label: string; valA: number; valB: number }) {
  return (
    <div className="text-xs">
      <p className="mb-1 text-center text-[10px] uppercase tracking-wide text-ui-muted">{label}</p>
      <div className="flex items-center gap-2">
        <span className="w-7 text-right font-bold tabular-nums text-ui-text">{valA.toFixed(0)}</span>
        <div className="flex h-2.5 flex-1 gap-[2px]">
          <div className="flex flex-1 justify-end overflow-hidden rounded-l-full bg-ui-surface-hover/50">
            <div className="h-full bg-ui-accent" style={{ width: `${valA}%` }} />
          </div>
          <div className="flex-1 overflow-hidden rounded-r-full bg-ui-surface-hover/50">
            <div className="h-full bg-violet-400" style={{ width: `${valB}%` }} />
          </div>
        </div>
        <span className="w-7 text-left font-bold tabular-nums text-ui-text">{valB.toFixed(0)}</span>
      </div>
    </div>
  )
}

// ── History drawer ────────────────────────────────────────────────────────
function CompareHistoryDrawer({ onClose }: { onClose: () => void }) {
  const [items,   setItems]   = useState<CompareItem[]>([])
  const [loading, setLoading] = useState(true)
  const isAuth = useDashboardStore((s) => s.user.isAuthenticated)

  useEffect(() => {
    if (!isAuth) { setLoading(false); return }
    fetchCompareHistory(20).then((data) => { setItems(data); setLoading(false) })
  }, [isAuth])

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="mt-3 rounded-xl border border-ui-border/50 bg-ui-glass/30 p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ui-muted">Past Comparisons</p>
        <button type="button" onClick={onClose} className="text-ui-muted hover:text-ui-text">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {loading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-4 w-4 animate-spin text-ui-muted" />
        </div>
      ) : !isAuth ? (
        <p className="py-4 text-center text-[11px] text-ui-muted">Sign in to see history.</p>
      ) : items.length === 0 ? (
        <p className="py-4 text-center text-[11px] text-ui-muted">No saved comparisons yet.</p>
      ) : (
        <ul className="max-h-48 space-y-1.5 overflow-y-auto scrollbar-hide">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-ui-border/30 bg-ui-surface-hover/30 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-ui-text font-medium">
                    {item.zone_a.name ?? `${item.zone_a.lat.toFixed(3)},${item.zone_a.lng.toFixed(3)}`}
                  </p>
                  <p className="truncate text-ui-muted">
                    vs {item.zone_b.name ?? `${item.zone_b.lat.toFixed(3)},${item.zone_b.lng.toFixed(3)}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-ui-accent">{item.score_a?.toFixed(0) ?? '?'}</p>
                  <p className="font-bold text-violet-400">{item.score_b?.toFixed(0) ?? '?'}</p>
                </div>
              </div>
              <p className="mt-1 flex items-center gap-1 text-[9px] text-ui-muted/60">
                <Clock className="h-2.5 w-2.5" /> {relativeTime(item.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  )
}

// ── Main panel ────────────────────────────────────────────────────────────
export const ComparePanel = memo(function ComparePanel() {
  const selectedCoordinates     = useDashboardStore((s) => s.selectedCoordinates)
  const selectedLocationLabel   = useDashboardStore((s) => s.selectedLocationLabel)
  const compareZoneBCoordinates = useDashboardStore((s) => s.compareZoneBCoordinates)
  const compareZoneBLabel       = useDashboardStore((s) => s.compareZoneBLabel)
  const clearCompareZoneB       = useDashboardStore((s) => s.clearCompareZoneB)
  const setCompareScoreB        = useDashboardStore((s) => s.setCompareScoreB)
  const isAuth                  = useDashboardStore((s) => s.user.isAuthenticated)
  const { toast } = useToast()

  const [loading,      setLoading]      = useState(false)
  const [saving,       setSaving]       = useState(false)
  const [result,       setResult]       = useState<{ zoneA: ScoreResponse; zoneB: ScoreResponse } | null>(null)
  const [historyOpen,  setHistoryOpen]  = useState(false)

  useEffect(() => {
    setResult(null)
    setCompareScoreB(null)
  }, [selectedCoordinates, compareZoneBCoordinates])

  const handleRunComparison = async () => {
    if (!selectedCoordinates) { toast('Click the map to select Zone A first'); return }
    if (!compareZoneBCoordinates) { toast('With this panel open, click the map again to drop the purple pin for Zone B'); return }
    setLoading(true)
    try {
      const st = useDashboardStore.getState()
      const radiusM = st.analysisTools.radius * 1000
      const [resA, resB] = await Promise.all([
        getScore(selectedCoordinates,     st.activeCategory, radiusM, st.weights),
        getScore(compareZoneBCoordinates, st.activeCategory, radiusM, st.weights),
      ])
      setResult({ zoneA: resA, zoneB: resB })
      st.setCompareScoreB(resB)
      toast('✓ Comparison complete!')
    } catch {
      toast('Error running comparison.')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveCompare = async () => {
    if (!result || !selectedCoordinates || !compareZoneBCoordinates) return
    setSaving(true)
    try {
      await saveCompare({
        zone_a: { name: selectedLocationLabel ?? undefined,
                  lat: selectedCoordinates.lat, lng: selectedCoordinates.lng },
        zone_b: { name: compareZoneBLabel ?? undefined,
                  lat: compareZoneBCoordinates.lat, lng: compareZoneBCoordinates.lng },
        score_a: result.zoneA.totalScore,
        score_b: result.zoneB.totalScore,
      })
      toast('✓ Comparison saved!')
    } catch (e: any) {
      toast(`Error: ${e.message}`)
    }
    setSaving(false)
  }

  const canCompare = !!(selectedCoordinates && compareZoneBCoordinates)

  const METRICS: { label: string; key: keyof ScoreResponse }[] = [
    { label: 'Population',    key: 'populationScore'    },
    { label: 'Accessibility', key: 'accessibilityScore' },
    { label: 'Competition',   key: 'competitionScore'   },
    { label: 'Risk factor',   key: 'riskScore'          },
  ]

  return (
    <div className="space-y-3">
      <p className="text-xs text-ui-muted">
        Zone A is your main map pin (cyan). With this panel open, click the map again to set Zone B (purple pin).
      </p>

      {/* Zone cards */}
      <div className="grid gap-2">
        {/* Zone A */}
        <div className="rounded-xl border border-ui-border bg-ui-glass/50 p-3">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-ui-accent">Zone A</p>
          {selectedCoordinates ? (
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ui-accent" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-ui-text">{selectedLocationLabel}</p>
                <p className="text-[10px] tabular-nums text-ui-muted">
                  {selectedCoordinates.lat.toFixed(4)}, {selectedCoordinates.lng.toFixed(4)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-ui-muted">Click the map to set Zone A</p>
          )}
        </div>

        <div className="flex items-center justify-center py-0.5 text-ui-muted">
          <GitCompareArrows className="h-4 w-4" />
        </div>

        {/* Zone B */}
        <div className="rounded-xl border border-dashed border-violet-500/40 bg-violet-500/5 p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-[10px] font-medium uppercase tracking-wide text-violet-400">Zone B</p>
            {compareZoneBCoordinates && (
              <button
                type="button"
                onClick={() => clearCompareZoneB()}
                className="flex h-6 w-6 items-center justify-center rounded-full text-ui-muted transition hover:bg-ui-surface-hover hover:text-ui-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {compareZoneBCoordinates ? (
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-400" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-ui-text">{compareZoneBLabel}</p>
                <p className="text-[10px] tabular-nums text-ui-muted">
                  {compareZoneBCoordinates.lat.toFixed(4)}, {compareZoneBCoordinates.lng.toFixed(4)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-ui-muted">Click the map (purple pin) while this panel is open</p>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleRunComparison}
          disabled={loading || !canCompare}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500/20 py-2.5 text-xs font-semibold text-orange-400 transition hover:bg-orange-500/30 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading
            ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Running…</>
            : <><GitCompareArrows className="h-3.5 w-3.5" /> Run Comparison</>}
        </button>
        {isAuth && (
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-ui-border bg-ui-glass/40 px-3 py-2.5 text-xs font-semibold text-ui-muted transition hover:bg-ui-surface-hover hover:text-ui-text"
            title="Past comparisons"
          >
            <Clock className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Compare history drawer */}
      <AnimatePresence>
        {historyOpen && <CompareHistoryDrawer onClose={() => setHistoryOpen(false)} />}
      </AnimatePresence>

      {/* Results */}
      {result && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 space-y-4 border-t border-ui-border/50 pt-5"
        >
          <p className="text-center text-[10px] font-bold uppercase tracking-widest text-ui-muted">
            Comparison Results
          </p>

          {/* Score headline */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-ui-border/30 bg-ui-glass/30 p-3 text-center">
            <div>
              <p className="mb-0.5 text-[10px] uppercase text-ui-accent">Zone A</p>
              <div className="text-xl font-bold text-ui-text">{result.zoneA.totalScore.toFixed(0)}</div>
            </div>
            <div className="text-[9px] uppercase tracking-widest text-ui-muted">Overall<br />Score</div>
            <div>
              <p className="mb-0.5 text-[10px] uppercase text-violet-400">Zone B</p>
              <div className="text-xl font-bold text-ui-text">{result.zoneB.totalScore.toFixed(0)}</div>
            </div>
          </div>

          {/* Metric meters */}
          <div className="space-y-3 rounded-xl border border-ui-border/30 bg-ui-glass/30 p-4">
            {METRICS.map((m) => (
              <ScoreMeter
                key={m.label}
                label={m.label}
                valA={result.zoneA[m.key] as number}
                valB={result.zoneB[m.key] as number}
              />
            ))}
          </div>

          {/* Winner badge */}
          {(() => {
            const diff = result.zoneA.totalScore - result.zoneB.totalScore
            const winner = Math.abs(diff) < 3 ? 'Tie' : diff > 0 ? 'Zone A wins' : 'Zone B wins'
            const cls = diff > 0 ? 'bg-ui-accent/20 text-ui-accent' : diff < 0 ? 'bg-violet-500/20 text-violet-400' : 'bg-amber-500/20 text-amber-400'
            return (
              <div className={`rounded-xl px-3 py-2 text-center text-xs font-bold ${cls}`}>
                {winner} {Math.abs(diff) >= 3 && `by ${Math.abs(diff).toFixed(0)} pts`}
              </div>
            )
          })()}

          {/* Save button */}
          {isAuth && (
            <button
              type="button"
              onClick={handleSaveCompare}
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-ui-border bg-ui-glass/40 py-2 text-xs font-semibold text-ui-muted transition hover:bg-ui-surface-hover hover:text-ui-text disabled:opacity-60"
            >
              {saving
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Save className="h-3.5 w-3.5" />}
              Save comparison
            </button>
          )}
        </motion.div>
      )}
    </div>
  )
})
