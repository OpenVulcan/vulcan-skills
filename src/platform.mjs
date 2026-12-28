export const platform = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform]
export const target = (platform ?? process.platform) + '-' + process.arch
export const legacyProtocol = 'openvulcan.native/1'
export const packageName = entry => entry.package
export const officialNames = entry => [entry.package, entry.compatibilityPackage].filter(Boolean)
