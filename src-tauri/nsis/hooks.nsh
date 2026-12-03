; Mirach Harness NSIS hooks.
;
; Tauri's stock finish page only creates a desktop shortcut when the user
; leaves the "createDesktop" checkbox checked (and skips the page entirely in
; silent/passive mode). Users who click Finish without noticing the checkbox
; end up with no desktop icon (2026-11-27 用户："桌面怎么没有图标").
; Create/update it unconditionally after install; the macro is idempotent and
; also sets the AUMID like the stock shortcut helpers.

; 覆盖安装时旧进程可能还活着（用户双击图标/自更新）：静默安装拿不到
; “请先关闭”的对话框，旧 exe 被锁就只能装一半 → 版本看起来“没生效”。
; 先杀掉，再覆盖。
!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /IM mirach-harness.exe /F'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Call CreateOrUpdateDesktopShortcut
  ; 开始菜单快捷方式跟随安装目录（stock 模板只在勾选项时建，静默安装没有
  ; 该页）；与桌面同址，幂等。
  CreateShortcut "$SMPROGRAMS\Mirach Harness.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
!macroend
