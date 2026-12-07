declare namespace Moonraker {
  export interface Methods {
    'printer.box.api.profile': {
      params: { request: import('@/components/widgets/cfs/protocol').CfsProfileRequest }
      result: import('@/components/widgets/cfs/protocol').CfsProfileResponse
    }
    'printer.box.api.submit': {
      params: { request: import('@/components/widgets/cfs/protocol').CfsSubmitRequest }
      result: import('@/components/widgets/cfs/protocol').CfsResponse
    }
    'printer.box.api.cancel': {
      params: { request: import('@/components/widgets/cfs/protocol').CfsRequestIdentity }
      result: import('@/components/widgets/cfs/protocol').CfsResponse
    }
  }
}
