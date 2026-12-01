const crypto = require("node:crypto");

function hashOtp(otp) {
  return crypto.createHash("sha256").update(String(otp)).digest("hex");
}

function hashesMatch(storedHash, submittedHash) {
  if (
    typeof storedHash !== "string" ||
    !/^[a-f\d]{64}$/i.test(storedHash) ||
    typeof submittedHash !== "string" ||
    !/^[a-f\d]{64}$/i.test(submittedHash)
  ) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(storedHash, "hex"),
    Buffer.from(submittedHash, "hex"),
  );
}

module.exports = { hashOtp, hashesMatch };
