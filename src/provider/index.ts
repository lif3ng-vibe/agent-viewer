export { LocalProvider } from './localProvider.js';
export type { ScannerOptions } from './localProvider.js';
import { LocalProvider } from './localProvider.js';
import type { ScannerOptions } from './localProvider.js';

/** Factory used by the CLI and by tests. */
export function createLocalProvider(options: ScannerOptions): LocalProvider {
  return new LocalProvider(options);
}

// RemoteProvider (后续版本)：实现同一 SessionProvider 接口，数据源为远端
// HTTP API（见 docs/design.md §12.1）。v1 刻意不提供任何实现，避免引入
// 联网代码；新增时只需新增一个文件并实现该接口。
