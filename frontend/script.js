// ========================================
// HOUSEHUNTING.COM - MAIN JAVASCRIPT
// ========================================

// API address
const API_URL = "http://https://househunting-api-c2ms.onrender.com/api";

// ========================================
// 1. GLOBAL VARIABLES
// ========================================

let properties = [];
let propertyMap = null;
let mainMap = null;
let propertyMarkers = null;
let selectedProperty = null;

// HTML elements
const propertyContainer =
    document.getElementById("propertyContainer");

const searchButton =
    document.getElementById("searchButton");

const locationSearch =
    document.getElementById("locationSearch");

const houseType =
    document.getElementById("houseType");

const maxPrice =
    document.getElementById("maxPrice");


// ========================================
// 2. AUTHENTICATION AND USER ROLES
// ========================================

function getToken() {
    return localStorage.getItem("token");
}

function getUserRole() {
    return localStorage.getItem("userRole");
}

function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("userRole");

    updateRoleInterface(null);

    alert("You have logged out successfully.");

    window.location.reload();
}

function updateRoleInterface(role) {

    const landlordNavItem =
        document.getElementById("landlordNavItem");

    const footerListProperty =
        document.getElementById("footerListProperty");

    const loginLink =
        document.getElementById("loginLink");

    const registerLink =
        document.getElementById("registerLink");

    const navButtons =
        document.querySelector(".nav-buttons");

    const loggedIn = Boolean(getToken());

    if (landlordNavItem) {
        landlordNavItem.style.display =
            loggedIn && role === "landlord"
                ? "list-item" : "none";
    }

    if (footerListProperty) {
        footerListProperty.style.display =
            loggedIn && role === "landlord"
                ? "inline-block" : "none";
    }

    if (loginLink) {
        loginLink.style.display =
            loggedIn ? "none" : "inline-block";
    }

    if (registerLink) {
        registerLink.style.display =
            loggedIn ? "none" : "inline-block";
    }

    // Create logout button when a user is logged in
    let logoutButton =
        document.getElementById("logoutButton");

    if (loggedIn && navButtons) {

        if (!logoutButton) {
            logoutButton = document.createElement("button");

            logoutButton.id = "logoutButton";
            logoutButton.textContent = "Logout";
            logoutButton.className = "login-btn";

            logoutButton.addEventListener("click", logout);

            navButtons.appendChild(logoutButton);
        }

        logoutButton.style.display = "inline-block";

    } else if (logoutButton) {
        logoutButton.style.display = "none";
    }
}

// Restore saved role when website opens
updateRoleInterface(getUserRole());


// ========================================
// 3. HELPER FUNCTIONS
// ========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function(character) {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];
    });
}

async function handleUnauthorized(response) {
    if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("token");
        localStorage.removeItem("userRole");

        updateRoleInterface(null);
    }
}

function getAreaCoordinates(location) {

    const coordinates = {
        "Kisii Town": [-0.681737, 34.766665],
        "Nyamache": [-0.855080, 34.828520],
        "Ogembo": [-0.799570, 34.725030],
        "Keroka": [-0.777230, 34.946210]
    };

    return coordinates[location] ||
        coordinates["Kisii Town"];
}


// ========================================
// 4. MAIN GPS MAP
// ========================================

if (document.getElementById("map") && window.L) {

    mainMap = L.map("map").setView(
        [-0.681737, 34.766665],
        11
    );

    L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        {
            attribution: "Tiles &copy; Esri"
        }
    ).addTo(mainMap);

    propertyMarkers = L.layerGroup().addTo(mainMap);
}


// ========================================
// 5. ADD PROPERTY MARKERS
// ========================================

function addPropertyMarker(property) {

    if (!mainMap || !propertyMarkers) return;

    if (property.availability !== "Available") return;

    const coordinates =
        property.latitude != null &&
        property.longitude != null
            ? [
                Number(property.latitude),
                Number(property.longitude)
            ]
            : getAreaCoordinates(property.location);

    const marker = L.marker(coordinates)
        .addTo(propertyMarkers);

    marker.bindPopup(
        "<strong>" + escapeHTML(property.name) + "</strong><br>" +
        "Location: " + escapeHTML(property.location) + "<br>" +
        "Type: " + escapeHTML(property.type) + "<br>" +
        "Rent: KSh " + Number(property.price).toLocaleString() +
        " / month<br><br>" +
        "<button onclick='viewPropertyById(" +
        Number(property.property_id) +
        ")'>View Details</button>"
    );
}

function refreshPropertyMarkers() {

    if (!propertyMarkers) return;

    propertyMarkers.clearLayers();

    properties.forEach(function(property) {
        addPropertyMarker(property);
    });
}


// ========================================
// 6. LOAD PROPERTIES FROM MYSQL
// ========================================

async function loadProperties() {

    try {

        const response = await fetch(
            API_URL + "/properties"
        );

        if (!response.ok) {
            throw new Error("Could not load properties.");
        }

        const data = await response.json();

        properties = data.map(function(property) {

            return {
                ...property,
                name: property.property_name,
                type: property.property_type,
                image: property.image || "",
                amenities:
                    property.description ||
                    "No description available",
                property_id: property.property_id
            };

        });

        displayProperties(properties);

        refreshPropertyMarkers();

        console.log(
            "Database properties loaded:",
            properties
        );

    } catch (error) {

        console.error("Property loading error:", error);

        if (propertyContainer) {
            propertyContainer.innerHTML =
                "Unable to load properties. Please try again.";
        }
    }
}


// ========================================
// 7. DISPLAY PROPERTY CARDS
// ========================================

function displayProperties(propertyList) {

    if (!propertyContainer) return;

    propertyContainer.innerHTML = "";

    if (propertyList.length === 0) {
        propertyContainer.innerHTML =
            "<p>No available properties found.</p>";

        return;
    }

    propertyList.forEach(function(property) {

        const card = document.createElement("div");
        card.className = "property-card";

        // PROPERTY IMAGE
        const imageContainer = document.createElement("div");
        imageContainer.className = "property-image";

        const propertyImage = document.createElement("img");
        propertyImage.alt = escapeHTML(property.name);

        // Keep the existing image as a fallback
        if (property.image) {
            propertyImage.src = property.image;
        }

        imageContainer.appendChild(propertyImage);

        card.innerHTML = `
            <div class="property-info">

                <h3>${escapeHTML(property.name)}</h3>

                <p>📍 ${escapeHTML(property.location)}</p>

                <p>🏠 ${escapeHTML(property.type)}</p>

                <p class="availability">
                    🟢 Available
                </p>

                <p class="price">
                    KSh ${Number(property.price).toLocaleString()}
                    / month
                </p>

                <button class="view-button"
                    onclick="viewPropertyById(${Number(property.property_id)})">
                    View Details
                </button>

            </div>
        `;

        card.insertBefore(imageContainer, card.firstChild);

        propertyContainer.appendChild(card);

        // RETRIEVE THE LANDLORD'S SELECTED COVER PHOTO
        fetch(
            "http://https://househunting-api-c2ms.onrender.com/api/properties/" +
            property.property_id + "/media"
        )
        .then(function(response) {
            if (!response.ok) {
                throw new Error("Could not retrieve property photos.");
            }

            return response.json();
        })
        .then(function(data) {

            const photos = data.media || [];

            const coverPhoto = photos.find(function(photo) {
                return photo.media_type === "image" &&
                       Number(photo.is_cover) === 1;
            });

            if (coverPhoto) {
                propertyImage.src =
                    "http://https://househunting-api-c2ms.onrender.com" + coverPhoto.file_path;
            }

        })
        .catch(function(error) {
            console.error("Cover photo retrieval error:", error);
        });

    });
}


// ========================================
// 8. SEARCH AND FILTER PROPERTIES
// ========================================

if (searchButton) {

    searchButton.addEventListener("click", function() {

        const location = locationSearch
            ? locationSearch.value.trim().toLowerCase()
            : "";

        const type = houseType ? houseType.value : "";

        const priceLimit = maxPrice
            ? Number(maxPrice.value)
            : 0;

        const results = properties.filter(function(property) {

            const locationMatches =
                location === "" ||
                String(property.location)
                    .toLowerCase()
                    .includes(location);

            const typeMatches =
                type === "" ||
                property.type === type;

            const priceMatches =
                priceLimit === 0 ||
                Number(property.price) <= priceLimit;

            return locationMatches &&
                   typeMatches &&
                   priceMatches;

        });

        displayProperties(results);

    });
}

// =====================================
// ENLARGED PHOTO VIEWER WITH NAVIGATION
// =====================================

function openPropertyPhotoViewer(photos, startIndex) {

    let currentIndex = startIndex;

    const overlay = document.createElement("div");

    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0,0,0,0.95);
        z-index: 99999;
        display: flex;
        justify-content: center;
        align-items: center;
        flex-direction: column;
        padding: 15px;
    `;

    const image = document.createElement("img");

    image.style.cssText = `
        max-width: 85%;
        max-height: 75vh;
        object-fit: contain;
        border-radius: 8px;
    `;

    const controls = document.createElement("div");

    controls.style.cssText = `
        display: flex;
        gap: 15px;
        margin-top: 20px;
        align-items: center;
    `;

    function createButton(label) {
        const button = document.createElement("button");
        button.textContent = label;

        button.style.cssText = `
            padding: 12px 20px;
            border: none;
            border-radius: 7px;
            background: #0d6efd;
            color: white;
            cursor: pointer;
            font-size: 16px;
        `;

        return button;
    }

    const previousButton = createButton("❮ Previous");
    const nextButton = createButton("Next ❯");
    const closeButton = createButton("✖ Close");

    const counter = document.createElement("span");

    counter.style.color = "white";

    function displayPhoto() {

        image.src =
            "http://https://househunting-api-c2ms.onrender.com" +
            photos[currentIndex].file_path;

        counter.textContent =
            (currentIndex + 1) + " / " + photos.length;

        previousButton.disabled = currentIndex === 0;
        nextButton.disabled = currentIndex === photos.length - 1;

        previousButton.style.opacity =
            previousButton.disabled ? "0.4" : "1";

        nextButton.style.opacity =
            nextButton.disabled ? "0.4" : "1";
    }

    previousButton.onclick = function() {
        if (currentIndex > 0) {
            currentIndex--;
            displayPhoto();
        }
    };

    nextButton.onclick = function() {
        if (currentIndex < photos.length - 1) {
            currentIndex++;
            displayPhoto();
        }
    };

    function closeViewer() {
        overlay.remove();
        document.removeEventListener("keydown", handleKeys);
    }

    closeButton.onclick = closeViewer;

    function handleKeys(event) {

        if (event.key === "ArrowLeft" && currentIndex > 0) {
            currentIndex--;
            displayPhoto();
        }

        if (event.key === "ArrowRight" &&
            currentIndex < photos.length - 1) {
            currentIndex++;
            displayPhoto();
        }

        if (event.key === "Escape") {
            closeViewer();
        }
    }

    controls.append(
        previousButton,
        counter,
        nextButton,
        closeButton
    );

    overlay.append(image, controls);

    document.body.appendChild(overlay);

    document.addEventListener("keydown", handleKeys);

    displayPhoto();
}

// =====================================
// LOAD PROPERTY PHOTOS AND VIDEOS
// =====================================

async function loadPropertyMedia(propertyId) {

    const gallery = document.getElementById("propertyMediaGallery");

    if (!gallery) return;

    gallery.innerHTML = "<p>Loading property media...</p>";

    gallery.style.display = "flex";
    gallery.style.flexWrap = "wrap";
    gallery.style.gap = "12px";

    try {

        const response = await fetch(
            "http://https://househunting-api-c2ms.onrender.com/api/properties/" +
            propertyId + "/media"
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Could not load media.");
        }

        gallery.innerHTML = "";

        if (!data.media || data.media.length === 0) {
            gallery.innerHTML = "<p>No additional photos or videos available.</p>";
            return;
        }

        const photoItems = data.media.filter(function(item) {
    return item.media_type === "image";
});

// Display the first uploaded photo as the main property image

if (photoItems.length > 0) {

    const mainImage = document.getElementById("modalPropertyImage");

    if (mainImage) {

        mainImage.src =
            "http://https://househunting-api-c2ms.onrender.com" + photoItems[0].file_path;

        mainImage.style.display = "block";

        const imageContainer =
            mainImage.closest(".modal-image");

        if (imageContainer) {
            imageContainer.style.display = "block";
        }
    }
}

        data.media.forEach(function(item) {

            const mediaUrl =
                "http://https://househunting-api-c2ms.onrender.com" + item.file_path;

            if (item.media_type === "image") {

                const image = document.createElement("img");

                image.src = mediaUrl;
                image.alt = "Property Photo";
                image.style.width = "220px";
                image.style.height = "160px";
                image.style.cursor = "pointer";

image.onclick = function() {

    const photoIndex = photoItems.indexOf(item);

    openPropertyPhotoViewer(photoItems, photoIndex);

};
                image.style.objectFit = "cover";
                image.style.borderRadius = "10px";

                gallery.appendChild(image);

            } else if (item.media_type === "video") {

                const video = document.createElement("video");

                video.src = mediaUrl;
                video.controls = true;
                video.style.width = "220px";
                video.style.height = "160px";
                video.style.borderRadius = "10px";

                gallery.appendChild(video);
            }

        });

    } catch (error) {

        console.error("Property media error:", error);

        gallery.innerHTML =
            "<p>Could not load property photos and videos.</p>";
    }
}
// ========================================
// 9. PROPERTY DETAILS AND 3D VIEWER
// ========================================

function viewPropertyById(propertyId) {

    const property = properties.find(function(item) {
        return Number(item.property_id) === Number(propertyId);
    });

    if (!property) {
        alert("Property not found.");
        return;
    }

    selectedProperty = property;

    const modalImage =
        document.getElementById("modalPropertyImage");

    if (modalImage) {

        if (property.image) {
            modalImage.src = property.image;
            modalImage.style.display = "block";
        } else {
            modalImage.style.display = "none";
        }
    }

    document.getElementById("modalPropertyName").textContent =
        property.name;

    document.getElementById("modalLocation").textContent =
        "📍 " + property.location;

    document.getElementById("modalType").textContent =
        "🏠 " + property.type;

    const bedroomElement =
        document.getElementById("modalBedrooms");

    if (bedroomElement) {
        bedroomElement.style.display = "none";
    }

    document.getElementById("modalPrice").textContent =
        "KSh " + Number(property.price).toLocaleString() +
        " / month";

    document.getElementById("modalAmenities").textContent =
        property.amenities;

    // WhatsApp contact
    const whatsappButton =
        document.getElementById("whatsappButton");

    if (whatsappButton) {

        const message = encodeURIComponent(
            "Hello, I am interested in " +
            property.name +
            " located in " +
            property.location +
            ". Is it still available?"
        );

        whatsappButton.href =
            "https://wa.me/254710152822?text=" + message;
    }

    document.getElementById("propertyModal").style.display =
        "flex";
        // Load property photos and videos
loadPropertyMedia(property.property_id);

    // Load the selected property's 3D model
    if (typeof window.loadProperty3D === "function") {
        window.loadProperty3D(property.property_id);
    }

    // Create property map
    setTimeout(function() {

        if (!document.getElementById("propertyMap")) return;

        if (propertyMap !== null) {
            propertyMap.remove();
        }

        const coordinates =
            property.latitude != null &&
            property.longitude != null
                ? [
                    Number(property.latitude),
                    Number(property.longitude)
                ]
                : getAreaCoordinates(property.location);

        propertyMap = L.map("propertyMap").setView(
            coordinates,
            14
        );

        L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
            {
                attribution: "Tiles &copy; Esri"
            }
        ).addTo(propertyMap);

        L.marker(coordinates)
            .addTo(propertyMap)
            .bindPopup(property.name)
            .openPopup();

    }, 300);
}

// Keep compatibility with older code
window.viewPropertyById = viewPropertyById;


// ========================================
// 10. CLOSE PROPERTY DETAILS MODAL
// ========================================

const closeModal =
    document.getElementById("closeModal");

if (closeModal) {

    closeModal.addEventListener("click", function() {
        document.getElementById("propertyModal").style.display =
            "none";
    });
}

window.addEventListener("click", function(event) {

    const modal =
        document.getElementById("propertyModal");

    if (event.target === modal) {
        modal.style.display = "none";
    }

});


// ========================================
// 11. LOGIN AND REGISTRATION MODALS
// ========================================

const loginLink =
    document.getElementById("loginLink");

const registerLink =
    document.getElementById("registerLink");

const loginModal =
    document.getElementById("loginModal");

const registerModal =
    document.getElementById("registerModal");

const closeLogin =
    document.getElementById("closeLogin");

const closeRegister =
    document.getElementById("closeRegister");

const loginForm =
    document.getElementById("loginForm");

const registerForm =
    document.getElementById("registerForm");

const loginMessage =
    document.getElementById("loginMessage");

const registerMessage =
    document.getElementById("registerMessage");


if (loginLink) {
    loginLink.addEventListener("click", function() {
        loginModal.style.display = "flex";
    });
}

if (registerLink) {
    registerLink.addEventListener("click", function() {
        registerModal.style.display = "flex";
    });
}

if (closeLogin) {
    closeLogin.addEventListener("click", function() {
        loginModal.style.display = "none";
    });
}

if (closeRegister) {
    closeRegister.addEventListener("click", function() {
        registerModal.style.display = "none";
    });
}

// ========================================
// 12. REAL BACKEND LOGIN
// ========================================

if (loginForm) {

    loginForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const email =
            document.getElementById("loginEmail").value.trim();

        const password =
            document.getElementById("loginPassword").value;

        try {

            const response = await fetch(
                API_URL + "/auth/login",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        email: email,
                        password: password
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {

                loginMessage.textContent =
                    data.message || "Login failed.";

                return;
            }

            // Save login information
            localStorage.setItem("token", data.token);

            localStorage.setItem(
                "userRole",
                data.user.role
            );

            localStorage.setItem(
                "userName",
                data.user.full_name
            );

            updateRoleInterface(data.user.role);

            loginMessage.textContent =
                "Login successful! Welcome " +
                data.user.full_name + ".";

            loginForm.reset();

            console.log("Logged in:", data.user);

            // Redirect users according to their roles
            setTimeout(function() {

if (data.user.role === "admin") {

    window.location.href = "admin.html";

} else if (data.user.role === "landlord") {

    window.location.href = "landlord.html";

} else {

    loginModal.style.display = "none";

}

            }, 1000);

        } catch (error) {

            console.error("Login error:", error);

            loginMessage.textContent =
                "Unable to connect to the server.";

        }

    });
}
// ========================================
// 13. REAL BACKEND REGISTRATION
// ========================================

if (registerForm) {

    registerForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const fullName =
            document.getElementById("registerName").value.trim();

        const email =
            document.getElementById("registerEmail").value.trim();

        const phone =
            document.getElementById("registerPhone").value.trim();

        const password =
            document.getElementById("registerPassword").value;

        // If a role selector has been added, use its value.
        // Otherwise, register the user as a client.
        const roleElement =
            document.getElementById("registerRole");

        const role = roleElement
            ? roleElement.value
            : "client";

        if (!["client", "landlord"].includes(role)) {
            registerMessage.textContent =
                "Please select a valid account type.";

            return;
        }

        try {

            const response = await fetch(
                API_URL + "/auth/register",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        full_name: fullName,
                        email: email,
                        phone: phone,
                        password: password,
                        role: role
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {

                registerMessage.textContent =
                    data.message || "Registration failed.";

                return;
            }

            registerMessage.textContent =
                "Account created successfully! You can now log in.";

            registerForm.reset();

        } catch (error) {

            console.error("Registration error:", error);

            registerMessage.textContent =
                "Unable to connect to the server.";

        }

    });
}


// ========================================
// 14. LIST PROPERTY - LANDLORD ONLY
// ========================================

const listPropertyLink =
    document.getElementById("listPropertyLink");

const listPropertyModal =
    document.getElementById("listPropertyModal");

const closeListProperty =
    document.getElementById("closeListProperty");

const propertyForm =
    document.getElementById("propertyForm");

const propertyMessage =
    document.getElementById("propertyMessage");


function openListPropertyForm(event) {

    if (event) event.preventDefault();

    if (!getToken() || getUserRole() !== "landlord") {

        alert("Only logged-in landlords can list properties.");

        return;
    }

    listPropertyModal.style.display = "flex";
}

if (listPropertyLink) {
    listPropertyLink.addEventListener(
        "click",
        openListPropertyForm
    );
}

const footerListProperty =
    document.getElementById("footerListProperty");

if (footerListProperty) {
    footerListProperty.addEventListener(
        "click",
        openListPropertyForm
    );
}

if (closeListProperty) {
    closeListProperty.addEventListener("click", function() {
        listPropertyModal.style.display = "none";
    });
}


// ========================================
// 15. SAVE PROPERTY TO MYSQL
// ========================================

if (propertyForm) {

    propertyForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        if (!getToken() || getUserRole() !== "landlord") {

            propertyMessage.textContent =
                "Please log in using a landlord account.";

            return;
        }

        const name =
            document.getElementById("propertyName").value.trim();

        const location =
            document.getElementById("propertyLocation").value;

        const type =
            document.getElementById("propertyType").value;

        const price =
            Number(document.getElementById("propertyPrice").value);

        const description =
            document.getElementById("propertyAmenities").value.trim();

        const coordinates =
            getAreaCoordinates(location);

        const propertyData = {

            property_name: name,
            location: location,
            property_type: type,
            price: price,
            description: description,
            latitude: coordinates[0],
            longitude: coordinates[1]

        };

        try {

            const response = await fetch(
                API_URL + "/properties",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": "Bearer " + getToken()
                    },
                    body: JSON.stringify(propertyData)
                }
            );

            const data = await response.json();

            if (!response.ok) {

                await handleUnauthorized(response);

                propertyMessage.textContent =
                    data.message || "Could not submit property.";

                return;
            }

            propertyMessage.textContent =
                "Property submitted successfully! Awaiting admin approval.";

            propertyForm.reset();

            await loadProperties();

        } catch (error) {

            console.error("Property submission error:", error);

            propertyMessage.textContent =
                "Unable to connect to the server.";

        }

    });
}


// ========================================
// 16. REQUEST VIEWING
// ========================================

const viewingButton =
    document.getElementById("viewingButton");

const viewingModal =
    document.getElementById("viewingModal");

const closeViewingModal =
    document.getElementById("closeViewingModal");

const viewingForm =
    document.getElementById("viewingForm");

const viewingPropertyName =
    document.getElementById("viewingPropertyName");

const viewingMessage =
    document.getElementById("viewingMessage");


if (viewingButton) {

    viewingButton.addEventListener("click", function() {

        if (!getToken() || getUserRole() !== "client") {

            alert("Please log in using a client account to request a viewing.");

            return;
        }

        if (!selectedProperty) {
            alert("Please select a property first.");
            return;
        }

        viewingPropertyName.textContent =
            "Property: " + selectedProperty.name;

        viewingModal.style.display = "flex";

    });
}

if (closeViewingModal) {

    closeViewingModal.addEventListener("click", function() {
        viewingModal.style.display = "none";
    });
}


// ========================================
// 17. SAVE VIEWING REQUEST TO MYSQL
// ========================================

if (viewingForm) {

    viewingForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        if (!getToken() || getUserRole() !== "client") {

            viewingMessage.textContent =
                "Please log in using a client account.";

            return;
        }

        if (!selectedProperty) {
            viewingMessage.textContent =
                "Please select a property.";

            return;
        }

        const name =
            document.getElementById("visitorName").value.trim();

        const phone =
            document.getElementById("visitorPhone").value.trim();

        const date =
            document.getElementById("viewingDate").value;

        const time =
            document.getElementById("viewingTime").value;

        if (!date || !time) {
            viewingMessage.textContent =
                "Please select a viewing date and time.";

            return;
        }

        const requestedDate = date + " " + time + ":00";

        const message =
            "Client name: " + name +
            ". Phone: " + phone;

        try {

            const response = await fetch(
                API_URL + "/properties/viewing-requests",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": "Bearer " + getToken()
                    },
                    body: JSON.stringify({
                        property_id: selectedProperty.property_id,
                        requested_date: requestedDate,
                        message: message
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {

                await handleUnauthorized(response);

                viewingMessage.textContent =
                    data.message || "Viewing request failed.";

                return;
            }

            viewingMessage.textContent =
                "Viewing request submitted successfully!";

            viewingForm.reset();

        } catch (error) {

            console.error("Viewing request error:", error);

            viewingMessage.textContent =
                "Unable to connect to the server.";

        }

    });
}


// ========================================
// 18. BACK TO TOP BUTTON
// ========================================

const backToTopButton =
    document.getElementById("backToTop");

if (backToTopButton) {

    window.addEventListener("scroll", function() {

        backToTopButton.style.display =
            window.scrollY > 300 ? "block" : "none";

    });

    backToTopButton.addEventListener("click", function() {

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    });
}


// ========================================
// 19. LOAD DATABASE PROPERTIES
// ========================================

loadProperties();
// =====================================
// CLIENT: LOAD MY VIEWING REQUESTS
// =====================================

const loadMyRequestsButton =
    document.getElementById("loadMyRequestsButton");

const myViewingRequestsContainer =
    document.getElementById("myViewingRequestsContainer");

    // TRACK VIEWING REQUEST STATUS CHANGES
const viewingNotification =
    document.getElementById("viewingNotification");

let previousRequestStatuses = {};

let firstRequestLoad = true;


async function loadMyViewingRequests() {

    const token = localStorage.getItem("token");
    const userRole = localStorage.getItem("userRole");

    if (!token || userRole !== "client") {

        myViewingRequestsContainer.textContent =
            "Please log in as a client to view your requests.";

        return;
    }

    try {

        myViewingRequestsContainer.textContent =
            "Loading your viewing requests...";

        const response = await fetch(
            API_URL + "/properties/my-viewing-requests",
            {
                method: "GET",
                headers: {
                    "Authorization": "Bearer " + token
                }
            }
        );

        const data = await response.json();
        console.log(
    "AUTOMATIC VIEWING REQUEST CHECK:",
    data.requests
);

        if (!response.ok) {
            throw new Error(
                data.message || "Could not load viewing requests."
            );
        }

        myViewingRequestsContainer.innerHTML = "";

        if (data.requests.length === 0) {

            myViewingRequestsContainer.textContent =
                "You have not submitted any viewing requests yet.";

            return;
        }

        // CHECK FOR VIEWING REQUEST STATUS CHANGES

let newNotifications = [];

data.requests.forEach(function(request) {

    const requestId = request.request_id;
    const currentStatus = request.request_status;
    const previousStatus = previousRequestStatuses[requestId];

    // Detect when a pending request changes status
    if (
        previousStatus === "Pending" &&
        (
            currentStatus === "Accepted" ||
            currentStatus === "Rejected"
        )
    ) {

        newNotifications.push(
            request.property_name +
            ": Your viewing request has been " +
            currentStatus.toLowerCase() + "!"
        );

    }

    // Remember the latest status
    previousRequestStatuses[requestId] = currentStatus;

});

// Display notifications
if (newNotifications.length > 0) {

    viewingNotification.innerHTML = "";

    newNotifications.forEach(function(notification) {

        const notice = document.createElement("p");

        notice.textContent = "🔔 " + notification;

        viewingNotification.appendChild(notice);

    });

}

firstRequestLoad = false;

        data.requests.forEach(function(request) {

            const requestCard = document.createElement("div");

            requestCard.className = "viewing-request-card";

            const propertyName = document.createElement("h3");
            propertyName.textContent = request.property_name;

            const location = document.createElement("p");
            location.textContent =
                "Location: " + request.location;

            const requestedDate = document.createElement("p");
            requestedDate.textContent =
                "Requested date: " +
                new Date(request.requested_date).toLocaleString();

            const message = document.createElement("p");
            message.textContent =
                "Message: " + (request.message || "No message");

            const status = document.createElement("p");
            status.textContent =
                "Status: " + request.request_status;

            status.className =
                "request-status " +
                request.request_status.toLowerCase();

            requestCard.append(
                propertyName,
                location,
                requestedDate,
                message,
                status
            );

            myViewingRequestsContainer.appendChild(requestCard);

        });

    } catch (error) {

        console.error("Viewing requests error:", error);

        myViewingRequestsContainer.textContent =
            error.message;

    }
}


// Refresh button
if (loadMyRequestsButton) {

    loadMyRequestsButton.addEventListener(
        "click",
        loadMyViewingRequests
    );

}
// AUTOMATIC VIEWING REQUEST STATUS CHECK

if (
    loadMyRequestsButton &&
    myViewingRequestsContainer &&
    viewingNotification
) {

    // Load requests automatically when a client is logged in
    if (
        localStorage.getItem("token") &&
        localStorage.getItem("userRole") === "client"
    ) {
        loadMyViewingRequests();
    }

    // Check for updates every 10 seconds
    setInterval(function() {

        if (
            localStorage.getItem("token") &&
            localStorage.getItem("userRole") === "client"
        ) {
            loadMyViewingRequests();
        }

    }, 10000);

}