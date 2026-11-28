
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    username: {
        type: String,
        required: true
    },
    name: String,
    phone: String,
    role: String,
    salt: String,
    hash: String,
    createdAt: Date,
    lastLoginAt: Date
}, {
    strict: false
});

module.exports = mongoose.model('User', userSchema, 'users');
