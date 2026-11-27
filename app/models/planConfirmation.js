const { BaseModel } = require('./baseModel');

class PlanConfirmation extends BaseModel {
    constructor() {
        super('plan_confirmations', 'confirmation_id', [
            'plan_id', 'user_id', 'plan_version', 'status', 'confirmed_at', 'reviewed_by', 'reviewed_at'
        ]);
    }
}

module.exports = { PlanConfirmation };
