const { BaseModel } = require('./baseModel');

class TravelVideo extends BaseModel {
    constructor() {
        super('travel_videos', 'video_id', ['plan_id', 'title', 'video_url', 'review_status']);
    }
}

module.exports = { TravelVideo };
