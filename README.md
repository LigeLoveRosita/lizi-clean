# lizi-clean · DSH 会话删除

在 DeepSeek Harness Desktop 左侧工作区里，点击会话旁的 **…**，在「归档」下方选择 **删除**。插件只在三点菜单显示「删除」，保留 DSH 原有的右键行为。弹窗会显示会话名称并询问「是否删除该会话？」。点 **取消** 或按 Esc 可退出。

**确认后将永久删除这条会话的本地日志，无法从归档或回收站恢复。** 插件一次只处理一条会话，工作区里的项目文件和独立附件会保留。

## DSH 插件市场安装

在「来源 → 添加标准来源」填入 https://dsh.lizi.click/catalog-source.json ，切换至「LigeLoveRosita 的插件」，搜索 lizi-clean 并安装或更新。

## Windows 图形启动器 1.4.0

[下载 LiziDSH.exe](https://github.com/LigeLoveRosita/dsh-plugin-updates/releases/latest/download/LiziDSH.exe)，双击打开，勾选插件后点击「安装所选」。启动器联网后可获取最新版，支持识别旧版手动安装、批量卸载和重启运行中的 DSH。Bilibili 解析需要 Python 3.10+ 和 py 启动器。

[查看插件动态](https://dsh.lizi.click/updates) · 点击启动器右上角可直接更新单个插件或全部更新。

启动时和定期检查 dsh.lizi.click 及 npm 维护者 lige90098 的公开 DSH 插件。新插件需由用户勾选后安装。npm 搜索收录可能有延迟。

「已安装」每 5 秒读取当前 DSH Desktop 配置，不依赖安装来源。仅在本机发现的插件可卸载，更新请回原商店。独立商店私有目录和其他配置文件中的插件不在此列表内。安装、卸载前请先保存工作，运行中的 DSH 会重启。

「换壁纸」可选本地图片或已安装的 Wallpaper Engine 项目。支持的视频会静音循环，场景和网页使用预览图。默认背景为「鲸鲸鱼-Deespeek」的静音视频。MIT 许可证适用于插件代码，第三方壁纸和图像的权利归原作者。

## Windows 手动安装

1. [下载 Windows 自动重启安装包](https://gitee.com/LigeLoveRosita/dsh-plugin-updates/raw/main/plugins/lizi-clean-1.2.6.zip)，解压到本地。
2. 双击 Install.cmd。可以保持 DSH Desktop 打开，重启会中断正在运行的任务。
3. 安装器自动识别当前程序路径和配置目录，正常退出 DSH 后安装并重新打开。安装成功后会尝试启动默认路径下的客户端。

旧版安装后若市场里看不到插件，重新运行新版 Install.cmd 即可修复。安装器同时更新 dependencies 和 dsh.profile.bundles，卸载时同步移除。手动安装脚本使用 DSH_HOME 指定的目录，默认使用用户目录下的 .dsh。它会备份 profiles/desktop/package.json，复制插件并将 lizi-clean 加入桌面配置。手动安装和插件市场安装任选一种。

## 哪些会话可以删除

- 1.2.6 兼容 DSH 0.2.0-rc.2 和 0.3.0 RC 的授权及菜单接口。核对了 RC.1 和 RC.5 的客户端代码，删除使用隔离测试，尚未逐版实机验证。
- 已置顶或归档的会话，请先取消置顶或取消归档。
- 已打开和未打开的空闲会话都能删除。正在执行任务时请先停止任务。
- 确认后会删除该会话全部历史 JSONL 日志（含 zstd 压缩版本），保留附件。删除后自动刷新列表。删除当前会话会清空对话区，用户可自行新建会话。

## 卸载

手动安装的用户运行同一目录里的 Uninstall.cmd 即可，运行中的 DSH 会自动重启。通过市场安装的用户请在插件管理中卸载。在支持 desktopRuntime 的桌面宿主中，启用中的插件会在卸载配置和文件均移除后请求重启。停用及市场的临时更新操作会跳过该请求。

## DeepSeek Harness 授权

1.2.6 支持从已认证的本地服务获取删除令牌，兼容官方桌面版直接加载静态页面的方式。

## 验证范围

已用临时会话和模拟桌面配置检查取消、确认、占用保护、安装与卸载。已在 Windows DSH Desktop 2.0.17 和 dsh-market 1.88.11 上验证自动重启、已安装卡片、三点菜单和取消操作。永久删除仅用临时日志测试。三点菜单通过 DSH 的 sidebar.workspaces.session.menu.item 插槽注册。

## 许可证

[MIT](LICENSE)
