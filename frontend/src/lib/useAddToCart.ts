import { useState } from 'react'
import { useToast } from '../components/ui/useToast'
import { useCart } from '../context/CartContext'
import { useStore } from '../context/StoreContext'
import { errorMessage } from './ordersApi'
import type { Product, ProductVariant } from '../types/api'

/**
 * Adds a product to the cart. What happened is said in a message over the page, with the way to the cart, so
 * the shopper sees it wherever on the page they pressed the button.
 */
export function useAddToCart() {
  const { add } = useCart()
  const { slug } = useStore()
  const toast = useToast()
  const [addingId, setAddingId] = useState<string | null>(null)

  async function addToCart(product: Pick<Product, 'id' | 'title'>, quantity = 1, variant?: Pick<ProductVariant, 'id' | 'title'>) {
    setAddingId(product.id)
    try {
      await add({ productId: product.id, variantId: variant?.id }, quantity)
      toast.success(`${product.title}${variant ? ` (${variant.title})` : ''} added to your cart.`, { to: `/store/${slug}/cart`, label: 'View cart' })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setAddingId(null)
    }
  }

  return { addingId, addToCart }
}
