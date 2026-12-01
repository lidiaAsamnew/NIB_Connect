ALTER TABLE `orders`
    ADD COLUMN `otpLockedUntil` DATETIME(3) NULL;

CREATE INDEX `delivery_handshakes_submittedByUserId_attemptedAt_idx`
    ON `delivery_handshakes`(`submittedByUserId`, `attemptedAt`);

CREATE INDEX `delivery_handshakes_ipAddress_attemptedAt_idx`
    ON `delivery_handshakes`(`ipAddress`, `attemptedAt`);
