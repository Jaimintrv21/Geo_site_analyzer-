import { AnimatePresence, motion } from 'framer-motion'
import {
  Building2,
  ChevronDown,
  Factory,
  Flame,
  GraduationCap,
  Heart,
  LocateFixed,
  LogOut,
  MapPin,
  Radio,
  Search,
  Settings,
  Store,
  Sun,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ThemeSwitcher } from '../ThemeSwitcher'
import { useDashboardStore } from '../../store/dashboardStore'
import { useToast } from './Toast'
import { autocompleteLocation } from '../../services/api'

// All available categories (preset pool the user can pick from)
const ALL_CATEGORIES: { label: string; icon: typeof Store }[] = [
  { label: 'restaurant', icon: Store },
  { label: 'supermarket', icon: Building2 },
  { label: 'ev_stations', icon: Zap },
  { label: 'telecom_towers', icon: Radio },
  { label: 'pharmacy', icon: Sun },
  { label: 'hardware', icon: Factory },
  { label: 'hotel', icon: Heart },
  { label: 'hospital', icon: GraduationCap },
  { label: 'bank', icon: Flame },
]

const HEADER_LEFT_OPEN = 'lg:left-[calc(4.5rem+min(92vw,360px)+1rem)]'
const HEADER_LEFT_CLOSED = 'lg:left-[6rem]'

const PILL_SURFACE: CSSProperties = {
  background: 'rgba(18, 24, 32, 0.92)',
  border: '1px solid rgba(255,255,255,0.10)',
  boxShadow: '0 8px 40px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
  backdropFilter: 'blur(24px)',
  WebkitBackdropFilter: 'blur(24px)',
}

const CATEGORY_CONFIG: { key: string; label: string; icon: typeof Store }[] = [
  { key: 'restaurant', label: 'Restaurant', icon: Store },
  { key: 'supermarket', label: 'Supermarket', icon: Building2 },
  { key: 'ev_stations', label: 'EV Stations', icon: Zap },
  { key: 'pharmacy', label: 'Pharmacy', icon: Sun },
  { key: 'telecom_towers', label: 'Telecom', icon: Radio },
]

const MORE_CATEGORIES: { key: string; label: string; icon: typeof Store; custom?: boolean }[] = [
  { key: 'hardware', label: 'Hardware', icon: Factory },
  { key: 'hotel', label: 'Hotel', icon: Heart },
  { key: 'hospital', label: 'Hospital', icon: GraduationCap },
  { key: 'bank', label: 'Bank', icon: Flame, custom: true },

]

// Default active set (5 categories — keys)
const DEFAULT_ACTIVE = ['restaurant', 'supermarket', 'ev_stations', 'telecom_towers', 'pharmacy']

// Icon pool for user-created categories
const ICON_POOL: { label: string; icon: typeof Store }[] = [
  { label: 'Store', icon: Store },
  { label: 'Zap', icon: Zap },
  { label: 'Building', icon: Building2 },
  { label: 'Radio', icon: Radio },
  { label: 'Sun', icon: Sun },
  { label: 'Factory', icon: Factory },
  { label: 'Heart', icon: Heart },
  { label: 'Flame', icon: Flame },
  { label: 'MapPin', icon: MapPin },
]

// Map from key → friendly display label
const ALL_CAT_MAP: Record<string, { label: string; icon: typeof Store }> = [
  ...CATEGORY_CONFIG,
  ...MORE_CATEGORIES,
].reduce((acc, c) => ({ ...acc, [c.key]: { label: c.label, icon: c.icon } }), {})

export function FloatingHeader() {
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [locating, setLocating] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [activeCategories, setActiveCategories] = useState<string[]>(DEFAULT_ACTIVE)
  // User-created categories (label only — shown as plain tag icon)
  const [userCategories, setUserCategories] = useState<{ label: string; iconKey: string }[]>([])
  // New category form
  const [newCatName, setNewCatName] = useState('')
  const newCatIcon = 'Store'  // Hardcoded for now if not used

  const category = useDashboardStore((s) => s.activeCategory)
  const setCategory = useDashboardStore((s) => s.setActiveCategory)
  const searchQuery = useDashboardStore((s) => s.searchQuery)
  const setSearchQuery = useDashboardStore((s) => s.setSearchQuery)
  const setSelectedLocation = useDashboardStore((s) => s.setSelectedLocation)
  const openControlsPanel = useDashboardStore((s) => s.openControlsPanel)
  const activeSidebarPanel = useDashboardStore((s) => s.activePanel)
  const insightsDockHidden = useDashboardStore((s) => s.insightsDockHidden)
  const user = useDashboardStore((s) => s.user)
  const logout = useDashboardStore((s) => s.logout)

  const [suggestions, setSuggestions] = useState<any[]>([])
  const [debouncedQuery, setDebouncedQuery] = useState(searchQuery)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300)
    return () => clearTimeout(t)
  }, [searchQuery])

  useEffect(() => {
    if (!debouncedQuery.trim()) {
      setSuggestions([])
      return
    }
    autocompleteLocation(debouncedQuery).then(res => setSuggestions(res.slice(0, 5)))
  }, [debouncedQuery])

  const navigate = useNavigate()
  const location = useLocation()
  const isDashboard = location.pathname === '/'

  const headerLeftClass = insightsDockHidden
    ? 'lg:left-4'
    : activeSidebarPanel
      ? HEADER_LEFT_OPEN
      : HEADER_LEFT_CLOSED

  const userRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const scrollTrackRef = useRef<HTMLDivElement>(null)
  const { toast } = useToast()

  // Scroll shadow state
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  // Recompute scroll edges
  const updateScrollState = () => {
    const el = scrollTrackRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  // Full pool = preset + user-created (using key-based lookup)
  const allPool = [
    ...CATEGORY_CONFIG,
    ...MORE_CATEGORIES,
    ...userCategories.map(({ label, iconKey }) => ({
      key: label,
      label: label,
      icon: ICON_POOL.find((p) => p.label === iconKey)?.icon ?? Store,
    })),
  ]

  // Only show the 5 fixed visible categories (+ any user-added ones)
  const visibleCategories = allPool.filter((c) => activeCategories.includes(c.key))

  // Add user-created category
  const handleAddCustomCategory = () => {
    const name = newCatName.trim()
    if (!name || allPool.some((c) => c.key.toLowerCase() === name.toLowerCase())) return
    setUserCategories((prev) => [...prev, { label: name, iconKey: newCatIcon }])
    setActiveCategories((prev) => [...prev, name])
    setCategory(name)
    setNewCatName('')
  }

  const filteredSuggestions = suggestions

  useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (userRef.current && !userRef.current.contains(t)) setUserMenuOpen(false)
      if (searchRef.current && !searchRef.current.contains(t)) setSearchFocused(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  // Recompute scroll shadows whenever visible categories change
  useEffect(() => {
    // Slight delay so layout has settled
    const id = setTimeout(updateScrollState, 60)
    return () => clearTimeout(id)
  }, [visibleCategories])

  // Auto-scroll selected category button into view
  useEffect(() => {
    const track = scrollTrackRef.current
    if (!track) return
    const btn = track.querySelector<HTMLButtonElement>(`[data-cat="${CSS.escape(category)}"]`)
    if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }, [category])


  const handleLocate = () => {
    if (!navigator.geolocation) { toast('Geolocation not supported'); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSearchQuery(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`)
        setLocating(false)
        toast('Current location detected')
      },
      (err) => { toast(`Location error: ${err.message}`); setLocating(false) },
      { timeout: 8000, enableHighAccuracy: true },
    )
  }

  return (
    <header
      className={[
        'pointer-events-auto absolute right-4 top-5 z-40',
        'left-4 md:left-4',
        'transition-[left] duration-300 ease-out',
        headerLeftClass,
      ].join(' ')}
    >
      <motion.div
        className="flex w-full min-w-0 items-center justify-between gap-2"
        initial={{ y: -28, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.8, delay: 0.05 }}
      >
        {isDashboard ? (
          <>
            {/* ── Customize modal overlay ──────────────────────────── */}
            <AnimatePresence>
              {customizeOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[200] flex items-center justify-center"
                  style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)' }}
                  onClick={() => setCustomizeOpen(false)}
                >
                  <motion.div
                    initial={{ scale: 0.92, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.92, opacity: 0, y: 16 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                    onClick={(e) => e.stopPropagation()}
                    className="relative w-[400px] max-h-[85vh] overflow-y-auto overflow-x-hidden rounded-3xl p-6 scrollbar-hide"
                    style={{
                      background: 'rgba(12,18,26,0.99)',
                      border: '1px solid rgba(255,255,255,0.10)',
                      boxShadow: '0 24px 80px rgba(0,0,0,0.8)',
                    }}
                  >
                    {/* Modal header */}
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <p className="text-[13px] font-bold text-[#D3D9D4]">Customize Categories</p>
                        <p className="mt-0.5 text-[11px]" style={{ color: '#748D92' }}>Toggle which categories appear in the bar</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCustomizeOpen(false)}
                        className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/10"
                        style={{ color: '#748D92' }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* ── Category toggle grid ──────────────────────────── */}
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-widest" style={{ color: '#748D92' }}>Categories</p>
                    <div className="grid grid-cols-3 gap-2">
                      {allPool.map(({ key, label, icon: Icon }) => {
                        const on = activeCategories.includes(key)
                        const isUser = userCategories.some((u) => u.label === key)
                        return (
                          <motion.button
                            key={key}
                            type="button"
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => {
                              setActiveCategories((prev) =>
                                on ? prev.filter((c) => c !== key) : [...prev, key]
                              )
                              if (on && category === key) {
                                const remaining = activeCategories.filter((c) => c !== key)
                                if (remaining.length > 0) setCategory(remaining[0])
                              }
                            }}
                            className="relative flex flex-col items-center gap-2 rounded-xl p-3 text-center text-[11px] font-semibold transition-all"
                            style={{
                              background: on ? 'rgba(18,78,102,0.28)' : 'rgba(255,255,255,0.04)',
                              border: on ? '1px solid rgba(18,78,102,0.65)' : '1px solid rgba(255,255,255,0.07)',
                              color: on ? '#D3D9D4' : '#748D92',
                            }}
                          >
                            <div
                              className="flex h-8 w-8 items-center justify-center rounded-full"
                              style={{ background: on ? 'rgba(18,78,102,0.5)' : 'rgba(255,255,255,0.07)' }}
                            >
                              <Icon className="h-3.5 w-3.5" style={{ color: on ? '#22d3ee' : '#748D92' }} />
                            </div>
                            <span className="leading-tight">{label}</span>
                            {on && (
                              <motion.span
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full"
                                style={{ background: '#22d3ee' }}
                              />
                            )}
                            {isUser && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setUserCategories((p) => p.filter((u) => u.label !== key))
                                  setActiveCategories((p) => p.filter((c) => c !== key))
                                  if (category === key) setCategory(activeCategories.filter((c) => c !== key)[0] ?? 'restaurant')
                                }}
                                className="absolute left-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full hover:bg-red-500/20"
                                style={{ color: '#748D92' }}
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </motion.button>
                        )
                      })}
                    </div>

                    {/* Modal footer */}
                    <div className="mt-5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => { setActiveCategories(DEFAULT_ACTIVE); setUserCategories([]) }}
                        className="text-[11px] font-medium transition-colors hover:text-[#D3D9D4]"
                        style={{ color: '#748D92' }}
                      >
                        Reset to default
                      </button>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setCustomizeOpen(false)}
                        className="rounded-xl px-5 py-2 text-[12px] font-bold text-white"
                        style={{ background: '#124E66', boxShadow: '0 2px 12px rgba(18,78,102,0.5)' }}
                      >
                        Done
                      </motion.button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Pill 1: Search (no extra wrapper layer) ──────────── */}
            <div className="pointer-events-auto relative shrink-0" ref={searchRef}>
              {/* ── DARK Search pill ─────────────────────────────── */}
              <motion.div
                animate={{
                  width: searchFocused ? 360 : (searchQuery.length > 0 ? 340 : 220),
                  boxShadow: searchFocused
                    ? '0 0 0 2px rgba(34,211,238,0.35), 0 0 24px rgba(34,211,238,0.12)'
                    : '0 8px 32px rgba(0,0,0,0.5)',
                }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="flex h-12 items-center gap-2.5 rounded-full px-3.5"
                style={{
                  background: searchFocused
                    ? 'rgba(12,18,26,0.98)'
                    : 'rgba(18,24,32,0.92)',
                  border: searchFocused
                    ? '1px solid rgba(34,211,238,0.55)'
                    : '1px solid rgba(255,255,255,0.10)',
                  backdropFilter: 'blur(24px)',
                  WebkitBackdropFilter: 'blur(24px)',
                }}
              >
                <Search className={`h-4 w-4 shrink-0 transition-colors duration-200 ${searchFocused ? 'text-[#22d3ee]' : 'text-[#748D92]'}`} />
                <input
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[#D3D9D4] outline-none placeholder:text-[#748D92]"
                  placeholder="Search location…"
                />
                <AnimatePresence>
                  {searchQuery.length > 0 && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.5 }}
                      transition={{ duration: 0.1 }}
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                      style={{ background: 'rgba(255,255,255,0.08)' }}
                    >
                      <X className="h-2.5 w-2.5 text-[#748D92]" />
                    </motion.button>
                  )}
                </AnimatePresence>
                <motion.button
                  type="button"
                  onClick={handleLocate}
                  whileHover={{ scale: 1.15 }}
                  whileTap={{ scale: 0.9 }}
                  title="Use my current location"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors"
                  style={{ background: locating ? 'rgba(34,211,238,0.15)' : 'rgba(255,255,255,0.06)' }}
                >
                  <motion.div
                    animate={locating ? { rotate: 360 } : { rotate: 0 }}
                    transition={locating ? { repeat: Infinity, duration: 1, ease: 'linear' } : {}}
                  >
                    <LocateFixed className={`h-3 w-3 ${locating ? 'text-[#22d3ee]' : 'text-[#748D92]'}`} />
                  </motion.div>
                </motion.button>
              </motion.div>

              {/* DARK suggestions dropdown */}
              <AnimatePresence>
                {searchFocused && searchQuery.length > 0 && filteredSuggestions.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl p-1.5"
                    style={{
                      background: 'rgba(12,18,26,0.98)',
                      border: '1px solid rgba(255,255,255,0.10)',
                      boxShadow: '0 16px 48px rgba(0,0,0,0.7)',
                      backdropFilter: 'blur(24px)',
                    }}
                  >
                    {filteredSuggestions.map((item, i) => (
                      <motion.button
                        key={item.place_id || i}
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 }}
                        type="button"
                        onMouseDown={() => {
                          setSearchQuery(item.display_name)
                          if (item.lat && item.lon) {
                            setSelectedLocation({ lat: item.lat, lng: item.lon }, item.display_name)
                            openControlsPanel()
                          }
                          setSearchFocused(false)
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[11px] font-medium text-[#D3D9D4] transition-colors"
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.06)' }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
                      >
                        <MapPin className="h-3 w-3 shrink-0 text-[#22d3ee]" />
                        <span className="truncate">{item.display_name}</span>
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ── Pill 2: Categories — proper active highlight + scroll ── */}
            <AnimatePresence mode="popLayout">
              {!insightsDockHidden && (
                <motion.div
                  key="categories-pill"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-auto flex min-w-0 flex-1 justify-center"
                  style={{ maxWidth: 'min(62vw, 52rem)' }}
                >
                  {/* Category pill — content-sized, no blank gap */}
                  <div
                    className="flex h-12 w-auto items-center rounded-full px-2"
                    style={PILL_SURFACE}
                  >
                    {/* Scroll track with edge fade masks */}
                    <div
                      className="relative flex shrink-0 items-center"
                      style={{ maxWidth: 'min(54vw, 40rem)' }}
                    >
                      {/* Left fade mask — appears when scrolled right */}
                      <div
                        className="pointer-events-none absolute left-0 top-0 z-20 h-full w-10 transition-opacity duration-300"
                        style={{
                          background: 'linear-gradient(to right, rgba(18,24,32,0.92) 0%, transparent 100%)',
                          opacity: canScrollLeft ? 1 : 0,
                          borderRadius: '999px 0 0 999px',
                        }}
                      />
                      {/* Right fade mask — appears when more content ahead */}
                      <div
                        className="pointer-events-none absolute right-0 top-0 z-20 h-full w-10 transition-opacity duration-300"
                        style={{
                          background: 'linear-gradient(to left, rgba(18,24,32,0.92) 0%, transparent 100%)',
                          opacity: canScrollRight ? 1 : 0,
                          borderRadius: '0 999px 999px 0',
                        }}
                      />
                      {/* Actual scrollable row */}
                      <div
                        ref={scrollTrackRef}
                        onScroll={updateScrollState}
                        className="flex items-center gap-0.5 overflow-x-auto scrollbar-hide"
                        style={{ scrollBehavior: 'smooth' }}
                      >
                        {visibleCategories.map(({ key, label, icon: Icon }) => {
                          const isActive = category === key
                          return (
                            <motion.button
                              key={key}
                              layout
                              data-cat={key}
                              type="button"
                              onClick={() => setCategory(key)}
                              className="relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold"
                              style={{ color: isActive ? '#D3D9D4' : '#748D92' }}
                              animate={{ color: isActive ? '#D3D9D4' : '#748D92' }}
                              transition={{ duration: 0.15 }}
                              whileHover={!isActive ? { color: '#D3D9D4' } as never : {}}
                            >
                              {/* Fluid active background */}
                              {isActive && (
                                <motion.span
                                  layoutId="cat-active-bg"
                                  className="absolute inset-0 rounded-full"
                                  style={{
                                    background: '#124E66',
                                    boxShadow: '0 2px 14px rgba(18,78,102,0.6)',
                                  }}
                                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-1.5">
                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                <span className="hidden sm:inline">{label}</span>
                              </span>
                            </motion.button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Separator */}
                    <div className="mx-1.5 h-4 w-px shrink-0" style={{ background: 'rgba(255,255,255,0.10)' }} />

                    {/* ✦ Customize button — always visible, highlighted */}
                    <motion.button
                      type="button"
                      onClick={() => setCustomizeOpen(true)}
                      whileHover={{ scale: 1.06 }}
                      whileTap={{ scale: 0.94 }}
                      className="relative flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold"
                      style={{
                        background: 'linear-gradient(135deg, rgba(34,211,238,0.18), rgba(18,78,102,0.25))',
                        border: '1px solid rgba(34,211,238,0.40)',
                        color: '#22d3ee',
                        boxShadow: '0 0 14px rgba(34,211,238,0.14)',
                      }}
                    >
                      <Zap className="h-3 w-3" />
                      <span className="hidden sm:inline">Customize</span>
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Pill 3: Theme + user ─────────────────────────────── */}
            <div
              className="pointer-events-auto flex h-12 shrink-0 items-center gap-1 rounded-full px-2 pr-2.5"
              style={PILL_SURFACE}
            >
              <ThemeSwitcher variant="compact" />
              <div className="relative" ref={userRef}>
                {user.isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-full px-2 py-1 transition-all"
                    style={{
                      background: userMenuOpen ? 'rgba(255,255,255,0.08)' : 'transparent',
                    }}
                  >
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold uppercase"
                      style={{
                        background: 'linear-gradient(135deg, #124E66, #1a6b8a)',
                        color: '#D3D9D4',
                        boxShadow: '0 0 0 2px rgba(18,78,102,0.4)',
                      }}
                    >
                      {user.name.charAt(0)}
                    </div>
                    <span className="hidden max-w-[7rem] truncate text-[12px] font-semibold text-[#D3D9D4] sm:block">
                      {user.name}
                    </span>
                    <ChevronDown
                      className={`hidden h-3.5 w-3.5 shrink-0 text-[#748D92] sm:block transition-transform duration-150 ${userMenuOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="rounded-full px-4 py-2 text-xs font-bold text-[#D3D9D4] transition-all"
                    style={{ background: '#124E66', boxShadow: '0 2px 10px rgba(18,78,102,0.4)' }}
                  >
                    Sign In
                  </button>
                )}

                <AnimatePresence>
                  {userMenuOpen && user.isAuthenticated && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -6 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                      className="absolute right-0 top-full z-50 mt-3 w-52 overflow-hidden rounded-2xl"
                      style={{
                        background: 'rgba(15,21,28,0.97)',
                        border: '1px solid rgba(255,255,255,0.10)',
                        boxShadow: '0 20px 60px rgba(0,0,0,0.7)',
                        backdropFilter: 'blur(24px)',
                      }}
                    >
                      <div className="px-4 pb-3 pt-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold uppercase"
                            style={{
                              background: 'linear-gradient(135deg, #124E66, #1a6b8a)',
                              color: '#D3D9D4',
                            }}
                          >
                            {user.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-bold text-[#D3D9D4]">{user.name}</p>
                            <p className="truncate text-[10px] text-[#748D92]">{user.email}</p>
                          </div>
                        </div>
                      </div>

                      <div className="mx-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />

                      <div className="space-y-0.5 p-1.5">
                        {[
                          { icon: UserIcon, label: 'Profile', path: '/profile' },
                          { icon: Settings, label: 'Settings', path: '/settings' },
                          { icon: MapPin, label: 'Back to map', path: '/' },
                        ].filter(({ label }) => !(isDashboard && label === 'Back to map'))
                          .map(({ icon: Icon, label, path }) => (
                            <button
                              key={label}
                              type="button"
                              onClick={() => { setUserMenuOpen(false); navigate(path) }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[11px] font-semibold text-[#D3D9D4] transition-colors hover:bg-white/6"
                              style={{ color: '#D3D9D4' }}
                              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.06)' }}
                              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: '#748D92' }} />
                              {label}
                            </button>
                          ))}
                      </div>

                      <div className="mx-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />

                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => { setUserMenuOpen(false); logout(); navigate('/login') }}
                          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[11px] font-semibold text-red-400 transition-colors"
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(239,68,68,0.08)' }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
                        >
                          <LogOut className="h-3.5 w-3.5 shrink-0" />
                          Sign out
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </>
        ) : (
          <>
            <div
              className="pointer-events-auto flex h-14 min-w-0 flex-1 items-center rounded-full px-3 sm:max-w-xs"
              style={PILL_SURFACE}
            >
              <Link
                to="/"
                className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#124E66] transition-colors hover:text-[#D3D9D4]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" /> Back to map
              </Link>
            </div>
            <div
              className="pointer-events-auto flex h-14 shrink-0 items-center gap-1 rounded-full px-2 pr-2.5"
              style={PILL_SURFACE}
            >
              <ThemeSwitcher variant="compact" />
              <div className="relative" ref={userRef}>
                {user.isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-full px-2 py-1 transition-all"
                    style={{
                      background: userMenuOpen ? 'rgba(255,255,255,0.08)' : 'transparent',
                    }}
                  >
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold uppercase"
                      style={{
                        background: 'linear-gradient(135deg, #124E66, #1a6b8a)',
                        color: '#D3D9D4',
                        boxShadow: '0 0 0 2px rgba(18,78,102,0.4)',
                      }}
                    >
                      {user.name.charAt(0)}
                    </div>
                    <span className="hidden text-[12px] font-semibold text-[#D3D9D4] sm:block max-w-[7rem] truncate">
                      {user.name}
                    </span>
                    <ChevronDown
                      className={`hidden h-3.5 w-3.5 shrink-0 text-[#748D92] sm:block transition-transform duration-150 ${userMenuOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="rounded-full px-4 py-2 text-xs font-bold text-[#D3D9D4] transition-all"
                    style={{ background: '#124E66', boxShadow: '0 2px 10px rgba(18,78,102,0.4)' }}
                  >
                    Sign In
                  </button>
                )}

                <AnimatePresence>
                  {userMenuOpen && user.isAuthenticated && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -6 }}
                      transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                      className="absolute right-0 top-full z-50 mt-3 w-52 overflow-hidden rounded-2xl"
                      style={{
                        background: 'rgba(15,21,28,0.97)',
                        border: '1px solid rgba(255,255,255,0.10)',
                        boxShadow: '0 20px 60px rgba(0,0,0,0.7)',
                        backdropFilter: 'blur(24px)',
                      }}
                    >
                      <div className="px-4 pb-3 pt-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold uppercase"
                            style={{
                              background: 'linear-gradient(135deg, #124E66, #1a6b8a)',
                              color: '#D3D9D4',
                            }}
                          >
                            {user.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-bold text-[#D3D9D4]">{user.name}</p>
                            <p className="truncate text-[10px] text-[#748D92]">{user.email}</p>
                          </div>
                        </div>
                      </div>

                      <div className="mx-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />

                      <div className="space-y-0.5 p-1.5">
                        {[
                          { icon: UserIcon, label: 'Profile', path: '/profile' },
                          { icon: Settings, label: 'Settings', path: '/settings' },
                          { icon: MapPin, label: 'Back to map', path: '/' },
                        ].filter(({ label }) => !(isDashboard && label === 'Back to map'))
                          .map(({ icon: Icon, label, path }) => (
                            <button
                              key={label}
                              type="button"
                              onClick={() => { setUserMenuOpen(false); navigate(path) }}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[11px] font-semibold text-[#D3D9D4] transition-colors hover:bg-white/6"
                              style={{ color: '#D3D9D4' }}
                              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.06)' }}
                              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: '#748D92' }} />
                              {label}
                            </button>
                          ))}
                      </div>

                      <div className="mx-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />

                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => { setUserMenuOpen(false); logout(); navigate('/login') }}
                          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[11px] font-semibold text-red-400 transition-colors"
                          onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(239,68,68,0.08)' }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
                        >
                          <LogOut className="h-3.5 w-3.5 shrink-0" />
                          Sign out
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </>
        )}
      </motion.div>
    </header>
  )
}
