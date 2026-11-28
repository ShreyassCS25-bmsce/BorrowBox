
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const {
    connectDB,
    User,
    Item,
    Request,
    Question
} = require('./database');

async function migrate() {
    try {
        const filePath = path.join(__dirname, 'data', 'db.json');

        if (!fs.existsSync(filePath)) {
            throw new Error('data/db.json was not found.');
        }

        const db = JSON.parse(fs.readFileSync(filePath, 'utf8'));

        await connectDB();

        const collections = [
            { name: 'users', model: User, records: db.users || [] },
            { name: 'items', model: Item, records: db.items || [] },
            { name: 'requests', model: Request, records: db.requests || [] },
            { name: 'questions', model: Question, records: db.questions || [] }
        ];

        for (const collection of collections) {
            const operations = collection.records.map(record => ({
                replaceOne: {
                    filter: { id: record.id },
                    replacement: record,
                    upsert: true
                }
            }));

            if (operations.length > 0) {
                await collection.model.bulkWrite(operations);
            }

            console.log(
                `${collection.name}: ${collection.records.length} records migrated`
            );
        }

        console.log('Data migration completed successfully!');
    } catch (error) {
        console.error('Migration failed:', error.message);
        process.exitCode = 1;
    } finally {
        const mongoose = require('mongoose');
        await mongoose.disconnect();
    }
}

migrate();
