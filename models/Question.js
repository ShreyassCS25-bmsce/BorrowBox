
const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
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
    message: String,
    createdAt: Date,
    read: Boolean
}, {
    strict: false
});

module.exports = mongoose.model('Question', questionSchema, 'questions');
