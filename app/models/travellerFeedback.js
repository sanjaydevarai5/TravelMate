const { BaseModel } = require('./baseModel');

class TravellerFeedback extends BaseModel {
    constructor() {
        super('traveller_feedback', 'feedback_id', [
            'plan_id', 'day_id', 'activity_id', 'message', 'feedback_status', 'submitted_at'
        ]);
    }
}

module.exports = { TravellerFeedback };
