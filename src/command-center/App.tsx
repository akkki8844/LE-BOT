import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AudioLines, BrainCircuit, FolderOpen, LayoutDashboard, Power, ScrollText, Sparkles } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Toaster } from 'sonner'
import { StoreProvider, useStore } from './store'
import { StateBadge } from './components/StateBadge'
import { SPRING, fadeSlide } from '@/lib/motion'
import { api } from '@/lib/api'
import Overview from './pages/Overview'
import FileShortcuts from './pages/FileShortcuts'
import AudioTriggers from './pages/AudioTriggers'
import ModelsApi from './pages/ModelsApi'
import History from './pages/History'

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, title: 'Overview', description: 'Live status, wake testing, and system health.' },
  { id: 'files', label: 'File Shortcuts', icon: FolderOpen, title: 'File Shortcuts', description: 'Map voice aliases to local Windows files.' },
  { id: 'audio', label: 'Audio & Triggers', icon: AudioLines, title: 'Audio & Triggers', description: 'Tune clap detection, microphone, and wake behavior.' },
  { id: 'models', label: 'Models & API', icon: BrainCircuit, title: 'Models & API', description: 'Fireworks credentials, model routing, voice, and hotkeys.' },
  { id: 'history', label: 'Command History', icon: ScrollText, title: 'Command History', description: 'Searchable log of every command and its cost.' }
] as const

type PageId = (typeof NAV)[number]['id']

function Shell(): React.ReactElement {
  const [page, setPage] = useState<PageId>('overview')
  const { state, backend, config } = useStore()
  const active = NAV.find((item) => item.id === page) ?? NAV[0]

  return (
    <div className="flex h-screen bg-[#050507] text-foreground">
      <Tabs value={page} onValueChange={(value) => setPage(value as PageId)} className="flex h-full w-full">
        <aside className="flex w-[236px] shrink-0 flex-col border-r border-white/[0.07] bg-[#07070a] px-3 py-4">
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-violet-500 to-violet-900 shadow-[0_0_20px_-4px_rgba(147,51,234,0.6)]">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div>
              <p className="text-[14px] font-semibold tracking-tight">LE Bot</p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Command Center</p>
            </div>
          </div>

          <TabsList className="flex h-auto w-full flex-col items-stretch justify-start gap-1 rounded-none border-0 bg-transparent p-0">
            {NAV.map((item) => {
              const Icon = item.icon
              const isActive = page === item.id
              return (
                <TabsTrigger
                  key={item.id}
                  value={item.id}
                  className="relative justify-start gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-muted-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  {isActive ? (
                    <motion.span
                      layoutId="nav-active"
                      transition={SPRING}
                      className="absolute inset-0 rounded-lg border border-white/[0.08] bg-white/[0.055]"
                    />
                  ) : null}
                  <Icon className="relative z-10 h-4 w-4" />
                  <span className="relative z-10">{item.label}</span>
                </TabsTrigger>
              )
            })}
          </TabsList>

          <div className="mt-auto space-y-3 px-1">
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex items-center gap-2">
                <span className={`h-1.5 w-1.5 rounded-full ${backend.connected ? 'bg-emerald-400' : 'bg-red-400'}`} />
                <span className="text-[11px] font-medium text-white/70">
                  {backend.connected ? 'Backend online' : 'Backend offline'}
                </span>
              </div>
              <p className="mt-1.5 truncate text-[10px] text-muted-foreground">
                {backend.voskAvailable === false ? 'Wake model missing — direct mode' : 'Local audio pipeline ready'}
              </p>
              {config ? (
                <p className="mt-1 truncate text-[10px] text-muted-foreground">
                  Hotkey · {config.hotkey.accelerator.replace('Super', 'Win')}
                </p>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2 text-muted-foreground hover:text-red-300"
              onClick={() => void api.quit()}
            >
              <Power className="h-3.5 w-3.5" />
              Quit LE Bot
            </Button>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.07] px-7">
            <div>
              <h1 className="text-[15px] font-semibold tracking-tight">{active.title}</h1>
              <p className="text-[12px] text-muted-foreground">{active.description}</p>
            </div>
            <StateBadge state={state} />
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 py-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={page}
                variants={fadeSlide}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mx-auto max-w-[1080px]"
              >
                {NAV.map((item) => (
                  <TabsContent key={item.id} value={item.id} className="mt-0">
                    {item.id === 'overview' ? <Overview /> : null}
                    {item.id === 'files' ? <FileShortcuts /> : null}
                    {item.id === 'audio' ? <AudioTriggers /> : null}
                    {item.id === 'models' ? <ModelsApi /> : null}
                    {item.id === 'history' ? <History /> : null}
                  </TabsContent>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </Tabs>

      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: '#0a0a0e',
            border: '1px solid rgba(255,255,255,0.09)',
            color: 'rgba(255,255,255,0.9)',
            borderRadius: '12px'
          }
        }}
      />
    </div>
  )
}

export default function App(): React.ReactElement {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

export { NAV }