-- AlterTable
ALTER TABLE `Order` ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    ADD COLUMN `otpIssuedAt` DATETIME(3) NULL,
    ADD COLUMN `releasedVoucherId` VARCHAR(191) NULL;
