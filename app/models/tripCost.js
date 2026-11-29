const { BaseModel } = require('./baseModel');

class TripCost extends BaseModel {
    constructor() {
        super('trip_costs', 'cost_id', ['plan_id', 'category', 'amount', 'currency', 'inclusion_note']);
    }
}

module.exports = { TripCost };
