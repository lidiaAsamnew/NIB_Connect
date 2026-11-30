#!/usr/bin/env bash
# Student 3 smoke tests for Weeks 1-6 (voucher, order, workflow, lifecycle, handshake, escrow,
# cancellation, retry-clearing, reconciliation, EU reports, race conditions, data leaks).
# Uses the TEMPORARY x-user-id dev login, so run the server WITHOUT NODE_ENV=production.
#
#   cd server
#   npx tsx prisma/seed.js                       # fresh data (wipes the local DB!)
#   npx tsx scripts/print-test-ids.js > /tmp/ids.env
#   npm run dev                                   # in another terminal
#   bash scripts/curl-smoke-test.sh /tmp/ids.env http://localhost:5000/api
#
# Optional ledger-failure test: start a SECOND server with MOCK_LEDGER_FAIL_RATE=1 on
# another port and pass its URL as FAIL_B, e.g.
#   FAIL_B=http://localhost:5001/api bash scripts/curl-smoke-test.sh /tmp/ids.env http://localhost:5000/api
#
# Optional: DEMO_MISMATCH=1 deliberately breaks the books at the end to show reconciliation
# catching it (needs DATABASE_URL in the environment; re-seed afterwards).
set -u
source "$1"; B="${2:-http://localhost:5000/api}"
PASS=0; FAIL=0
t() { # name expected_status method path user [json]
  local name="$1" exp="$2" m="$3" p="$4" u="$5" body="${6:-}"
  local args=(-s -o /tmp/r.json -w "%{http_code}" -X "$m" "$B$p")
  [ -n "$u" ] && args+=(-H "x-user-id: $u")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  local code; code=$(curl "${args[@]}")
  if [ "$code" = "$exp" ]; then PASS=$((PASS+1)); r=PASS; else FAIL=$((FAIL+1)); r=FAIL; fi
  printf "%-4s %s %-58s -> %s\n" "$r" "$exp" "$name" "$(head -c 230 /tmp/r.json)"
}
echo "== Week 1"
t "health" 200 GET /health ""
t "escrow monitor summary (operator)" 200 GET /escrow/monitor-summary "$OP"
t "escrow monitor summary no login -> 401" 401 GET /escrow/monitor-summary ""
echo "== Week 2: vouchers"
t "allocate voucher (operator)" 201 POST /vouchers/allocate "$OP" "{\"startupId\":\"$STARTUP\",\"amount\":5000,\"expiresAt\":\"2026-12-31T23:59:59.000Z\"}"
t "allocate voucher as startup -> 403" 403 POST /vouchers/allocate "$OWNER" "{\"startupId\":\"$STARTUP\",\"amount\":5000}"
t "allocate voucher no login -> 401" 401 POST /vouchers/allocate "" "{\"startupId\":\"$STARTUP\",\"amount\":5000}"
t "allocate voucher amount 0 -> 400" 400 POST /vouchers/allocate "$OP" "{\"startupId\":\"$STARTUP\",\"amount\":0}"
t "list vouchers (operator)" 200 GET "/vouchers?status=ALLOCATED&page=1&limit=10" "$OP"
t "my vouchers (startup)" 200 GET /vouchers/me "$OWNER"
t "voucher by id (startup owner)" 200 GET /vouchers/$V_ALLOC "$OWNER"
t "voucher by id as supplier -> 403" 403 GET /vouchers/$V_ALLOC "$SUP"
echo "== Week 2: orders"
t "place order: insufficient voucher -> 400" 400 POST /orders "$OWNER" "{\"voucherId\":\"$V_ALLOC\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":90}]}"
curl -s -o /tmp/r.json -X POST "$B/vouchers/allocate" -H "x-user-id: $OP" -H "Content-Type: application/json" -d "{\"startupId\":\"$STARTUP\",\"amount\":99999999}"
BIG=$(sed -E 's/.*"data":\{"id":"([^"]+)".*/\1/' /tmp/r.json)
t "place order: out of stock -> 409 (big voucher)" 409 POST /orders "$OWNER" "{\"voucherId\":\"$BIG\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":9999}]}"
t "big voucher still ALLOCATED after rollback" 200 GET /vouchers/$BIG "$OWNER"
grep -q '"status":"ALLOCATED"' /tmp/r.json && { echo "PASS     rollback kept voucher ALLOCATED"; PASS=$((PASS+1)); } || { echo "FAIL     voucher changed"; FAIL=$((FAIL+1)); }
t "place order (valid)" 201 POST /orders "$OWNER" "{\"voucherId\":\"$V_ALLOC\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":2}]}"
NEW_ORDER=$(sed -E 's/.*"data":\{"id":"([^"]+)".*/\1/' /tmp/r.json)
t "reuse committed voucher -> 409" 409 POST /orders "$OWNER" "{\"voucherId\":\"$V_ALLOC\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":1}]}"
t "voucher now COMMITTED_TO_ORDER" 200 GET /vouchers/$V_ALLOC "$OWNER"
t "get order (startup owner)" 200 GET /orders/$NEW_ORDER "$OWNER"
t "get order as other supplier -> 403" 403 GET /orders/$NEW_ORDER "$SUP2"
t "malformed JSON -> 400" 400 POST /orders "$OWNER" "{bad json"
echo "== Week 3: workflow"
t "dispatch by wrong supplier -> 403" 403 POST /workflow/orders/$NEW_ORDER/dispatch "$SUP2"
t "dispatch by startup -> 403" 403 POST /workflow/orders/$NEW_ORDER/dispatch "$OWNER"
t "mark arrived while PLACED -> 409" 409 POST /workflow/orders/$NEW_ORDER/mark-arrived "$SUP"
t "dispatch new order" 200 POST /workflow/orders/$NEW_ORDER/dispatch "$SUP"
t "dispatch again (not PLACED) -> 409" 409 POST /workflow/orders/$NEW_ORDER/dispatch "$SUP"
t "mark arrived" 200 POST /workflow/orders/$NEW_ORDER/mark-arrived "$SUP"
t "mark arrived again (OTP only once) -> 409" 409 POST /workflow/orders/$NEW_ORDER/mark-arrived "$SUP"
t "dispatch cleared order -> 409" 409 POST /workflow/orders/$O_CLEARED/dispatch "$SUP"
t "mark arrived on seeded dispatched order" 200 POST /workflow/orders/$O_DISP/mark-arrived "$SUP"
t "dispatch unknown order -> 404" 404 POST /workflow/orders/00000000-0000-0000-0000-000000000000/dispatch "$SUP"
echo "== Week 3: lifecycle"
t "lifecycle (startup owner)" 200 GET /orders/$NEW_ORDER/lifecycle "$OWNER"
grep -q otpSecureHash /tmp/r.json && { echo "FAIL lifecycle leaks otp hash"; FAIL=$((FAIL+1)); } || echo "PASS     lifecycle does not contain otpSecureHash"
t "lifecycle (supplier)" 200 GET /orders/$NEW_ORDER/lifecycle "$SUP"
t "lifecycle (operator)" 200 GET /orders/$NEW_ORDER/lifecycle "$OP"
t "lifecycle as wrong supplier -> 403" 403 GET /orders/$NEW_ORDER/lifecycle "$SUP2"
t "lifecycle unknown order -> 404" 404 GET /orders/00000000-0000-0000-0000-000000000000/lifecycle "$OP"
t "lifecycle cleared order" 200 GET /orders/$O_CLEARED/lifecycle "$OP"
echo "== Week 3: dev mock OTP"
t "mock otp (operator)" 200 GET /dev/orders/$NEW_ORDER/mock-otp "$OP"
t "mock otp as startup -> 403" 403 GET /dev/orders/$NEW_ORDER/mock-otp "$OWNER"
t "mock otp unknown -> 404" 404 GET /dev/orders/$O_PLACED/mock-otp "$OP"
t "dev tester data" 200 GET /dev/tester-data ""
t "unknown route -> 404" 404 GET /nope ""
# Reads a field from the last response, e.g. jget data.status
jget() { node -e 'let d=JSON.parse(require("fs").readFileSync(0,"utf8"));for(const k of process.argv[1].split("."))d=d?.[k];console.log(typeof d==="object"?JSON.stringify(d):d)' "$1" < /tmp/r.json; }
# Runs a small JS expression on the JSON printed by jget, e.g. jsum data 'd.length'
jx() { jget "$1" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(eval(process.argv[1]))' "$2"; }
check() { # name actual expected
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS     $1 ($2)"; else FAIL=$((FAIL+1)); echo "FAIL     $1: got '$2', expected '$3'"; fi
}

echo "== Week 4: delivery handshake"
t "confirm: missing otp -> 400" 400 POST /orders/$NEW_ORDER/confirm-delivery "$OWNER" '{}'
t "confirm as supplier -> 403" 403 POST /orders/$NEW_ORDER/confirm-delivery "$SUP" '{"otp":"000000"}'
t "confirm on PLACED order -> 409" 409 POST /orders/$O_PLACED/confirm-delivery "$OWNER" '{"otp":"123456"}'
t "confirm: wrong OTP -> 400" 400 POST /orders/$NEW_ORDER/confirm-delivery "$OWNER" '{"otp":"000000"}'
t "confirm: non-numeric OTP -> 400" 400 POST /orders/$NEW_ORDER/confirm-delivery "$OWNER" '{"otp":"abc"}'
t "lifecycle shows failed attempts" 200 GET /orders/$NEW_ORDER/lifecycle "$OWNER"
check "failed attempts recorded" "$(jx data.handshakeAttempts 'd.filter(a=>!a.success).length')" "2"
t "confirm: expired OTP -> 400" 400 POST /orders/$O_EXPIRED/confirm-delivery "$OWNER" '{"otp":"654321"}'
check "expired message" "$(jget message)" "OTP expired."
t "expired order still pending" 200 GET /orders/$O_EXPIRED "$OWNER"
check "expired order status" "$(jget data.status)" "DELIVERED_PENDING_HANDSHAKE"
t "receipt before clearing -> 409" 409 GET /orders/$NEW_ORDER/clearing-receipt "$OWNER"

t "dev mock OTP for new order" 200 GET /dev/orders/$NEW_ORDER/mock-otp "$OP"
REAL_OTP=$(jget data.otp)
t "confirm: correct OTP -> 200 cleared" 200 POST /orders/$NEW_ORDER/confirm-delivery "$OWNER" "{\"otp\":\"$REAL_OTP\"}"
check "response status" "$(jget data.status)" "VERIFIED_AND_CLEARED"
check "response voucherStatus" "$(jget data.voucherStatus)" "REDEEMED_AND_SETTLED"
REF=$(jget data.clearingReference); check "NIB reference returned" "${REF:0:4}" "NIB-"
t "replay same OTP -> 409" 409 POST /orders/$NEW_ORDER/confirm-delivery "$OWNER" "{\"otp\":\"$REAL_OTP\"}"
check "replay message" "$(jget message)" "Order has already been verified and cleared."
t "mock OTP forgotten after use -> 404" 404 GET /dev/orders/$NEW_ORDER/mock-otp "$OP"
t "order now VERIFIED_AND_CLEARED" 200 GET /orders/$NEW_ORDER "$OWNER"
check "order status" "$(jget data.status)" "VERIFIED_AND_CLEARED"
t "voucher now REDEEMED_AND_SETTLED" 200 GET /vouchers/$V_ALLOC "$OWNER"
check "voucher status" "$(jget data.status)" "REDEEMED_AND_SETTLED"

echo "== Week 4: receipt and escrow transactions"
t "clearing receipt (startup owner)" 200 GET /orders/$NEW_ORDER/clearing-receipt "$OWNER"
check "receipt reference matches" "$(jget data.clearingReference)" "$REF"
check "bank account masked" "$(jget data.supplierAccountMasked | cut -c1-4)" "****"
t "clearing receipt (supplier)" 200 GET /orders/$NEW_ORDER/clearing-receipt "$SUP"
t "clearing receipt wrong supplier -> 403" 403 GET /orders/$NEW_ORDER/clearing-receipt "$SUP2"
t "escrow txns for order (operator)" 200 GET /escrow/transactions/$NEW_ORDER "$OP"
check "operator sees DEBIT+CREDIT" "$(jx data 'd.map(t=>t.direction).sort().join(",")')" "CREDIT,DEBIT"
check "amounts equal net" "$(jx data 'new Set(d.map(t=>t.amount)).size')" "1"
t "escrow txns for order (supplier)" 200 GET /escrow/transactions/$NEW_ORDER "$SUP"
check "supplier sees only CREDIT, no voucherId" "$(jx data 'd.map(t=>t.direction).join(",")+(d.some(t=>"voucherId" in t)?"+voucher":"")')" "CREDIT"
t "escrow txns for order (startup)" 200 GET /escrow/transactions/$NEW_ORDER "$OWNER"
check "startup sees only DEBIT" "$(jx data 'd.map(t=>t.direction).join(",")')" "DEBIT"
t "escrow txns for order wrong supplier -> 403" 403 GET /escrow/transactions/$NEW_ORDER "$SUP2"
t "escrow txns list (operator)" 200 GET "/escrow/transactions?page=1&limit=5" "$OP"
t "escrow txns list (supplier, own credits)" 200 GET /escrow/transactions "$SUP"
check "supplier list only CREDIT" "$(jx data '[...new Set(d.map(t=>t.direction))].join(",")')" "CREDIT"
t "escrow txns bad direction -> 400" 400 GET "/escrow/transactions?direction=SIDEWAYS" "$OP"
t "clearing overview (operator)" 200 GET /escrow/clearing-overview "$OP"
t "clearing overview as startup -> 403" 403 GET /escrow/clearing-overview "$OWNER"

echo "== Week 4: brute-force lockout (seeded pending order, real OTP 123456)"
for i in 1 2 3 4 5; do t "wrong guess $i -> 400" 400 POST /orders/$O_PEND/confirm-delivery "$OWNER" "{\"otp\":\"11111$i\"}"; done
t "correct OTP after 5 wrong guesses -> 429 locked" 429 POST /orders/$O_PEND/confirm-delivery "$OWNER" '{"otp":"123456"}'
t "locked order still pending" 200 GET /orders/$O_PEND "$OWNER"
check "locked order status" "$(jget data.status)" "DELIVERED_PENDING_HANDSHAKE"

echo "== Week 4: race - 5 simultaneous correct OTP submissions"
t "race: dispatch placed order" 200 POST /workflow/orders/$O_PLACED/dispatch "$SUP"
t "race: mark arrived" 200 POST /workflow/orders/$O_PLACED/mark-arrived "$SUP"
t "race: dev mock OTP" 200 GET /dev/orders/$O_PLACED/mock-otp "$OP"
ROTP=$(jget data.otp)
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$B/orders/$O_PLACED/confirm-delivery" -H "x-user-id: $OWNER" -H "Content-Type: application/json" -d "{\"otp\":\"$ROTP\"}" > /tmp/race_$i.txt &
done
wait
CODES=$(cat /tmp/race_*.txt | sort | tr '\n' ' ' | sed 's/ $//'); rm -f /tmp/race_*.txt
check "exactly one 200, rest 409" "$(echo "$CODES" | tr ' ' '\n' | grep -c '^200$')/$(echo "$CODES" | tr ' ' '\n' | grep -c '^409$')" "1/4"
t "race: escrow rows for order" 200 GET /escrow/transactions/$O_PLACED "$OP"
check "race: exactly one DEBIT and one CREDIT" "$(jx data 'd.map(t=>t.direction).sort().join(",")')" "CREDIT,DEBIT"

stock() { curl -s "$B/dev/tester-data" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(d.data.products.find(p=>p.id===process.argv[1]).stockQuantity)' "$1"; }
place() { # places an order with the big voucher, echoes the order id
  curl -s -o /tmp/r.json -X POST "$B/orders" -H "x-user-id: $OWNER" -H "Content-Type: application/json" \
    -d "{\"voucherId\":\"$BIG\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":$1}]}"
  jget data.id
}

echo "== Week 5: cancellation"
STOCK0=$(stock $P_CEMENT)
C1=$(place 3)
check "placed order for cancel test" "$(jget data.status)" "PLACED"
check "stock reduced by 3" "$(stock $P_CEMENT)" "$((STOCK0 - 3))"
t "cancel without reason -> 400" 400 POST /orders/$C1/cancel "$OWNER" '{}'
t "cancel by another startup -> 403" 403 POST /orders/$C1/cancel "$OWNER2" '{"reason":"Not mine"}'
t "cancel by wrong supplier -> 403" 403 POST /orders/$C1/cancel "$SUP2" '{"reason":"Not mine"}'
t "cancel PLACED order (owner)" 200 POST /orders/$C1/cancel "$OWNER" '{"reason":"Beneficiary changed order requirement."}'
check "cancel response status" "$(jget data.status)" "CANCELLED"
check "cancel response voucher" "$(jget data.voucherStatus)" "ALLOCATED"
check "stock restored" "$(stock $P_CEMENT)" "$STOCK0"
t "voucher back to ALLOCATED" 200 GET /vouchers/$BIG "$OWNER"
check "voucher status after cancel" "$(jget data.status)" "ALLOCATED"
t "cancelled order details" 200 GET /orders/$C1 "$OWNER"
check "cancel reason stored" "$(jget data.cancelReason)" "Beneficiary changed order requirement."
check "voucher unlinked, kept as releasedVoucherId" "$(jget data.voucherId)/$(jget data.releasedVoucherId)" "null/$BIG"
t "cancel again -> 409" 409 POST /orders/$C1/cancel "$OWNER" '{"reason":"Again"}'
t "dispatch cancelled order -> 409" 409 POST /workflow/orders/$C1/dispatch "$SUP"
t "confirm delivery on cancelled order -> 409" 409 POST /orders/$C1/confirm-delivery "$OWNER" '{"otp":"123456"}'
t "lifecycle shows CANCELLED" 200 GET /orders/$C1/lifecycle "$OWNER"
check "timeline last step" "$(jx data.timeline 'd[d.length-1].status+": "+d[d.length-1].reason')" "CANCELLED: Beneficiary changed order requirement."
C2=$(place 1)
check "released voucher can be used again" "$(jget data.status)" "PLACED"
t "supplier cancels own PLACED order" 200 POST /orders/$C2/cancel "$SUP" '{"reason":"Out of delivery area."}'
C3=$(place 1)
t "operator cancels PLACED order" 200 POST /orders/$C3/cancel "$OP" '{"reason":"Stuck order, operator cleanup."}'
C4=$(place 1)
t "dispatch it" 200 POST /workflow/orders/$C4/dispatch "$SUP"
t "cancel dispatched order -> 409" 409 POST /orders/$C4/cancel "$OWNER" '{"reason":"Too late"}'
t "cancel cleared order -> 409" 409 POST /orders/$NEW_ORDER/cancel "$OP" '{"reason":"Too late"}'
# C4 still holds the big voucher (one voucher per order), so allocate a fresh one
t "allocate fresh voucher for cancel race" 201 POST /vouchers/allocate "$OP" "{\"startupId\":\"$STARTUP\",\"amount\":99999999}"
BIG=$(jget data.id)
STOCK1=$(stock $P_CEMENT)
C5=$(place 2)
check "placed order for cancel race" "$(jget data.status)" "PLACED"
for i in 1 2 3; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$B/orders/$C5/cancel" -H "x-user-id: $OWNER" -H "Content-Type: application/json" -d '{"reason":"Double click test"}' > /tmp/cancel_$i.txt &
done
wait
CC=$(cat /tmp/cancel_*.txt | sort | tr '\n' ' '); rm -f /tmp/cancel_*.txt
check "3 simultaneous cancels: one 200, two 409" "$(echo $CC | tr ' ' '\n' | grep -c '^200$')/$(echo $CC | tr ' ' '\n' | grep -c '^409$')" "1/2"
check "stock restored exactly once" "$(stock $P_CEMENT)" "$STOCK1"

echo "== Week 5: operator retry-clearing (OTP reissue)"
t "retry-clearing as startup -> 403" 403 POST /ops/orders/$O_PEND/retry-clearing "$OWNER"
t "locked order still locked before retry -> 429" 429 POST /orders/$O_PEND/confirm-delivery "$OWNER" '{"otp":"123456"}'
t "retry-clearing locked order (operator)" 200 POST /ops/orders/$O_PEND/retry-clearing "$OP"
t "old OTP no longer valid -> 400" 400 POST /orders/$O_PEND/confirm-delivery "$OWNER" '{"otp":"123456"}'
t "new mock OTP" 200 GET /dev/orders/$O_PEND/mock-otp "$OP"
NOTP=$(jget data.otp)
t "confirm with reissued OTP -> 200 (lockout reset)" 200 POST /orders/$O_PEND/confirm-delivery "$OWNER" "{\"otp\":\"$NOTP\"}"
t "retry-clearing expired order (operator)" 200 POST /ops/orders/$O_EXPIRED/retry-clearing "$OP"
t "new mock OTP for expired order" 200 GET /dev/orders/$O_EXPIRED/mock-otp "$OP"
EOTP=$(jget data.otp)
t "confirm expired order with new OTP -> 200" 200 POST /orders/$O_EXPIRED/confirm-delivery "$OWNER" "{\"otp\":\"$EOTP\"}"
t "retry-clearing cleared order -> 409" 409 POST /ops/orders/$O_EXPIRED/retry-clearing "$OP"
check "already-settled message" "$(jget message)" "Order already settled."
t "retry-clearing dispatched order -> 409" 409 POST /ops/orders/$C4/retry-clearing "$OP"

echo "== Week 5: reports (EU MEAL)"
t "weekly allocation stream (operator)" 200 GET /reports/weekly-allocation-stream "$OP"
WEEKLY_GROSS=$(jx data 'd.reduce((s,r)=>s+Number(r.grossVoucherValueETB),0).toFixed(2)')
WEEKLY_CLEARED=$(jx data 'd.reduce((s,r)=>s+Number(r.clearedETB),0).toFixed(2)')
check "weekly stream has 2 sectors" "$(jx data '[...new Set(d.map(r=>r.marketSector))].sort().join(",")')" "Agriculture,Food Processing"
t "weekly stream as startup -> 403" 403 GET /reports/weekly-allocation-stream "$OWNER"
t "weekly stream as supplier -> 403" 403 GET /reports/weekly-allocation-stream "$SUP"
t "order status summary" 200 GET /reports/order-status-summary "$OP"
check "status summary lists 5 statuses" "$(jx data 'd.length')" "5"
STATUS_GROSS=$(jx data 'd.reduce((s,r)=>s+Number(r.grossValue),0).toFixed(2)')
STATUS_CLEARED=$(jx data 'd.find(r=>r.status==="VERIFIED_AND_CLEARED").netValue')
check "weekly gross == all orders gross (matches database)" "$WEEKLY_GROSS" "$STATUS_GROSS"
check "weekly cleared == cleared net (matches database)" "$WEEKLY_CLEARED" "$STATUS_CLEARED"
check "cancelled orders counted" "$(jx data 'd.find(r=>r.status==="CANCELLED").orders')" "4"
t "sector summary" 200 GET /reports/sector-summary "$OP"
check "sector rows" "$(jx data 'd.map(r=>r.sector).sort().join(",")')" "Agriculture,Food Processing"
check "sector cancelled count" "$(jx data 'd.find(r=>r.sector==="Agriculture").cancelledOrders')" "4"
t "sector summary excludeCancelled" 200 GET "/reports/sector-summary?excludeCancelled=true" "$OP"
check "excludeCancelled removes cancelled" "$(jx data 'd.find(r=>r.sector==="Agriculture").cancelledOrders')" "0"
t "region summary" 200 GET /reports/region-summary "$OP"
check "region rows" "$(jx data 'd.map(r=>r.region).sort().join(",")')" "Addis Ababa,Oromia"
t "date filter in the future -> empty" 200 GET "/reports/weekly-allocation-stream?startDate=2030-01-01" "$OP"
check "future filter rows" "$(jx data 'd.length')" "0"
t "bad startDate -> 400" 400 GET "/reports/sector-summary?startDate=yesterday" "$OP"
t "startDate after endDate -> 400" 400 GET "/reports/region-summary?startDate=2026-12-01&endDate=2026-11-01" "$OP"

echo "== Week 5: reconciliation"
t "reconciliation (operator)" 200 GET /ops/reconciliation "$OP"
check "books balanced" "$(jget data.balanced)" "true"
check "escrow debits == credits" "$(jget data.escrowDebits)" "$(jget data.escrowCredits)"
check "escrow credit total == cleared net" "$(jget data.totals.escrowCreditETB)" "$(jget data.totals.clearedNetETB)"
t "reconciliation as startup -> 403" 403 GET /ops/reconciliation "$OWNER"

echo "== Week 6: race conditions"
t "allocate voucher for order race" 201 POST /vouchers/allocate "$OP" "{\"startupId\":\"$STARTUP\",\"amount\":99999999}"
RV=$(jget data.id)
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$B/orders" -H "x-user-id: $OWNER" -H "Content-Type: application/json" \
    -d "{\"voucherId\":\"$RV\",\"items\":[{\"productId\":\"$P_CEMENT\",\"quantity\":1}]}" > /tmp/ord_$i.txt &
done
wait
OC=$(cat /tmp/ord_*.txt | sort | tr '\n' ' '); rm -f /tmp/ord_*.txt
check "5 simultaneous orders on one voucher: one 201, rest 409" "$(echo $OC | tr ' ' '\n' | grep -c '^201$')/$(echo $OC | tr ' ' '\n' | grep -c '^409$')" "1/4"
t "orders using the race voucher" 200 GET "/dev/tester-data" ""
RO=$(jx data.orders 'd.filter(o=>o.status==="PLACED").map(o=>o.id)[0]')
for i in 1 2 3 4; do
  curl -s -o /tmp/dsp_$i.json -w "%{http_code}\n" -X POST "$B/workflow/orders/$RO/dispatch" -H "x-user-id: $SUP" > /tmp/dsp_$i.txt &
done
wait
DC=$(cat /tmp/dsp_*.txt | sort | tr '\n' ' ')
WB=$(cat /tmp/dsp_*.json | grep -o 'WB-[0-9]*-[0-9A-F]*' | sort -u | wc -l | tr -d ' '); rm -f /tmp/dsp_*
check "4 simultaneous dispatch clicks: one 200, rest 409" "$(echo $DC | tr ' ' '\n' | grep -c '^200$')/$(echo $DC | tr ' ' '\n' | grep -c '^409$')" "1/3"
check "only one waybill issued" "$WB" "1"

echo "== Week 6: EU compliance officer is read-only"
t "EU: reports" 200 GET /reports/weekly-allocation-stream "$EU"
t "EU: reconciliation" 200 GET /ops/reconciliation "$EU"
t "EU: all escrow transactions" 200 GET /escrow/transactions "$EU"
t "EU: monitor summary" 200 GET /escrow/monitor-summary "$EU"
t "EU: list vouchers" 200 GET /vouchers "$EU"
t "EU: order lifecycle" 200 GET /orders/$NEW_ORDER/lifecycle "$EU"
t "EU cannot allocate vouchers -> 403" 403 POST /vouchers/allocate "$EU" "{\"startupId\":\"$STARTUP\",\"amount\":100}"
t "EU cannot place orders -> 403" 403 POST /orders "$EU" "{\"voucherId\":\"$RV\",\"items\":[]}"
t "EU cannot dispatch -> 403" 403 POST /workflow/orders/$RO/dispatch "$EU"
t "EU cannot confirm delivery -> 403" 403 POST /orders/$O_PEND/confirm-delivery "$EU" '{"otp":"123456"}'
t "EU cannot cancel -> 403" 403 POST /orders/$RO/cancel "$EU" '{"reason":"read only"}'
t "EU cannot retry clearing -> 403" 403 POST /ops/orders/$O_PEND/retry-clearing "$EU"
t "EU cannot read dev mock OTP -> 403" 403 GET /dev/orders/$O_PEND/mock-otp "$EU"

echo "== Week 6: no sensitive data in API responses"
LEAKS=0; SCANNED=0
for spec in \
  "GET /orders/$NEW_ORDER $OP" "GET /orders/$NEW_ORDER/lifecycle $OP" "GET /orders/$NEW_ORDER/clearing-receipt $OP" \
  "GET /orders/$O_PEND $OP" "GET /orders/$O_PEND/lifecycle $OP" \
  "GET /escrow/transactions $OP" "GET /escrow/transactions/$NEW_ORDER $OP" "GET /escrow/monitor-summary $OP" \
  "GET /escrow/clearing-overview $OP" "GET /ops/reconciliation $OP" "GET /vouchers $OP" "GET /vouchers/me $OWNER" \
  "GET /reports/sector-summary $OP" "GET /dev/tester-data -" \
  "GET /escrow/transactions $SUP" "GET /orders/$NEW_ORDER/clearing-receipt $SUP"; do
  set -- $spec; U=$3; [ "$U" = "-" ] && U=""
  curl -s -o /tmp/r.json -X "$1" "$B$2" ${U:+-H "x-user-id: $U"}
  SCANNED=$((SCANNED+1))
  if grep -qiE 'otpSecureHash|otpHash|1000123456789|1000987654321' /tmp/r.json; then LEAKS=$((LEAKS+1)); echo "LEAK in $1 $2"; fi
done
check "responses scanned with no OTP hash or full bank account ($SCANNED endpoints)" "$LEAKS" "0"

if [ -n "${FAIL_B:-}" ]; then
  echo "== Week 4: ledger failure rolls back (server at FAIL_B has MOCK_LEDGER_FAIL_RATE=1)"
  # O_DISP was marked arrived in the Week 3 section, so its mock OTP is in server memory
  t "dev mock OTP" 200 GET /dev/orders/$O_DISP/mock-otp "$OP"
  DOTP=$(jget data.otp)
  SAVE_B=$B; B=$FAIL_B
  t "confirm with correct OTP, ledger down -> 502" 502 POST /orders/$O_DISP/confirm-delivery "$OWNER" "{\"otp\":\"$DOTP\"}"
  check "ledger failure message" "$(jget message)" "Ledger transfer failed. Please try again."
  B=$SAVE_B
  t "order rolled back to pending" 200 GET /orders/$O_DISP "$OWNER"
  check "order status after rollback" "$(jget data.status)" "DELIVERED_PENDING_HANDSHAKE"
  VID=$(jget data.voucherId)
  t "voucher rolled back" 200 GET /vouchers/$VID "$OWNER"
  check "voucher status after rollback" "$(jget data.status)" "COMMITTED_TO_ORDER"
  t "no escrow rows after rollback" 200 GET /escrow/transactions/$O_DISP "$OP"
  check "escrow rows after rollback" "$(jx data 'd.length')" "0"
  t "failed ledger attempt still logged" 200 GET /orders/$O_DISP/lifecycle "$OP"
  check "ledger failure in audit" "$(jx data.handshakeAttempts 'd.map(a=>a.message).join("|")')" "Ledger transfer failed. Please try again."
  t "retry with ledger up -> 200 cleared" 200 POST /orders/$O_DISP/confirm-delivery "$OWNER" "{\"otp\":\"$DOTP\"}"
fi
if [ "${DEMO_MISMATCH:-}" = "1" ]; then
  echo "== Week 5: reconciliation detects deliberate mismatches (DEMO_MISMATCH=1; re-seed afterwards)"
  npx tsx scripts/create-demo-mismatches.js > /dev/null
  t "reconciliation after breaking the books" 200 GET /ops/reconciliation "$OP"
  check "books not balanced" "$(jget data.balanced)" "false"
  check "mismatch types found" "$(jx data.mismatches '[...new Set(d.map(m=>m.type))].sort().join(",")')" \
    "ORDER_CLEARED_WITHOUT_ESCROW_CREDIT,ORDER_CLEARED_WITHOUT_ESCROW_DEBIT,ORDER_CLEARED_WITHOUT_VOUCHER_SETTLEMENT,VOUCHER_COMMITTED_WITHOUT_ORDER"
fi
echo "NEW_ORDER=$NEW_ORDER"
echo "TOTAL: $PASS passed, $FAIL failed"
