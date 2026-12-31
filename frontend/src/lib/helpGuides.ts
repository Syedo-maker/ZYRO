/**
 * The help centre's guides (/help). Each is a few steps, in the words the screens use: **bold** marks a word
 * the reader will see on the page. When a button or a page is renamed, rename it here too
 * (tests/helpGuides.test.ts checks that every link leads to a real page).
 */
export interface Guide {
  slug: string
  title: string
  group: GuideGroup
  steps: string[]
  /** What people ask next. */
  notes?: string[]
  /** The dashboard page the guide is about, for someone who runs a shop. */
  open?: { to: string; label: string }
}

export const GROUPS = ['Start', 'Sell', 'Orders and money', 'Your account and plan', 'Buying from a shop'] as const
export type GuideGroup = (typeof GROUPS)[number]

export const GUIDES: readonly Guide[] = [
  {
    slug: 'open-your-shop',
    title: 'Open your shop',
    group: 'Start',
    steps: [
      'Press **Start free** and give your email, a password and the name of your shop.',
      'Open the email we send you and press the link in it.',
      'Add a product, with a photo, a price and how many you have.',
      'In **Settings**, **Ways to pay**, choose how customers pay you.',
      'On **Home**, press **Open shop**. Then share your link on WhatsApp or Instagram.',
    ],
    notes: ['Your shop stays closed until you open it, so take your time.', 'Close it whenever you like, in **Settings**. Orders you already have are not affected.'],
    open: { to: '/admin/dashboard', label: 'Open Home' },
  },
  {
    slug: 'add-products',
    title: 'Add products',
    group: 'Start',
    steps: [
      'Go to **Products** and press **Add product**.',
      'Add a photo and say in a few words what it is. **Write with AI** suggests a title and a description. Change anything you like.',
      'Set the price and the stock, and save.',
    ],
    notes: [
      'Moving from another shop? Press **Import** and choose a CSV file. A file exported from Shopify works as it is, and you see what will change before anything is saved.',
      'If a product comes in sizes or colours, add them on the same page. Each has its own price and stock.',
      'The popular searches come from products selling across ZYRO, Google Trends and ZYRO search boxes. A word is used only after at least five shops have seen it, so no shop’s own figures are shown.',
    ],
    open: { to: '/admin/products', label: 'Open Products' },
  },
  {
    slug: 'change-how-your-shop-looks',
    title: 'Change how your shop looks',
    group: 'Start',
    steps: [
      'Go to **Theme** and pick one of the ready-made **Looks**.',
      'Under **Style** and **Homepage**, change colours, fonts and what the first page shows.',
      'Check it as **Mobile** and **Desktop**, then press **Publish**.',
    ],
    notes: ['Shoppers see nothing until you publish.', 'Your last ten versions are kept, so you can go back.'],
    open: { to: '/admin/theme', label: 'Open Theme' },
  },
  {
    slug: 'your-shop-link-and-domain',
    title: 'Change your link or use your own domain',
    group: 'Start',
    steps: [
      'In **Settings**, find **Web address**.',
      'Press **Change link** for a new ZYRO link. Links you already shared still open your shop.',
      'For your own domain, press **Add domain** and type one you have bought.',
      'Copy the records we show into the site where you bought the domain, then press **Check again**.',
    ],
    notes: ['Your own domain needs a paid plan. The plans page says which.', 'A new record can take some hours to work. Your ZYRO link works all the time.'],
    open: { to: '/admin/settings', label: 'Open Settings' },
  },
  {
    slug: 'sell-in-person',
    title: 'Sell in person with the register',
    group: 'Sell',
    steps: [
      'Press **Open register** at the bottom of the menu, on a computer, a tablet or a phone.',
      'Count the cash in the drawer and type it in. This opens your shift.',
      'Tap products, or scan a barcode, and take the payment.',
      'Print the receipt, or send it by email or WhatsApp.',
      'At the end of the day press **Close shift** and count the drawer again.',
    ],
    notes: [
      'Online and in person use the same stock.',
      'If the internet stops, keep selling for cash. The sales are sent when it is back. Open your shift before that happens.',
    ],
  },
  {
    slug: 'discounts',
    title: 'Give a discount',
    group: 'Sell',
    steps: [
      'Go to **Marketing** and press **New discount**.',
      'Choose a percentage, an amount, free delivery, or buy some and get some free.',
      'Choose if shoppers type a code or if it applies by itself.',
      'Add a last day or a minimum spend if you want one, and press **Create discount**.',
    ],
    notes: ['A shopper sees the new price in the cart, before paying.'],
    open: { to: '/admin/marketing', label: 'Open Marketing' },
  },
  {
    slug: 'email-your-customers',
    title: 'Email your customers',
    group: 'Sell',
    steps: [
      'Go to **Marketing**, **Emails**, and press **Write email**.',
      'Write a subject and a message, and add products or a discount code.',
      'Press **Send me a test** and read it on your phone.',
      'Press **Send now**.',
    ],
    notes: ['It goes only to customers who said yes to offers.', 'Every email has a link to stop them. We take care of that for you.'],
    open: { to: '/admin/marketing/emails', label: 'Open Emails' },
  },
  {
    slug: 'how-customers-pay',
    title: 'Choose how customers pay',
    group: 'Orders and money',
    steps: [
      'Go to **Settings**, **Ways to pay**.',
      'Turn on **Cash on delivery**, **Bank or wallet transfer**, or both.',
      'For transfers, type the account customers should pay into.',
      'Press **Save**.',
    ],
    notes: [
      'After a transfer the customer sends a picture of the receipt. Look in your bank first, then press **Accept payment** in **Orders**, **Payments**.',
      'Worried about parcels that come back? You can ask for a deposit, or offer no cash when an order looks risky.',
    ],
    open: { to: '/admin/settings/ways-to-pay', label: 'Open Ways to pay' },
  },
  {
    slug: 'delivery-prices',
    title: 'Set delivery prices',
    group: 'Orders and money',
    steps: [
      'Go to **Orders**, **Shipping**, and press **Add delivery area**.',
      'Name it, and choose every city or only the cities you type.',
      'Set the price. You can make it free above an amount.',
    ],
    notes: ['Delivery is free everywhere until you add an area.', 'If your areas name only some cities, shoppers in other cities cannot order.'],
    open: { to: '/admin/shipping', label: 'Open Shipping' },
  },
  {
    slug: 'send-an-order',
    title: 'Send an order',
    group: 'Orders and money',
    steps: [
      'Open the order in **Orders** and press **Print packing slip** if you want one for the parcel.',
      'Give the parcel to your courier.',
      'Press **Mark as shipped** and add the tracking number. The customer gets an email.',
      'When it has arrived, press **Mark as delivered**.',
    ],
    notes: ['Sending only part of it? Choose the items, and send the rest later.'],
    open: { to: '/admin/orders', label: 'Open Orders' },
  },
  {
    slug: 'returns-and-refunds',
    title: 'Take a return or give a refund',
    group: 'Orders and money',
    steps: [
      'Open **Orders**, **Returns** to see what customers have asked for.',
      'Press **Approve return** or **Decline return**. The customer is told.',
      'When the items are back, press **Refund items** and choose them.',
      'Send the money back yourself, by cash or transfer. ZYRO keeps the record.',
    ],
    notes: ['To cancel an order that was not sent, open it and press **Cancel order**. The items go back in stock.'],
    open: { to: '/admin/returns', label: 'Open Returns' },
  },
  {
    slug: 'add-your-team',
    title: 'Add your team',
    group: 'Your account and plan',
    steps: [
      'Go to **Settings**, **Team and register**.',
      'Type the person’s email and choose a role. A **Cashier** only sells at the register. A **Manager** also runs orders, products, stock and reports.',
      'Press **Send invitation**. They choose their own password.',
    ],
    notes: ['Never share your own password.', 'When someone leaves, press **Remove**. They lose access straight away.', '**Settings**, **Activity** shows who changed what.'],
    open: { to: '/admin/team', label: 'Open Team' },
  },
  {
    slug: 'keep-your-account-safe',
    title: 'Keep your account safe',
    group: 'Your account and plan',
    steps: [
      'Open your account from the menu at the top.',
      'Turn on **Two-step login**. You will type a code from your phone after your password.',
      'Save the recovery codes somewhere other than your phone.',
      'Look at **Your devices** and log out any you do not know.',
    ],
    notes: ['Lost your phone? Use a recovery code when you log in.', 'Lost the codes too? [Write to us](/contact).'],
    open: { to: '/admin/account', label: 'Open your account' },
  },
  {
    slug: 'pay-for-a-plan',
    title: 'Pay for a plan',
    group: 'Your account and plan',
    steps: [
      'Go to **Settings**, **Plan and billing**. It shows what you have used and what each plan gives.',
      'Press **Upgrade to Pro** and follow the way to pay shown there.',
      'If you pay by transfer, add a picture of your receipt. A person checks it.',
    ],
    notes: [
      'When a paid plan ends you go back to Free. Nothing is deleted.',
      'Each payment has a receipt you can print, on the same page.',
    ],
    open: { to: '/admin/billing', label: 'Open Plan and billing' },
  },
  {
    slug: 'download-or-delete-your-shop',
    title: 'Download your data or delete your shop',
    group: 'Your account and plan',
    steps: [
      'Go to **Settings**, **Your shop’s data**.',
      'Press **Download** for your products, orders, customers and settings in one file.',
      'To leave, press **Delete shop**. It closes at once and is deleted after 30 days.',
    ],
    notes: ['Changed your mind? You have 30 days to bring it back, in the same place.'],
    open: { to: '/admin/settings', label: 'Open Settings' },
  },
  {
    slug: 'your-order',
    title: 'Track, change or return your order',
    group: 'Buying from a shop',
    steps: [
      'Open the link in your order email. It shows where your order is.',
      'To change something, press **Email the shop** or **Call the shop** on that page.',
      'To send something back after it has arrived, press **Return items** and say why. The shop answers.',
    ],
    notes: [
      'Each shop sells, sends and refunds its own orders, so ask the shop first.',
      'No email? Look in your spam folder, or log in at the shop and open **Your orders**.',
      'Something wrong with the shop itself? [Report it](/contact?about=report).',
    ],
  },
]

export const findGuide = (slug: string | undefined) => GUIDES.find((g) => g.slug === slug)

const plain = (text: string) => text.replace(/\*\*|\[|\]\([^)]*\)/g, '').replace(/’/g, "'").toLowerCase()

/** The guides that have every word the person typed, those with it in the title first. */
export function searchGuides(q: string): Guide[] {
  const words = plain(q).split(/\s+/).filter(Boolean)
  const has = (text: string) => words.every((w) => plain(text).includes(w))
  const all = GUIDES.filter((g) => has([g.title, g.group, ...g.steps, ...(g.notes ?? [])].join(' ')))
  return [...all.filter((g) => has(g.title)), ...all.filter((g) => !has(g.title))]
}
