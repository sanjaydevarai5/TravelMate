-- Run once against a database created from the Sprint 3 sd2-db.sql schema.
-- This preserves existing trip records while enabling account-linked CRUD.

SET NAMES utf8mb4;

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

-- Drop dependent keys before enabling generated IDs on the referenced tables.
ALTER TABLE tour_plans
  DROP FOREIGN KEY fk_tour_plans_traveller,
  DROP FOREIGN KEY fk_tour_plans_agent;
ALTER TABLE tour_days DROP FOREIGN KEY fk_tour_days_plan;
ALTER TABLE activities DROP FOREIGN KEY fk_activities_day;
ALTER TABLE flight_estimates DROP FOREIGN KEY fk_flight_estimates_plan;
ALTER TABLE trip_costs DROP FOREIGN KEY fk_trip_costs_plan;
ALTER TABLE travel_videos DROP FOREIGN KEY fk_travel_videos_plan;
ALTER TABLE traveller_feedback DROP FOREIGN KEY fk_traveller_feedback_plan;

ALTER TABLE travel_agents
  MODIFY agent_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD COLUMN user_id INT UNSIGNED NULL,
  ADD UNIQUE KEY uq_travel_agents_user (user_id),
  ADD CONSTRAINT fk_travel_agents_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id) ON DELETE SET NULL;

ALTER TABLE travellers
  MODIFY traveller_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD COLUMN user_id INT UNSIGNED NULL,
  ADD UNIQUE KEY uq_travellers_user (user_id),
  ADD CONSTRAINT fk_travellers_user FOREIGN KEY (user_id)
    REFERENCES Users (user_id) ON DELETE SET NULL;

ALTER TABLE tour_plans
  MODIFY plan_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 1;
ALTER TABLE tour_days MODIFY day_id INT UNSIGNED NOT NULL AUTO_INCREMENT;
ALTER TABLE activities MODIFY activity_id INT UNSIGNED NOT NULL AUTO_INCREMENT;
ALTER TABLE flight_estimates MODIFY flight_id INT UNSIGNED NOT NULL AUTO_INCREMENT;
ALTER TABLE trip_costs MODIFY cost_id INT UNSIGNED NOT NULL AUTO_INCREMENT;
ALTER TABLE travel_videos MODIFY video_id INT UNSIGNED NOT NULL AUTO_INCREMENT;
ALTER TABLE traveller_feedback MODIFY feedback_id INT UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE tour_plans
  ADD CONSTRAINT fk_tour_plans_traveller FOREIGN KEY (traveller_id)
    REFERENCES travellers (traveller_id),
  ADD CONSTRAINT fk_tour_plans_agent FOREIGN KEY (agent_id)
    REFERENCES travel_agents (agent_id);
ALTER TABLE tour_days
  ADD CONSTRAINT fk_tour_days_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE;
ALTER TABLE activities
  ADD CONSTRAINT fk_activities_day FOREIGN KEY (day_id)
    REFERENCES tour_days (day_id) ON DELETE CASCADE;
ALTER TABLE flight_estimates
  ADD CONSTRAINT fk_flight_estimates_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE;
ALTER TABLE trip_costs
  ADD CONSTRAINT fk_trip_costs_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE;
ALTER TABLE travel_videos
  ADD CONSTRAINT fk_travel_videos_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE;
ALTER TABLE traveller_feedback
  ADD CONSTRAINT fk_traveller_feedback_plan FOREIGN KEY (plan_id)
    REFERENCES tour_plans (plan_id) ON DELETE CASCADE;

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
