const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const db = require('../db');
const { verifyToken, authorizeRole } = require('../middleware/authMiddleware');

const router = express.Router();
// Configure property media uploads
const storage = multer.diskStorage({
    destination: (req, file, callback) => {
    if (file.mimetype.startsWith('image/')) {
        callback(null, path.join(__dirname, '../uploads/images'));
    } else if (file.mimetype.startsWith('video/')) {
        callback(null, path.join(__dirname, '../uploads/videos'));
    } else if (
        file.originalname.toLowerCase().endsWith('.glb') ||
        file.originalname.toLowerCase().endsWith('.gltf')
    ) {
        callback(null, path.join(__dirname, '../uploads/3d-models'));
    } else {
        callback(new Error('Unsupported file type.'));
    }
},

    filename: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, crypto.randomUUID() + extension);
    }
});

const fileFilter = (req, file, callback) => {
    console.log('Uploaded file type:', file.mimetype);

    const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'video/mp4',
        'video/webm',
        'video/quicktime',
        'model/gltf-binary',
        'model/gltf+json',
        'application/octet-stream'
    ];

    const is3DModel =
        file.originalname.toLowerCase().endsWith('.glb') ||
        file.originalname.toLowerCase().endsWith('.gltf');

    if (allowedTypes.includes(file.mimetype) &&
        (file.mimetype.startsWith('image/') ||
         file.mimetype.startsWith('video/') ||
         is3DModel)) {
        callback(null, true);
    } else {
        callback(new Error(
            'Only JPG, PNG, WEBP, MP4, WEBM, GLB and GLTF files are allowed.'
        ));
    }
};
const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 100 * 1024 * 1024
    }
});

// Separate upload configuration for 3D models
const modelUpload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 200 * 1024 * 1024
    }
});

// 1. GET approved and available properties (public)
router.get('/', async (req, res) => {
    try {
        const [properties] = await db.promise().query(
            `SELECT * FROM properties
             WHERE approval_status = 'Approved'
             AND availability = 'Available'
             ORDER BY created_at DESC`
        );

        res.json(properties);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not retrieve properties.' });
    }
});

// 2. GET properties belonging to the logged-in landlord
router.get('/mine', verifyToken, authorizeRole('landlord'), async (req, res) => {
    try {
        const [properties] = await db.promise().query(
            'SELECT * FROM properties WHERE landlord_id = ?',
            [req.user.user_id]
        );

        res.json(properties);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not retrieve your properties.' });
    }
});

// 3. ADD a new property (landlord only)
router.post('/', verifyToken, authorizeRole('landlord'), async (req, res) => {
    try {
        const {
            property_name,
            location,
            property_type,
            price,
            description,
            latitude,
            longitude
        } = req.body;

        if (!property_name || !location || price === undefined ||
            price === null || price === '' || !Number.isFinite(Number(price)) ||
            Number(price) <= 0) {
            return res.status(400).json({
                message: 'Provide a property name, location and valid price.'
            });
        }

        const [result] = await db.promise().query(
            `INSERT INTO properties
            (landlord_id, property_name, location, property_type,
             price, description, latitude, longitude, approval_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
            [
                req.user.user_id,
                property_name,
                location,
                property_type || null,
                Number(price),
                description || null,
                latitude || null,
                longitude || null
            ]
        );

        res.status(201).json({
            message: 'Property submitted for admin approval.',
            property_id: result.insertId,
            approval_status: 'Pending'
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not add property.' });
    }
});

// 4. ADMIN: View properties awaiting approval
router.get('/admin/pending', verifyToken, authorizeRole('admin'), async (req, res) => {
    try {
        const [properties] = await db.promise().query(
            `SELECT * FROM properties
             WHERE approval_status = 'Pending'
             ORDER BY created_at ASC`
        );

        res.json(properties);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not retrieve pending properties.' });
    }
});

// 5. ADMIN: Approve or reject a property
router.patch('/:id/approval', verifyToken, authorizeRole('admin'), async (req, res) => {
    try {
        const { status } = req.body;

        if (!['Approved', 'Rejected'].includes(status)) {
            return res.status(400).json({
                message: 'Status must be Approved or Rejected.'
            });
        }

        const [result] = await db.promise().query(
            `UPDATE properties
             SET approval_status = ?
             WHERE property_id = ?`,
            [status, req.params.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Property not found.'
            });
        }

        res.json({
            message: `Property ${status.toLowerCase()} successfully.`,
            approval_status: status
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not update property approval.' });
    }
});

// 6. LANDLORD: Delete own property
router.delete('/:id', verifyToken, authorizeRole('landlord'), async (req, res) => {
    try {
        const [result] = await db.promise().query(
            `DELETE FROM properties
             WHERE property_id = ? AND landlord_id = ?`,
            [req.params.id, req.user.user_id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Property not found or you do not own it.'
            });
        }

        res.json({ message: 'Property deleted successfully.' });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not delete property.' });
    }
});

// 7. LANDLORD: Upload multiple property pictures and videos
router.post(
    '/:id/media',
    verifyToken,
    authorizeRole('landlord'),

    // Confirm that the property belongs to this landlord
    async (req, res, next) => {
        try {
            const [properties] = await db.promise().query(
                'SELECT property_id FROM properties WHERE property_id = ? AND landlord_id = ?',
                [req.params.id, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'Property not found or you do not own it.'
                });
            }

            next();
        } catch (error) {
            res.status(500).json({
                message: 'Could not verify property ownership.'
            });
        }
    },

    upload.array('media', 10),

    async (req, res) => {
        try {
            if (!req.files || req.files.length === 0) {
                return res.status(400).json({
                    message: 'Please select pictures or videos to upload.'
                });
            }

            for (const file of req.files) {
                const mediaType = file.mimetype.startsWith('image/')
                    ? 'image'
                    : 'video';

                const filePath = `/uploads/${mediaType === 'image' ? 'images' : 'videos'}/${file.filename}`;

                await db.promise().query(
                    `INSERT INTO property_media
                    (property_id, media_type, file_path)
                    VALUES (?, ?, ?)`,
                    [req.params.id, mediaType, filePath]
                );
            }

            res.status(201).json({
                message: 'Property media uploaded successfully!',
                uploadedFiles: req.files.length
            });

        } catch (error) {
            console.error('Upload error:', error);

            // Remove uploaded files if database saving fails
            if (req.files) {
                for (const file of req.files) {
                    fs.unlink(file.path, () => {});
                }
            }

            res.status(500).json({
                message: 'Could not save uploaded media.'
            });
        }
    }
);
// =====================================
// GET PROPERTY PHOTOS AND VIDEOS
// =====================================

router.get('/:id/media', async (req, res) => {
    try {
        const propertyId = req.params.id;

        const [media] = await db.promise().query(
            `SELECT media_id, property_id, media_type, file_path, is_cover
             FROM property_media
             WHERE property_id = ?`,
            [propertyId]
        );

        res.status(200).json({
            message: "Property media retrieved successfully.",
            media: media
        });

    } catch (error) {
        console.error("Media retrieval error:", error);

        res.status(500).json({
            message: "Could not retrieve property media."
        });
    }
});
router.post(
    '/:id/media',
    verifyToken,
    authorizeRole('landlord'),

    // Confirm that the property belongs to this landlord
    async (req, res, next) => {
        try {
            const [properties] = await db.promise().query(
                'SELECT property_id FROM properties WHERE property_id = ? AND landlord_id = ?',
                [req.params.id, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'Property not found or you do not own it.'
                });
            }

            next();
        } catch (error) {
            res.status(500).json({
                message: 'Could not verify property ownership.'
            });
        }
    },

    upload.array('media', 10),

    async (req, res) => {
        try {
            if (!req.files || req.files.length === 0) {
                return res.status(400).json({
                    message: 'Please select pictures or videos to upload.'
                });
            }

            for (const file of req.files) {
                const mediaType = file.mimetype.startsWith('image/')
                    ? 'image'
                    : 'video';

                const filePath = `/uploads/${mediaType === 'image' ? 'images' : 'videos'}/${file.filename}`;

                await db.promise().query(
                    `INSERT INTO property_media
                    (property_id, media_type, file_path)
                    VALUES (?, ?, ?)`,
                    [req.params.id, mediaType, filePath]
                );
            }

            res.status(201).json({
                message: 'Property media uploaded successfully!',
                uploadedFiles: req.files.length
            });

        } catch (error) {
            console.error('Upload error:', error);

            // Remove uploaded files if database saving fails
            if (req.files) {
                for (const file of req.files) {
                    fs.unlink(file.path, () => {});
                }
            }

            res.status(500).json({
                message: 'Could not save uploaded media.'
            });
        }
    }
);
// =====================================
// GET PROPERTY PHOTOS AND VIDEOS
// =====================================

router.get('/:id/media', async (req, res) => {
    try {
        const propertyId = req.params.id;

        const [media] = await db.promise().query(
            `SELECT media_id, property_id, media_type, file_path, is_cover
             FROM property_media
             WHERE property_id = ?`,
            [propertyId]
        );

        res.status(200).json({
            message: "Property media retrieved successfully.",
            media: media
        });

    } catch (error) {
        console.error("Media retrieval error:", error);

        res.status(500).json({
            message: "Could not retrieve property media."
        });
    }
});
// UPLOAD A 3D MODEL FOR A PROPERTY
router.post(
    '/:id/3d-models',
    verifyToken,
    authorizeRole('landlord'),

    // Confirm property ownership
    async (req, res, next) => {
        try {
            const [properties] = await db.promise().query(
                'SELECT property_id FROM properties WHERE property_id = ? AND landlord_id = ?',
                [req.params.id, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'Property not found or you do not own it.'
                });
            }

            next();

        } catch (error) {
            res.status(500).json({
                message: 'Could not verify property ownership.'
            });
        }
    },

    // Accept one 3D model
    modelUpload.single('model'),

    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    message: 'Please select a GLB or GLTF model.'
                });
            }

            const propertyId = req.params.id;

            const modelName =
                req.body.model_name || req.file.originalname;

            const modelPath =
                `3d-models/${req.file.filename}`;

            // Check whether this property already has a model
            const [existingModels] = await db.promise().query(
                'SELECT model_id, model_path FROM property_3d_models WHERE property_id = ?',
                [propertyId]
            );

            if (existingModels.length > 0) {
                await db.promise().query(
                    `UPDATE property_3d_models
                     SET model_name = ?, model_path = ?
                     WHERE model_id = ?`,
                    [
                        modelName,
                        modelPath,
                        existingModels[0].model_id
                    ]
                );

                // Delete the previous model file
                const oldPath = path.join(
                    __dirname,
                    '../uploads',
                    existingModels[0].model_path
                );

                fs.unlink(oldPath, () => {});

            } else {
                await db.promise().query(
                    `INSERT INTO property_3d_models
                    (property_id, model_name, model_path)
                    VALUES (?, ?, ?)`,
                    [propertyId, modelName, modelPath]
                );
            }

            res.status(201).json({
                message: '3D model uploaded successfully!',
                model_name: modelName,
                model_path: modelPath
            });

        } catch (error) {
            console.error('3D model upload error:', error);

            if (req.file) {
                fs.unlink(req.file.path, () => {});
            }

            res.status(500).json({
                message: 'Could not upload the 3D model.'
            });
        }
    }
);
// UPLOAD A 3D MODEL FOR A PROPERTY
router.post(
    '/:id/3d-models',
    verifyToken,
    authorizeRole('landlord'),

    // Confirm property ownership
    async (req, res, next) => {
        try {
            const [properties] = await db.promise().query(
                'SELECT property_id FROM properties WHERE property_id = ? AND landlord_id = ?',
                [req.params.id, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'Property not found or you do not own it.'
                });
            }

            next();

        } catch (error) {
            res.status(500).json({
                message: 'Could not verify property ownership.'
            });
        }
    },

    // Accept one 3D model
    modelUpload.single('model'),

    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    message: 'Please select a GLB or GLTF model.'
                });
            }

            const propertyId = req.params.id;

            const modelName =
                req.body.model_name || req.file.originalname;

            const modelPath =
                `3d-models/${req.file.filename}`;

            // Check whether this property already has a model
            const [existingModels] = await db.promise().query(
                'SELECT model_id, model_path FROM property_3d_models WHERE property_id = ?',
                [propertyId]
            );

            if (existingModels.length > 0) {
                await db.promise().query(
                    `UPDATE property_3d_models
                     SET model_name = ?, model_path = ?
                     WHERE model_id = ?`,
                    [
                        modelName,
                        modelPath,
                        existingModels[0].model_id
                    ]
                );

                // Delete the previous model file
                const oldPath = path.join(
                    __dirname,
                    '../uploads',
                    existingModels[0].model_path
                );

                fs.unlink(oldPath, () => {});

            } else {
                await db.promise().query(
                    `INSERT INTO property_3d_models
                    (property_id, model_name, model_path)
                    VALUES (?, ?, ?)`,
                    [propertyId, modelName, modelPath]
                );
            }

            res.status(201).json({
                message: '3D model uploaded successfully!',
                model_name: modelName,
                model_path: modelPath
            });

        } catch (error) {
            console.error('3D model upload error:', error);

            if (req.file) {
                fs.unlink(req.file.path, () => {});
            }

            res.status(500).json({
                message: 'Could not upload the 3D model.'
            });
        }
    }
);
// GET 3D MODEL FOR A PROPERTY
router.get('/:id/3d-models',async (req, res) => {
    console.log('3D MODEL ROUTE REACHED:', req.params.id);
    try {
        const propertyId = req.params.id;

        const [models] = await db.promise().query(
            `SELECT 
                m.model_id,
                m.property_id,
                m.model_name,
                m.model_path
             FROM property_3d_models m
             INNER JOIN properties p
                ON m.property_id = p.property_id
             WHERE m.property_id = ?
             AND p.approval_status = 'Approved'`,
            [propertyId]
        );

        if (models.length === 0) {
            return res.status(404).json({
                message: 'No 3D model found for this property.'
            });
        }

        res.json({
            message: '3D model retrieved successfully.',
            model: {
                ...models[0],
                model_url: `/uploads/${models[0].model_path}`
            }
        });

    } catch (error) {
        console.error('3D model retrieval error:', error);

        res.status(500).json({
            message: 'Failed to retrieve 3D model.' 
        });
    }
});
console.log('Property routes loaded:', router.stack.map(r => r.route?.path).filter(Boolean));
// CLIENT: Submit a property viewing request
router.post(
    '/viewing-requests',
    verifyToken,
    authorizeRole('client'),
    async (req, res) => {
        try {
            const {
                property_id,
                requested_date,
                message
            } = req.body;

            if (!property_id || !requested_date) {
                return res.status(400).json({
                    message: 'Property and viewing date/time are required.'
                });
            }

            const [properties] = await db.promise().query(
                `SELECT property_id FROM properties
                 WHERE property_id = ?
                 AND approval_status = 'Approved'
                 AND availability = 'Available'`,
                [property_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'This property is not available for viewing.'
                });
            }

            const [result] = await db.promise().query(
                `INSERT INTO viewing_requests
                 (property_id, client_id, requested_date, message)
                 VALUES (?, ?, ?, ?)`,
                [
                    property_id,
                    req.user.user_id,
                    requested_date,
                    message || null
                ]
            );

            res.status(201).json({
                message: 'Viewing request submitted successfully.',
                request_id: result.insertId,
                request_status: 'Pending'
            });

        } catch (error) {
            console.error('Viewing request error:', error);

            res.status(500).json({
                message: 'Could not submit viewing request.'
            });
        }
    }
);
// ========================================
// LANDLORD: VIEW CLIENT VIEWING REQUESTS
// ========================================

router.get(
    '/viewing-requests/landlord',
    verifyToken,
    authorizeRole('landlord'),
    async (req, res) => {
        try {

            const [requests] = await db.promise().query(
                `SELECT
                    vr.request_id,
                    vr.property_id,
                    vr.requested_date,
                    vr.message,
                    vr.request_status,
                    vr.created_at,
                    p.property_name,
                    u.full_name AS client_name,
                    u.phone AS client_phone
                 FROM viewing_requests vr
                 JOIN properties p
                    ON vr.property_id = p.property_id
                 JOIN users u
                    ON vr.client_id = u.user_id
                 WHERE p.landlord_id = ?
                 ORDER BY vr.created_at DESC`,
                [req.user.user_id]
            );

            res.json(requests);

        } catch (error) {

            console.error('Viewing requests error:', error);

            res.status(500).json({
                message: 'Could not retrieve viewing requests.'
            });

        }
    }
);


// ========================================
// LANDLORD: ACCEPT OR REJECT VIEWING REQUEST
// ========================================

router.patch(
    '/viewing-requests/:requestId/status',
    verifyToken,
    authorizeRole('landlord'),
    async (req, res) => {
        try {

            const { status } = req.body;
            const requestId = req.params.requestId;

            if (!['Accepted', 'Rejected'].includes(status)) {
                return res.status(400).json({
                    message: 'Status must be Accepted or Rejected.'
                });
            }

            const [result] = await db.promise().query(
                `UPDATE viewing_requests vr
                 JOIN properties p
                    ON vr.property_id = p.property_id
                 SET vr.request_status = ?
                 WHERE vr.request_id = ?
                 AND p.landlord_id = ?`,
                [status, requestId, req.user.user_id]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: 'Viewing request not found.'
                });
            }

            res.json({
                message: 'Viewing request ' +
                    status.toLowerCase() + ' successfully.'
            });

        } catch (error) {

            console.error('Viewing request update error:', error);

            res.status(500).json({
                message: 'Could not update viewing request.'
            });

        }
    }
);
// =====================================
// CLIENT: VIEW MY VIEWING REQUESTS
// =====================================

router.get(
    '/my-viewing-requests',
    verifyToken,
    authorizeRole('client'),
    async (req, res) => {

        try {

            const [requests] = await db.promise().query(
                `SELECT
                    vr.request_id,
                    vr.property_id,
                    p.property_name,
                    p.location,
                    vr.requested_date,
                    vr.message,
                    vr.request_status,
                    vr.created_at
                 FROM viewing_requests vr
                 INNER JOIN properties p
                    ON vr.property_id = p.property_id
                 WHERE vr.client_id = ?
                 ORDER BY vr.created_at DESC`,
                [req.user.user_id]
            );

            res.json({
                message: 'Your viewing requests retrieved successfully.',
                requests: requests
            });

        } catch (error) {

            console.error('Client viewing requests error:', error);

            res.status(500).json({
                message: 'Could not retrieve your viewing requests.'
            });

        }
    }
);
// =====================================
// ADMIN: GET ALL REGISTERED USERS
// =====================================

router.get(
    '/admin/users',
    verifyToken,
    authorizeRole('admin'),
    async (req, res) => {
        try {

            const [users] = await db.promise().query(
                `SELECT user_id, full_name, email, phone, role
                 FROM users
                 ORDER BY user_id DESC`
            );

            res.json(users);

        } catch (error) {

            console.error("Get users error:", error);

            res.status(500).json({
                message: "Failed to retrieve users"
            });

        }
    }
);
// =====================================
// ADMIN: DELETE A USER
// =====================================

router.delete(
    '/admin/users/:id',
    verifyToken,
    authorizeRole('admin'),
    async (req, res) => {
        try {

            const userId = req.params.id;

            // Prevent deleting the currently logged-in administrator
            if (Number(userId) === Number(req.user.user_id)) {
                return res.status(400).json({
                    message: "You cannot delete your own account."
                });
            }

            // Only client and landlord accounts can be deleted
            const [result] = await db.promise().query(
                `DELETE FROM users
                 WHERE user_id = ?
                 AND role IN ('client', 'landlord')`,
                [userId]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "User not found or cannot be deleted."
                });
            }

            res.json({
                message: "User deleted successfully."
            });

        } catch (error) {

            console.error("Delete user error:", error);

            res.status(500).json({
                message: "Unable to delete user. They may have related records."
            });

        }
    }
);
// =====================================
// LANDLORD: EDIT PROPERTY DETAILS
// =====================================

router.patch('/:id', verifyToken, authorizeRole('landlord'), async (req, res) => {
    try {

        const propertyId = req.params.id;
        const landlordId = req.user.user_id;

        // Check that this property belongs to the logged-in landlord
        const [properties] = await db.promise().query(
            `SELECT property_id FROM properties
             WHERE property_id = ? AND landlord_id = ?`,
            [propertyId, landlordId]
        );

        if (properties.length === 0) {
            return res.status(404).json({
                message: "Property not found or you do not own it."
            });
        }

        // Only allow these property fields to be updated
        const allowedFields = [
            "property_name",
            "location",
            "property_type",
            "price",
            "description",
            "latitude",
            "longitude"
        ];

        const updates = [];
        const values = [];

        allowedFields.forEach(function(field) {
            if (req.body[field] !== undefined) {
                updates.push(`${field} = ?`);
                values.push(req.body[field]);
            }
        });

        if (updates.length === 0) {
            return res.status(400).json({
                message: "No property details were provided."
            });
        }

        values.push(propertyId, landlordId);

        await db.promise().query(
            `UPDATE properties
             SET ${updates.join(", ")}
             WHERE property_id = ? AND landlord_id = ?`,
            values
        );

        res.json({
            message: "Property details updated successfully."
        });

    } catch (error) {

        console.error("Edit property error:", error);

        res.status(500).json({
            message: "Failed to update property details."
        });

    }
});
// =====================================
// LANDLORD: UPDATE PROPERTY AVAILABILITY
// =====================================

router.patch(
    '/:id/availability',
    verifyToken,
    authorizeRole('landlord'),
    async (req, res) => {
        try {

            const propertyId = req.params.id;
            const landlordId = req.user.user_id;
            const availability = req.body.availability;

            // Validate availability
            if (!['Available', 'Occupied'].includes(availability)) {
                return res.status(400).json({
                    message: "Availability must be Available or Occupied."
                });
            }

            // Update only the landlord's own property
            const [result] = await db.promise().query(
                `UPDATE properties
                 SET availability = ?
                 WHERE property_id = ? AND landlord_id = ?`,
                [availability, propertyId, landlordId]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Property not found or you do not own it."
                });
            }

            res.json({
                message: "Property availability updated successfully.",
                availability: availability
            });

        } catch (error) {

            console.error("Update availability error:", error);

            res.status(500).json({
                message: "Failed to update property availability."
            });

        }
    }
);
// =====================================
// SET PROPERTY COVER PHOTO
// =====================================

router.patch(
    '/:id/media/:mediaId/cover',
    verifyToken,
    authorizeRole('landlord'),
    async (req, res) => {

        try {

            const propertyId = req.params.id;
            const mediaId = req.params.mediaId;

            // Verify property ownership
            const [properties] = await db.promise().query(
                `SELECT property_id
                 FROM properties
                 WHERE property_id = ?
                 AND landlord_id = ?`,
                [propertyId, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: 'Property not found or you do not own it.'
                });
            }

            // Verify that the selected media is an image
            // belonging to this property
            const [media] = await db.promise().query(
                `SELECT media_id
                 FROM property_media
                 WHERE media_id = ?
                 AND property_id = ?
                 AND media_type = 'image'`,
                [mediaId, propertyId]
            );

            if (media.length === 0) {
                return res.status(404).json({
                    message: 'Selected property photo was not found.'
                });
            }

            // Select the new cover and unselect the old one
            await db.promise().query(
                `UPDATE property_media
                 SET is_cover = CASE
                     WHEN media_id = ? THEN 1
                     ELSE 0
                 END
                 WHERE property_id = ?`,
                [mediaId, propertyId]
            );

            res.json({
                message: 'Property cover photo updated successfully!'
            });

        } catch (error) {

            console.error('Cover photo update error:', error);

            res.status(500).json({
                message: 'Could not update property cover photo.'
            });
        }
    }
);
// =====================================
// DELETE INDIVIDUAL PROPERTY PHOTO
// =====================================

router.delete(
    '/:id/media/:mediaId',
    verifyToken,
    authorizeRole('landlord'),

    async (req, res) => {
        try {
            console.log("DELETE MEDIA ROUTE REACHED");

            const propertyId = req.params.id;
            const mediaId = req.params.mediaId;

            // Verify property ownership
            const [properties] = await db.promise().query(
                `SELECT property_id
                 FROM properties
                 WHERE property_id = ?
                 AND landlord_id = ?`,
                [propertyId, req.user.user_id]
            );

            if (properties.length === 0) {
                return res.status(404).json({
                    message: "Property not found or you do not own it."
                });
            }

            // Find selected media
            const [media] = await db.promise().query(
                `SELECT media_id, media_type, file_path, is_cover
                 FROM property_media
                 WHERE media_id = ?
                 AND property_id = ?`,
                [mediaId, propertyId]
            );

            if (media.length === 0) {
                return res.status(404).json({
                    message: "Photo not found."
                });
            }

            const selectedMedia = media[0];

            // Delete database record
            await db.promise().query(
                `DELETE FROM property_media
                 WHERE media_id = ?
                 AND property_id = ?`,
                [mediaId, propertyId]
            );

            // Select another cover photo if necessary
            if (
                selectedMedia.media_type === "image" &&
                Number(selectedMedia.is_cover) === 1
            ) {
                const [remainingPhotos] = await db.promise().query(
                    `SELECT media_id
                     FROM property_media
                     WHERE property_id = ?
                     AND media_type = 'image'
                     ORDER BY media_id DESC
                     LIMIT 1`,
                    [propertyId]
                );

                if (remainingPhotos.length > 0) {
                    await db.promise().query(
                        `UPDATE property_media
                         SET is_cover = 1
                         WHERE media_id = ?`,
                        [remainingPhotos[0].media_id]
                    );
                }
            }

            // Delete uploaded file
            const fileName = path.basename(selectedMedia.file_path);

            const folder = selectedMedia.media_type === "image"
                ? "images"
                : "videos";

            const filePath = path.join(
                __dirname,
                "../uploads",
                folder,
                fileName
            );

            fs.unlink(filePath, (error) => {
                if (error && error.code !== "ENOENT") {
                    console.error("File deletion error:", error);
                }
            });

            res.json({
                message: "Photo deleted successfully."
            });

        } catch (error) {
            console.error("Photo deletion error:", error);

            res.status(500).json({
                message: "Could not delete photo."
            });
        }
    }
);
module.exports = router;