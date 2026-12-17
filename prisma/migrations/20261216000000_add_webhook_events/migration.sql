CREATE TABLE `webhook_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `provider` VARCHAR(16) NOT NULL,
  `organization_id` BIGINT UNSIGNED NOT NULL,
  `environment` VARCHAR(16) NOT NULL,
  `event_id` VARCHAR(255) NOT NULL,
  `event_type` VARCHAR(255) NOT NULL,
  `payload` JSON NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'RECEIVED',
  `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `last_error` LONGTEXT NULL,
  `processed_at` TIMESTAMP(0) NULL,
  `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP(0) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `webhook_events_provider_org_env_event_unique` (`provider`, `organization_id`, `environment`, `event_id`),
  KEY `webhook_events_status_updated_index` (`status`, `updated_at`),
  CONSTRAINT `webhook_events_organization_id_foreign`
    FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
