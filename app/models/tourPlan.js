const { BaseModel } = require('./baseModel');
const db = require('../services/db');

class TourPlan extends BaseModel {
    constructor() {
        super('tour_plans', 'plan_id', [
            'reference_code', 'title', 'destination', 'origin', 'start_date', 'end_date',
            'status', 'version', 'estimated_total', 'currency', 'traveller_id', 'agent_id', 'created_at', 'updated_at'
        ]);
    }

    async findByReference(referenceCode) {
        const rows = await db.query(
            'SELECT * FROM tour_plans WHERE reference_code = ? LIMIT 1', [referenceCode]
        );
        return rows[0] || null;
    }
}

module.exports = { TourPlan };
