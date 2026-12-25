import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { readdir, lstat, unlink, rmdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'

export const name = 'lizi-clean'
export const inject = ['webServer','connection','sessionPersistence','sessions','workspaceRegistry','agentLoop']
const validId = /^session-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const pending = new Set()

// The controller keeps the agent but discards the per-session disposer.
// Retain it only for the lifetime of the corresponding published session.
function trackSessions(loop, handles) {
  const restore = []
  for (const key of ['createAgent','resume']) {
    const original = loop[key]
    if (typeof original !== 'function') continue
    const descriptor = Object.getOwnPropertyDescriptor(loop,key)
    const wrapped = async function(owner, options, ...rest) {
      const id = options?.resumeSessionId ?? options?.sessionId
      if (pending.has(id)) throw new Error('会话正在删除')
      const result = await original.call(this,owner,options,...rest)
      if (result?.agent && typeof result.dispose === 'function') {
        handles.set(result.agent.id,result.dispose)
      }
      return result
    }
    loop[key] = wrapped
    restore.push(() => {
      if (loop[key] !== wrapped) return
      if (descriptor) Object.defineProperty(loop,key,descriptor)
      else delete loop[key]
    })
  }
  return () => { restore.forEach(fn => fn()); handles.clear() }
}

async function removeSession(ctx, id, handles) {
  const records = await ctx.sessionPersistence.list()
  if (!records.some(record => record.header.id === id)) return '会话不存在，请刷新列表。'
  const registry = ctx.workspaceRegistry
  if (registry.archivedSessionIds.includes(id)) return '请先取消归档。'
  if (registry.pinnedSessionIds?.includes(id)) return '请先取消置顶。'
  const configured = ctx.sessionPersistence.root
  const root = typeof configured==='string' && configured ? resolve(configured) :
    resolve(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions')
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
  const logs = files.filter(file=>/^session(?:\.v[1-9]\d*)?\.jsonl(?:\.zstd)?$/.test(file))
  if (!logs.length) return '未找到会话日志，请检查 DSH 存储格式。'
  const dir=await lstat(folder,{bigint:true})
  if(!dir.isDirectory())return '会话目录已发生变化。'
  const targets=[]
  // Remove older generations first so a failed operation cannot resurrect an older conversation.
  const generation=name=>Number(name.match(/\.v(\d+)/)?.[1]||0)
  for(const name of logs.sort((a,b)=>generation(a)-generation(b))){
    const path=join(folder,name)
    const stat=await lstat(path,{bigint:true})
    if(!stat.isFile())return '会话日志不是普通文件。'
    targets.push({path,stat})
  }
  const activity = await ctx.waterfall('workspace/session-activity', {sessionId:id}, () => Promise.resolve([]))
  if (activity.length) return '请先停止该会话中正在运行的任务。'
  if (ctx.sessions.get(id)) {
    const dispose = handles.get(id)
    if (!dispose) return '未取得该会话的关闭权限，已保留记录。'
    await dispose()
    handles.delete(id)
  }
  for(const {path,stat} of targets){
    for(let attempt=0; ; attempt++){
      const parent=await lstat(folder,{bigint:true})
      const current=await lstat(path,{bigint:true})
      if(!parent.isDirectory()||parent.dev!==dir.dev||parent.ino!==dir.ino||
        !current.isFile()||current.dev!==stat.dev||current.ino!==stat.ino||ctx.sessions.get(id))
        return '会话状态已变化，请重试。'
      try{await unlink(path);break}
      catch(error){
        if(!['EBUSY','EPERM'].includes(error.code)||attempt>=4)throw error
        await new Promise(resolve=>setTimeout(resolve,150*(attempt+1)))
      }
    }
  }
  if (files.length===logs.length) await rmdir(folder).catch(() => {})
  try { ctx.emit?.('api-session/removed',id) } catch { /* Client also refreshes. */ }
  return ''
}

// Desktop unloads a bundle before pnpm finishes removing its dependency.
// Keep a bounded check for that transaction, including market updates that
// temporarily remove the old package before installing its replacement.
function restartAfterRemoval(runtime, profile) {
  const manifest = join(profile, 'package.json')
  const journal = join(profile, '.dsh-market', 'pending-updates.json')
  const deadline = Date.now() + 90000
  let missingSince = 0
  function check() {
    if (Date.now() >= deadline) return
    try {
      const config = JSON.parse(readFileSync(manifest, 'utf8'))
      const bundles = config.dsh?.profile?.bundles
      if (!Array.isArray(bundles) || bundles.includes(name)) return
      if (existsSync(journal)) {
        const updates = JSON.parse(readFileSync(journal, 'utf8'))
        if (updates.operations?.some(item => item.name === name)) return
      }
      if (config.dependencies?.[name] || existsSync(join(profile,'node_modules',name,'package.json'))) {
        missingSince = 0
      } else {
        missingSince ||= Date.now()
        if (Date.now() - missingSince >= 3000) {
          Promise.resolve().then(() => runtime.requestRestart()).catch(error => {
            console.warn('lizi-clean: DSH Desktop 自动重启失败', error.message)
          })
          return
        }
      }
    } catch {
      missingSince = 0
    }
    setTimeout(check, 1000).unref()
  }
  setTimeout(check, 1000).unref()
}

export async function apply(ctx) {
  const runtime = ctx.get?.('desktopRuntime')
  if (typeof runtime?.requestRestart === 'function') {
    const profile = fileURLToPath(new URL('../../', import.meta.url))
    ctx.effect(() => () => restartAfterRemoval(runtime, profile))
  }
  const handles = new Map()
  if (ctx.agentLoop) {
    ctx.effect(() => trackSessions(ctx.agentLoop, handles))
    ctx.on('session/disposed', session => { handles.delete(session.id) })
  }
  const token = randomUUID()
  ctx.effect(() => ctx.webServer.tapIndex(html => html.replace(/<head[^>]*>/i,
    opening => opening + '<meta name="lizi-clean-token" content="' + token + '">')))
  const modern = typeof ctx.connection.authorizeIndex !== 'function'
  const loopback = req => ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  if (modern) ctx.effect(() => ctx.webServer.register({
    kind:'exact', path:'/lizi-clean/token', auth:'required',
    handler(req,res,peer) {
      if (req.method !== 'GET' || !loopback(req) || !peer || peer.signal?.aborted) {
        res.writeHead(403).end()
        return
      }
      res.writeHead(200, {'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}).end(token)
    }
  }))
  ctx.effect(() => ctx.webServer.register({
    kind:'exact', path:'/lizi-clean/delete',
    auth:'required',
    async handler(req,res,peer) {
      if (req.method !== 'POST' || req.headers['x-lizi-token'] !== token ||
          !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
        res.writeHead(403).end()
        return
      }
      // Older hosts authorize here. RC hosts authenticate before invoking the route.
      if (typeof ctx.connection.authorizeIndex === 'function') {
        if (!ctx.connection.authorizeIndex(req,res)) return
      } else if (!peer || peer.signal?.aborted) {
        res.writeHead(403).end()
        return
      }
      const id = req.headers['x-session-id']
      if (typeof id !== 'string' || !validId.test(id) || pending.has(id)) {
        res.writeHead(400).end()
        return
      }
      pending.add(id)
      try {
        const message = await removeSession(ctx,id,handles)
        res.writeHead(message ? 409 : 200, {'Content-Type':'text/plain; charset=utf-8'}).end(message)
      } catch (error) {
        const messages={EPERM:'文件受保护或被占用，请检查写入权限。',EBUSY:'会话文件仍被占用，请结束任务后重试。',EACCES:'没有删除会话文件的权限。',ENOENT:'会话文件不存在，请刷新列表。'}
        console.warn('lizi-clean',error.code||error.name)
        res.writeHead(409,{'Content-Type':'text/plain; charset=utf-8'}).end(messages[error.code]||'无法释放会话或读取记录，请检查 DSH 日志。')
      } finally {
        pending.delete(id)
      }
    }
  }))
}
