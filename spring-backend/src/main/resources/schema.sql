CREATE TABLE IF NOT EXISTS accounts (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, username VARCHAR(24) UNIQUE NOT NULL,
 password_hash VARCHAR(100) NOT NULL, moderator BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS logins (
 digest CHAR(64) PRIMARY KEY, uid BIGINT NOT NULL, expires BIGINT NOT NULL,
 INDEX(expires), FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS posts (
 id CHAR(36) PRIMARY KEY, uid BIGINT NOT NULL, category VARCHAR(10) NOT NULL,
 payload JSON NOT NULL, created BIGINT NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'pending',
 fingerprint CHAR(64) UNIQUE, reviewer BIGINT, reviewed BIGINT, image MEDIUMBLOB, thumb MEDIUMBLOB,
 INDEX(status,category,created), FOREIGN KEY(uid) REFERENCES accounts(id)
);
-- The cover stays in posts for compatibility. Positions 1 and 2 share its moderation status.
CREATE TABLE IF NOT EXISTS post_images (
 post_id CHAR(36) NOT NULL, position_no TINYINT NOT NULL,
 image MEDIUMBLOB NOT NULL, thumb MEDIUMBLOB NOT NULL,
 PRIMARY KEY(post_id,position_no),
 FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS post_likes (
 post_id CHAR(36) NOT NULL, uid BIGINT NOT NULL, created BIGINT NOT NULL,
 PRIMARY KEY(post_id,uid), INDEX idx_post_likes_uid_created(uid,created),
 FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE,
 FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS post_comments (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, post_id CHAR(36) NOT NULL, uid BIGINT NOT NULL,
 username VARCHAR(24) NOT NULL, body VARCHAR(500) NOT NULL, created BIGINT NOT NULL,
 INDEX idx_post_comments_post_created(post_id,created,id),
 FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE,
 FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS venues (
 id CHAR(36) PRIMARY KEY, payload JSON NOT NULL, revision INT NOT NULL, created BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, uid BIGINT NOT NULL, dish VARCHAR(48) NOT NULL,
 rating INT NOT NULL, body VARCHAR(120) NOT NULL, FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS review_events (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, uid BIGINT NOT NULL, dish VARCHAR(48) NOT NULL,
 rating INT NOT NULL, created BIGINT NOT NULL,
 INDEX idx_review_events_dish_created(dish,created), FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS dish_favorites (
 uid BIGINT NOT NULL, dish VARCHAR(48) NOT NULL, created BIGINT NOT NULL,
 PRIMARY KEY(uid,dish), INDEX idx_dish_favorites_dish_created(dish,created), FOREIGN KEY(uid) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS food_signals (
 dish VARCHAR(48) NOT NULL, uid BIGINT NOT NULL, kind VARCHAR(12) NOT NULL,
 value SMALLINT NOT NULL, created BIGINT NOT NULL, expires BIGINT NOT NULL,
 PRIMARY KEY(dish,uid,kind), INDEX(expires,kind), FOREIGN KEY(uid) REFERENCES accounts(id)
);


CREATE TABLE IF NOT EXISTS merchants (
 venue CHAR(36) PRIMARY KEY, uid BIGINT NOT NULL, menu JSON NOT NULL,
 mode VARCHAR(8) NOT NULL DEFAULT 'auto', version INT NOT NULL DEFAULT 1,
 FOREIGN KEY(venue) REFERENCES venues(id), FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS rooms (
 code CHAR(6) PRIMARY KEY, payload JSON NOT NULL,
 revision INT NOT NULL DEFAULT 1, created BIGINT NOT NULL,
 updated BIGINT NOT NULL, expires BIGINT NOT NULL,
 INDEX(expires)
);

CREATE TABLE IF NOT EXISTS meal_history (
 uid BIGINT NOT NULL, dish VARCHAR(48) NOT NULL, eaten BIGINT NOT NULL,
 PRIMARY KEY(uid,dish,eaten), INDEX(uid,eaten), FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS taste_profiles (
 uid BIGINT PRIMARY KEY, payload JSON NOT NULL,
 revision INT NOT NULL DEFAULT 1, updated BIGINT NOT NULL,
 FOREIGN KEY(uid) REFERENCES accounts(id)
);

-- F15 订阅提醒：账号隔离的订阅、状态变化事件与应用内提醒。
-- 所有由演示触发或现场反馈产生的营业变化均带 demo 标记，不代表真实营业时段或系统推送。
CREATE TABLE IF NOT EXISTS subscriptions (
 uid BIGINT NOT NULL, target_type VARCHAR(8) NOT NULL, target_id VARCHAR(64) NOT NULL,
 place VARCHAR(64) NOT NULL, created BIGINT NOT NULL,
 PRIMARY KEY(uid,target_type,target_id), INDEX idx_subscriptions_place(place,uid),
 FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS place_status (
 place VARCHAR(64) PRIMARY KEY, state VARCHAR(12) NOT NULL,
 event_id BIGINT, updated BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS status_events (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, place VARCHAR(64) NOT NULL,
 state VARCHAR(12) NOT NULL, source VARCHAR(24) NOT NULL,
 demo BOOLEAN NOT NULL DEFAULT TRUE, created BIGINT NOT NULL,
 INDEX idx_status_events_place(place,created)
);
CREATE TABLE IF NOT EXISTS notifications (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, uid BIGINT NOT NULL,
 target_type VARCHAR(8) NOT NULL, target_id VARCHAR(64) NOT NULL,
 place VARCHAR(64) NOT NULL, event_id BIGINT NOT NULL,
 state VARCHAR(12) NOT NULL, reason VARCHAR(180) NOT NULL,
 demo BOOLEAN NOT NULL DEFAULT TRUE, created BIGINT NOT NULL, read_at BIGINT,
 UNIQUE KEY uq_notifications_uid_place_event(uid,place,event_id),
 INDEX idx_notifications_uid_created(uid,created),
 FOREIGN KEY(uid) REFERENCES accounts(id)
);

-- 饭搭子 2.0 二期：公开约饭广场、申请审批与举报处置。
-- 公开房卡使用独立 UUID，与 6 位房间码隔离；房卡与申请历史不随 rooms 过期删除而消失。
CREATE TABLE IF NOT EXISTS room_listings (
 id CHAR(36) PRIMARY KEY,
 room_code CHAR(6) NOT NULL UNIQUE,
 host_uid BIGINT NOT NULL,
 host_name VARCHAR(24) NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'active',
 area VARCHAR(16) NOT NULL,
 meet_at BIGINT NOT NULL,
 meet_point VARCHAR(24) NOT NULL,
 member_count INT NOT NULL,
 budget_min INT NOT NULL,
 budget_max INT NOT NULL,
 tags JSON NOT NULL,
 published_at BIGINT NOT NULL,
 created BIGINT NOT NULL,
 updated BIGINT NOT NULL,
 closed_reason VARCHAR(24),
 INDEX idx_room_listings_public(status,meet_at),
 INDEX idx_room_listings_host(host_uid,status,updated),
 FOREIGN KEY(host_uid) REFERENCES accounts(id)
);
-- Only explicit feed shares are visible in the timeline. Reuse the public listing lifecycle.
CREATE TABLE IF NOT EXISTS room_feed_shares (
 listing_id CHAR(36) PRIMARY KEY,
 shared_at BIGINT NOT NULL,
 INDEX idx_room_feed_time(shared_at),
 FOREIGN KEY(listing_id) REFERENCES room_listings(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS room_applications (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,
 listing_id CHAR(36) NOT NULL,
 room_code CHAR(6) NOT NULL,
 uid BIGINT NOT NULL,
 username VARCHAR(24) NOT NULL,
 prefs JSON NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'pending',
 resolution VARCHAR(24),
 created BIGINT NOT NULL,
 updated BIGINT NOT NULL,
 decided_by BIGINT,
 decided_at BIGINT,
 UNIQUE KEY uq_room_applications_room_user(room_code,uid),
 INDEX idx_room_applications_listing(listing_id,status,created),
 INDEX idx_room_applications_user(uid,status,updated),
 FOREIGN KEY(listing_id) REFERENCES room_listings(id),
 FOREIGN KEY(uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS room_reports (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,
 listing_id CHAR(36) NOT NULL,
 reporter_uid BIGINT NOT NULL,
 reason_code VARCHAR(24) NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'pending',
 created BIGINT NOT NULL,
 reviewed BIGINT,
 reviewer BIGINT,
 UNIQUE KEY uq_room_reports_listing_user(listing_id,reporter_uid),
 INDEX idx_room_reports_status(status,created),
 FOREIGN KEY(listing_id) REFERENCES room_listings(id),
 FOREIGN KEY(reporter_uid) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS room_notice_events (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,
 room_code CHAR(6) NOT NULL,
 listing_id CHAR(36),
 kind VARCHAR(24) NOT NULL,
 actor_uid BIGINT,
 subject_uid BIGINT,
 created BIGINT NOT NULL,
 INDEX idx_room_notice_events_room(room_code,created)
);
