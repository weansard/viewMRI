import type { VmriApi } from './index'

declare global {
  interface Window {
    vmri: VmriApi
  }
}

export {}
