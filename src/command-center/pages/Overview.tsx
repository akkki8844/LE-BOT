import { motion } from 'framer-motion'
import { Activity, BrainCircuit, Keyboard, Mic, RefreshCw, Sparkles, Volume2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { StateBadge } from '../components/StateBadge'
import { useStore } from '../store'
import { SPRING } from '@/lib/motion'
import { api } from '@/lib/api'

function Meter({ level }: { level: number }): React.ReactElement {
  const percent = Math.min(100, Math.round(level * 140))
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Mic className="h-3 w-3" /> Microphone input
        </span>
        <span className="font-mono tabular-nums">{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-violet-700 via-violet-500 to-violet-300"
          animate={{ width: `${percent}%` }}
          transition={SPRING}
        />
      </div>
    </div>
  )
}

export default function Overview(): React.ReactElement {
  const { state, level, subtitle, backend, config } = useStore()

  const testWake = async (): Promise<void> => {
    try {
      const result = await api.testWake()
      if (result.started) {
        toast.success('Wake test started', { description: 'Say “LE Bot” after the double-clap simulation.' })
      } else {
        toast('LE Bot is busy', { description: 'Wait for the current interaction to finish.' })
      }
    } catch (error) {
      toast.error('Wake test failed', { description: String(error) })
    }
  }

  const startListening = async (): Promise<void> => {
    try {
      await api.startListening('command-center')
      toast('Listening', { description: 'LE Bot is listening for your command.' })
    } catch (error) {
      toast.error('Could not start listening', { description: String(error) })
    }
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <CardContent className="flex flex-col gap-5 p-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <StateBadge state={state} className="px-3.5 py-1.5 text-xs" />
              <span className="text-[12px] text-muted-foreground">
                {state === 'IDLE' && 'Standing by for a double clap or your global hotkey.'}
                {state === 'ARMED' && 'Wake window open — say “LE Bot”.'}
                {state === 'LISTENING' && 'Capturing your command with voice-activity detection.'}
                {state === 'THINKING' && 'Routing through Fireworks with tool schemas cached.'}
                {state === 'SPEAKING' && 'Speaking the response. Press Esc to interrupt.'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void testWake()} className="gap-2">
                <Zap className="h-4 w-4" /> Test Wake
              </Button>
              <Button variant="secondary" onClick={() => void startListening()} className="gap-2">
                <Mic className="h-4 w-4" /> Start Listening
              </Button>
              <Button variant="ghost" onClick={() => void api.stopSpeaking()} className="gap-2">
                <Volume2 className="h-4 w-4" /> Stop Speaking
              </Button>
            </div>
          </div>
          <div className="w-full max-w-[320px] rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <Meter level={level.level} />
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              {level.source === 'tts' ? 'Output level from the voice synthesizer.' : 'Live input from your selected microphone.'}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <InfoCard icon={Keyboard} label="Wake hotkey" value={config?.hotkey.accelerator.replace('Super', 'Win') ?? '—'} hint="Instant listening, no clap needed" />
        <InfoCard icon={Mic} label="Speech-to-text" value="whisper-v3-turbo" hint="Fireworks · only after wake" />
        <InfoCard icon={BrainCircuit} label="Primary brain" value={config?.primaryModel.split('/').pop() ?? '—'} hint="temperature 0.1 · prompt cached" />
        <InfoCard icon={Volume2} label="Voice" value={config?.tts.voice ?? '—'} hint={`${config?.tts.engine === 'sapi' ? 'Windows SAPI' : 'edge-tts'} · ${config?.tts.rate ?? '+0%'}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-violet-300" /> Live response
            </CardTitle>
            <CardDescription>Streaming subtitles from the assistant.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="min-h-[96px] rounded-lg border border-white/[0.06] bg-black/30 p-4">
              {subtitle ? (
                <p className="text-[13px] leading-relaxed text-white/80">{subtitle}</p>
              ) : (
                <p className="text-[13px] text-muted-foreground">No response yet. Say “LE Bot, pull up the diagram”.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-300" /> Backend
            </CardTitle>
            <CardDescription>Local Python audio and agent process.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-muted-foreground">Status</span>
              <Badge variant={backend.connected ? 'success' : 'destructive'}>
                {backend.connected ? 'Connected' : 'Offline'}
              </Badge>
            </div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-muted-foreground">Wake word</span>
              <span className="text-white/80">{backend.voskAvailable ? 'Vosk local model' : 'Direct clap mode'}</span>
            </div>
            {backend.pythonVersion ? (
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-muted-foreground">Runtime</span>
                <span className="font-mono text-[11px] text-white/60">{backend.pythonVersion}</span>
              </div>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              className="w-full gap-2"
              onClick={() => {
                void api.restartBackend()
                toast('Restarting backend', { description: 'The Python audio agent is restarting.' })
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Restart backend
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function InfoCard({
  icon,
  label,
  value,
  hint
}: {
  icon: React.ElementType
  label: string
  value: string
  hint: string
}): React.ReactElement {
  const Icon = icon
  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
          <Icon className="h-3.5 w-3.5 text-violet-300" /> {label}
        </div>
        <p className="truncate text-[14px] font-semibold tracking-tight text-white/90" title={value}>
          {value}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}