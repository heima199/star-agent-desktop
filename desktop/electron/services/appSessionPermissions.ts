import type { Session } from 'electron'

type PermissionSession = Pick<Session, 'setPermissionCheckHandler' | 'setPermissionRequestHandler'>

/**
 * 应用自身会话（主窗口以及共用它的分离窗口）的权限策略。
 *
 * 语音输入移除后，应用里已没有任何功能需要采集麦克风或摄像头，所以 `media`
 * 一律拒绝：不弹系统授权框，主窗口里嵌入的页面（本地预览的 iframe 等）也拿不到
 * 采集权限。内置浏览器和预览页各有自己的分区与更严格的策略（见 previewSession），
 * 不经过这里。
 *
 * 一旦装上处理器就替换了 Electron「全部放行」的默认值，所以其余权限（通知、
 * 剪贴板等）在这里显式放行，保持原来的行为，而不是悄悄收紧。
 */
export function installAppSessionPermissions(session: PermissionSession): void {
  session.setPermissionCheckHandler((_contents, permission) => permission !== 'media')
  session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission !== 'media')
  })
}
