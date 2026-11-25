const { BaseModel } = require('./baseModel');

class TourDay extends BaseModel {
    constructor() {
        super('tour_days', 'day_id', ['plan_id', 'day_number', 'travel_date', 'city', 'summary']);
    }
}

module.exports = { TourDay };
