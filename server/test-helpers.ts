import type { PamState } from './store'

export function withReadyAdapters(state: PamState, adapterIds: string[]): PamState {
  return {
    ...state,
    adapters: state.adapters.map((adapter) =>
      adapterIds.includes(adapter.id)
        ? {
            ...adapter,
            status: '已连接',
            configured: true,
            missing: [],
            risk: '生产连接正常',
            lastError: '',
            latencyMs: 8,
            lastChecked: '刚刚',
          }
        : adapter,
    ),
  }
}
