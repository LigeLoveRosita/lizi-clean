window.__ModuleLoader__.load({
  id: 'lizi-clean',
  factory(require) {
    const {jsx} = require('react/jsx-runtime')
    let ui
    try { ui = require('@deepseek-ai/dsh-client-ui-primitives/client') } catch {}
    if (!ui?.MenuItemButton) ui = require('@deepseek-ai/dsh-client-ui-primitives')
    const {MenuItemButton, IconTrashOutlineRegular} = ui
    let fromContextMenu = false
    const slot = 'sidebar.workspaces.session.menu.item'

    function DeleteSessionItem({sessionId, displayTitle, useMenuOpenState}) {
      const [, setMenuOpen] = useMenuOpenState?.() ?? [true, () => {}]
      if (fromContextMenu) return null
      return jsx(MenuItemButton, {
        icon: jsx(IconTrashOutlineRegular, {size: 14}),
        children: '删除',
        onSelect() {
          setMenuOpen(false)
          confirmDelete(sessionId, displayTitle || sessionId)
        }
      })
    }

    let workspace
    function apply(ctx) {
      workspace = ctx.uiWorkspace
      // RC shares a slot between the row context menu and the explicit menu button.
      if (typeof document !== 'undefined' && document.addEventListener && ctx.effect) ctx.effect(() => {
        const observe = event => { fromContextMenu = event.button === 2 || event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10') }
        const types = ['pointerdown', 'keydown']
        for (const type of types) document.addEventListener(type, observe, true)
        return () => types.forEach(type => document.removeEventListener(type, observe, true))
      })
      ctx.slots.inject(slot, function* () {
        yield ctx.slots.register({name: slot, id: 'lizi-clean-delete', key: 'lizi-clean-delete', order: 500}, DeleteSessionItem)
      })
    }

    function confirmDelete(id, title) {
      const token = document.querySelector('meta[name="lizi-clean-token"]')?.content
      const dialog = document.createElement('dialog')
      dialog.className = 'lizi-confirm'
      dialog.lang = 'zh-Hans'
      dialog.setAttribute('aria-labelledby', 'lizi-heading')
      dialog.setAttribute('aria-describedby', 'lizi-subject lizi-note')
      dialog.innerHTML = `
        <style>
          dialog.lizi-confirm {
            box-sizing:border-box; margin:auto; padding:24px; width:min(408px, calc(100vw - 32px));
            border:1px solid color-mix(in srgb, CanvasText 9%, transparent); border-radius:20px;
            background:Canvas; color:CanvasText; box-shadow:0 16px 56px #0002;
            font:400 14px/1.6 "Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;
            text-align:start; line-break:strict;
          }
          .lizi-confirm::backdrop { background:rgba(15,20,30,.32) }
          .lizi-confirm h2 { margin:0; line-height:28px; font-family:inherit; font-size:18px; font-weight:600 }
          #lizi-subject { margin:16px 0 8px; padding:12px 16px; border-radius:12px;
            background:color-mix(in srgb,CanvasText 5%,Canvas); font-weight:500;
            overflow-wrap:anywhere; max-height:25vh; overflow:auto; unicode-bidi:plaintext }
          #lizi-note { margin:0; color:color-mix(in srgb,CanvasText 72%,Canvas) }
          .lizi-confirm footer { display:flex; justify-content:flex-end; gap:8px; margin-top:24px }
          .lizi-confirm button { appearance:none; margin:0; border:0; padding:8px 20px;
            font:inherit; font-weight:500; line-height:20px; color:inherit; cursor:pointer;
            border-radius:10px; background:color-mix(in srgb,CanvasText 8%,Canvas); box-shadow:none }
          .lizi-confirm button:last-of-type[data-danger] { background:#c83636; color:white }
          .lizi-confirm button:hover { filter:brightness(.93) }
          .lizi-confirm button:focus:not(:focus-visible) { outline:none }
          .lizi-confirm button:focus-visible { outline:2px solid #4386e8; outline-offset:2px }
          .lizi-confirm button:disabled { opacity:.6; cursor:wait }
        </style>
        <h2 id="lizi-heading">删除此会话？</h2>
        <div id="lizi-subject" dir="auto"></div>
        <p id="lizi-note" role="status">本地对话记录将永久删除，无法恢复。</p>
        <footer><button autofocus>取消</button><button data-danger>删除</button></footer>`
      dialog.querySelector('#lizi-subject').textContent = title
      const detail = dialog.querySelector('#lizi-note')
      const [cancel,confirm] = dialog.querySelectorAll('button')
      cancel.onclick = () => dialog.close()
      dialog.onclose = () => dialog.remove()
      confirm.onclick = async () => {
        if (confirm.disabled) return
        confirm.disabled = cancel.disabled = true
        confirm.textContent = '删除中…'
        dialog.oncancel = e => e.preventDefault()
        try {
          const send = key => fetch('/lizi-clean/delete',{method:'POST',mode:'same-origin',credentials:'same-origin',headers:{
            'X-Lizi-Token':key,'X-Session-Id':id
          }})
          let response = token ? await send(token) : null
          if (!response || response.status===403) {
            const options={cache:'no-store',mode:'same-origin',credentials:'same-origin'}
            const grant=await fetch('/lizi-clean/token',options)
            let updated=grant.ok && !grant.redirected && /^text\/plain\b/i.test(grant.headers?.get('content-type') ?? '') ? await grant.text() : null
            if (!updated && (grant.status===404 || grant.status===200)) {
              const page=await fetch('/',options)
              updated=page.ok && new DOMParser().parseFromString(await page.text(),'text/html').querySelector('meta[name="lizi-clean-token"]')?.content
            }
            if (!response && [401,403,503].includes(grant.status)) response=grant
            if (updated && updated!==token) {
              const meta=document.querySelector('meta[name="lizi-clean-token"]')
              if(meta)meta.content=updated
              response=await send(updated)
            }
            if (!response) response={status:403}
          }
          if (response.status === 200 && !response.redirected && (await response.text()) === '') {
            dialog.close()
            if (workspace.mainReference?.sessionId === id) workspace.clearMain()
            workspace.sessions.handleSessionRemoved(id)
            Promise.resolve(workspace.sessions.refresh()).catch(error => console.warn('lizi-clean',error))
            return
          }
          const errors={400:'会话编号不受支持，或删除已在进行中。',401:'DSH 登录已过期，请重新登录。',403:'DSH 拒绝了删除请求，请确认插件已更新。',404:'未找到删除服务，请检查插件是否启用。',500:'删除服务异常，请检查 DSH 日志。'}
          detail.textContent = response.status === 409 ? await response.text() : errors[response.status]||('删除请求未完成，状态码 '+response.status)
        } catch {
          detail.textContent = '连接中断，请刷新查看会话状态。'
        }
        confirm.remove()
        cancel.disabled = false
        cancel.textContent = '关闭'
        dialog.oncancel = null
      }
      document.body.append(dialog)
      dialog.showModal()
    }

    return {inject: ['slots','uiWorkspace'], apply}
  }
})
