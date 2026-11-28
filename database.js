
require('dotenv').config();
const mongoose = require('mongoose');

const User = require('./models/User');
const Item = require('./models/Item');
const Request = require('./models/Request');
const Question = require('./models/Question');

async function connectDB() {
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 10000
        });

        console.log('MongoDB connected successfully!');
    } catch (error) {
        console.error('MongoDB connection failed:', error.message);
        process.exit(1);
    }
}


async function readDB() {
    const [users, items, requests, questions] = await Promise.all([
        User.find().lean(),
        Item.find().lean(),
        Request.find().lean(),
        Question.find().lean()
    ]);

    function normalizeDates(records) {
        return records.map(record => {
            for (const key of ['createdAt', 'lastLoginAt', 'processedAt']) {
                if (record[key] instanceof Date) {
                    record[key] = record[key].toISOString();
                }
            }
            return record;
        });
    }

    return {
        users: normalizeDates(users),
        items: normalizeDates(items),
        requests: normalizeDates(requests),
        questions: normalizeDates(questions)
    };
}

async function writeDB(db) {
    const collections = [
        { model: User, records: db.users || [] },
        { model: Item, records: db.items || [] },
        { model: Request, records: db.requests || [] },
        { model: Question, records: db.questions || [] }
    ];

    for (const { model, records } of collections) {
        const operations = records.map(record => ({
            replaceOne: {
                filter: { id: record.id },
                replacement: record,
                upsert: true
            }
        }));

        if (operations.length) {
            await model.bulkWrite(operations);
        }

        const ids = records.map(record => record.id);
        await model.deleteMany({ id: { $nin: ids } });
    }
}

module.exports = {
    connectDB,
    readDB,
    writeDB,
    User,
    Item,
    Request,
    Question
};
