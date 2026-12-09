
-- ==========================================
-- adidas-web E-COMMERCE DATABASE
-- MySQL Database Schema
-- ==========================================

-- ==========================================
-- 1. USERS TABLE
 -- Stores user account information.
-- ==========================================
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
    `user_id` INT AUTO_INCREMENT PRIMARY KEY,
    `first_name` VARCHAR(50) NOT NULL,
    `last_name` VARCHAR(50) NOT NULL,
    `email` VARCHAR(320) NOT NULL UNIQUE,
    `password` VARCHAR(255) DEFAULT NULL,
    `profile_picture` VARCHAR(500) DEFAULT NULL,
    `google_id` VARCHAR(255) UNIQUE DEFAULT NULL,
    `auth_provider` ENUM('local', 'google', 'both')
        NOT NULL DEFAULT 'local',
    `email_verified` BOOLEAN DEFAULT FALSE,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CHECK (`email` = LOWER(`email`)),
    
    INDEX `idx_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================
-- 2. EMAIL OTP TABLE
 -- Stores email OTP information for verification purposes.
-- ==========================================
DROP TABLE IF EXISTS `email_otp`;
CREATE TABLE IF NOT EXISTS `email_otp` (
    `otp_id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT NOT NULL,
    -- Store the hash, never the original OTP
    `code_hash` CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    -- Why this OTP was generated
    `purpose` ENUM(
        'email_verification',
        'google_link',
        'password_reset'
    ) NOT NULL,
    `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` DATETIME NOT NULL,
    `consumed_at` DATETIME DEFAULT NULL,
    `invalidated_at` DATETIME DEFAULT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_email_otp_user`
        FOREIGN KEY (`user_id`)
        REFERENCES `users` (`user_id`)
        ON DELETE CASCADE,

    INDEX `idx_otp_user_purpose`
        (`user_id`, `purpose`),

    INDEX `idx_otp_expiration`
        (`expires_at`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;