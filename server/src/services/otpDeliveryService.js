// MOCK OTP DELIVERY. No real SMS is sent.
//
// Named otpDeliveryService (not notificationService) so it does not clash with
// Student 4's operator notificationService.js when the branches are merged.
//
// Outside production:
//   - the plain OTP is printed to the server console (mock SMS), and
//   - the latest OTP per order is kept IN MEMORY ONLY so testers can read it from
//     GET /api/dev/orders/:id/mock-otp. It is never written to MySQL and is lost
//     when the server restarts.
// In production neither happens: only a message without the OTP is logged.

const isProduction = () => process.env.NODE_ENV === "production";

const devOtpStore = new Map(); // orderId -> { otp, phoneNumber, sentAt }

export function sendMockOtpSms({ phoneNumber, otp, orderId }) {
  if (isProduction()) {
    console.log(`[mock SMS] Delivery OTP sent for order ${orderId}.`);
    return;
  }
  devOtpStore.set(orderId, { otp, phoneNumber, sentAt: new Date() });
  console.log(`Mock SMS to ${phoneNumber}: Your NIB-Connect delivery OTP is ${otp}`);
}

// Dev/test only. Always returns null in production.
export function getDevMockOtp(orderId) {
  if (isProduction()) return null;
  return devOtpStore.get(orderId) ?? null;
}

// Call after a successful handshake (Week 4) so a used OTP is not shown again.
export function forgetDevMockOtp(orderId) {
  devOtpStore.delete(orderId);
}
