const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');

const router = express.Router();

// USER REGISTRATION
router.post('/register', async (req, res) => {
    try {
        const { full_name, email, password, phone, role } = req.body;

        // Check required fields
        if (!full_name || !email || !password) {
            return res.status(400).json({
                message: 'Please provide your name, email and password.'
            });
        }

        // Only clients and landlords can register publicly
        if (role && !['client', 'landlord'].includes(role)) {
            return res.status(403).json({
                message: 'Invalid registration role.'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: 'Password must contain at least 8 characters.'
            });
        }

        // Check if email already exists
        const [existingUsers] = await db.promise().query(
            'SELECT user_id FROM users WHERE email = ?',
            [email]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                message: 'This email is already registered.'
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Save user
        const [result] = await db.promise().query(
            `INSERT INTO users 
            (full_name, email, password_hash, phone, role)
            VALUES (?, ?, ?, ?, ?)`,
            [
                full_name,
                email,
                hashedPassword,
                phone || null,
                role || 'client'
            ]
        );

        res.status(201).json({
            message: 'Registration successful!',
            user: {
                user_id: result.insertId,
                full_name,
                email,
                role: role || 'client'
            }
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({
            message: 'Registration failed.'
        });
    }
});

// USER LOGIN
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: 'Please enter your email and password.'
            });
        }

        const [users] = await db.promise().query(
            'SELECT * FROM users WHERE email = ?',
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        const user = users[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        const token = require('jsonwebtoken').sign(
            {
                user_id: user.user_id,
                role: user.role
            },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        res.json({
            message: 'Login successful!',
            token,
            user: {
                user_id: user.user_id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            message: 'Login failed.'
        });
    }
});

module.exports = router;