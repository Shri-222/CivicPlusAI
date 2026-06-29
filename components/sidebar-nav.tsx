'use client'

import { useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import {
  Home,
  FileText,
  MapPin,
  TrendingUp,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'

const ModeBadge = dynamic(
  () => import('./mode-badge').then((module) => module.ModeBadge),
  { ssr: false, loading: () => <div className="h-20 rounded-lg bg-slate-900/50" /> }
)

const ModeSwitcher = dynamic(
  () => import('./mode-switcher').then((module) => module.ModeSwitcher),
  { ssr: false, loading: () => <div className="mt-3 h-16 rounded-lg bg-slate-900/50" /> }
)

const GeminiUsageCounter = dynamic(
  () => import('./gemini-usage-counter').then((module) => module.GeminiUsageCounter),
  { ssr: false, loading: () => <div className="mt-2 h-12 rounded bg-slate-900/50" /> }
)

const navItems = [
  { icon: Home, label: 'Report', href: '/' },
  { icon: Sparkles, label: 'AI Analysis', href: '/analysis' },
  { icon: FileText, label: 'Complaint', href: '/complaint' },
  { icon: MapPin, label: 'Community Map', href: '/map' },
  { icon: TrendingUp, label: 'Health Score', href: '/health' },
  { icon: CheckCircle2, label: 'Verify Repair', href: '/verify' },
]

export function SidebarNav() {
  const pathname = usePathname()
  const [isCollapsed, setIsCollapsed] = useState(false)

  return (
    <aside
      className={`${
        isCollapsed ? 'w-20' : 'w-64'
      } border-r border-slate-800/30 bg-gradient-to-b from-slate-900/40 to-slate-950/60 backdrop-blur-xl transition-all duration-300 flex flex-col p-4 relative z-10`}
    >
      {/* Logo */}
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-violet-500/20">
          <Sparkles className="h-6 w-6 text-white" />
        </div>
        {!isCollapsed && (
          <div className="flex flex-col">
            <span className="text-sm font-bold text-white">CivicPulse</span>
            <span className="text-xs text-cyan-400">AI Officer</span>
          </div>
        )}
      </div>

      {/* Nav Items */}
      <nav className="flex-1 space-y-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href
          const Icon = item.icon

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all font-medium ${
                isActive
                  ? 'bg-gradient-to-r from-violet-500/20 to-cyan-500/20 text-violet-300 border border-violet-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
              title={isCollapsed ? item.label : undefined}
            >
              <Icon className="h-5 w-5 flex-shrink-0" />
              {!isCollapsed && <span className="text-sm font-medium">{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      {/* Footer Badge */}
      {!isCollapsed && (
        <div className="mt-auto pt-4 border-t border-slate-800/30">
          <ModeBadge />
          <a
            href="/api/ai/diagnostics"
            target="_blank"
            rel="noreferrer"
            className="mt-2 block rounded border border-slate-700 px-2 py-1 text-center text-[10px] font-semibold text-slate-300 hover:bg-slate-800"
          >
            Gemini Diagnostics
          </a>
          <ModeSwitcher />
          <GeminiUsageCounter />
        </div>
      )}
    </aside>
  )
}
