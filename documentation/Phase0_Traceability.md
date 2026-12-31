# Phase 0: Screen to Endpoint Traceability

Closes the Phase 0 gap in `Phase_Gates_Checklist.md`: every wireframe in `design/wireframes/` is listed with the API operations (the `operationId`s in `backend/openapi.yaml`) its screen calls, and the screens built later without a wireframe are listed too. Two tests keep this honest:

- `backend/tests/unit/contract.test.ts`: every wireframe file appears in the first table, and every `operationId` named in this document exists in `openapi.yaml`.
- `backend/tests/integration/contract-routes.test.ts`: every path and method in `openapi.yaml` is answered by the real server (never "Route not found").

Design-only files (no screen of their own) are marked as such: `NavigationFlow` and `POSFlow` draw how screens connect, and `ComponentInventory` and `POSComponents` list the building blocks.

## Wireframes

| Wireframe | Screen | Operations it uses |
|---|---|---|
| Main.dc.html | Storefront home | stores_get, products_list, products_categories, products_recommendations |
| CategoryListing.dc.html | Category and search results | products_list, products_categories, products_suggest |
| ProductDetail.dc.html | Product page with reviews | products_get, reviews_list, reviews_create, reviews_update_mine, reviews_delete_mine, products_recommendations, cart_items_add |
| Cart.dc.html | Cart | cart_get, cart_items_update, cart_items_remove, cart_merge |
| Checkout.dc.html | Checkout, with cash on delivery and bank transfer (Part E) | checkout_quote_create, discount_codes_validate, checkout_session_create, payments_options, payments_place_order, payments_help |
| OrderConfirmation.dc.html | Order confirmation | checkout_session_get, orders_get |
| AIAssistant.dc.html | Shopping assistant chat | assistant_chat_send |
| AdminCatalog.dc.html | Admin products (with the quick stock control) and product form with AI tools | products_list, products_create, products_update, products_set_stock, products_delete, uploads_image_create, ai_content_get, ai_content_generate, ai_content_update, ai_content_regenerate, ai_content_publish, ai_content_auto_tag, ai_content_seo_metadata, ai_content_marketing_copy, ai_content_review_summary_get, ai_content_review_summary_generate, ai_usage_get |
| AdminOrders.dc.html | Admin orders and shipping | orders_list, orders_get, orders_status_update, orders_shipment_create, orders_shipment_update, orders_refund, orders_refund_preview, orders_refund_resume, orders_note_add, orders_tags_set, orders_tags_list, orders_bulk, orders_export, shipping_zones_list, shipping_zones_manage_list, shipping_zones_create, shipping_zones_update, shipping_zones_delete |
| AdminDashboard.dc.html | Home (to-do list and sales), Reports, and Trends with this week's growth tip (Part C) and market trends (Part D) | todo_get, analytics_summary_get, analytics_money_get, analytics_export, orders_list, ai_usage_get, insights_get, insights_generate, advisor_get, advisor_check, advisor_update, advisor_tip_dismiss, trends_store_get, product_scout_get |
| AdminMarketing.dc.html | Marketing: discount codes, cart-recovery performance, sales by category | discount_codes_list, discount_codes_create, discount_codes_update, cart_recovery_performance_get, analytics_summary_get |
| NavigationFlow.dc.html | Design only: how the screens connect | none |
| ComponentInventory.dc.html | Design only: shared components | none |
| pos/POSLogin.dc.html | Register sign in | auth_login, users_me_stores_list, pos_session |
| pos/Main.dc.html | Register (selling) | pos_session, pos_shift_current, pos_shift_open, pos_shift_close, pos_products_search, pos_offline_get, pos_quote, pos_held_list, pos_held_create, pos_held_resume, pos_held_discard |
| pos/POSCustomerPicker.dc.html | Choose a customer at the register | pos_customers_search, pos_customers_create |
| pos/POSPayment.dc.html | Take payment | pos_quote, pos_sale_create, pos_offline_sale_create |
| pos/POSSaleComplete.dc.html | Sale complete | pos_sale_get, pos_sale_receipt |
| pos/POSReceipt.dc.html | Printable receipt | pos_sale_get |
| pos/POSHistory.dc.html | Sales history | pos_sales_list, pos_sale_get |
| pos/POSReturn.dc.html | Return items | pos_sale_get, pos_sale_return |
| pos/POSDailySummary.dc.html | Daily summary | pos_report_daily |
| pos/POSFlow.dc.html | Design only: how the register screens connect | none |
| pos/POSComponents.dc.html | Design only: register components | none |

## Screens built without a wireframe

These were added in later phases; the screen itself was designed in code.

| Screen | Added in | Operations it uses |
|---|---|---|
| Merchant sign up and sign in | Phase 1 | auth_register, auth_login, auth_refresh, auth_logout, auth_forgot_password, auth_reset_password, users_me_get, users_me_stores_list |
| Your account: name, email, password, confirmed email | Phase 8 | users_me_update, auth_verify_email, auth_resend_verification, auth_change_email, auth_change_password |
| Who changed what in a shop, all its data as a file, and deleting it | Phase 8 | store_activity_list, store_data_export, store_deletion_ask, store_deletion_stop |
| A copy of someone's data, and deleting it: a customer of a shop, or an account | Phase 8 | customers_data, customers_delete, users_me_data, users_me_delete |
| Your account: two-step login, and the devices logged in | Phase 8 | users_me_two_factor_status, users_me_two_factor_setup, users_me_two_factor_enable, users_me_two_factor_recovery_codes, users_me_two_factor_disable, auth_sessions_list, auth_sessions_delete, auth_sessions_delete_others |
| Shop setup, opening and closing | Phase 8 | store_setup_get, store_open_update |
| Customer sign up, sign in, My account and order | Phase 3 | auth_register_customer, auth_login, orders_mine, orders_get |
| Products list, bulk changes, and CSV import and export | Launch phase 3 | catalog_products_list, catalog_bulk, catalog_export, catalog_import_preview, catalog_import, products_set_stock |
| Product page with options and variants | Launch phase 3 | catalog_product_get, products_create, products_update, products_delete |
| Collections, chosen by hand or by rules, and the shop pages that show them | Launch phase 3 | catalog_collections_list, catalog_collections_create, catalog_collections_get, catalog_collections_update, catalog_collections_delete, collections_list |
| Stock, its history, moves between locations, and the locations themselves | Launch phase 3 | stock_list, stock_history, stock_adjust, stock_transfer, stock_low_at_set, locations_list, locations_create, locations_update, locations_delete |
| Draft orders (an order the shop writes for a customer) | Launch phase 2 | draft_orders_list, draft_orders_create, draft_orders_get, draft_orders_update, draft_orders_delete, draft_orders_place, products_list, customers_list |
| Returns shoppers asked for | Launch phase 2 | returns_list, returns_decide, orders_refund |
| Customers, and one customer | Launch phase 2 | customers_list, customers_create, customers_get, customers_update, customers_export, customers_tags_list, orders_list |
| Search in the merchant's top bar | Launch phase 2 | store_search |
| Order tracking without an account (/track/:token) | Launch phase 2 | track_get, track_return_request, payments_proof_image, payments_submit_proof |
| Settings: customer contact | Launch phase 2 | store_contact_get, store_contact_update |
| Team and register settings | Phase 2.5 | store_staff_list, store_staff_create, store_staff_update_role, store_staff_delete, store_staff_invites_list, store_staff_invite, store_staff_invite_cancel, auth_invite_read, auth_invite_accept, pos_session, pos_settings_update |
| Reviews moderation | Phase 3 | reviews_moderation_list, reviews_moderate |
| Store branding | Phase 1 | store_branding_update, stores_get |
| Plan and billing | Part A | billing_overview, billing_subscribe, billing_top_up, billing_portal, plans_list |
| The shop's address, also after it changes, and its own domain | Phase 8 (launch) | store_address_set, store_domain_get, store_domain_update, stores_by_domain |
| Platform, Shops, one shop's support page, and Background jobs | Launch phase 9 | platform_summary, platform_tenants, platform_tenant_get, platform_tenant_plan, platform_tenant_pause, platform_tenant_unpause, platform_tenant_two_factor_remove, platform_jobs_list, platform_jobs_retry, platform_jobs_clear |
| Trend Scout under Platform (Part D) | Part A | platform_trends_list, platform_trends_imports_list, platform_trends_import, platform_trends_run, platform_product_scout_refresh |
| Settings: currency, and the Ways to pay page | After Part C | store_currency_get, store_currency_update, payments_settings_get, payments_settings_update |
| Shipping: delivery areas by city | Launch phase 4 | shipping_zones_manage_list, shipping_zones_create, shipping_zones_update, shipping_zones_delete |
| Settings: tax | Launch phase 4 | store_tax_get, store_tax_update |
| Checkout and My account: kept addresses | Launch phase 4 | users_me_addresses_list, users_me_addresses_delete |
| Order placed (cash on delivery or transfer, and sending in the receipt) | Part E | payments_proof_image, payments_submit_proof, payments_proof_status, files_private_get |
| Voice notes (spoken changes, confirmed by the merchant) | Part G | voice_note_create, voice_notes_list, voice_note_apply, voice_note_discard |
| Payments (cash-on-delivery queue, screenshots, courier cash) | Part E | payments_cod_pending, payments_cod_outcome, payments_proofs_list, payments_proof_review, payments_remittances_list, payments_remittance_import, payments_remittance_get |
| Landing screen ("Shop" or "Start a store") | Issue 2 | users_me_preference_update, users_me_get |
| Public shop directory (/shop) | Issue 2 | stores_directory_list, stores_directory_categories, stores_get |
| Settings: shop list and shared trends | Issue 2 | store_directory_listing_get, store_trend_sharing_get, store_trend_sharing_update, store_branding_update |
| Write with AI, on the Add product form | Issue 1 | product_ideas_suggest, product_ideas_keywords, products_create |
| Categories page, and the category dropdown on the product form | Product listing change (2026-10-22) | categories_list, categories_create, categories_update, categories_delete |
| Landing page (marketing homepage at /) | Landing page | demo_product_ideas, demo_product_ideas_examples, plans_list, stores_directory_list |
| Theme Studio (store theme: draft, publish, versions, undo), and the storefront wearing it | Store Themes | store_theme_get, store_theme_options, store_theme_draft_save, store_theme_undo, store_theme_redo, store_theme_publish, store_theme_versions, store_theme_restore, store_theme_assistant, store_theme_polish, ai_usage_get, stores_get, uploads_image_create, reviews_featured |
| Shop policies: written on Settings, Policies; read on the storefront | Production readiness | store_policies_list, store_policy_set |
| Pages and Menu: written and chosen by the owner, shown on the storefront | Launch phase 6 | site_pages_list, site_pages_create, site_page_get, site_page_update, site_page_delete, site_menu_get, site_menu_set, store_page_read |
| Marketing, Emails: write to customers who agreed, preview, test, send, results | Launch phase 6 | campaigns_list, campaigns_create, campaigns_groups, campaigns_preview, campaigns_get, campaigns_update, campaigns_delete, campaigns_test, campaigns_send |
| Unsubscribe from a shop's cart reminders and offers (the link in the email, and the email app's one-click button) | Production readiness | unsubscribe_status, unsubscribe_confirm, unsubscribe_undo |
| Demo-only notice beside upload controls, on a host with a temporary disk | Deployment | site_info |
| Upgrade to Pro by transfer: price, payment details, reference code, proof upload | Pro plan payments | plan_payments_overview, plan_payments_currency, plan_payments_request_start, plan_payments_proof_image, plan_payments_submit |
| Approval queue, emailed review link, approve, reject, revoke, owner currency change | Pro plan payments | plan_requests_list, plan_requests_review_link, plan_requests_get, plan_requests_approve, plan_requests_reject, plan_requests_revoke, plan_requests_owner_currency |
| Create your store: the store address, its availability as it is typed, and the short link /s/your-shop | Sign-up | stores_slug_availability, stores_by_slug |
| Every page: a report when it breaks | Launch phase 10 | platform_client_error_report |
| "Send feedback" on the landing page, the dashboard and demo stores; questions and reports from the contact page; the inbox in the platform area | Send feedback | platform_feedback_send, platform_feedback_list, platform_feedback_get, platform_feedback_update, platform_feedback_export |
| The second step of a login, the platform admin's security log, and the reset page's extra admin step | Platform admin security | auth_login_two_factor, auth_reset_password_requirements, platform_security_events |

## Not called by any screen

`webhooks_stripe_handle` is called by Stripe, never by the app.

`seo_product_feed` is read every day by Google Merchant Center or Meta, from the address the owner copies on Marketing. `seo_robots`, `seo_sitemap` and `seo_preview` are read by search engines and link-preview apps (WhatsApp, Facebook); the web server serves them at `/robots.txt`, `/sitemap.xml` and, for those apps only, on `/store/...` addresses.
