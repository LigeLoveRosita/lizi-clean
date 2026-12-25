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

    function apply(ctx) {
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
      dialog.style.cssText = 'margin:auto;padding:24px;border:1px solid #8884;border-radius:16px;width:min(380px,90vw);background:Canvas;color:CanvasText;box-shadow:0 12px 50px #0003'
      dialog.innerHTML = '<strong style="font-size:17px">是否删除该会话？</strong><p style="overflow-wrap:anywhere;margin:14px 0"></p><div style="text-align:right"><button autofocus>取消</button> <button style="background:#c93333;color:white">删除</button></div>'
      const detail = dialog.querySelector('p')
      detail.textContent = '「' + title.slice(0,100) + '」的本地对话记录将永久删除，无法撤销。'
      const [cancel,confirm] = dialog.querySelectorAll('button')
      for (const button of [cancel,confirm]) button.style.cssText += ';padding:7px 16px;border-radius:8px;cursor:pointer'
      cancel.onclick = () => dialog.close()
      dialog.onclose = () => dialog.remove()
      confirm.onclick = async () => {
        confirm.disabled = cancel.disabled = true
        dialog.oncancel = e => e.preventDefault()
        try {
          const response = await fetch('/lizi-clean/delete',{method:'POST',headers:{
            'X-Lizi-Token':token,'X-Session-Id':id
          }})
          if (response.status === 200 && !response.redirected && (await response.text()) === '') {
            location.reload()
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

    return {inject: ['slots'], apply}
  }
})
