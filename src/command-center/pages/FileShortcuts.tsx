import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FilePlus2, FolderOpen, Pencil, Play, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useStore } from '../store'
import { FileAlias } from '@/lib/types'
import { api } from '@/lib/api'
import { SPRING } from '@/lib/motion'

interface FormState {
  id: string
  alias: string
  path: string
  description: string
}

const EMPTY_FORM: FormState = { id: '', alias: '', path: '', description: '' }

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `alias-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function FileShortcuts(): React.ReactElement {
  const { config, refreshConfig } = useStore()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const aliases = useMemo(() => config?.fileAliases ?? [], [config])

  const openCreate = (): void => {
    setForm({ ...EMPTY_FORM, id: newId() })
    setOpen(true)
  }

  const openEdit = (alias: FileAlias): void => {
    setForm({ id: alias.id, alias: alias.alias, path: alias.path, description: alias.description ?? '' })
    setOpen(true)
  }

  const save = async (): Promise<void> => {
    const alias = form.alias.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!alias) {
      toast.error('Alias is required', { description: 'Example: “diagram” or “resume”.' })
      return
    }
    const duplicate = aliases.some((item) => item.alias.toLowerCase() === alias && item.id !== form.id)
    if (duplicate) {
      toast.error('Alias already exists', { description: `“${alias}” is already mapped.` })
      return
    }
    const next: FileAlias[] = aliases.some((item) => item.id === form.id)
      ? aliases.map((item) =>
          item.id === form.id
            ? { ...item, alias, path: form.path.trim(), description: form.description.trim() }
            : item
        )
      : [...aliases, { id: form.id, alias, path: form.path.trim(), description: form.description.trim() }]
    await api.setAliases(next)
    await refreshConfig()
    setOpen(false)
    toast.success('Shortcuts saved', { description: `“${alias}” is now available to the voice agent.` })
  }

  const remove = async (id: string): Promise<void> => {
    const next = aliases.filter((item) => item.id !== id)
    await api.setAliases(next)
    await refreshConfig()
    toast('Shortcut removed')
  }

  const test = async (alias: FileAlias): Promise<void> => {
    if (!alias.path) {
      toast.error(`“${alias.alias}” has no path`, { description: 'Assign a Windows file path first.' })
      return
    }
    const result = await api.openAlias(alias.alias)
    if (result.opened) toast.success(result.message)
    else toast.error(result.message)
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Registered files</CardTitle>
          <CardDescription>
            Say “pull up the diagram” and LE Bot opens the exact file — aliases are injected as a strict tool enum.
          </CardDescription>
        </div>
        <Button onClick={openCreate} className="gap-2">
          <FilePlus2 className="h-4 w-4" /> Add shortcut
        </Button>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-lg border border-white/[0.07]">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[180px]">Alias</TableHead>
                <TableHead>Windows path</TableHead>
                <TableHead className="w-[220px]">Description</TableHead>
                <TableHead className="w-[132px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <AnimatePresence initial={false}>
                {aliases.map((alias) => (
                  <motion.tr
                    key={alias.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={SPRING}
                    className="border-b border-white/[0.06] transition-colors hover:bg-white/[0.025]"
                  >
                    <TableCell>
                      <Badge variant="default" className="font-mono text-[11px]">
                        {alias.alias}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[360px]">
                      {alias.path ? (
                        <span className="block truncate font-mono text-[12px] text-white/65" title={alias.path}>
                          {alias.path}
                        </span>
                      ) : (
                        <span className="text-[12px] italic text-amber-200/70">No path assigned</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[220px]">
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {alias.description || '—'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => void test(alias)} title="Test open">
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(alias)} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 hover:text-red-300"
                          onClick={() => void remove(alias.id)}
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </motion.tr>
                ))}
              </AnimatePresence>
              {aliases.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="py-10 text-center text-[13px] text-muted-foreground">
                    No shortcuts yet. Add one to open files by voice.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{aliases.some((item) => item.id === form.id) ? 'Edit shortcut' : 'New file shortcut'}</DialogTitle>
            <DialogDescription>
              The alias becomes a strict enum value for the <span className="font-mono text-violet-300">open_registered_file</span> tool.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <Label htmlFor="alias">Voice alias</Label>
              <Input
                id="alias"
                value={form.alias}
                onChange={(event) => setForm((prev) => ({ ...prev, alias: event.target.value }))}
                placeholder="diagram"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="path">Windows file path</Label>
              <div className="flex gap-2">
                <Input
                  id="path"
                  value={form.path}
                  onChange={(event) => setForm((prev) => ({ ...prev, path: event.target.value }))}
                  placeholder="C:\Users\you\Documents\architecture.png"
                  className="font-mono text-[12px]"
                />
                <Button
                  variant="secondary"
                  className="shrink-0 gap-2"
                  onClick={async () => {
                    const picked = await api.browseFile(form.path || undefined)
                    if (picked) setForm((prev) => ({ ...prev, path: picked }))
                  }}
                >
                  <FolderOpen className="h-4 w-4" /> Browse
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Input
                id="description"
                value={form.description}
                onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                placeholder="System architecture diagram"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void save()}>Save shortcut</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}