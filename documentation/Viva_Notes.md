# Viva notes

Short answers to questions an examiner is likely to ask, with where to look. Started 2026-12-10;
add to it as the project changes.

## Shop directory, plan buttons and navigation (2026-12)

Details: [Shop_Directory_Plans_And_Navigation.md](Shop_Directory_Plans_And_Navigation.md).

**Why was /shop empty on the live site?**
Nothing was broken. A shop needed at least 3 products to be listed, and none of the 12 real shops
had 3 (two had 1, ten had none). The page also failed to tell "nothing listed yet" from "could not
load". Now it says which one it is, explains the rule, and lists one clearly labelled demo store
last. On 2026-12-15 the owner lowered the rule to 1 product: a shop with fewer than 3 products is
listed with a "New store" badge, and a shop with no product stays hidden.

**Why a demo store in the directory? Is that honest?**
It carries a "Demo store" badge and says it is a sample shop, and it always comes after real shops.
Only one is shown, and a real shop can never get the badge (the setting only accepts demo
addresses). It can be switched off with `DIRECTORY_SHOWCASE_DEMO_SLUG=off`.

**Why were the plan buttons disabled?**
Payments are not set up on the live site yet (no Stripe keys, no transfer details). The buttons were
disabled correctly, but the explanation was far away from them. Now each one has its reason right
under it, and they switch on by themselves once the server reports a way to pay.

**How does a store owner get from their shop back to the dashboard?**
Three ways:
- the "Back to dashboard" bar on their own store;
- the account menu;
- the browser's back button, because "View storefront" and "Open register" open in the same tab;
- "Back to dashboard" in the register's header, for an owner or a Manager.

The ZYRO logo goes to each role's home: the dashboard, the register for a Cashier, or Platform. Logging in lands on that same home, so a Cashier starts at the register and an owner at the dashboard.

**Could this let one store's owner reach another store's dashboard?**
No. The server checks every dashboard request per store and per permission; that is what keeps data
apart. The new links are only shown for the person's own stores, from `/users/me/stores`, and a
store id planted in the browser is ignored. Unit and browser tests cover both cases. A test was
also broken on purpose to prove it catches a leak.

**What happens when the free server is asleep?**
After 4 seconds a notice says the server is waking up, which can take up to a minute. Reads are
retried once, and errors show "Try again". No page goes blank, and nobody is signed out because the
server was slow.

**Why does the landing page say "once card payments are switched on"?**
Because on the live site they are not. A read-only check of the live site found the page saying card
payments go through Stripe while the server reported card payments as off. The wording is now true
either way, and the old phrases are on the banned list, so a test fails if they come back.

**How do you know the browser tests are not flaky?**
They were run three full times in a row on the final code, one suite at a time. Two checks had
failed now and then because of timing in the test, not the app. Both were fixed by waiting for the
right moment instead of a fixed time, and neither was loosened: breaking the app on purpose still
makes each of them fail.

## Dependency security (2026-12)

**Why move to Mongoose 9 in December?**
Two critical advisories were published for the MongoDB driver that Mongoose 8 uses. One is about SRV
address validation (our Atlas address uses `mongodb+srv://`). The other: a timeout could return
another user's database reply. The fixed driver (7.8 and later) needs Mongoose 9. The CI audit gate
caught it, and the gate was kept, not loosened. The tenant guard on every store-owned collection
had to change (Mongoose 9 pre hooks throw instead of calling `next()`). A new test pins that every
query without a store id is refused.
