const { BaseModel } = require('./baseModel');

class TravelAgent extends BaseModel {
    constructor() {
        super('travel_agents', 'agent_id', ['display_name', 'speciality', 'user_id']);
    }
}

module.exports = { TravelAgent };
