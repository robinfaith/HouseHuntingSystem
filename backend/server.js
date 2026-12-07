// Load environment variables first
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const db = require('./db');
const authRoutes = require('./routes/auth');
const propertyRoutes = require('./routes/properties');

const app = express();
console.log('Property routes loaded:', propertyRoutes.stack.map(route => ({
    path: route.route?.path,
    methods: route.route?.methods
})));
app.use(cors({
    origin: 'https://househunting-frontend.onrender.com'
}));
app.use(express.json());
app.use((req, res, next) => {
    console.log('Incoming request:', req.method, req.url);
    next();
});
app.use(express.urlencoded({ extended: true }));
// Make uploaded property pictures and videos accessible
app.use('/uploads', express.static('uploads'));

// Authentication routes
app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);

// Home route
app.get('/', (req, res) => {
    res.send('HouseHunting Backend is running successfully!');
});

// Test database route
app.get('/api/test-db', (req, res) => {
    db.query('SELECT 1 AS result', (err, results) => {
        if (err) {
            return res.status(500).json({
                message: 'Database test failed'
            });
        }

        res.json({
            message: 'HouseHunting database is connected!',
            result: results[0].result
        });
    });
});

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`HouseHunting server running on http://localhost:${PORT}`);
});