# Front end plan: one brand, one frame

December 2026. This is the rule book for every ZYRO screen. It says how the header, the footer, the way back, the buttons and the words work, and why.

## 1. What was wrong

- Six public headers and three footers, each with its own height, width and links.
- Up to three "Back to" links and a breadcrumb on one page, in a different place on each page.
- One action had many names: "Start free", "Start your store free", "Open your shop", "Open your own store".
- "Shop" and "store" were used for the same thing.
- After "Add to cart" low on a page, the message appeared at the top, off screen.
- Shops and categories were lists of words. Shoppers buy with their eyes.

## 2. What the big sites do

| Lesson | Where it comes from |
|---|---|
| The same header and the same main button on every page. The hero button says the same words as the header button. | Shopify.com |
| One large search that is always in reach, and the cart at the top right. | Amazon; [Baymard, best practices](https://baymard.com/blog/ecommerce-ux-best-practices) |
| The header stays while scrolling, and on a phone the menu is a drawer. | [Shopify's Horizon theme](https://www.mintlify.com/Shopify/horizon/features/header) |
| Product categories come first in the phone menu, and the current one is marked. | [Baymard, navigation](https://baymard.com/research-articles/ecommerce-navigation-best-practice) |
| A trail shows where a product belongs, and "Back to results" keeps the filters. | [Baymard, breadcrumbs](https://baymard.com/blog/ecommerce-breadcrumbs) |
| Footer links sit in clear groups named after what people want to do. | [Baymard, footer](https://baymard.com/blog/footer-links-ecommerce) |
| A dashboard page has a title, one link to its parent and one main action. | [Shopify, app pages](https://shopify.dev/docs/api/app-home/latest/web-components/layout-and-structure/page) |

## 3. The rules

**One header.** 64 px tall, the same width everywhere, and it stays at the top. Logo on the left, main button or cart on the right. On a phone the menu is a drawer from the left.

- ZYRO's own pages (home, all shops, log in, legal, contact, errors): `components/frame/SiteHeader.tsx`
- Every shop: `components/frame/ShopHeader.tsx`, with a thin black ZYRO bar above it (`ZyroBar.tsx`). The bar is the way to all shops, and for the shop's team the way to the dashboard.
- Checkout has a quiet header: the shop's name and nothing to wander off to.

**One footer.** `components/frame/SiteFooter.tsx` on ZYRO's pages and `ShopFooter.tsx` in shops. Groups are named after tasks.

**Is it needed?** Ask it of every button, link, text, number and field before anything else. If a person can do the job without it, or it is already on the screen, it goes. This rule wins over all the others.

**A back button only where it is needed.** If the header already takes you there, there is no back button. The logo is home, a shop's name is the shop's home, and the sidebar is always there in the dashboard. It stays where it saves work: checkout ("Back to cart"), one order, an inner dashboard page, and a product opened from a search ("Back to results", filters kept). It is always the same pill, first on the page, on the left: `components/nav/BackLink.tsx`. The list of pages is in [Route_Map.md](Route_Map.md).

**Eight places in the dashboard.** Home, Orders, Products, Customers, Marketing, Reports, Theme, Settings. A section shows its other pages only while you are in it, as in Shopify's admin.

**One Save.** A settings page has one Save, in a bar that appears only when something has changed (`components/page/SaveBar.tsx`). Leaving with changes asks first.

**Short forms.** Opening a shop asks for an email, a password and a name. The link and the currency are filled in, with "Change" beside them.

**Say it once.** A figure, a list or a link has one home. Sales by category are in Reports, so Marketing does not repeat them. A menu with one choice is not shown.

**One main button per screen.** Filled lime (or the shop's colour). Everything else is outlined or plain text.

**One word per thing.**

| Say | Never |
|---|---|
| shop | store |
| Start free | Start your store free, Open your shop, Open your own store |
| Browse shops | Shop now, Browse stores, See other shops |
| Log in, Log out | Sign in, Sign out |
| cart | basket |
| Your orders, Your account | My orders, My account |

"Store" stays in web addresses (`/store/...`), code, and "in-store" for counter sales.

**Something to buy on the first screen.** Shops, categories and collections are shown with product photos. After "Add to cart" a message with "View cart" appears where the shopper is looking. On a phone the "Add to cart" button on a product stays in reach.

## 4. Order of work

1. Header, footer, drawer and way back, used by every page
2. Shop frame: ZYRO bar, header, search, menu, footer, quiet checkout
3. Photos in the shop list and the category list, "View cart" message, fixed "Add to cart" on phones
4. The words, on every screen and in every message
5. The "is it needed?" pass: back buttons, sidebar, sign-up, repeated panels
6. Browser checks and screenshots at 390 and 1440 px
