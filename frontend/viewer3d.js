import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const container = document.getElementById('property3DViewer');

if (!container) {
    console.error('3D viewer container was not found.');
} else {
    container.innerHTML = '';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe8edf2);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);

    const renderer = new THREE.WebGLRenderer({
        antialias: true
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(renderer.domElement);

    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    // Lighting
    const ambientLight = new THREE.HemisphereLight(
        0xffffff, 0x777777, 2
    );
    scene.add(ambientLight);

    const sunlight = new THREE.DirectionalLight(0xffffff, 2);
    sunlight.position.set(5, 10, 7);
    scene.add(sunlight);

    // Viewer controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;

    const loader = new GLTFLoader();

    let currentModel = null;

    // Load the selected property's 3D model
    window.loadProperty3D = async function(propertyId) {
        if (!propertyId) {
            container.innerHTML = 'Property ID is missing.';
            return;
        }

        if (currentModel) {
            scene.remove(currentModel);
            currentModel = null;
        }

        container.dataset.propertyId = propertyId;

        try {
            const response = await fetch(
                `https://househunting-api-c2ms.onrender.com/api/properties/${propertyId}/3d-models`
            );

            if (!response.ok) {
                container.innerHTML =
                    'No 3D model is available for this property yet.';
                return;
            }

            const data = await response.json();

            const modelUrl =
                `https://househunting-api-c2ms.onrender.com${data.model.model_url}`;

            loader.load(
                modelUrl,
                function(gltf) {
                    currentModel = gltf.scene;
                    scene.add(currentModel);

                    const box = new THREE.Box3().setFromObject(currentModel);
                    const centre = box.getCenter(new THREE.Vector3());
                    const size = box.getSize(new THREE.Vector3());

                    const radius = Math.max(size.length() / 2, 1);
                    const distance = radius * 2.5;

                    controls.target.copy(centre);

                    camera.position.set(
                        centre.x + distance,
                        centre.y + distance * 0.6,
                        centre.z + distance
                    );

                    camera.near = radius / 100;
                    camera.far = radius * 100;
                    camera.updateProjectionMatrix();

                    controls.update();

                    console.log('3D model loaded successfully!');
                },
                undefined,
                function(error) {
                    console.error('3D model loading error:', error);
                }
            );

        } catch (error) {
            console.error('3D model database error:', error);
            container.innerHTML =
                'Unable to retrieve the 3D model.';
        }
    };

    // Resize viewer
    function resizeViewer() {
        const width = container.clientWidth;
        const height = container.clientHeight;

        if (width === 0 || height === 0) return;

        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        renderer.setSize(width, height);
    }

    const resizeObserver = new ResizeObserver(resizeViewer);
    resizeObserver.observe(container);

    resizeViewer();

    // Animation
    function animate() {
        requestAnimationFrame(animate);
        controls.update();
        renderer.render(scene, camera);
    }

    animate();
}