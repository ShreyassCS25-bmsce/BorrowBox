
const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    title: String,
    category: String,
    description: String,
    price: Number,
    location: String,
    image: String,
    kind: String,
    availableFrom: String,
    availableUntil: String,
    ownerId: String,
    ownerName: String,
    createdAt: Date,

    // Additional fields used by card offers
    bank: String,
    discount: String,
    offerDetails: String,
    validUntil: String
}, {
    strict: false
});

module.exports = mongoose.model('Item', itemSchema, 'items');
