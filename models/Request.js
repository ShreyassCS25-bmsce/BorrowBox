
const mongoose = require('mongoose');

const requestSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    itemId: String,
    itemTitle: String,
    ownerId: String,
    borrowerId: String,
    borrowerName: String,
    borrowerPhone: String,
    borrowFrom: String,
    borrowTo: String,
    read: Boolean,
    status: String,
    message: String,
    createdAt: Date,
    processedAt: Date
}, {
    strict: false
});

module.exports = mongoose.model('Request', requestSchema, 'requests');
