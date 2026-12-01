-- Canonical TravelMate schema, feature updates and sample data in one file.
-- Import once to create the schema. Register one agent and one traveller, then
-- import again to load the sample data for those accounts. Re-imports do not
-- create new accounts or duplicate sample proposals and their details.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS Users (
  user_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('traveller', 'agent') NOT NULL DEFAULT 'traveller',
  phone VARCHAR(30) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE IF NOT EXISTS travel_agents (
  agent_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  display_name VARCHAR(100) NOT NULL,
  speciality VARCHAR(120) NOT NULL,
  user_id INT UNSIGNED NULL,
  PRIMARY KEY (agent_id),
  UNIQUE KEY uq_travel_agents_user (user_id),
  CONSTRAINT fk_travel_agents_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS travellers (
  traveller_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  display_name VARCHAR(100) NOT NULL,
  party_size TINYINT UNSIGNED NOT NULL DEFAULT 1,
  user_id INT UNSIGNED NULL,
  PRIMARY KEY (traveller_id),
  UNIQUE KEY uq_travellers_user (user_id),
  CONSTRAINT fk_travellers_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS tour_plans (
  plan_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference_code VARCHAR(20) NOT NULL,
  title VARCHAR(160) NOT NULL,
  destination VARCHAR(160) NOT NULL,
  origin VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('Draft', 'Shared', 'Approved') NOT NULL DEFAULT 'Draft',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  estimated_total DECIMAL(10,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  traveller_id INT UNSIGNED NOT NULL,
  agent_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (plan_id),
  UNIQUE KEY uq_tour_plans_reference (reference_code),
  KEY idx_tour_plans_status (status),
  KEY idx_tour_plans_destination (destination),
  KEY idx_tour_plans_start_date (start_date),
  CONSTRAINT fk_tour_plans_traveller FOREIGN KEY (traveller_id)
    REFERENCES travellers (traveller_id),
  CONSTRAINT fk_tour_plans_agent FOREIGN KEY (agent_id)
    REFERENCES travel_agents (agent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Private agent-owned trip plans are managed separately from traveller proposals.
CREATE TABLE IF NOT EXISTS agent_plans (
  agent_plan_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_id INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  destination VARCHAR(160) NOT NULL,
  origin VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  party_size TINYINT UNSIGNED NOT NULL DEFAULT 1,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  overview TEXT NOT NULL,
  itinerary TEXT NOT NULL,
  flight_details TEXT NOT NULL,
  cost_breakdown TEXT NOT NULL,
  video_links TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (agent_plan_id),
  KEY idx_agent_plans_owner (agent_id, updated_at),
  KEY idx_agent_plans_destination (destination),
  CONSTRAINT fk_agent_plans_agent FOREIGN KEY (agent_id)
    REFERENCES travel_agents (agent_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS agent_plan_days (
  agent_plan_day_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_plan_id INT UNSIGNED NOT NULL,
  day_number TINYINT UNSIGNED NOT NULL,
  travel_date DATE NOT NULL,
  city VARCHAR(100) NOT NULL,
  summary VARCHAR(255) NOT NULL,
  PRIMARY KEY (agent_plan_day_id),
  UNIQUE KEY uq_agent_plan_days_order (agent_plan_id, day_number),
  CONSTRAINT fk_agent_plan_days_plan FOREIGN KEY (agent_plan_id)
    REFERENCES agent_plans (agent_plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS agent_plan_activities (
  agent_plan_activity_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_plan_day_id INT UNSIGNED NOT NULL,
  start_time TIME NULL,
  title VARCHAR(160) NOT NULL,
  location VARCHAR(160) NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  estimated_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  PRIMARY KEY (agent_plan_activity_id),
  KEY idx_agent_plan_activities_day (agent_plan_day_id),
  CONSTRAINT fk_agent_plan_activities_day FOREIGN KEY (agent_plan_day_id)
    REFERENCES agent_plan_days (agent_plan_day_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS agent_plan_flights (
  agent_plan_flight_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_plan_id INT UNSIGNED NOT NULL,
  outbound_route VARCHAR(160) NOT NULL,
  return_route VARCHAR(160) NOT NULL,
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  estimated_amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  estimate_note VARCHAR(255) NOT NULL,
  PRIMARY KEY (agent_plan_flight_id),
  UNIQUE KEY uq_agent_plan_flights_plan (agent_plan_id),
  CONSTRAINT fk_agent_plan_flights_plan FOREIGN KEY (agent_plan_id)
    REFERENCES agent_plans (agent_plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS agent_plan_costs (
  agent_plan_cost_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_plan_id INT UNSIGNED NOT NULL,
  category VARCHAR(100) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  inclusion_note VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (agent_plan_cost_id),
  KEY idx_agent_plan_costs_plan (agent_plan_id),
  CONSTRAINT fk_agent_plan_costs_plan FOREIGN KEY (agent_plan_id)
    REFERENCES agent_plans (agent_plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS agent_plan_videos (
  agent_plan_video_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  agent_plan_id INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  video_url VARCHAR(500) NOT NULL,
  review_status ENUM('Pending', 'Verified') NOT NULL DEFAULT 'Pending',
  PRIMARY KEY (agent_plan_video_id),
  KEY idx_agent_plan_videos_plan (agent_plan_id),
  CONSTRAINT fk_agent_plan_videos_plan FOREIGN KEY (agent_plan_id)
    REFERENCES agent_plans (agent_plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS tour_days (
  day_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  day_number TINYINT UNSIGNED NOT NULL,
  travel_date DATE NOT NULL,
  city VARCHAR(100) NOT NULL,
  summary VARCHAR(255) NOT NULL,
  PRIMARY KEY (day_id),
  UNIQUE KEY uq_tour_days_plan_day (plan_id, day_number),
  CONSTRAINT fk_tour_days_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS activities (
  activity_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  day_id INT UNSIGNED NOT NULL,
  start_time TIME NULL,
  title VARCHAR(160) NOT NULL,
  location VARCHAR(160) NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  estimated_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  PRIMARY KEY (activity_id),
  KEY idx_activities_day (day_id),
  CONSTRAINT fk_activities_day FOREIGN KEY (day_id)
    REFERENCES tour_days (day_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS flight_estimates (
  flight_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  outbound_route VARCHAR(160) NOT NULL,
  return_route VARCHAR(160) NOT NULL,
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  estimated_amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  estimate_note VARCHAR(255) NOT NULL,
  PRIMARY KEY (flight_id),
  UNIQUE KEY uq_flight_estimates_plan (plan_id),
  CONSTRAINT fk_flight_estimates_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trip_costs (
  cost_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  category VARCHAR(100) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  inclusion_note VARCHAR(255) NOT NULL,
  PRIMARY KEY (cost_id),
  KEY idx_trip_costs_plan (plan_id),
  CONSTRAINT fk_trip_costs_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS travel_videos (
  video_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  video_url VARCHAR(500) NULL,
  review_status ENUM('Pending', 'Verified') NOT NULL DEFAULT 'Pending',
  PRIMARY KEY (video_id),
  KEY idx_travel_videos_plan (plan_id),
  CONSTRAINT fk_travel_videos_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS traveller_feedback (
  feedback_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  day_id INT UNSIGNED NULL,
  activity_id INT UNSIGNED NULL,
  message VARCHAR(1000) NOT NULL,
  feedback_status ENUM('New', 'Addressed') NOT NULL DEFAULT 'New',
  submitted_at DATETIME NOT NULL,
  PRIMARY KEY (feedback_id),
  KEY idx_traveller_feedback_plan (plan_id),
  KEY idx_traveller_feedback_day (day_id),
  KEY idx_traveller_feedback_activity (activity_id),
  CONSTRAINT fk_traveller_feedback_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE,
  CONSTRAINT fk_traveller_feedback_day FOREIGN KEY (day_id)
    REFERENCES tour_days (day_id) ON DELETE SET NULL,
  CONSTRAINT fk_traveller_feedback_activity FOREIGN KEY (activity_id)
    REFERENCES activities (activity_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS plan_confirmations (
  confirmation_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  plan_version INT UNSIGNED NOT NULL,
  status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
  confirmed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by INT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  PRIMARY KEY (confirmation_id),
  KEY idx_plan_confirmations_plan (plan_id, plan_version),
  CONSTRAINT fk_plan_confirmations_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE,
  CONSTRAINT fk_plan_confirmations_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id),
  CONSTRAINT fk_plan_confirmations_reviewer FOREIGN KEY (reviewed_by)
    REFERENCES Users (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS plan_revisions (
  revision_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  plan_version INT UNSIGNED NOT NULL,
  change_summary VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (revision_id),
  UNIQUE KEY uq_plan_revisions_plan_version (plan_id, plan_version),
  CONSTRAINT fk_plan_revisions_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS offer_comments (
  comment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  message VARCHAR(1000) NOT NULL,
  comment_status ENUM('New', 'Addressed') NOT NULL DEFAULT 'New',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (comment_id),
  KEY idx_offer_comments_plan (plan_id, created_at),
  KEY idx_offer_comments_user (user_id),
  KEY idx_offer_comments_status (comment_status),
  CONSTRAINT fk_offer_comments_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE,
  CONSTRAINT fk_offer_comments_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Add feedback context to an already-current database only when the columns,
-- indexes or foreign keys are missing. Fresh installs already have these.
SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback' AND COLUMN_NAME = 'day_id') = 0,
  'ALTER TABLE traveller_feedback ADD COLUMN day_id INT UNSIGNED NULL AFTER plan_id',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback' AND COLUMN_NAME = 'activity_id') = 0,
  'ALTER TABLE traveller_feedback ADD COLUMN activity_id INT UNSIGNED NULL AFTER day_id',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback' AND INDEX_NAME = 'idx_traveller_feedback_day') = 0,
  'ALTER TABLE traveller_feedback ADD KEY idx_traveller_feedback_day (day_id)',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback' AND INDEX_NAME = 'idx_traveller_feedback_activity') = 0,
  'ALTER TABLE traveller_feedback ADD KEY idx_traveller_feedback_activity (activity_id)',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback'
     AND CONSTRAINT_NAME = 'fk_traveller_feedback_day' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0,
  'ALTER TABLE traveller_feedback ADD CONSTRAINT fk_traveller_feedback_day FOREIGN KEY (day_id) REFERENCES tour_days (day_id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

SET @tm_sql = IF(
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'traveller_feedback'
     AND CONSTRAINT_NAME = 'fk_traveller_feedback_activity' AND CONSTRAINT_TYPE = 'FOREIGN KEY') = 0,
  'ALTER TABLE traveller_feedback ADD CONSTRAINT fk_traveller_feedback_activity FOREIGN KEY (activity_id) REFERENCES activities (activity_id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE tm_stmt FROM @tm_sql;
EXECUTE tm_stmt;
DEALLOCATE PREPARE tm_stmt;

CREATE TABLE IF NOT EXISTS test_table (
  id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO test_table (id, name) VALUES
(1, 'TravelMate record 1'),
(2, 'TravelMate record 2'),
(3, 'TravelMate record 3'),
(4, 'TravelMate record 4'),
(5, 'TravelMate record 5');

-- Resolve the two registered accounts by role. Skip the account-owned seed
-- when the database does not have exactly one account of each role.
DROP TEMPORARY TABLE IF EXISTS tm_sample_proposals;
CREATE TEMPORARY TABLE tm_sample_proposals (
  legacy_id INT UNSIGNED PRIMARY KEY,
  reference_code VARCHAR(20) NOT NULL UNIQUE,
  title VARCHAR(160) NOT NULL,
  destination VARCHAR(160) NOT NULL,
  origin VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('Draft', 'Shared', 'Approved') NOT NULL,
  estimated_total DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  legacy_speciality VARCHAR(120) NOT NULL,
  legacy_party_size TINYINT UNSIGNED NOT NULL,
  existing_plan_id INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO tm_sample_proposals
(legacy_id, reference_code, title, destination, origin, start_date, end_date, status,
 estimated_total, currency, created_at, updated_at, legacy_speciality, legacy_party_size) VALUES
(1, 'TM-26001', 'Japan: Tokyo and Kyoto', 'Tokyo, Kyoto, Japan', 'London, United Kingdom', '2027-04-12', '2027-04-17', 'Shared', 3300.00, 'GBP', '2026-11-18 10:00:00', '2026-11-22 15:30:00', 'Japan and East Asia', 2),
(2, 'TM-26002', 'Lisbon and the Atlantic Coast', 'Lisbon, Portugal', 'Manchester, United Kingdom', '2027-05-08', '2027-05-13', 'Draft', 2850.00, 'GBP', '2026-11-19 09:15:00', '2026-11-21 12:20:00', 'Portugal and coastal Europe', 2),
(3, 'TM-26003', 'Rajasthan Forts and Markets', 'Jaipur, India', 'London, United Kingdom', '2027-11-02', '2027-11-07', 'Approved', 2400.00, 'GBP', '2026-11-08 11:40:00', '2026-11-20 14:10:00', 'India and cultural journeys', 1),
(4, 'TM-26004', 'Swiss Lakes by Rail', 'Lucerne, Switzerland', 'Birmingham, United Kingdom', '2027-06-14', '2027-06-19', 'Shared', 4200.00, 'GBP', '2026-11-14 08:25:00', '2026-11-22 16:45:00', 'Swiss rail and alpine travel', 2),
(5, 'TM-26005', 'Marrakech and the Atlas Foothills', 'Marrakech, Morocco', 'London, United Kingdom', '2027-10-03', '2027-10-08', 'Draft', 3100.00, 'GBP', '2026-11-16 13:05:00', '2026-11-21 10:05:00', 'Morocco and North Africa', 3);

SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;

SET @tm_agent_user_id = (SELECT MIN(user_id) FROM Users WHERE role = 'agent' HAVING COUNT(*) = 1);
SET @tm_traveller_user_id = (SELECT MIN(user_id) FROM Users WHERE role = 'traveller' HAVING COUNT(*) = 1);

-- Lock the profiles so simultaneous imports for this pair run in order.
SET @tm_agent_id = (SELECT agent_id FROM travel_agents WHERE user_id = @tm_agent_user_id FOR UPDATE);
SET @tm_traveller_id = (SELECT traveller_id FROM travellers WHERE user_id = @tm_traveller_user_id FOR UPDATE);

-- Adopt the previous seed's proposals when they still belong to its unlinked profiles.
UPDATE tour_plans AS plan
JOIN tm_sample_proposals AS sample
  ON sample.reference_code = plan.reference_code AND sample.legacy_id = plan.plan_id
JOIN travel_agents AS old_agent ON old_agent.agent_id = plan.agent_id AND old_agent.agent_id = sample.legacy_id
JOIN travellers AS old_traveller
  ON old_traveller.traveller_id = plan.traveller_id AND old_traveller.traveller_id = sample.legacy_id
SET plan.agent_id = @tm_agent_id, plan.traveller_id = @tm_traveller_id
WHERE @tm_agent_id IS NOT NULL AND @tm_traveller_id IS NOT NULL
  AND old_agent.user_id IS NULL AND old_agent.display_name = CONCAT('Travel Advisor ', sample.legacy_id)
  AND old_agent.speciality = sample.legacy_speciality
  AND old_traveller.user_id IS NULL AND old_traveller.display_name = CONCAT('Traveller 10', sample.legacy_id)
  AND old_traveller.party_size = sample.legacy_party_size;

-- Remove only the old seed profiles after checking they are still unlinked and unused.
DELETE old_agent FROM travel_agents AS old_agent
JOIN tm_sample_proposals AS sample ON sample.legacy_id = old_agent.agent_id
LEFT JOIN tour_plans AS proposal ON proposal.agent_id = old_agent.agent_id
LEFT JOIN agent_plans AS private_plan ON private_plan.agent_id = old_agent.agent_id
WHERE @tm_agent_id IS NOT NULL AND @tm_traveller_id IS NOT NULL
  AND old_agent.user_id IS NULL AND old_agent.display_name = CONCAT('Travel Advisor ', sample.legacy_id)
  AND old_agent.speciality = sample.legacy_speciality
  AND proposal.plan_id IS NULL AND private_plan.agent_plan_id IS NULL;

DELETE old_traveller FROM travellers AS old_traveller
JOIN tm_sample_proposals AS sample ON sample.legacy_id = old_traveller.traveller_id
LEFT JOIN tour_plans AS proposal ON proposal.traveller_id = old_traveller.traveller_id
WHERE @tm_agent_id IS NOT NULL AND @tm_traveller_id IS NOT NULL
  AND old_traveller.user_id IS NULL AND old_traveller.display_name = CONCAT('Traveller 10', sample.legacy_id)
  AND old_traveller.party_size = sample.legacy_party_size AND proposal.plan_id IS NULL;

UPDATE tm_sample_proposals AS sample
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
SET sample.existing_plan_id = plan.plan_id;

-- Use generated IDs for new proposals and add their fixture details once.
INSERT INTO tour_plans
(reference_code, title, destination, origin, start_date, end_date, status, estimated_total, currency,
 traveller_id, agent_id, created_at, updated_at)
SELECT reference_code, title, destination, origin, start_date, end_date, status, estimated_total, currency,
       @tm_traveller_id, @tm_agent_id, created_at, updated_at
FROM tm_sample_proposals
WHERE existing_plan_id IS NULL AND @tm_agent_id IS NOT NULL AND @tm_traveller_id IS NOT NULL
ORDER BY legacy_id;

INSERT INTO plan_revisions (plan_id, plan_version, change_summary, created_at)
SELECT plan.plan_id, plan.version, 'Initial sample proposal', plan.created_at
FROM tm_sample_proposals AS sample
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT IGNORE INTO plan_revisions (plan_id, plan_version, change_summary, created_at)
SELECT plan_id, version, 'Existing proposal version', updated_at FROM tour_plans;

INSERT INTO tour_days (plan_id, day_number, travel_date, city, summary)
SELECT plan.plan_id, data.day_number, data.travel_date, data.city, data.summary
FROM (VALUES
  ROW('TM-26001', 1, '2027-04-12', 'Tokyo', 'Arrive and settle in'),
  ROW('TM-26001', 2, '2027-04-13', 'Tokyo', 'Asakusa and old Tokyo'),
  ROW('TM-26001', 3, '2027-04-14', 'Tokyo', 'Meiji Shrine and Shibuya'),
  ROW('TM-26001', 4, '2027-04-15', 'Kyoto', 'Rail to Kyoto and Fushimi Inari'),
  ROW('TM-26001', 5, '2027-04-16', 'Kyoto', 'Arashiyama and Gion'),
  ROW('TM-26001', 6, '2027-04-17', 'Osaka', 'Travel to Osaka and return'),
  ROW('TM-26002', 1, '2027-05-08', 'Lisbon', 'Arrive and explore Baixa'),
  ROW('TM-26002', 2, '2027-05-09', 'Lisbon', 'Alfama and the waterfront'),
  ROW('TM-26002', 3, '2027-05-10', 'Sintra', 'Historic centre and gardens'),
  ROW('TM-26002', 4, '2027-05-11', 'Cascais', 'Coastal walk and local lunch'),
  ROW('TM-26002', 5, '2027-05-12', 'Lisbon', 'Belém and riverside district'),
  ROW('TM-26002', 6, '2027-05-13', 'Lisbon', 'Free morning and return'),
  ROW('TM-26003', 1, '2027-11-02', 'Jaipur', 'Arrive and old city walk'),
  ROW('TM-26003', 2, '2027-11-03', 'Jaipur', 'Amber Fort and hillside views'),
  ROW('TM-26003', 3, '2027-11-04', 'Jaipur', 'City Palace and observatory'),
  ROW('TM-26003', 4, '2027-11-05', 'Jaipur', 'Craft quarter and local market'),
  ROW('TM-26003', 5, '2027-11-06', 'Jaipur', 'Stepwell visit and free time'),
  ROW('TM-26003', 6, '2027-11-07', 'Jaipur', 'Morning at leisure and return'),
  ROW('TM-26004', 1, '2027-06-14', 'Lucerne', 'Arrive and lakeside walk'),
  ROW('TM-26004', 2, '2027-06-15', 'Lucerne', 'Old town and Chapel Bridge'),
  ROW('TM-26004', 3, '2027-06-16', 'Mount Rigi', 'Mountain railway and viewpoints'),
  ROW('TM-26004', 4, '2027-06-17', 'Lucerne', 'Lake boat and village visit'),
  ROW('TM-26004', 5, '2027-06-18', 'Interlaken', 'Scenic rail and town walk'),
  ROW('TM-26004', 6, '2027-06-19', 'Lucerne', 'Breakfast and return journey'),
  ROW('TM-26005', 1, '2027-10-03', 'Marrakech', 'Arrive and settle in'),
  ROW('TM-26005', 2, '2027-10-04', 'Marrakech', 'Medina and historic quarter'),
  ROW('TM-26005', 3, '2027-10-05', 'Marrakech', 'Gardens and artisan workshops'),
  ROW('TM-26005', 4, '2027-10-06', 'Atlas foothills', 'Day journey to mountain villages'),
  ROW('TM-26005', 5, '2027-10-07', 'Marrakech', 'Market visit and free afternoon'),
  ROW('TM-26005', 6, '2027-10-08', 'Marrakech', 'Morning at leisure and return')
) AS data (reference_code, day_number, travel_date, city, summary)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT INTO activities (day_id, start_time, title, location, notes, estimated_cost, currency)
SELECT itinerary_day.day_id, data.start_time, data.title, data.location, data.notes, data.estimated_cost, data.currency
FROM (VALUES
  ROW('TM-26001', 1, '15:00:00', 'Arrival and hotel check-in', 'Tokyo', 'Transfer timing depends on arrival and local conditions.', 0.00, 'GBP'),
  ROW('TM-26001', 2, '09:00:00', 'Asakusa neighbourhood walk', 'Asakusa, Tokyo', 'Allow time for local streets and a relaxed lunch.', 25.00, 'GBP'),
  ROW('TM-26001', 3, '09:30:00', 'Meiji Shrine and Shibuya', 'Shibuya, Tokyo', 'Travel times are approximate.', 15.00, 'GBP'),
  ROW('TM-26001', 4, '08:30:00', 'Rail to Kyoto and Fushimi Inari visit', 'Kyoto', 'Rail arrangements remain proposed until confirmed.', 95.00, 'GBP'),
  ROW('TM-26001', 5, '09:00:00', 'Arashiyama and Gion', 'Kyoto', 'Local transport and entry fees are estimates.', 40.00, 'GBP'),
  ROW('TM-26001', 6, '10:00:00', 'Travel to Osaka and return journey', 'Osaka', 'Return route and timing require confirmation.', 0.00, 'GBP'),
  ROW('TM-26002', 1, '15:00:00', 'Arrival and Baixa orientation walk', 'Baixa, Lisbon', 'A gentle walk after arrival.', 10.00, 'GBP'),
  ROW('TM-26002', 2, '09:30:00', 'Alfama and waterfront walk', 'Alfama, Lisbon', 'Route can be adjusted with the agent.', 15.00, 'GBP'),
  ROW('TM-26002', 3, '09:00:00', 'Sintra historic centre', 'Sintra, Portugal', 'Transport and admission are estimated.', 65.00, 'GBP'),
  ROW('TM-26002', 4, '10:00:00', 'Cascais coastal walk', 'Cascais, Portugal', 'Weather may affect the route.', 20.00, 'GBP'),
  ROW('TM-26002', 5, '09:30:00', 'Belém riverside district', 'Belém, Lisbon', 'Optional museum visits are not included.', 25.00, 'GBP'),
  ROW('TM-26002', 6, '09:00:00', 'Free morning and departure', 'Lisbon', 'Departure transport is subject to confirmation.', 0.00, 'GBP'),
  ROW('TM-26003', 1, '15:00:00', 'Arrival and old city walk', 'Jaipur, India', 'A relaxed introduction to the city.', 10.00, 'GBP'),
  ROW('TM-26003', 2, '08:30:00', 'Amber Fort visit', 'Amer, Jaipur', 'Entry and transport estimates may change.', 35.00, 'GBP'),
  ROW('TM-26003', 3, '09:00:00', 'City Palace and observatory', 'Jaipur, India', 'Opening times should be checked before travel.', 30.00, 'GBP'),
  ROW('TM-26003', 4, '10:00:00', 'Craft quarter and local market', 'Jaipur, India', 'Purchases are not included in the trip estimate.', 15.00, 'GBP'),
  ROW('TM-26003', 5, '09:00:00', 'Stepwell visit and free time', 'Jaipur region', 'Local transport estimate only.', 20.00, 'GBP'),
  ROW('TM-26003', 6, '09:00:00', 'Morning at leisure and departure', 'Jaipur, India', 'Departure timing requires confirmation.', 0.00, 'GBP'),
  ROW('TM-26004', 1, '15:00:00', 'Arrival and lakeside walk', 'Lucerne, Switzerland', 'A relaxed walk after arrival.', 0.00, 'GBP'),
  ROW('TM-26004', 2, '09:00:00', 'Old town and Chapel Bridge', 'Lucerne, Switzerland', 'Public areas; optional visits are not included.', 10.00, 'GBP'),
  ROW('TM-26004', 3, '08:30:00', 'Mountain railway and viewpoints', 'Mount Rigi, Switzerland', 'Rail fare is an estimate and weather dependent.', 120.00, 'GBP'),
  ROW('TM-26004', 4, '09:00:00', 'Lake boat and village visit', 'Lake Lucerne', 'Boat schedule and fare require confirmation.', 90.00, 'GBP'),
  ROW('TM-26004', 5, '08:00:00', 'Scenic rail and Interlaken walk', 'Interlaken, Switzerland', 'Rail routing remains proposed.', 110.00, 'GBP'),
  ROW('TM-26004', 6, '09:00:00', 'Breakfast and return journey', 'Lucerne, Switzerland', 'Return travel is not booked.', 0.00, 'GBP'),
  ROW('TM-26005', 1, '15:00:00', 'Arrival and hotel check-in', 'Marrakech, Morocco', 'Transfer timing depends on arrival.', 0.00, 'GBP'),
  ROW('TM-26005', 2, '09:00:00', 'Medina and historic quarter', 'Marrakech, Morocco', 'Respect local customs and opening hours.', 15.00, 'GBP'),
  ROW('TM-26005', 3, '09:30:00', 'Gardens and artisan workshops', 'Marrakech, Morocco', 'Workshop purchases are not included.', 30.00, 'GBP'),
  ROW('TM-26005', 4, '08:00:00', 'Atlas foothills day journey', 'Atlas foothills, Morocco', 'Route is weather and operator dependent.', 85.00, 'GBP'),
  ROW('TM-26005', 5, '09:00:00', 'Market visit and free afternoon', 'Marrakech, Morocco', 'Personal spending is excluded.', 15.00, 'GBP'),
  ROW('TM-26005', 6, '09:00:00', 'Morning at leisure and departure', 'Marrakech, Morocco', 'Departure transport requires confirmation.', 0.00, 'GBP')
) AS data (reference_code, day_number, start_time, title, location, notes, estimated_cost, currency)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
JOIN tour_days AS itinerary_day ON itinerary_day.plan_id = plan.plan_id AND itinerary_day.day_number = data.day_number
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT INTO trip_costs (plan_id, category, amount, currency, inclusion_note)
SELECT plan.plan_id, data.category, data.amount, data.currency, data.inclusion_note
FROM (VALUES
  ROW('TM-26001', 'Proposed flights', 1800.00, 'GBP', 'Indicative return flights for two travellers.'),
  ROW('TM-26001', 'Accommodation', 750.00, 'GBP', 'Five hotel nights.'),
  ROW('TM-26001', 'Rail and local transport', 460.00, 'GBP', 'Proposed intercity rail and local transport.'),
  ROW('TM-26001', 'Activities', 210.00, 'GBP', 'Listed activities and estimated entry costs.'),
  ROW('TM-26001', 'Planning fee', 80.00, 'GBP', 'Travel planning service estimate.'),
  ROW('TM-26002', 'Proposed flights', 980.00, 'GBP', 'Indicative return flights for two travellers.'),
  ROW('TM-26002', 'Accommodation', 820.00, 'GBP', 'Five hotel nights.'),
  ROW('TM-26002', 'Rail and local transport', 410.00, 'GBP', 'Proposed rail and local transport.'),
  ROW('TM-26002', 'Activities', 560.00, 'GBP', 'Listed activities and estimated entry costs.'),
  ROW('TM-26002', 'Planning fee', 80.00, 'GBP', 'Travel planning service estimate.'),
  ROW('TM-26003', 'Proposed flights', 760.00, 'GBP', 'Indicative return flights for one traveller.'),
  ROW('TM-26003', 'Accommodation', 640.00, 'GBP', 'Five hotel nights.'),
  ROW('TM-26003', 'Rail and local transport', 390.00, 'GBP', 'Proposed local transport.'),
  ROW('TM-26003', 'Activities', 530.00, 'GBP', 'Listed activities and estimated entry costs.'),
  ROW('TM-26003', 'Planning fee', 80.00, 'GBP', 'Travel planning service estimate.'),
  ROW('TM-26004', 'Proposed flights', 1450.00, 'GBP', 'Indicative return flights for two travellers.'),
  ROW('TM-26004', 'Accommodation', 1320.00, 'GBP', 'Five hotel nights.'),
  ROW('TM-26004', 'Rail and local transport', 700.00, 'GBP', 'Proposed rail and local transport.'),
  ROW('TM-26004', 'Activities', 650.00, 'GBP', 'Listed activities and estimated entry costs.'),
  ROW('TM-26004', 'Planning fee', 80.00, 'GBP', 'Travel planning service estimate.'),
  ROW('TM-26005', 'Proposed flights', 1150.00, 'GBP', 'Indicative return flights for three travellers.'),
  ROW('TM-26005', 'Accommodation', 880.00, 'GBP', 'Five hotel nights.'),
  ROW('TM-26005', 'Rail and local transport', 490.00, 'GBP', 'Proposed local transport.'),
  ROW('TM-26005', 'Activities', 500.00, 'GBP', 'Listed activities and estimated entry costs.'),
  ROW('TM-26005', 'Planning fee', 80.00, 'GBP', 'Travel planning service estimate.')
) AS data (reference_code, category, amount, currency, inclusion_note)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT INTO flight_estimates (plan_id, outbound_route, return_route, departure_date, return_date, estimated_amount, currency, estimate_note)
SELECT plan.plan_id, data.outbound_route, data.return_route, data.departure_date, data.return_date, data.estimated_amount, data.currency, data.estimate_note
FROM (VALUES
  ROW('TM-26001', 'London to Tokyo', 'Osaka to London', '2027-04-12', '2027-04-17', 1800.00, 'GBP', 'Indicative only; fare and availability are not confirmed.'),
  ROW('TM-26002', 'Manchester to Lisbon', 'Lisbon to Manchester', '2027-05-08', '2027-05-13', 980.00, 'GBP', 'Indicative only; fare and availability are not confirmed.'),
  ROW('TM-26003', 'London to Jaipur', 'Jaipur to London', '2027-11-02', '2027-11-07', 760.00, 'GBP', 'Indicative only; fare and availability are not confirmed.'),
  ROW('TM-26004', 'Birmingham to Zurich', 'Zurich to Birmingham', '2027-06-14', '2027-06-19', 1450.00, 'GBP', 'Indicative only; fare and availability are not confirmed.'),
  ROW('TM-26005', 'London to Marrakech', 'Marrakech to London', '2027-10-03', '2027-10-08', 1150.00, 'GBP', 'Indicative only; fare and availability are not confirmed.')
) AS data (reference_code, outbound_route, return_route, departure_date, return_date, estimated_amount, currency, estimate_note)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT INTO travel_videos (plan_id, title, video_url, review_status)
SELECT plan.plan_id, data.title, data.video_url, data.review_status
FROM (VALUES
  ROW('TM-26001', 'Tokyo and Kyoto destination video', NULL, 'Pending'),
  ROW('TM-26002', 'Lisbon destination video', NULL, 'Pending'),
  ROW('TM-26003', 'Jaipur destination video', NULL, 'Pending'),
  ROW('TM-26004', 'Lucerne destination video', NULL, 'Pending'),
  ROW('TM-26005', 'Marrakech destination video', NULL, 'Pending')
) AS data (reference_code, title, video_url, review_status)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

INSERT INTO traveller_feedback (plan_id, message, feedback_status, submitted_at)
SELECT plan.plan_id, data.message, data.feedback_status, data.submitted_at
FROM (VALUES
  ROW('TM-26001', 'Please include more time for local food and neighbourhood walks.', 'New', '2026-11-22 14:30:00'),
  ROW('TM-26002', 'The coastal day looks good; please keep the morning start flexible.', 'Addressed', '2026-11-20 11:10:00'),
  ROW('TM-26003', 'The updated activity order works for the current itinerary.', 'Addressed', '2026-11-19 16:20:00'),
  ROW('TM-26004', 'Please clarify which rail legs are included in the estimate.', 'New', '2026-11-22 09:45:00'),
  ROW('TM-26005', 'Please note the expected walking level for the mountain day.', 'New', '2026-11-21 17:05:00')
) AS data (reference_code, message, feedback_status, submitted_at)
JOIN tm_sample_proposals AS sample ON sample.reference_code = data.reference_code
JOIN tour_plans AS plan ON plan.reference_code = sample.reference_code
WHERE sample.existing_plan_id IS NULL
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id;

-- Add sample conversations on the shared Tokyo proposal.
INSERT INTO offer_comments (plan_id, user_id, message, comment_status, created_at)
SELECT plan.plan_id, comments.user_id, comments.message, 'Addressed', TIMESTAMPADD(SECOND, comments.delay_seconds, plan.updated_at)
FROM tour_plans AS plan
CROSS JOIN (
  SELECT @tm_traveller_user_id AS user_id, '[Sample] Is the Kyoto rail journey included in the estimate?' AS message, 0 AS delay_seconds
  UNION ALL
  SELECT @tm_agent_user_id, '[Sample] Yes, the Kyoto rail fare is in the rail and local transport estimate.', 60
) AS comments
WHERE plan.reference_code = 'TM-26001' AND plan.status IN ('Shared', 'Approved') AND plan.version = 1
  AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id
  AND NOT EXISTS (
    SELECT 1 FROM offer_comments AS existing
    WHERE existing.plan_id = plan.plan_id AND existing.user_id = comments.user_id AND existing.message = comments.message
  );

-- Match the sample confirmations to the current proposal state and account roles.
INSERT INTO plan_confirmations (plan_id, user_id, plan_version, status, confirmed_at, reviewed_by, reviewed_at)
SELECT plan.plan_id, @tm_traveller_user_id, plan.version,
       IF(plan.status = 'Approved', 'Approved', 'Pending'),
       IF(plan.status = 'Approved', TIMESTAMPADD(HOUR, -1, plan.updated_at), plan.updated_at),
       IF(plan.status = 'Approved', @tm_agent_user_id, NULL),
       IF(plan.status = 'Approved', plan.updated_at, NULL)
FROM tour_plans AS plan
WHERE ((plan.reference_code = 'TM-26001' AND plan.status = 'Shared')
    OR (plan.reference_code = 'TM-26003' AND plan.status = 'Approved'))
  AND plan.version = 1 AND plan.agent_id = @tm_agent_id AND plan.traveller_id = @tm_traveller_id
  AND NOT EXISTS (
    SELECT 1 FROM plan_confirmations AS existing
    WHERE existing.plan_id = plan.plan_id AND existing.user_id = @tm_traveller_user_id
      AND existing.plan_version = plan.version
  );

-- Copy the Lisbon sample into the agent's private workspace.
SET @tm_lisbon_plan_id = (SELECT plan_id FROM tour_plans WHERE reference_code = 'TM-26002'
  AND agent_id = @tm_agent_id AND traveller_id = @tm_traveller_id);

INSERT INTO agent_plans
(agent_id, title, destination, origin, start_date, end_date, party_size, currency,
 overview, itinerary, flight_details, cost_breakdown, video_links, created_at)
SELECT @tm_agent_id, 'Lisbon and the Atlantic Coast (sample plan)', plan.destination, plan.origin,
       plan.start_date, plan.end_date, traveller.party_size, plan.currency,
       'Private planning notes for Lisbon, Sintra and Cascais.', '', '', '', '', plan.created_at
FROM tour_plans AS plan
JOIN travellers AS traveller ON traveller.traveller_id = plan.traveller_id
WHERE plan.plan_id = @tm_lisbon_plan_id
  AND NOT EXISTS (
    SELECT 1 FROM agent_plans AS existing
    WHERE existing.agent_id = @tm_agent_id
      AND (existing.created_at = plan.created_at OR existing.title = 'Lisbon and the Atlantic Coast (sample plan)')
  );

SET @tm_private_plan_id = IF(ROW_COUNT() = 1, LAST_INSERT_ID(), NULL);

INSERT INTO agent_plan_days (agent_plan_id, day_number, travel_date, city, summary)
SELECT @tm_private_plan_id, day_number, travel_date, city, summary
FROM tour_days WHERE plan_id = @tm_lisbon_plan_id AND @tm_private_plan_id IS NOT NULL;

INSERT INTO agent_plan_activities (agent_plan_day_id, start_time, title, location, notes, estimated_cost, currency)
SELECT private_day.agent_plan_day_id, activity.start_time, activity.title, activity.location,
       activity.notes, activity.estimated_cost, activity.currency
FROM tour_days AS itinerary_day
JOIN activities AS activity ON activity.day_id = itinerary_day.day_id
JOIN agent_plan_days AS private_day
  ON private_day.agent_plan_id = @tm_private_plan_id AND private_day.day_number = itinerary_day.day_number
WHERE itinerary_day.plan_id = @tm_lisbon_plan_id;

INSERT INTO agent_plan_flights
(agent_plan_id, outbound_route, return_route, departure_date, return_date, estimated_amount, currency, estimate_note)
SELECT @tm_private_plan_id, outbound_route, return_route, departure_date, return_date, estimated_amount, currency, estimate_note
FROM flight_estimates WHERE plan_id = @tm_lisbon_plan_id AND @tm_private_plan_id IS NOT NULL;

INSERT INTO agent_plan_costs (agent_plan_id, category, amount, currency, inclusion_note)
SELECT @tm_private_plan_id, category, amount, currency, inclusion_note
FROM trip_costs WHERE plan_id = @tm_lisbon_plan_id AND @tm_private_plan_id IS NOT NULL;

INSERT INTO agent_plan_videos (agent_plan_id, title, video_url, review_status)
SELECT @tm_private_plan_id, 'Lisbon Region tourism video', 'https://www.youtube.com/watch?v=KEFS8kwZLk0', 'Pending'
WHERE @tm_private_plan_id IS NOT NULL;

COMMIT;
DROP TEMPORARY TABLE tm_sample_proposals;
