import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { RefreshCw, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/api'
import { HistoryEntry } from '@/lib/types'
import { formatCost, formatMs, formatTimestamp } from '@/lib/utils'
import { SPRING } from '@/lib/motion'

export default function History(): React.ReactElement {
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (search: string) => {
    setLoading(true)
    try {
      const rows = await api.historyList(search)
      setEntries(rows)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  useEffect(() => {
    const unsubscribe = api.onHistory(() => void load(query))
    return unsubscribe
  }, [load, query])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(query), 220)
    return () => window.clearTimeout(timer)
  }, [query, load])

  const totals = useMemo(
    () => ({
      commands: entries.length,
      cost: entries.reduce((sum, entry) => sum + (entry.costUsd || 0), 0),
      latency:
        entries.length > 0
          ? Math.round(entries.reduce((sum, entry) => sum + entry.latencyMs, 0) / entries.length)
          : 0
    }),
    [entries]
  )

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Command history</CardTitle>
          <CardDescription>
            {totals.commands} commands · avg {formatMs(totals.latency)} · estimated {formatCost(totals.cost)}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search commands…"
              className="h-8 w-[220px] pl-8 text-[12px]"
            />
          </div>
          <Button variant="secondary" size="icon" className="h-8 w-8" onClick={() => void load(query)} title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hover:text-red-300"
            title="Clear history"
            onClick={async () => {
              await api.historyClear()
              await load(query)
              toast('History cleared')
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-lg border border-white/[0.07]">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[140px]">Time</TableHead>
                <TableHead className="w-[80px]">Source</TableHead>
                <TableHead>Command</TableHead>
                <TableHead className="w-[150px]">Tool</TableHead>
                <TableHead className="w-[120px]">Model</TableHead>
                <TableHead className="w-[90px] text-right">Latency</TableHead>
                <TableHead className="w-[90px] text-right">Cost</TableHead>
                <TableHead className="w-[70px] text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry, index) => (
                <motion.tr
                  key={entry.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...SPRING, delay: Math.min(index * 0.015, 0.2) }}
                  className="border-b border-white/[0.06] transition-colors hover:bg-white/[0.025]"
                >
                  <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                    {formatTimestamp(entry.timestamp)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-[10px] capitalize">
                      {entry.source}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[300px]">
                    <span className="block truncate text-[12px] text-white/80" title={entry.command}>
                      {entry.command}
                    </span>
                    {entry.response ? (
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground" title={entry.response}>
                        {entry.response}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {entry.tool ? (
                      <Badge variant="default" className="font-mono text-[10px]">
                        {entry.tool}
                      </Badge>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[120px]">
                    <span className="block truncate font-mono text-[10px] text-muted-foreground" title={entry.model}>
                      {entry.model.split('/').pop()}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-[11px] tabular-nums text-white/70">
                    {formatMs(entry.latencyMs)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-[11px] tabular-nums text-white/70">
                    {formatCost(entry.costUsd)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge variant={entry.success ? 'success' : 'destructive'} className="text-[10px]">
                      {entry.success ? 'OK' : 'Failed'}
                    </Badge>
                  </TableCell>
                </motion.tr>
              ))}
              {entries.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={8} className="py-12 text-center text-[13px] text-muted-foreground">
                    {loading ? 'Loading history…' : 'No commands yet. Wake LE Bot and ask for something.'}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

// The table refreshes automatically whenever the Python agent records a new command.