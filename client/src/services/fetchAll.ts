import type { Paginated } from '../types/auth'
import { api } from './api'

const PAGE = 1000 // the server's limit

/** Every row of a paged list, not only the page on screen. A row that shifts to the next page meanwhile is kept once. */
export async function fetchAll<T>(url: string, params: object, keyOf: (row: T) => string | number): Promise<T[]> {
  const rows = new Map<string | number, T>()
  for (let page = 1; ; page++) {
    const { data } = await api.get<Paginated<T>>(url, { params: { ...params, page, page_size: PAGE } })
    for (const r of data.items) rows.set(keyOf(r), r)
    if (!data.items.length || page * PAGE >= data.total) return [...rows.values()]
  }
}
