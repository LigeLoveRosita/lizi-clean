import { randomUUID } from 'node:crypto'
import { readdir, lstat, unlink, rmdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'

export const name = 'lizi-clean'
export const inject = ['webServer','connection','sessionPersistence','sessions','workspaceRegistry']
const validId = /^session-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const pending = new Set()

async function removeSession(ctx, id) {
  const records = await ctx.sessionPersistence.list()
  if (!records.some(record => record.header.id === id)) return '会话不存在，请刷新列表。'
  const registry = ctx.workspaceRegistry
  if (registry.archivedSessionIds.includes(id)) return '请先取消归档。'
  if (registry.pinnedSessionIds.includes(id)) return '请先取消置顶。'
  const root = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
  const matches = []
  for (const group of await readdir(root, {withFileTypes:true})) {
    if (!group.isDirectory()) continue
    const folder = join(root, group.name)
    const entries = await readdir(folder, {withFileTypes:true})
    if (entries.some(entry => entry.name === id && entry.isDirectory())) matches.push(join(folder,id))
  }
  if (matches.length !== 1) return '无法唯一确定会话目录。'
  const folder = matches[0]
  const files = await readdir(folder)
  if (files.length !== 1 || files[0] !== 'session.v4.jsonl.zstd') return '会话包含其他文件或正在使用，请完全退出并重新打开 DSH 后再试。'
  const log = join(folder,files[0])
  if (!(await lstat(log)).isFile()) return '会话文件类型异常。'
  const activity = await ctx.waterfall('workspace/session-activity', {sessionId:id}, () => Promise.resolve([]))
  if (activity.length || ctx.sessions.get(id)) return '会话仍在使用。请重启 DSH 后直接右键删除，先别打开它。'
  await unlink(log)
  await rmdir(folder).catch(() => {})
  return ''
}

export async function apply(ctx) {
  const token = randomUUID()
  const script = await readFile(new URL('./menu.js',import.meta.url),'utf8')
  ctx.effect(() => ctx.webServer.tapIndex(html => html.replace('</body>', () =>
    '<script>(()=>{const token="' + token + '";' + script + '\n})()</script></body>')))
  ctx.effect(() => ctx.webServer.register({
    kind:'exact', path:'/lizi-clean/delete',
    async handler(req,res) {
      if (req.method !== 'POST' || req.headers['x-lizi-token'] !== token ||
          !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
        res.writeHead(403).end()
        return
      }
      if (!ctx.connection.authorizeIndex(req,res)) return
      const id = req.headers['x-session-id']
      if (typeof id !== 'string' || !validId.test(id) || pending.has(id)) {
        res.writeHead(400).end()
        return
      }
      pending.add(id)
      try {
        const message = await removeSession(ctx,id)
        res.writeHead(message ? 409 : 200, {'Content-Type':'text/plain; charset=utf-8'}).end(message)
      } catch {
        res.writeHead(500).end('无法删除，请检查文件是否被占用。')
      } finally {
        pending.delete(id)
      }
    }
  }))
}
