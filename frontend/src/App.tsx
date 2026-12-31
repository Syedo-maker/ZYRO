import { CookieNotice } from './components/CookieNotice'
import { WakingNotice } from './components/ui/RequestStates'
import { StoreLoadingScreen } from './pages/storefront/StoreLoadingScreen'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ShopRouter } from './components/ShopRouter'
import { ScrollToTop } from './components/nav/ScrollToTop'
import { AuthProvider } from './context/AuthContext'
import { LandingPage } from './pages/landing/LandingPage'
import { ShopDirectoryPage } from './pages/shop/ShopDirectoryPage'
import { ShortStoreLinkPage } from './pages/shop/ShortStoreLink'
import { LoginPage } from './pages/Login'
import { RegisterPage } from './pages/Register'
import { ForgotPasswordPage } from './pages/ForgotPassword'
import { ResetPasswordPage } from './pages/ResetPassword'
import { VerifyEmailPage } from './pages/VerifyEmail'
import { JoinPage } from './pages/Join'
import { PlatformAdminRecoverPage } from './pages/PlatformAdminRecover'
import { NotFoundPage, RouteErrorBoundary } from './pages/ErrorPages'
import { ToastProvider } from './components/ui/Toast'
import { ThemeProvider } from './context/ThemeProvider'

/*
 * The landing page, the shop directory and the two sign-in screens load straight away: they are
 * what a first-time visitor actually opens.
 *
 * Everything below is loaded only when somebody navigates to it. The merchant dashboard, the
 * register and the storefronts are the bulk of the application, and shipping all of it to render a
 * marketing page is wasted bytes on the one page where loading quickly decides whether a visitor
 * stays. Each becomes its own chunk, fetched on the first navigation to it.
 */

const AdminLayout = lazy(() => import('./pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })))
const ProductsPage = lazy(() => import('./pages/admin/ProductsPage').then((m) => ({ default: m.ProductsPage })))
const ProductImportPage = lazy(() => import('./pages/admin/ProductImportPage').then((m) => ({ default: m.ProductImportPage })))
const CollectionsPage = lazy(() => import('./pages/admin/CollectionsPage').then((m) => ({ default: m.CollectionsPage })))
const CollectionPage = lazy(() => import('./pages/admin/CollectionPage').then((m) => ({ default: m.CollectionPage })))
const StockPage = lazy(() => import('./pages/admin/StockPage').then((m) => ({ default: m.StockPage })))
const StockHistoryPage = lazy(() => import('./pages/admin/StockHistoryPage').then((m) => ({ default: m.StockHistoryPage })))
const LocationsPage = lazy(() => import('./pages/admin/LocationsPage').then((m) => ({ default: m.LocationsPage })))
const CategoriesPage = lazy(() => import('./pages/admin/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const OrdersPage = lazy(() => import('./pages/admin/OrdersPage').then((m) => ({ default: m.OrdersPage })))
const OrderPage = lazy(() => import('./pages/admin/OrderPage').then((m) => ({ default: m.OrderPage })))
const PackingSlipsPage = lazy(() => import('./pages/admin/PackingSlipsPage').then((m) => ({ default: m.PackingSlipsPage })))
const DraftsPage = lazy(() => import('./pages/admin/DraftsPage').then((m) => ({ default: m.DraftsPage })))
const DraftPage = lazy(() => import('./pages/admin/DraftPage').then((m) => ({ default: m.DraftPage })))
const ReturnsPage = lazy(() => import('./pages/admin/ReturnsPage').then((m) => ({ default: m.ReturnsPage })))
const CustomersPage = lazy(() => import('./pages/admin/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const CustomerPage = lazy(() => import('./pages/admin/CustomerPage').then((m) => ({ default: m.CustomerPage })))
const TrackOrderPage = lazy(() => import('./pages/TrackOrder').then((m) => ({ default: m.TrackOrderPage })))
const ProductFormPage = lazy(() => import('./pages/admin/ProductFormPage').then((m) => ({ default: m.ProductFormPage })))
const TeamPage = lazy(() => import('./pages/admin/TeamPage').then((m) => ({ default: m.TeamPage })))
const BillingPage = lazy(() => import('./pages/admin/BillingPage').then((m) => ({ default: m.BillingPage })))
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const WaysToPayPage = lazy(() => import('./pages/admin/WaysToPayPage').then((m) => ({ default: m.WaysToPayPage })))
const ActivityPage = lazy(() => import('./pages/admin/ActivityPage').then((m) => ({ default: m.ActivityPage })))
const ShopPoliciesPage = lazy(() => import('./pages/admin/PoliciesPage').then((m) => ({ default: m.PoliciesPage })))
const PaymentsPage = lazy(() => import('./pages/admin/PaymentsPage').then((m) => ({ default: m.PaymentsPage })))
const VoiceNotesPage = lazy(() => import('./pages/admin/VoiceNotesPage').then((m) => ({ default: m.VoiceNotesPage })))
const PlanReceiptPage = lazy(() => import('./pages/admin/PlanReceiptPage').then((m) => ({ default: m.PlanReceiptPage })))
const PlatformPage = lazy(() => import('./pages/admin/platform/PlatformPage').then((m) => ({ default: m.PlatformPage })))
const PlatformShopsPage = lazy(() => import('./pages/admin/platform/PlatformShopsPage').then((m) => ({ default: m.PlatformShopsPage })))
const PlatformShopPage = lazy(() => import('./pages/admin/platform/PlatformShopPage').then((m) => ({ default: m.PlatformShopPage })))
const PlatformJobsPage = lazy(() => import('./pages/admin/platform/PlatformJobsPage').then((m) => ({ default: m.PlatformJobsPage })))
const PlatformTrendsPage = lazy(() => import('./pages/admin/platform/PlatformTrendsPage').then((m) => ({ default: m.PlatformTrendsPage })))
const UpgradeProPage = lazy(() => import('./pages/admin/UpgradeProPage').then((m) => ({ default: m.UpgradeProPage })))
const PlanRequestsPage = lazy(() => import('./pages/admin/PlanRequestsPage').then((m) => ({ default: m.PlanRequestsPage })))
const PlanReviewLinkPage = lazy(() => import('./pages/admin/PlanRequestsPage').then((m) => ({ default: m.PlanReviewLinkPage })))
const PlanRequestDetailPage = lazy(() => import('./pages/admin/PlanRequestsPage').then((m) => ({ default: m.PlanRequestDetailPage })))
const FeedbackInboxPage = lazy(() => import('./pages/admin/FeedbackInboxPage').then((m) => ({ default: m.FeedbackInboxPage })))
const FeedbackDetailPage = lazy(() => import('./pages/admin/FeedbackInboxPage').then((m) => ({ default: m.FeedbackDetailPage })))
const PlatformSecurityPage = lazy(() => import('./pages/admin/PlatformSecurityPage').then((m) => ({ default: m.PlatformSecurityPage })))
const DashboardAccountPage = lazy(() => import('./pages/admin/AccountPage').then((m) => ({ default: m.AccountPage })))
const HomePage = lazy(() => import('./pages/admin/HomePage').then((m) => ({ default: m.HomePage })))
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const MoneyPage = lazy(() => import('./pages/admin/MoneyPage').then((m) => ({ default: m.MoneyPage })))
const TrendsPage = lazy(() => import('./pages/admin/TrendsPage').then((m) => ({ default: m.TrendsPage })))
const ShippingPage = lazy(() => import('./pages/admin/ShippingPage').then((m) => ({ default: m.ShippingPage })))
const EmailsPage = lazy(() => import('./pages/admin/EmailsPage').then((m) => ({ default: m.EmailsPage })))
const EmailPage = lazy(() => import('./pages/admin/EmailPage').then((m) => ({ default: m.EmailPage })))
const PagesPage = lazy(() => import('./pages/admin/PagesPage').then((m) => ({ default: m.PagesPage })))
const PageEditorPage = lazy(() => import('./pages/admin/PageEditorPage').then((m) => ({ default: m.PageEditorPage })))
const ShopPage = lazy(() => import('./pages/storefront/ShopPage').then((m) => ({ default: m.ShopPage })))
const MarketingPage = lazy(() => import('./pages/admin/MarketingPage').then((m) => ({ default: m.MarketingPage })))
const ReviewsAdminPage = lazy(() => import('./pages/admin/ReviewsAdminPage').then((m) => ({ default: m.ReviewsAdminPage })))
const ThemeStudioPage = lazy(() => import('./pages/admin/theme/ThemeStudioPage').then((m) => ({ default: m.ThemeStudioPage })))
const TermsPage = lazy(() => import('./pages/legal/TermsPage').then((m) => ({ default: m.TermsPage })))
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage').then((m) => ({ default: m.PrivacyPage })))
const HelpPage = lazy(() => import('./pages/help/HelpPage').then((m) => ({ default: m.HelpPage })))
const GuidePage = lazy(() => import('./pages/help/GuidePage').then((m) => ({ default: m.GuidePage })))
const ContactPage = lazy(() => import('./pages/legal/ContactPage').then((m) => ({ default: m.ContactPage })))
const StorefrontLayout = lazy(() => import('./pages/storefront/StorefrontLayout').then((m) => ({ default: m.StorefrontLayout })))
const StorefrontHome = lazy(() => import('./pages/storefront/StorefrontHome').then((m) => ({ default: m.StorefrontHome })))
const CartPage = lazy(() => import('./pages/storefront/CartPage').then((m) => ({ default: m.CartPage })))
const CheckoutPage = lazy(() => import('./pages/storefront/CheckoutPage').then((m) => ({ default: m.CheckoutPage })))
const OrderConfirmationPage = lazy(() => import('./pages/storefront/OrderConfirmationPage').then((m) => ({ default: m.OrderConfirmationPage })))
const OrderPlacedPage = lazy(() => import('./pages/storefront/OrderPlacedPage').then((m) => ({ default: m.OrderPlacedPage })))
const UnsubscribePage = lazy(() => import('./pages/Unsubscribe').then((m) => ({ default: m.UnsubscribePage })))
const PoliciesPage = lazy(() => import('./pages/storefront/PoliciesPage').then((m) => ({ default: m.PoliciesPage })))
const CatalogPage = lazy(() => import('./pages/storefront/CatalogPage').then((m) => ({ default: m.CatalogPage })))
const ProductPage = lazy(() => import('./pages/storefront/ProductPage').then((m) => ({ default: m.ProductPage })))
const CustomerAuthPage = lazy(() => import('./pages/storefront/account/CustomerAuthPage').then((m) => ({ default: m.CustomerAuthPage })))
const AccountPage = lazy(() => import('./pages/storefront/account/AccountPage').then((m) => ({ default: m.AccountPage })))
const AccountOrderPage = lazy(() => import('./pages/storefront/account/AccountOrderPage').then((m) => ({ default: m.AccountOrderPage })))
const PosLoginPage = lazy(() => import('./pages/pos/PosLoginPage').then((m) => ({ default: m.PosLoginPage })))
const HistoryPage = lazy(() => import('./pages/pos/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const DailySummaryPage = lazy(() => import('./pages/pos/DailySummaryPage').then((m) => ({ default: m.DailySummaryPage })))
const PosEntry = lazy(() => import('./pages/pos/PosLayout').then((m) => ({ default: m.PosEntry })))
const PosLayout = lazy(() => import('./pages/pos/PosLayout').then((m) => ({ default: m.PosLayout })))
const PosRegisterPage = lazy(() => import('./pages/pos/RegisterPage').then((m) => ({ default: m.RegisterPage })))
// The living style guide, in development only: in a production build this is null and the page is
// not bundled at all.
const StyleGuidePage = import.meta.env.DEV ? lazy(() => import('./pages/dev/StyleGuidePage').then((m) => ({ default: m.StyleGuidePage }))) : null

/** Shown while a route's chunk is fetched. Deliberately blank: a flash of a spinner on a fast
 *  connection is more distracting than a moment of nothing. */
const Loading = <div className="min-h-screen bg-bg" />

export default function App() {
  return (
    <ShopRouter>
    <ThemeProvider>
      <ScrollToTop />
      <AuthProvider>
        <ToastProvider>
        <RouteErrorBoundary>
        <Suspense fallback={Loading}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/join" element={<JoinPage />} />
            <Route path="/platform-admin/recover" element={<PlatformAdminRecoverPage />} />
            <Route path="/unsubscribe" element={<UnsubscribePage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/help/:guide" element={<GuidePage />} />

            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="products" replace />} />
              <Route path="products" element={<ProductsPage />} />
              {/* The product form has its own address, so a refresh, a new tab and the back button all work. */}
              <Route path="products/new" element={<ProductFormPage />} />
              <Route path="products/:productId/edit" element={<ProductFormPage />} />
              <Route path="products/import" element={<ProductImportPage />} />
              <Route path="collections" element={<CollectionsPage />} />
              <Route path="collections/new" element={<CollectionPage />} />
              <Route path="collections/:collectionId" element={<CollectionPage />} />
              <Route path="categories" element={<CategoriesPage />} />
              <Route path="stock" element={<StockPage />} />
              <Route path="stock/history" element={<StockHistoryPage />} />
              <Route path="stock/locations" element={<LocationsPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/drafts" element={<DraftsPage />} />
              <Route path="orders/drafts/new" element={<DraftPage />} />
              <Route path="orders/drafts/:draftId" element={<DraftPage />} />
              <Route path="orders/packing-slips" element={<PackingSlipsPage />} />
              <Route path="orders/:orderId" element={<OrderPage />} />
              <Route path="returns" element={<ReturnsPage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="customers/:customerId" element={<CustomerPage />} />
              <Route path="shipping" element={<ShippingPage />} />
              <Route path="dashboard" element={<HomePage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="reports/money" element={<MoneyPage />} />
              <Route path="trends" element={<TrendsPage />} />
              <Route path="pages" element={<PagesPage />} />
              <Route path="pages/new" element={<PageEditorPage />} />
              <Route path="pages/:pageId" element={<PageEditorPage />} />
              <Route path="marketing" element={<MarketingPage />} />
              <Route path="marketing/emails" element={<EmailsPage />} />
              <Route path="marketing/emails/new" element={<EmailPage />} />
              <Route path="marketing/emails/:campaignId" element={<EmailPage />} />
              <Route path="reviews" element={<ReviewsAdminPage />} />
              <Route path="team" element={<TeamPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="payments" element={<PaymentsPage />} />
              <Route path="voice-notes" element={<VoiceNotesPage />} />
              <Route path="account" element={<DashboardAccountPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="settings/ways-to-pay" element={<WaysToPayPage />} />
              <Route path="settings/policies" element={<ShopPoliciesPage />} />
              <Route path="settings/activity" element={<ActivityPage />} />
              <Route path="theme" element={<ThemeStudioPage />} />
              <Route path="billing/receipts/:id" element={<PlanReceiptPage />} />
              <Route path="upgrade" element={<UpgradeProPage />} />
              <Route path="platform" element={<PlatformPage />} />
              <Route path="platform/shops" element={<PlatformShopsPage />} />
              <Route path="platform/shops/:id" element={<PlatformShopPage />} />
              <Route path="platform/jobs" element={<PlatformJobsPage />} />
              <Route path="platform/trends" element={<PlatformTrendsPage />} />
              <Route path="platform/plan-requests" element={<PlanRequestsPage />} />
              <Route path="platform/plan-requests/review" element={<PlanReviewLinkPage />} />
              <Route path="platform/plan-requests/:id" element={<PlanRequestDetailPage />} />
              <Route path="platform/feedback" element={<FeedbackInboxPage />} />
              <Route path="platform/feedback/:id" element={<FeedbackDetailPage />} />
              <Route path="platform/security" element={<PlatformSecurityPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            <Route path="/pos" element={<PosEntry />} />
            <Route path="/pos/login" element={<PosLoginPage />} />
            <Route path="/pos/:storeId" element={<PosLayout />}>
              <Route index element={<PosRegisterPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="summary" element={<DailySummaryPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            {/* The shop has its own loading boundary, in its own colours, so the app-wide one never replaces it. */}
            <Route path="/store/:storeId" element={<Suspense fallback={<StoreLoadingScreen />}><StorefrontLayout /></Suspense>}>
              <Route index element={<StorefrontHome />} />
              <Route path="products" element={<CatalogPage />} />
              <Route path="products/:productId" element={<ProductPage />} />
              <Route path="collections/:collectionId" element={<CatalogPage />} />
              <Route path="pages/:slug" element={<ShopPage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="account/login" element={<CustomerAuthPage mode="login" />} />
              <Route path="account/register" element={<CustomerAuthPage mode="register" />} />
              <Route path="account/orders/:orderId" element={<AccountOrderPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="checkout/success" element={<OrderConfirmationPage />} />
              <Route path="checkout/placed" element={<OrderPlacedPage />} />
              <Route path="policies" element={<PoliciesPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

          {/* "/" used to send everybody to the merchant dashboard, which is wrong for a shopper,
                who has no shop at all. It is now the marketing homepage, whose two buttons are the
                role choice Issue 2 introduced; a signed-in visitor is redirected past it. */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/shop" element={<ShopDirectoryPage />} />
            {/* A store's short link, made from its address: opens /store/<id>. */}
            <Route path="/s/:slug" element={<ShortStoreLinkPage />} />
            <Route path="/track/:token" element={<TrackOrderPage />} />
            {StyleGuidePage && <Route path="/dev/styleguide" element={<StyleGuidePage />} />}
            {/* B2: an unknown address is a real 404 page (it used to send everyone to the home page). */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          <CookieNotice />
          <WakingNotice />
        </Suspense>
        </RouteErrorBoundary>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
    </ShopRouter>
  )
}
