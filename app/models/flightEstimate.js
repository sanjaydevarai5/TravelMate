const { BaseModel } = require('./baseModel');

class FlightEstimate extends BaseModel {
    constructor() {
        super('flight_estimates', 'flight_id', [
            'plan_id', 'outbound_route', 'return_route', 'departure_date', 'return_date',
            'estimated_amount', 'currency', 'estimate_note'
        ]);
    }
}

module.exports = { FlightEstimate };
