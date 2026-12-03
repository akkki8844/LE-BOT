import { useEffect, useState } from 'react'
import { BrainCircuit, Eye, EyeOff, KeyRound, Keyboard, Mic2, Save, Sparkles, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore } from '../store'
import { api } from '@/lib/api'

const MODELS = [
  { id: 'accounts/fireworks/models/glm-5p3-flash', label: 'GLM 5P3 Flash', hint: '$0.15 / 1M in · $0.50 / 1M out' },
  { id: 'accounts/fireworks/models/deepseek-v4p1-flash', label: 'DeepSeek V4P1 Flash', hint: '$0.30 / 1M in · $1.20 / 1M out' }
]

const FALLBACK_VOICES = [
  { name: 'Aria', shortName: 'en-US-AriaNeural', gender: 'Female', locale: 'en-US' },
  { name: 'Jenny', shortName: 'en-US-JennyNeural', gender: 'Female', locale: 'en-US' },
  { name: 'Guy', shortName: 'en-US-GuyNeural', gender: 'Male', locale: 'en-US' },
  { name: 'Sonia', shortName: 'en-GB-SoniaNeural', gender: 'Female', locale: 'en-GB' },
  { name: 'Neerja', shortName: 'en-IN-NeerjaNeural', gender: 'Female', locale: 'en-IN' },
  { name: 'Prabhat', shortName: 'en-IN-PrabhatNeural', gender: 'Male', locale: 'en-IN' }
]

function RateSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  onCommit
}: {
  label: string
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
    </div>
  )
}

export default function ModelsApi(): React.ReactElement {
  const { config, updateConfig } = useStore()
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [voices, setVoices] = useState(FALLBACK_VOICES)
  const [hotkey, setHotkey] = useState('')
  const [fallbackHotkey, setFallbackHotkey] = useState('')

  useEffect(() => {
    if (!config) return
    setApiKey(config.fireworksApiKey)
    setHotkey(config.hotkey.accelerator)
    setFallbackHotkey(config.hotkey.fallbackAccelerator)
  }, [config])

  useEffect(() => {
    void api.listVoices().then((list) => {
      if (Array.isArray(list) && list.length > 0) setVoices(list)
    })
  }, [])

  if (!config) return <div className="text-sm text-muted-foreground">Loading configuration…</div>

  const rateValue = Number.parseInt(config.tts.rate.replace('%', '').replace('+', ''), 10) || 0

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-violet-300" /> Fireworks API
          </CardTitle>
          <CardDescription>Stored locally in config.json. Used only for STT, reasoning, and tool routing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="api-key">API key</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  className="pr-9 font-mono text-[12px]"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowKey((value) => !value)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                className="gap-2"
                onClick={async () => {
                  await updateConfig({ fireworksApiKey: apiKey.trim() })
                  toast.success('API key saved')
                }}
              >
                <Save className="h-4 w-4" /> Save
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await updateConfig({ fireworksApiKey: apiKey.trim() })
                const result = await api.testApiKey()
                if (result.ok) toast.success('Fireworks connected', { description: result.message })
                else toast.error('Connection failed', { description: result.message })
              }}
            >
              Test connection
            </Button>
            <Badge variant="secondary">Prompt caching enabled</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-violet-300" /> Global wake hotkey
          </CardTitle>
          <CardDescription>
            Win+W is attempted first. If Windows reserves it, LE Bot automatically falls back.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hotkey">Primary accelerator</Label>
            <Input
              id="hotkey"
              value={hotkey}
              onChange={(event) => setHotkey(event.target.value)}
              placeholder="Super+W"
              className="font-mono text-[12px]"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fallback-hotkey">Fallback accelerator</Label>
            <Input
              id="fallback-hotkey"
              value={fallbackHotkey}
              onChange={(event) => setFallbackHotkey(event.target.value)}
              placeholder="Alt+Space"
              className="font-mono text-[12px]"
            />
          </div>
          <Button
            className="gap-2"
            onClick={async () => {
              await updateConfig({ hotkey: { accelerator: hotkey.trim(), fallbackAccelerator: fallbackHotkey.trim() } })
              const active = await api.applyHotkey()
              toast.success('Hotkey applied', { description: active ? `Active: ${active}` : 'Registration failed' })
            }}
          >
            <Save className="h-4 w-4" /> Apply hotkey
          </Button>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Electron accelerator syntax: Super = Windows key, CommandOrControl = Ctrl. Examples: Super+W, Alt+Space,
            Ctrl+Shift+Space.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-violet-300" /> Model routing
          </CardTitle>
          <CardDescription>Static system prompt + tool schemas stay at the top for automatic prompt caching.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Primary brain</Label>
            <Select value={config.primaryModel} onValueChange={(value) => void updateConfig({ primaryModel: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODELS.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Reasoning fallback</Label>
            <Select value={config.fallbackModel} onValueChange={(value) => void updateConfig({ fallbackModel: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODELS.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Smart fallback</Label>
              <p className="text-[11px] text-muted-foreground">Use the fallback model for multi-step reasoning.</p>
            </div>
            <Switch
              checked={config.useFallbackForReasoning}
              onCheckedChange={(checked) => void updateConfig({ useFallbackForReasoning: checked })}
            />
          </div>

          <RateSlider
            label="Temperature"
            value={config.temperature}
            min={0}
            max={1}
            step={0.05}
            format={(value) => value.toFixed(2)}
            onCommit={(value) => void updateConfig({ temperature: value })}
          />

          <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
            {MODELS.map((model) => (
              <div key={model.id} className="flex items-center justify-between py-1 text-[11px]">
                <span className="text-white/75">{model.label}</span>
                <span className="font-mono text-muted-foreground">{model.hint}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-violet-300" /> Voice synthesis
          </CardTitle>
          <CardDescription>Fast free neural voices. Microphone capture is muted while LE Bot speaks.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Engine</Label>
            <Select
              value={config.tts.engine}
              onValueChange={(value) => void updateConfig({ tts: { ...config.tts, engine: value as 'edge' | 'sapi' } })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="edge">edge-tts · neural, free</SelectItem>
                <SelectItem value="sapi">Windows SAPI · offline</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Mic2 className="h-3.5 w-3.5 text-violet-300" /> Voice
            </Label>
            <Select
              value={config.tts.voice}
              onValueChange={(value) => void updateConfig({ tts: { ...config.tts, voice: value } })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-[280px]">
                {voices.map((voice) => (
                  <SelectItem key={voice.shortName} value={voice.shortName}>
                    {voice.name} · {voice.locale} · {voice.gender}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <RateSlider
            label="Speaking rate"
            value={rateValue}
            min={-40}
            max={40}
            step={1}
            format={(value) => `${value >= 0 ? '+' : ''}${value}%`}
            onCommit={(value) =>
              void updateConfig({ tts: { ...config.tts, rate: `${value >= 0 ? '+' : ''}${value}%` } })
            }
          />

          <RateSlider
            label="Volume"
            value={Math.round(config.tts.volume * 100)}
            min={0}
            max={100}
            step={1}
            format={(value) => `${value}%`}
            onCommit={(value) => void updateConfig({ tts: { ...config.tts, volume: value / 100 } })}
          />

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-violet-300" />
            Responses are spoken sentence-by-sentence for low latency.
          </div>
        </CardContent>
      </Card>
    </div>
  )
}