#!/usr/bin/env bash
# Student 3 Week 6: END-TO-END CLOSED-LOOP TEST (also usable as a live demo).
#
# Walks the full blueprint flow with real API calls and checks every link of the chain:
#   operator allocates voucher -> startup places order -> supplier dispatches -> supplier marks
#   arrived -> startup confirms OTP -> escrow cleared -> supplier sees settlement ->
#   EU officer sees reporting data -> operator sees balanced reconciliation.
#
# Needs: a seeded database (npx tsx prisma/seed.js) and the server running WITHOUT
# NODE_ENV=production (it uses the temporary x-user-id dev login and the dev mock OTP).
#
#   bash scripts/e2e-closed-loop.sh [http://localhost:5000/api]
# Exit code 0 = every step passed.
set -u
B="${1:-http://localhost:5000/api}"
R=$(mktemp)
PASS=0; FAIL=0

jget() { node -e 'let d=JSON.parse(require("fs").readFileSync(0,"utf8"));for(const k of process.argv[1].split("."))d=d?.[k];console.log(d===undefined?"":typeof d==="object"?JSON.stringify(d):d)' "$1" < "$R"; }
jx() { jget "$1" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(eval(process.argv[1]))' "$2"; }
call() { # method path user [json] -> prints HTTP code, body in $R
  local args=(-s -o "$R" -w "%{http_code}" -X "$1" "$B$2")
  [ -n "${3:-}" ] && args+=(-H "x-user-id: $3")
  [ -n "${4:-}" ] && args+=(-H "Content-Type: application/json" -d "$4")
  curl "${args[@]}"
}
expect() { # description actual expected
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); printf "   \033[32m✔\033[0m %s: %s\n" "$1" "$2"
  else FAIL=$((FAIL+1)); printf "   \033[31m✘\033[0m %s: got '%s', expected '%s'\n" "$1" "$2" "$3"; fi
}
step() { printf "\n\033[1m%s\033[0m\n" "$1"; }

step "0. Setup: seeded users and products"
expect "server and database healthy" "$(call GET /health)/$(jget database)" "200/up"
call GET /dev/tester-data > /dev/null
pick() { jx data.users "d.find(u=>$1)?.id ?? ''"; }
OP=$(pick 'u.role==="NIB_SYSTEM_OPERATOR"')
OWNER=$(pick 'u.role==="WOMEN_STARTUP_OWNER" && u.startupProfile?.businessName==="Lidia Agro Supplies"')
STARTUP=$(jx data.users 'd.find(u=>u.startupProfile?.businessName==="Lidia Agro Supplies")?.startupProfile.id')
EU=$(pick 'u.role==="EU_COMPLIANCE_OFFICER"')
CEMENT=$(jx data.products 'd.find(p=>p.name==="Cement 50kg").id')
STEEL=$(jx data.products 'd.find(p=>p.name==="Steel Rod 12mm").id')
STOCK_BEFORE=$(jx data.products 'd.find(p=>p.name==="Cement 50kg").stockQuantity')
USERS_JSON=$(jget data.users)
for v in OP OWNER STARTUP EU CEMENT STEEL; do [ -z "${!v}" ] && { echo "Missing $v. Seed the database first: npx tsx prisma/seed.js"; exit 2; }; done
echo "   operator, beneficiary (Lidia Agro Supplies), EU officer and products found"

step "1. NIB operator allocates a 50,000 ETB voucher"
expect "HTTP" "$(call POST /vouchers/allocate "$OP" "{\"startupId\":\"$STARTUP\",\"amount\":50000,\"expiresAt\":\"2026-12-31T23:59:59.000Z\"}")" "201"
VOUCHER=$(jget data.id)
expect "voucher status" "$(jget data.status)" "ALLOCATED"

step "2. Startup owner places an order (2 x Cement 1000 + 4 x Steel 500, supplier discount 10%)"
expect "HTTP" "$(call POST /orders "$OWNER" "{\"voucherId\":\"$VOUCHER\",\"items\":[{\"productId\":\"$CEMENT\",\"quantity\":2},{\"productId\":\"$STEEL\",\"quantity\":4}]}")" "201"
ORDER=$(jget data.id); SUPPLIER_PROFILE=$(jget data.supplierId)
expect "order status" "$(jget data.status)" "PLACED"
expect "gross / discount / net" "$(jget data.grossAmount) / $(jget data.discountApplied) / $(jget data.netAmountToPay)" "4000.00 / 400.00 / 3600.00"
call GET "/vouchers/$VOUCHER" "$OWNER" > /dev/null
expect "voucher status" "$(jget data.status)" "COMMITTED_TO_ORDER"
call GET /dev/tester-data > /dev/null
expect "cement stock reduced by 2" "$(jx data.products 'd.find(p=>p.name==="Cement 50kg").stockQuantity')" "$((STOCK_BEFORE - 2))"
SUP=$(echo "$USERS_JSON" | node -e 'const u=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(u.find(x=>x.supplierProfile?.id===process.argv[1])?.id||"")' "$SUPPLIER_PROFILE")
echo "   order $ORDER (supplier user $SUP)"

step "3. Supplier dispatches the order"
expect "HTTP" "$(call POST "/workflow/orders/$ORDER/dispatch" "$SUP")" "200"
expect "order status" "$(jget data.status)" "DISPATCHED_IN_TRANSIT"
WAYBILL=$(jget data.waybillCode)
expect "waybill code format" "$(echo "$WAYBILL" | grep -cE '^WB-[0-9]{8}-[0-9A-F]{6}$')" "1"
echo "   waybill $WAYBILL"

step "4. Supplier marks the order arrived (OTP generated, only its SHA-256 hash stored)"
expect "HTTP" "$(call POST "/workflow/orders/$ORDER/mark-arrived" "$SUP")" "200"
expect "order status" "$(jget data.status)" "DELIVERED_PENDING_HANDSHAKE"
expect "OTP expiry set" "$([ -n "$(jget data.otpExpiresAt)" ] && echo yes)" "yes"
call GET "/orders/$ORDER/lifecycle" "$OWNER" > /dev/null
expect "lifecycle timeline" "$(jx data.timeline 'd.map(e=>e.status).join(" > ")')" "PLACED > DISPATCHED_IN_TRANSIT > DELIVERED_PENDING_HANDSHAKE"
expect "no OTP/hash in API responses" "$(grep -c -iE 'otpSecureHash|"otp"' "$R")" "0"
expect "supplier cannot be paid yet (no CREDIT)" "$(call GET "/escrow/transactions/$ORDER" "$OP" >/dev/null; jx data 'd.length')" "0"

step "5. Startup submits the OTP (delivered by mock SMS; read via the dev-only endpoint)"
call GET "/dev/orders/$ORDER/mock-otp" "$OP" > /dev/null
OTP=$(jget data.otp)
expect "wrong OTP rejected" "$(call POST "/orders/$ORDER/confirm-delivery" "$OWNER" '{"otp":"000000"}')" "400"
expect "HTTP (correct OTP)" "$(call POST "/orders/$ORDER/confirm-delivery" "$OWNER" "{\"otp\":\"$OTP\"}")" "200"
expect "order status" "$(jget data.status)" "VERIFIED_AND_CLEARED"
expect "voucher status" "$(jget data.voucherStatus)" "REDEEMED_AND_SETTLED"
NIBREF=$(jget data.clearingReference)
expect "mock NIB ledger reference" "${NIBREF:0:4}" "NIB-"
expect "settled amount" "$(jget data.settledAmount)" "3600.00"
expect "replaying the OTP is blocked" "$(call POST "/orders/$ORDER/confirm-delivery" "$OWNER" "{\"otp\":\"$OTP\"}")" "409"
echo "   NIB reference $NIBREF"

step "6. Supplier views the settlement"
expect "HTTP" "$(call GET "/escrow/transactions/$ORDER" "$SUP")" "200"
expect "supplier sees exactly one CREDIT" "$(jx data 'd.map(t=>t.direction+" "+t.amount).join(",")')" "CREDIT 3600.00"
expect "HTTP (clearing receipt)" "$(call GET "/orders/$ORDER/clearing-receipt" "$SUP")" "200"
expect "receipt reference" "$(jget data.clearingReference)" "$NIBREF"
expect "bank account masked" "$(jget data.supplierAccountMasked | cut -c1-4)" "****"

step "7. EU compliance officer sees reporting data"
expect "HTTP (weekly allocation stream)" "$(call GET /reports/weekly-allocation-stream "$EU")" "200"
expect "this week's Agriculture row includes the order" "$(jx data 'd.some(r=>r.marketSector==="Agriculture" && Number(r.clearedETB)>=3600) ? "yes":"no"')" "yes"
expect "HTTP (sector summary)" "$(call GET /reports/sector-summary "$EU")" "200"
expect "EU officer cannot move money" "$(call POST "/orders/$ORDER/cancel" "$EU" '{"reason":"read-only check"}')" "403"

step "8. NIB operator sees reconciliation"
expect "HTTP" "$(call GET /ops/reconciliation "$OP")" "200"
expect "books balanced" "$(jget data.balanced)" "true"
expect "escrow credits = cleared net" "$(jget data.totals.escrowCreditETB)" "$(jget data.totals.clearedNetETB)"

rm -f "$R"
printf "\n\033[1mCLOSED LOOP: %d checks passed, %d failed\033[0m\n" "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
