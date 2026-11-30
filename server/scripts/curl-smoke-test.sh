#!/usr/bin/env bash
# Student 3 smoke tests for Weeks 1-4 (voucher, order, workflow, lifecycle, handshake, escrow).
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
echo "NEW_ORDER=$NEW_ORDER"
echo "TOTAL: $PASS passed, $FAIL failed"
