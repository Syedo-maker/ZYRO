-- The monthly counters counted cash-on-delivery and transfer orders when they were placed, paid or not. They now
-- count when the money arrives, as the recount always did, so the months that hold such orders are worked out again.
UPDATE "TenantMonthlyUsage" u
SET "onlineOrders" = x."orders", "grossSales" = x."gross", "updatedAt" = CURRENT_TIMESTAMP
FROM (
  SELECT o."tenantId", to_char(o."createdAt", 'YYYY-MM') AS "month",
         count(*) FILTER (WHERE o."channel" = 'ONLINE' AND p."paid")::int AS "orders",
         COALESCE(sum(o."total") FILTER (WHERE p."paid"), 0) AS "gross",
         bool_or(NOT p."paid") AS "hasUnpaid"
  FROM "Order" o
  JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM "Payment" y WHERE y."orderId" = o."id" AND y."status" IN ('SUCCEEDED', 'REFUNDED')) AS "paid") p ON true
  GROUP BY 1, 2
) x
WHERE x."tenantId" = u."tenantId" AND x."month" = u."month" AND x."hasUnpaid";
