import GUI from 'lil-gui';

/**
 * Adds a picker for a THREE.Color. Three.js stores colors in linear space, so go
 * through an sRGB hex string to make the picker match what is on screen.
 */
function addColor(folder, color, onChange) {
  const proxy = { hex: `#${color.getHexString()}` };
  return folder.addColor(proxy, 'hex').onChange((hex) => {
    color.set(hex);
    onChange?.();
  });
}

/** Builds the control panel. Changes are applied directly to the live objects. */
export function createGui({ settings, scene, lights, controls, objects, onSelect, onResetCamera }) {
  const gui = new GUI({ title: 'Scene controls' });

  const animation = gui.addFolder('Animation');
  animation.add(settings, 'animate').name('Play');
  animation.add(settings, 'speed', 0, 3, 0.05).name('Speed');
  animation.add(settings, 'floatHeight', 0, 0.6, 0.01).name('Float height');

  const lighting = gui.addFolder('Lighting');
  lighting.add(lights.sun, 'intensity', 0, 8, 0.1).name('Sun');
  addColor(lighting, lights.sun.color).name('Sun color');
  lighting.add(lights.sun.position, 'x', -10, 10, 0.1).name('Sun X');
  lighting.add(lights.sun.position, 'y', 2, 15, 0.1).name('Sun height');
  lighting.add(lights.sun.position, 'z', -10, 10, 0.1).name('Sun Z');
  lighting.add(lights.sun, 'castShadow').name('Shadows');
  lighting.add(lights.ambient, 'intensity', 0, 4, 0.1).name('Ambient');

  const view = gui.addFolder('View');
  addColor(view, scene.background, () => scene.fog.color.copy(scene.background)).name(
    'Background',
  );
  view.add(controls, 'autoRotate').name('Auto-rotate');
  view.add({ onResetCamera }, 'onResetCamera').name('Reset camera');

  const selection = gui.addFolder('Selected object');
  const picker = { name: objects[0].name };
  selection
    .add(picker, 'name', objects.map((object) => object.name))
    .name('Object')
    .onChange((name) => onSelect(objects.find((object) => object.name === name)));

  let objectControllers = [];

  /** Points the "Selected object" folder at a mesh. */
  function showObject(mesh) {
    objectControllers.forEach((controller) => controller.destroy());
    picker.name = mesh.name;
    selection.controllers[0].updateDisplay();

    const size = { scale: mesh.scale.x };
    objectControllers = [
      addColor(selection, mesh.material.color).name('Color'),
      selection.add(mesh.material, 'roughness', 0, 1, 0.01).name('Roughness'),
      selection.add(mesh.material, 'metalness', 0, 1, 0.01).name('Metalness'),
      selection.add(mesh.material, 'wireframe').name('Wireframe'),
      selection
        .add(size, 'scale', 0.3, 1.4, 0.01)
        .name('Scale')
        .onChange((value) => mesh.scale.setScalar(value)),
    ];
  }

  // Leave room for the scene on small screens.
  if (window.innerWidth < 640) gui.close();

  return { gui, showObject };
}
