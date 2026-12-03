import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, AudioLines, Gauge, Mic, Sparkles, Timer, Waves } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore } from '../store'
import { AudioDevice, CalibrationResult } from '@/lib/types'
import { api } from '@/lib/api'
import { SPRING } from '@/lib/motion'

function SliderRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  format,
  onCommit
}: {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  step: number
  format: (value: number) => string
  onCommit: (value: number) => void
}): React.ReactElement {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <span className="font-mono text-[11px] tabular-nums text-violet-200">{format(draft)}</span>
      </div>
      <Slider
        value={[draft]}
        min={min}
        max={max}
        step={step}
        onValueChange={([next]) => setDraft(next)}
        onValueCommit={([next]) => onCommit(next)}
      />
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export default function AudioTriggers(): React.ReactElement {
  const { config, updateConfig, calibration, level } = useStore()
  const [devices, setDevices] = useState<AudioDevice[]>([])
  const [calibrating, setCalibrating] = useState(false)
  const [result, setResult] = useState<CalibrationResult | null>(null)

  useEffect(() => {
    void api.audioDevices().then(setDevices)
  }, [])

  if (!config) return <div className="text-sm text-muted-foreground">Loading configuration…</div>

  const wake = config.wake
  const setWake = (patch: Partial<typeof wake>): void => {
    void updateConfig({ wake: { ...wake, ...patch } })
  }

  const startCalibration = async (): Promise<void> => {
    setCalibrating(true)
    setResult(null)
    try {
      const calibrationResult = await api.calibrateStart(10)
      setResult(calibrationResult)
      toast.success('Calibration complete', {
        description: `Suggested sensitivity: ${Math.round(calibrationResult.suggestedSensitivity * 100)}%`
      })
    } catch (error) {
      toast.error('Calibration failed', { description: String(error) })
    } finally {
      setCalibrating(false)
    }
  }

  const progress = calibration?.progress ?? 0

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AudioLines className="h-4 w-4 text-violet-300" /> Double-clap trigger
          </CardTitle>
          <CardDescription>
            A local transient detector listens for two sharp, fast-decay impulses. No audio leaves your PC until wake.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Enable double-clap wake</Label>
              <p className="text-[11px] text-muted-foreground">Always-on, zero API cost standby listener.</p>
            </div>
            <Switch checked={wake.clapEnabled} onCheckedChange={(checked) => setWake({ clapEnabled: checked })} />
          </div>

          <SliderRow
            label="Clap sensitivity"
            value={wake.sensitivity}
            min={0.1}
            max={1}
            step={0.01}
            format={(value) => `${Math.round(value * 100)}%`}
            onCommit={(value) => setWake({ sensitivity: value })}
            hint="Higher rejects keyboards and speech. Use calibration for your room."
          />

          <SliderRow
            label="Minimum inter-clap gap"
            value={wake.minClapGapMs}
            min={80}
            max={400}
            step={10}
            format={(value) => `${value} ms`}
            onCommit={(value) => setWake({ minClapGapMs: Math.min(value, wake.maxClapGapMs - 50) })}
          />

          <SliderRow
            label="Maximum inter-clap gap"
            value={wake.maxClapGapMs}
            min={300}
            max={1200}
            step={10}
            format={(value) => `${value} ms`}
            onCommit={(value) => setWake({ maxClapGapMs: Math.max(value, wake.minClapGapMs + 50) })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-violet-300" /> Wake word window
          </CardTitle>
          <CardDescription>After two claps, LE Bot listens locally for its name before spending any API credits.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="wake-phrase">Wake phrase</Label>
            <Input
              id="wake-phrase"
              value={wake.phrase}
              onChange={(event) => setWake({ phrase: event.target.value })}
              placeholder="LE Bot"
            />
          </div>

          <SliderRow
            label="Wake window"
            value={wake.windowSeconds}
            min={1.5}
            max={5}
            step={0.1}
            format={(value) => `${value.toFixed(1)} s`}
            onCommit={(value) => setWake({ windowSeconds: value })}
            hint="Returns silently to standby if the phrase is not heard."
          />

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Direct clap mode</Label>
              <p className="text-[11px] text-muted-foreground">Skip the wake word and listen immediately after two claps.</p>
            </div>
            <Switch checked={wake.directMode} onCheckedChange={(checked) => setWake({ directMode: checked })} />
          </div>

          <div className="space-y-2">
            <Label>Microphone</Label>
            <Select
              value={wake.inputDeviceId === null ? 'default' : String(wake.inputDeviceId)}
              onValueChange={(value) => setWake({ inputDeviceId: value === 'default' ? null : Number(value) })}
            >
              <SelectTrigger>
                <SelectValue placeholder="System default" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">System default input</SelectItem>
                {devices.map((device) => (
                  <SelectItem key={device.id} value={String(device.id)}>
                    {device.name} {device.isDefault ? '· default' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-violet-300" /> Clap calibration
          </CardTitle>
          <CardDescription>
            Clap twice naturally, several times, during the 10-second capture. LE Bot measures your room noise and suggests a threshold.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Button onClick={() => void startCalibration()} disabled={calibrating} className="gap-2">
              <Activity className="h-4 w-4" />
              {calibrating ? 'Calibrating…' : 'Start 10s calibration'}
            </Button>
            {calibrating ? (
              <Button variant="ghost" onClick={() => void api.calibrateStop()}>
                Stop
              </Button>
            ) : null}
            {result ? (
              <Button
                variant="secondary"
                onClick={() => setWake({ sensitivity: result.suggestedSensitivity })}
                className="gap-2"
              >
                Apply {Math.round(result.suggestedSensitivity * 100)}%
              </Button>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{calibrating ? 'Listening to your room…' : result ? 'Calibration result' : 'Idle'}</span>
              {calibrating ? <span className="font-mono tabular-nums">{Math.round(progress * 100)}%</span> : null}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-violet-700 to-violet-300"
                animate={{ width: `${calibrating ? progress * 100 : result ? 100 : 0}%` }}
                transition={SPRING}
              />
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <motion.div
                className="h-full rounded-full bg-violet-400/80"
                animate={{ width: `${Math.min(100, level.level * 160)}%` }}
                transition={SPRING}
              />
            </div>
          </div>

          {result ? (
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Noise floor" value={result.noiseFloor.toFixed(4)} />
              <Stat label="Peak clap" value={result.peakRms.toFixed(3)} />
              <Stat label="Claps found" value={String(result.clapsDetected)} />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-300" /> Screen-edge glow
          </CardTitle>
          <CardDescription>The violet perimeter breathes with microphone and speech volume.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Enable violet glow</Label>
              <p className="text-[11px] text-muted-foreground">Always click-through. Never blocks your apps.</p>
            </div>
            <Switch
              checked={config.glow.enabled}
              onCheckedChange={(checked) => void updateConfig({ glow: { ...config.glow, enabled: checked } })}
            />
          </div>
          <SliderRow
            label="Glow intensity"
            value={config.glow.intensity}
            min={0.1}
            max={1}
            step={0.01}
            format={(value) => `${Math.round(value * 100)}%`}
            onCommit={(value) => void updateConfig({ glow: { ...config.glow, intensity: value } })}
          />
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1.5">
              <Timer className="h-3 w-3" /> 3s wake window
            </Badge>
            <Badge variant="secondary" className="gap-1.5">
              <Mic className="h-3 w-3" /> webrtcvad auto-stop
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
      <p className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-[14px] tabular-nums text-white/85">{value}</p>
    </div>
  )
}