WITH paid AS (
  SELECT customer_id,
         paid_at AS ts,
         amount AS net
  FROM orders
  WHERE status = 'paid'
  UNION ALL
  SELECT customer_id,
         refunded_at,
         -amount
  FROM refunds
  WHERE approved = TRUE
)
SELECT
  SUM(net) OVER (
    PARTITION BY customer_id
    ORDER BY ts
    ROWS BETWEEN UNBOUNDED PRECEDING
             AND CURRENT ROW
  ) AS running_net
FROM paid
