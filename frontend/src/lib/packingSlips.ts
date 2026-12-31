/** Packing slips are printed for one page of orders at a time. */
export const MAX_SLIPS = 50

export const packingSlipsPath = (ids: string[]) => `/admin/orders/packing-slips?ids=${ids.slice(0, MAX_SLIPS).join(',')}`

/** The order ids in the address, each once and only as many as one print allows. */
export const slipIds = (value: string | null) => [...new Set((value ?? '').split(',').filter((id) => /^[\w-]+$/.test(id)))].slice(0, MAX_SLIPS)
