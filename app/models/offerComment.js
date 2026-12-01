const { BaseModel } = require('./baseModel');

class OfferComment extends BaseModel {
    constructor() {
        super('offer_comments', 'comment_id', [
            'plan_id', 'user_id', 'message', 'comment_status', 'created_at'
        ]);
    }
}

module.exports = { OfferComment };
