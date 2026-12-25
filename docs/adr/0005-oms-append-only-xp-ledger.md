# Store OMS XP as an Append-Only Ledger

OMS awards XP for finishing battles (+40), winning battles (+100), judging (+30), and recording finale episodes (+50), carries balances across seasons, and lets members redeem XP for physical swag once approved by an admin. Storing a single mutable `xp_balance` integer on a member row makes double-payout bugs easy when battle scores are re-saved or retried, leaves no audit trail when balances are disputed, and forces rollback logic if a reward request is declined. We decided to store OMS XP strictly as an append-only `evergreeners.oms_xp_entries` ledger where every award or deduction carries a unique `idempotency_key`, a member's balance is computed as `SUM(amount)` keyed to `user_id` (so it naturally carries over across seasons), and reward redemptions only insert a negative entry upon explicit admin approval.

## Consequences

- Re-saving a battle result or episode record is safe by construction: a duplicate `idempotency_key` never pays twice.
- Declined or cancelled reward requests never mutate the ledger because pending requests do not deduct XP; admin approval must re-verify sufficient balance inside a transaction before inserting the debit entry.
- Because OMS XP is non-monetary and non-transferable, the schema intentionally omits peer-to-peer transfer entries.
