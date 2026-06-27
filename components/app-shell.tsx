'use client'

import { ReactNode } from 'react'
import { SidebarNav } from './sidebar-nav'

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen dark">
      {/* Background with grid pattern */}
      <div className="fixed inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 pointer-events-none" />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.08),transparent_70%)] pointer-events-none" />
      
      <SidebarNav />
      <main className="flex-1 overflow-auto relative z-0">
        {children}
      </main>
    </div>
  )
}
