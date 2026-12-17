-- CreateTable
CREATE TABLE `migrations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `migration` VARCHAR(255) NOT NULL,
    `batch` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT UNSIGNED NULL,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `zid` VARCHAR(64) NULL,
    `role` VARCHAR(16) NOT NULL DEFAULT 'user',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `email_verified_at` TIMESTAMP(0) NULL,
    `password` VARCHAR(255) NOT NULL,
    `remember_token` VARCHAR(100) NULL,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `users_email_unique`(`email`),
    INDEX `users_role_index`(`role`),
    UNIQUE INDEX `users_organization_id_zid_unique`(`organization_id`, `zid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `email` VARCHAR(255) NOT NULL,
    `token` VARCHAR(255) NOT NULL,
    `created_at` TIMESTAMP(0) NULL,

    PRIMARY KEY (`email`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` VARCHAR(255) NOT NULL,
    `user_id` BIGINT UNSIGNED NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` TEXT NULL,
    `payload` LONGTEXT NOT NULL,
    `last_activity` INTEGER NOT NULL,

    INDEX `sessions_user_id_index`(`user_id`),
    INDEX `sessions_last_activity_index`(`last_activity`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cache` (
    `key` VARCHAR(255) NOT NULL,
    `value` MEDIUMTEXT NOT NULL,
    `expiration` INTEGER NOT NULL,

    INDEX `cache_expiration_index`(`expiration`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cache_locks` (
    `key` VARCHAR(255) NOT NULL,
    `owner` VARCHAR(255) NOT NULL,
    `expiration` INTEGER NOT NULL,

    INDEX `cache_locks_expiration_index`(`expiration`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `jobs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `queue` VARCHAR(255) NOT NULL,
    `payload` LONGTEXT NOT NULL,
    `attempts` TINYINT UNSIGNED NOT NULL,
    `reserved_at` INTEGER UNSIGNED NULL,
    `available_at` INTEGER UNSIGNED NOT NULL,
    `created_at` INTEGER UNSIGNED NOT NULL,

    INDEX `jobs_queue_index`(`queue`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_batches` (
    `id` VARCHAR(255) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `total_jobs` INTEGER NOT NULL,
    `pending_jobs` INTEGER NOT NULL,
    `failed_jobs` INTEGER NOT NULL,
    `failed_job_ids` LONGTEXT NOT NULL,
    `options` MEDIUMTEXT NULL,
    `cancelled_at` INTEGER NULL,
    `created_at` INTEGER NOT NULL,
    `finished_at` INTEGER NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `failed_jobs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` VARCHAR(255) NOT NULL,
    `connection` TEXT NOT NULL,
    `queue` TEXT NOT NULL,
    `payload` LONGTEXT NOT NULL,
    `exception` LONGTEXT NOT NULL,
    `failed_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `failed_jobs_uuid_unique`(`uuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organizations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `short_name` VARCHAR(20) NULL,
    `logo_path` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `organizations_name_unique`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT UNSIGNED NULL,
    `lead_id` VARCHAR(32) NULL,
    `client_name` VARCHAR(255) NULL,
    `email` VARCHAR(255) NULL,
    `client_name_gateway` VARCHAR(255) NULL,
    `email_gateway` VARCHAR(255) NULL,
    `country` VARCHAR(64) NULL,
    `address` VARCHAR(255) NULL,
    `amount_processed` DECIMAL(12, 2) NULL,
    `amount_received` DECIMAL(12, 2) NULL,
    `payment_currency` VARCHAR(10) NULL,
    `received_date` VARCHAR(32) NULL,
    `schedule_date` VARCHAR(32) NULL,
    `reflect_date` VARCHAR(32) NULL,
    `credited_at_bank` DECIMAL(14, 2) NULL,
    `transfer_date` VARCHAR(32) NULL,
    `service_type` VARCHAR(100) NULL,
    `invoice_no` VARCHAR(64) NULL,
    `invoice_date` VARCHAR(64) NULL,
    `payment_method` VARCHAR(32) NULL,
    `stripe_payment_intent_id` VARCHAR(128) NULL,
    `stripe_charge_id` VARCHAR(128) NULL,
    `paypal_transaction_id` VARCHAR(128) NULL,
    `paypal_environment` VARCHAR(16) NULL,
    `stripe_payout_id` VARCHAR(128) NULL,
    `stripe_balance_transaction_id` VARCHAR(128) NULL,
    `settlement_gross` DECIMAL(14, 2) NULL,
    `settlement_fee` DECIMAL(14, 2) NULL,
    `settlement_net` DECIMAL(14, 2) NULL,
    `settlement_currency` VARCHAR(10) NULL,
    `source` VARCHAR(32) NOT NULL DEFAULT 'manual',
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `payments_lead_id_unique`(`lead_id`),
    INDEX `payments_stripe_payout_id_index`(`stripe_payout_id`),
    INDEX `payments_stripe_balance_transaction_id_index`(`stripe_balance_transaction_id`),
    INDEX `payments_org_paypal_environment_method_index`(`organization_id`, `paypal_environment`, `payment_method`),
    UNIQUE INDEX `payments_org_stripe_intent_unique`(`organization_id`, `stripe_payment_intent_id`),
    UNIQUE INDEX `payments_org_paypal_transaction_unique`(`organization_id`, `paypal_transaction_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stripe_payouts` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT UNSIGNED NULL,
    `stripe_payout_id` VARCHAR(128) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'AUD',
    `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
    `arrival_date` VARCHAR(32) NULL,
    `created_date` VARCHAR(32) NULL,
    `arrival_timestamp` BIGINT UNSIGNED NOT NULL DEFAULT 0,
    `destination_label` VARCHAR(255) NULL,
    `transaction_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `stripe_payouts_arrival_timestamp_index`(`arrival_timestamp`),
    UNIQUE INDEX `stripe_payouts_org_payout_unique`(`organization_id`, `stripe_payout_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `login_otp_challenges` (
    `challenge_id` VARCHAR(36) NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `code_hash` VARCHAR(255) NOT NULL,
    `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `last_sent_at` TIMESTAMP(0) NULL,
    `consumed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `login_otp_challenges_expires_at_index`(`expires_at`),
    INDEX `login_otp_challenges_user_id_foreign`(`user_id`),
    PRIMARY KEY (`challenge_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `auth_setup_state` (
    `id` TINYINT UNSIGNED NOT NULL,
    `completed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `paypal_account_transactions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT UNSIGNED NOT NULL,
    `environment` VARCHAR(16) NOT NULL,
    `transaction_id` VARCHAR(128) NOT NULL,
    `event_code` VARCHAR(16) NOT NULL,
    `status` VARCHAR(16) NULL,
    `amount` DECIMAL(14, 2) NULL,
    `currency` VARCHAR(10) NULL,
    `paypal_reference_id` VARCHAR(128) NULL,
    `paypal_reference_id_type` VARCHAR(10) NULL,
    `payment_tracking_id` VARCHAR(128) NULL,
    `bank_reference_id` VARCHAR(128) NULL,
    `fee_amount` DECIMAL(23, 8) NULL,
    `net_amount` DECIMAL(23, 8) NULL,
    `withdrawal_amount` DECIMAL(23, 8) NULL,
    `available_balance` DECIMAL(23, 8) NULL,
    `available_balance_currency` VARCHAR(3) NULL,
    `raw_data` JSON NULL,
    `transaction_time` TIMESTAMP(0) NULL,
    `subject` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `paypal_account_transactions_org_env_event_time_index`(`organization_id`, `environment`, `event_code`, `transaction_time`),
    UNIQUE INDEX `paypal_account_transactions_org_env_transaction_unique`(`organization_id`, `environment`, `transaction_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `paypal_cumulative_settlement_allocations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT UNSIGNED NOT NULL,
    `environment` VARCHAR(16) NOT NULL,
    `payment_id` BIGINT UNSIGNED NOT NULL,
    `paypal_account_transaction_id` BIGINT UNSIGNED NOT NULL,
    `payment_transaction_id` VARCHAR(128) NULL,
    `paypal_withdrawal_id` VARCHAR(128) NOT NULL,
    `payout_date` DATE NOT NULL,
    `currency` VARCHAR(3) NOT NULL,
    `allocated_amount` DECIMAL(23, 8) NOT NULL,
    `matching_method` VARCHAR(40) NOT NULL,
    `allocation_status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    `created_at` TIMESTAMP(0) NULL,
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `paypal_cumulative_org_payment_status_index`(`organization_id`, `environment`, `payment_id`, `allocation_status`),
    INDEX `paypal_cumulative_paypal_transaction_fk`(`paypal_account_transaction_id`),
    INDEX `paypal_cumulative_settlement_allocations_payment_id_foreign`(`payment_id`),
    UNIQUE INDEX `paypal_cumulative_org_payout_payment_unique`(`organization_id`, `paypal_account_transaction_id`, `payment_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_organization_id_foreign` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_organization_id_foreign` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stripe_payouts` ADD CONSTRAINT `stripe_payouts_organization_id_foreign` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `login_otp_challenges` ADD CONSTRAINT `login_otp_challenges_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `paypal_account_transactions` ADD CONSTRAINT `paypal_account_transactions_organization_id_foreign` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `paypal_cumulative_settlement_allocations` ADD CONSTRAINT `paypal_cumulative_settlement_allocations_organization_id_foreign` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `paypal_cumulative_settlement_allocations` ADD CONSTRAINT `paypal_cumulative_settlement_allocations_payment_id_foreign` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `paypal_cumulative_settlement_allocations` ADD CONSTRAINT `paypal_cumulative_paypal_transaction_fk` FOREIGN KEY (`paypal_account_transaction_id`) REFERENCES `paypal_account_transactions`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

