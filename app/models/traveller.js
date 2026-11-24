const { BaseModel } = require('./baseModel');

class Traveller extends BaseModel {
    constructor() {
        super('travellers', 'traveller_id', ['display_name', 'party_size', 'user_id']);
    }
}

module.exports = { Traveller };
