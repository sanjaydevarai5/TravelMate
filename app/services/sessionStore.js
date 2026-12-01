const { Store } = require('express-session');
const db = require('./db');

let tableReady;

function querySessions(sql, params) {
    if (!tableReady) {
        // Share initialization across requests and retry if MySQL is unavailable.
        tableReady = db.query(`CREATE TABLE IF NOT EXISTS travelmate_sessions (
            session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
            expires_at BIGINT UNSIGNED NOT NULL,
            session_data MEDIUMTEXT CHARACTER SET utf8mb4 NOT NULL,
            INDEX idx_session_expiry (expires_at)
        ) ENGINE=InnoDB`, []).catch(function(error) {
            tableReady = undefined;
            throw error;
        });
    }
    return tableReady.then(function() { return db.query(sql, params); });
}

class MySqlSessionStore extends Store {
    constructor() {
        super();
        setInterval(function() {
            if (!tableReady) return;
            querySessions('DELETE FROM travelmate_sessions WHERE expires_at <= ?', [Date.now()])
                .catch(function(error) {
                    console.error('Session cleanup failed:', error.message);
                });
        }, 15 * 60 * 1000).unref();
    }

    get(id, callback) {
        querySessions('SELECT session_data FROM travelmate_sessions WHERE session_id = ? AND expires_at > ?',
            [id, Date.now()]).then(function(rows) {
            return rows.length ? JSON.parse(rows[0].session_data) : null;
        }).then(function(data) { callback(null, data); }, callback);
    }

    set(id, data, callback) {
        const expiresAt = data.cookie.expires.getTime();
        const serialized = JSON.stringify(data);
        querySessions(`INSERT INTO travelmate_sessions (session_id, expires_at, session_data) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE expires_at = ?, session_data = ?`,
        [id, expiresAt, serialized, expiresAt, serialized]).then(function() { callback(null); }, callback);
    }

    destroy(id, callback) {
        querySessions('DELETE FROM travelmate_sessions WHERE session_id = ?', [id])
            .then(function() { callback(null); }, callback);
    }
}

module.exports = MySqlSessionStore;
