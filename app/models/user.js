const db = require('../services/db');
const bcrypt = require("bcryptjs");

class User {
    id;
    email;
    username;
    password;
    role;
    phone;
    createdAt;

    constructor(email, username = null, role = 'traveller', phone = null) {
        this.id = null;
        this.email = email;
        this.username = username;
        this.password = null;
        this.role = role;
        this.phone = phone;
        this.createdAt = null;
    }

    async getIdFromEmail() {
        const sql = "SELECT user_id, username, role, phone, created_at FROM Users WHERE email = ?";
        const result = await db.query(sql, [this.email]);
        if (result.length > 0) {
            const account = result[0];
            this.id = account.user_id;
            this.username = account.username;
            this.role = account.role;
            this.phone = account.phone;
            this.createdAt = account.created_at;
            return this.id;
        } else {
            return false;
        }
    }

    async setUserPassword(password) {
        const pw = await bcrypt.hash(password, 10);
        const sql = "UPDATE Users SET password = ? WHERE user_id = ?";
        await db.query(sql, [pw, this.id]);
        return true;
    }

    async addUser(password) {
        const pw = await bcrypt.hash(password, 10);
        const sql = "INSERT INTO Users (username, email, password, role, phone) VALUES (?, ?, ?, ?, ?)";
        const result = await db.query(sql, [this.username, this.email, pw, this.role, this.phone]);
        this.id = result.insertId;
        this.password = pw;
        return true;
    }

    async authenticate(submittedPassword) {
        const sql = "SELECT password, username, role, phone, created_at FROM Users WHERE user_id = ?";
        const result = await db.query(sql, [this.id]);
        if (result.length === 0) return false;

        const match = await bcrypt.compare(submittedPassword, result[0].password);
        if (match) {
            this.password = result[0].password;
            this.username = result[0].username;
            this.role = result[0].role;
            this.phone = result[0].phone;
            this.createdAt = result[0].created_at;
        }
        return match;
    }
}

module.exports = { User };
