const { BaseModel } = require('./baseModel');

class Activity extends BaseModel {
    constructor() {
        super('activities', 'activity_id', [
            'day_id', 'start_time', 'title', 'location', 'notes', 'estimated_cost', 'currency'
        ]);
    }
}

module.exports = { Activity };
