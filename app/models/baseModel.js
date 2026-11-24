const db = require('../services/db');

class BaseModel {
    constructor(table, primaryKey, fields) {
        this.table = table;
        this.primaryKey = primaryKey;
        this.fields = fields;
    }

    async findAll(where = {}, orderBy = this.primaryKey) {
        const entries = Object.entries(where).filter(function(entry) {
            return (this.fields.includes(entry[0]) || entry[0] === this.primaryKey)
                && entry[1] !== undefined && entry[1] !== null;
        }, this);
        const conditions = entries.map(function(entry) { return `${entry[0]} = ?`; });
        const values = entries.map(function(entry) { return entry[1]; });
        const orderColumn = this.fields.includes(orderBy) || orderBy === this.primaryKey ? orderBy : this.primaryKey;
        const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        return db.query(`SELECT * FROM ${this.table} ${whereSql} ORDER BY ${orderColumn}`, values);
    }

    async findById(id) {
        const rows = await db.query(`SELECT * FROM ${this.table} WHERE ${this.primaryKey} = ? LIMIT 1`, [id]);
        return rows[0] || null;
    }

    async create(data) {
        const entries = Object.entries(data).filter(function(entry) {
            return this.fields.includes(entry[0]) && entry[1] !== undefined;
        }, this);
        if (!entries.length) throw new Error(`No valid fields supplied for ${this.table}.`);
        const columns = entries.map(function(entry) { return entry[0]; });
        const values = entries.map(function(entry) { return entry[1]; });
        const placeholders = columns.map(function() { return '?'; }).join(', ');
        const result = await db.query(
            `INSERT INTO ${this.table} (${columns.join(', ')}) VALUES (${placeholders})`,
            values
        );
        return result.insertId;
    }

    async update(id, data) {
        const entries = Object.entries(data).filter(function(entry) {
            return this.fields.includes(entry[0]) && entry[1] !== undefined;
        }, this);
        if (!entries.length) return false;
        const assignments = entries.map(function(entry) { return `${entry[0]} = ?`; });
        const values = entries.map(function(entry) { return entry[1]; });
        values.push(id);
        const result = await db.query(
            `UPDATE ${this.table} SET ${assignments.join(', ')} WHERE ${this.primaryKey} = ?`,
            values
        );
        return result.affectedRows > 0;
    }

    async delete(id) {
        const result = await db.query(`DELETE FROM ${this.table} WHERE ${this.primaryKey} = ?`, [id]);
        return result.affectedRows > 0;
    }
}

module.exports = { BaseModel };
