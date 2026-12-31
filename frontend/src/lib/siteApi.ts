import { apiFetch } from './apiClient'

/** A page the shop wrote. Its address (`slug`) never changes. */
export interface ShopPage {
  id: string
  slug: string
  title: string
  body: string
  visible: boolean
  updatedAt: string
}
export type PageInput = Pick<ShopPage, 'title' | 'body' | 'visible'>

export interface MenuItem {
  type: 'category' | 'collection' | 'page'
  id: string
  title: string
}

export const siteApi = {
  pages: (storeId: string) => apiFetch<{ data: ShopPage[] }>(`/stores/${storeId}/site/pages`),
  page: (storeId: string, id: string) => apiFetch<ShopPage>(`/stores/${storeId}/site/pages/${id}`),
  createPage: (storeId: string, body: PageInput) => apiFetch<ShopPage>(`/stores/${storeId}/site/pages`, { method: 'POST', body }),
  updatePage: (storeId: string, id: string, body: PageInput) => apiFetch<ShopPage>(`/stores/${storeId}/site/pages/${id}`, { method: 'PUT', body }),
  removePage: (storeId: string, id: string) => apiFetch<void>(`/stores/${storeId}/site/pages/${id}`, { method: 'DELETE' }),
  menu: (storeId: string) => apiFetch<{ items: MenuItem[] }>(`/stores/${storeId}/site/menu`),
  setMenu: (storeId: string, items: Pick<MenuItem, 'type' | 'id'>[]) => apiFetch<{ items: MenuItem[] }>(`/stores/${storeId}/site/menu`, { method: 'PUT', body: { items } }),
  /** For a shopper. */
  read: (storeId: string, slug: string) => apiFetch<Pick<ShopPage, 'slug' | 'title' | 'body' | 'updatedAt'>>(`/stores/${storeId}/pages/${encodeURIComponent(slug)}`),
}
