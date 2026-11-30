#!/usr/bin/env bash
# Student 3 smoke tests for Weeks 1-3 (voucher, order, workflow, lifecycle, dev OTP).
# Uses the TEMPORARY x-user-id dev login, so run the server WITHOUT NODE_ENV=production.
#
#   cd server
#   npx tsx prisma/seed.js                       # fresh data (wipes the local DB!)
#   npx tsx scripts/print-test-ids.js > /tmp/ids.env
#   npm run dev                                   # in another terminal
#   bash scripts/curl-smoke-test.sh /tmp/ids.env http://localhost:5000/api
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
t "escrow monitor summary" 200 GET /escrow/monitor-summary ""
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
echo "NEW_ORDER=$NEW_ORDER"
echo "TOTAL: $PASS passed, $FAIL failed"
