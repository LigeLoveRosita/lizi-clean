window.__ModuleLoader__.load({
  id: 'lizi-clean',
  factory(require) {
    const {jsx} = require('react/jsx-runtime')
    const {MenuItemButton, IconTrashOutlineRegular} = require('@deepseek-ai/dsh-client-ui-primitives')
    const slot = 'sidebar.workspaces.session.menu.item'

    function DeleteSessionItem({sessionId, displayTitle, useMenuOpenState}) {
      const [, setMenuOpen] = useMenuOpenState()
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
      ctx.slots.inject(slot, function* () {
        yield ctx.slots.register({name: slot, id: 'lizi-clean-delete', order: 500}, DeleteSessionItem)
      })
      ctx.effect(() => {
        const controller = new AbortController()
        attachRightClick(controller.signal)
        return () => controller.abort()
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
          const response = await fetch('/lizi-clean/delete',{method:'POST',headers:{
            'X-Lizi-Token':token,'X-Session-Id':id
          }})
          if (response.status === 200 && !response.redirected && (await response.text()) === '') {
            dialog.close()
            if (workspace.mainReference?.sessionId === id) workspace.clearMain()
            workspace.sessions.handleSessionRemoved(id)
            Promise.resolve(workspace.sessions.refresh()).catch(error => console.warn('lizi-clean',error))
            return
          }
          detail.textContent = response.status === 409 ? await response.text() : '删除失败，请重启 DSH 后再试。'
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

    function attachRightClick(signal) {
      let menu
      function dismiss() {
        menu?.remove()
        menu = undefined
      }
      document.addEventListener('pointerdown', event => {
        if (!menu?.contains(event.target)) dismiss()
      }, {capture:true, signal})
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') dismiss()
      }, {signal})
      window.addEventListener('blur', dismiss, {signal})
      document.addEventListener('contextmenu', event => {
        dismiss()
        const row = event.target.closest('[data-row-key^="session:session-"]')
        if (!row) return
        event.preventDefault()
        event.stopPropagation()
        const id = row.dataset.rowKey.slice(8)
        const title = row.innerText.trim().split('\n')[0] || id
        menu = document.createElement('button')
        menu.textContent = '删除'
        menu.style.cssText = 'position:fixed;z-index:2147483647;background:Canvas;color:#dc4545;border:1px solid #8885;border-radius:9px;padding:10px 18px;width:130px;text-align:left;box-shadow:0 4px 20px #0002;cursor:pointer;font-size:14px'
        menu.style.left = Math.max(0, Math.min(event.clientX, innerWidth-140)) + 'px'
        menu.style.top = Math.max(0, Math.min(event.clientY, innerHeight-52)) + 'px'
        document.body.append(menu)
        menu.focus()
        menu.onclick = () => {
          dismiss()
          confirmDelete(id, title)
        }
      }, {capture:true, signal})
      signal.addEventListener("abort", dismiss)
    }

    return {inject: ['slots','uiWorkspace'], apply}
  }
})
