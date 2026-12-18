import * as THREE from 'three';
import { GAME_CONFIG } from './config.js';

/**
 * 產生像素風格大樓窗戶貼圖
 */
function createBuildingTexture(accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0d0b22';
  ctx.fillRect(0, 0, 16, 32);

  for (let y = 2; y < 30; y += 3) {
    for (let x = 2; x < 14; x += 3) {
      if (Math.random() > 0.42) {
        ctx.fillStyle = Math.random() > 0.85 ? accentHex : '#2a2b6e';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * 產生像素風格柏油路面與車道線貼圖
 */
function createRoadTexture(twoWay = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#151326';
  ctx.fillRect(0, 0, 64, 64);

  // 細微像素柏油顆粒
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#1b1833' : '#100e1e';
    ctx.fillRect(Math.floor(Math.random() * 64), Math.floor(Math.random() * 64), 1, 1);
  }

  // 兩側實線
  ctx.fillStyle = twoWay ? '#ff9f1c' : '#35e8ff';
  ctx.fillRect(1, 0, 2, 64);
  ctx.fillRect(61, 0, 2, 64);

  // 4 車道分隔虛線 (位於 16, 32, 48)
  ctx.fillStyle = '#d9e8ff';
  for (const lx of [16, 48]) {
    ctx.fillRect(lx - 1, 6, 2, 24);
  }

  if (twoWay) {
    // 雙向道路中央雙黃實線
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(30, 0, 2, 64);
    ctx.fillRect(33, 0, 2, 64);
  } else {
    ctx.fillStyle = '#d9e8ff';
    ctx.fillRect(31, 6, 2, 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  return tex;
}

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    const isMobile = window.innerWidth <= 900 || 'ontouchstart' in window;
    this.isMobile = isMobile;
    const renderW = isMobile ? 256 : GAME_CONFIG.PIXEL_WIDTH;
    const renderH = isMobile ? 144 : GAME_CONFIG.PIXEL_HEIGHT;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setSize(renderW, renderH, false);
    this.renderer.setPixelRatio(1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#09051a');
    this.scene.fog = new THREE.Fog('#160830', 55, 220);

    this.camera = new THREE.PerspectiveCamera(
      isMobile ? 64 : 72,
      GAME_CONFIG.PIXEL_WIDTH / GAME_CONFIG.PIXEL_HEIGHT,
      0.1,
      260
    );

    // 玩家車輛群組（包含第一人稱駕駛艙與攝影機）
    this.playerRig = new THREE.Group();
    this.playerRig.position.set(0, 0, 0);
    this.scene.add(this.playerRig);

    this.camera.position.set(0, 1.35, 0.25);
    this.playerRig.add(this.camera);

    this.roadTextureOneWay = createRoadTexture(false);
    this.roadTextureTwoWay = createRoadTexture(true);
    this.roadTexture = this.roadTextureOneWay;
    this.roadMesh = null;
    this.groundMesh = null;
    this.leftRail = null;
    this.rightRail = null;
    this.currentMapId = 'city';
    this.sceneryChunks = [];
    this.ambientStrips = [];
    this.streetBulbs = [];
    this.hemiLight = null;
    this.dirLight = null;
    this.sunMesh = null;
    this.moonMesh = null;
    this.cockpitGroup = null;
    this.hoodMat = null;
    this.dashMat = null;
    this.pillarMat = null;
    this.steeringWheel = null;
    this.currentTheme = null;
    this.finishArch = null;
    this.opponentCar = null;
    this.shakeTimer = 0;

    this._skyColors = {
      sunrise: new THREE.Color('#ff7b54'),
      day: new THREE.Color('#3b8eea'),
      sunset: new THREE.Color('#c83e6c'),
      night: new THREE.Color('#09051a'),
    };
    this._fogColors = {
      sunrise: new THREE.Color('#ffb26b'),
      day: new THREE.Color('#7ec8ff'),
      sunset: new THREE.Color('#ff6f59'),
      night: new THREE.Color('#160830'),
    };

    this._buildLights();
    this._buildSkyAndRoad();
    this._buildCityScenery();
    this._buildFinishArch();
    this._buildOpponentCar();
    this._buildCockpit();
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight('#ffd1a9', '#241838', 1.2);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#ff9a62', 1.0);
    this.dirLight.position.set(10, 30, -20);
    this.scene.add(this.dirLight);
  }

  _buildSkyAndRoad() {
    // 遠方太陽與月亮（依賽程進度交替升降）
    this.sunMesh = new THREE.Mesh(
      new THREE.CircleGeometry(22, 16),
      new THREE.MeshBasicMaterial({ color: '#ffd166', fog: false })
    );
    this.sunMesh.position.set(0, 14, -215);
    this.scene.add(this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(15, 16),
      new THREE.MeshBasicMaterial({ color: '#e6f7ff', fog: false, transparent: true, opacity: 0 })
    );
    this.moonMesh.position.set(22, 42, -210);
    this.scene.add(this.moonMesh);

    // 地面道路
    const roadGeo = new THREE.PlaneGeometry(GAME_CONFIG.ROAD_HALF_WIDTH * 2, 260);
    const roadMat = new THREE.MeshBasicMaterial({ map: this.roadTexture });
    this.roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.set(0, 0, -110);
    this.scene.add(this.roadMesh);

    // 道路兩側延伸地面（沙漠/雪地/海灘/都市）
    const groundGeo = new THREE.PlaneGeometry(240, 260);
    const groundMat = new THREE.MeshBasicMaterial({ color: '#090717' });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.set(0, -0.05, -110);
    this.scene.add(this.groundMesh);

    // 左右護欄
    const railGeo = new THREE.BoxGeometry(0.4, 0.75, 260);
    const railMat = new THREE.MeshBasicMaterial({ color: '#2b2459' });
    this.leftRail = new THREE.Mesh(railGeo, railMat);
    this.leftRail.position.set(-GAME_CONFIG.ROAD_HALF_WIDTH - 0.2, 0.37, -110);
    this.rightRail = new THREE.Mesh(railGeo, railMat);
    this.rightRail.position.set(GAME_CONFIG.ROAD_HALF_WIDTH + 0.2, 0.37, -110);
    this.scene.add(this.leftRail, this.rightRail);
  }

  _buildCityScenery(mapId = 'city') {
    for (const item of this.sceneryChunks) {
      this.scene.remove(item.group);
    }
    this.sceneryChunks = [];
    this.streetBulbs = [];

    const accents = ['#35e8ff', '#ff3cac', '#ffe066', '#9d4edd'];
    const textures = accents.map((c) => createBuildingTexture(c));

    const chunkCount = 14;
    const chunkSpacing = 18;

    for (let i = 0; i < chunkCount; i++) {
      const chunk = new THREE.Group();
      const zPos = -i * chunkSpacing;
      chunk.position.z = zPos;

      for (const side of [-1, 1]) {
        if (mapId === 'city') {
          const w = 7 + Math.floor(Math.random() * 6);
          const h = 18 + Math.floor(Math.random() * 34);
          const d = 10 + Math.floor(Math.random() * 6);
          const tex = textures[(i + (side > 0 ? 1 : 0)) % textures.length];
          const bMat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#100c28' });
          const building = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bMat);
          building.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 6.5 + w / 2), h / 2, 0);
          chunk.add(building);

          if (Math.random() > 0.35) {
            const neonColor = accents[Math.floor(Math.random() * accents.length)];
            const sign = new THREE.Mesh(
              new THREE.BoxGeometry(0.5, 1.4, d * 0.65),
              new THREE.MeshBasicMaterial({ color: neonColor })
            );
            sign.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 6.1), 7 + Math.random() * 8, 0);
            chunk.add(sign);
          }
        } else if (mapId === 'desert') {
          // 黃金沙漠：階梯狀紅岩峽谷 + 分叉像素仙人掌 + 沙丘
          const rockH = 7 + Math.random() * 14;
          const rockW = 5 + Math.random() * 5;
          const rockBase = new THREE.Mesh(
            new THREE.BoxGeometry(rockW + 2.5, rockH * 0.5, 8),
            new THREE.MeshLambertMaterial({ color: '#c25932', emissive: '#3d150a' })
          );
          rockBase.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 9.5 + rockW / 2), rockH * 0.25, 0);
          const rockTop = new THREE.Mesh(
            new THREE.BoxGeometry(rockW, rockH * 0.55, 6),
            new THREE.MeshLambertMaterial({ color: '#9c3d1e', emissive: '#2e1007' })
          );
          rockTop.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 9.5 + rockW / 2), rockH * 0.72, 0);
          chunk.add(rockBase, rockTop);

          // 分叉像素仙人掌
          const cMat = new THREE.MeshLambertMaterial({ color: '#2d8a4e', emissive: '#0c2916' });
          const cStem = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.0, 0.75), cMat);
          cStem.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.4), 2.0, 2);
          const cArmL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.55), cMat);
          cArmL.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.4) - 0.7, 2.3, 2);
          const cTipL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), cMat);
          cTipL.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.4) - 1.15, 2.85, 2);
          const cArmR = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55, 0.55), cMat);
          cArmR.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.4) + 0.65, 2.7, 2);
          const cTipR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.55), cMat);
          cTipR.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.4) + 1.05, 3.2, 2);
          chunk.add(cStem, cArmL, cTipL, cArmR, cTipR);
        } else if (mapId === 'snow') {
          // 極地雪原：雙層冰晶柱 + 多層覆雪松樹
          const iceH = 9 + Math.random() * 16;
          const ice = new THREE.Mesh(
            new THREE.BoxGeometry(5.5, iceH, 6.5),
            new THREE.MeshLambertMaterial({ color: '#93c5fd', emissive: '#1e3a8a' })
          );
          ice.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 10.5), iceH / 2, 0);
          const iceCap = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, iceH * 0.4, 3.5),
            new THREE.MeshLambertMaterial({ color: '#e0f2fe', emissive: '#38bdf8' })
          );
          iceCap.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 10.5), iceH + iceH * 0.15, 0);
          chunk.add(ice, iceCap);

          const trunk = new THREE.Mesh(
            new THREE.BoxGeometry(0.7, 1.8, 0.7),
            new THREE.MeshBasicMaterial({ color: '#5c3a21' })
          );
          trunk.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.5), 0.9, 0);
          const pine1 = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 1.6, 3.2),
            new THREE.MeshLambertMaterial({ color: '#166534', emissive: '#052e16' })
          );
          pine1.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.5), 2.3, 0);
          const pine2 = new THREE.Mesh(
            new THREE.BoxGeometry(2.3, 1.5, 2.3),
            new THREE.MeshLambertMaterial({ color: '#e0f2fe', emissive: '#0284c7' })
          );
          pine2.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.5), 3.6, 0);
          const pine3 = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 1.2, 1.3),
            new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#7dd3fc' })
          );
          pine3.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.5), 4.8, 0);
          chunk.add(trunk, pine1, pine2, pine3);
        } else if (mapId === 'beach') {
          // 海濱椰林：沙灘地帶 + 放射葉片椰子樹 + 彩色海灘陽傘
          const sand = new THREE.Mesh(
            new THREE.BoxGeometry(6.5, 0.12, 18),
            new THREE.MeshBasicMaterial({ color: '#fde68a' })
          );
          sand.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.3), 0.01, 0);
          chunk.add(sand);

          const trunk = new THREE.Mesh(
            new THREE.BoxGeometry(0.65, 5.4, 0.65),
            new THREE.MeshBasicMaterial({ color: '#8c5a2b' })
          );
          trunk.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.8), 2.7, 0);
          const leafMat = new THREE.MeshLambertMaterial({ color: '#22c55e', emissive: '#0a3619' });
          const leafA = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.55, 1.1), leafMat);
          leafA.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.8), 5.5, 0);
          const leafB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 4.6), leafMat);
          leafB.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.8), 5.5, 0);
          const nut = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.8), new THREE.MeshBasicMaterial({ color: '#713f12' }));
          nut.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 3.8), 5.1, 0);
          chunk.add(trunk, leafA, leafB, nut);

          if (i % 2 === 0) {
            const umbPole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.2), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
            umbPole.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 2.2), 1.1, 7);
            const umbTop = new THREE.Mesh(
              new THREE.BoxGeometry(2.8, 0.45, 2.8),
              new THREE.MeshBasicMaterial({ color: side > 0 ? '#ff3cac' : '#35e8ff' })
            );
            umbTop.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 2.2), 2.3, 7);
            chunk.add(umbPole, umbTop);
          }
        }

        // 路燈柱與發光燈頭
        const pole = new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 6.2, 0.25),
          new THREE.MeshBasicMaterial({ color: '#393266' })
        );
        pole.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 0.8), 3.1, 0);
        chunk.add(pole);

        const arm = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.2, 0.25),
          new THREE.MeshBasicMaterial({ color: '#393266' })
        );
        arm.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH + 0.1), 6.1, 0);
        chunk.add(arm);

        const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe066' });
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.4), bulbMat);
        bulb.position.set(side * (GAME_CONFIG.ROAD_HALF_WIDTH - 0.5), 5.95, 0);
        chunk.add(bulb);
        this.streetBulbs.push(bulbMat);
      }

      this.scene.add(chunk);
      this.sceneryChunks.push({ group: chunk, spacing: chunkSpacing, total: chunkCount * chunkSpacing });
    }
  }

  setMapTheme(mapId = 'city') {
    if (this.currentMapId === mapId) return;
    this.currentMapId = mapId;
    const groundColors = {
      city: '#090717',
      desert: '#c98a4b',
      snow: '#dbeafe',
      beach: '#0284c7',
    };
    const railColors = {
      city: '#2b2459',
      desert: '#9a3412',
      snow: '#60a5fa',
      beach: '#f59e0b',
    };
    if (this.groundMesh) this.groundMesh.material.color.set(groundColors[mapId] || '#090717');
    if (this.leftRail) this.leftRail.material.color.set(railColors[mapId] || '#2b2459');
    if (this.rightRail) this.rightRail.material.color.set(railColors[mapId] || '#2b2459');
    this._buildCityScenery(mapId);
  }

  _buildFinishArch() {
    this.finishArch = new THREE.Group();
    const pillarMat = new THREE.MeshBasicMaterial({ color: '#ff2e63' });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.5, 0.9), pillarMat);
    leftPillar.position.set(-GAME_CONFIG.ROAD_HALF_WIDTH - 0.6, 4.25, 0);
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.5, 0.9), pillarMat);
    rightPillar.position.set(GAME_CONFIG.ROAD_HALF_WIDTH + 0.6, 4.25, 0);
    this.finishArch.add(leftPillar, rightPillar);

    // 橫跨道路的像素 FINISH 大看板
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#09051a';
    ctx.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = (x / 16) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(x, 0, 16, 12);
      ctx.fillRect(x, 52, 16, 12);
    }
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 34px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ FINISH ★', 128, 33);

    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(GAME_CONFIG.ROAD_HALF_WIDTH * 2 + 2.2, 2.8, 0.6),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    banner.position.set(0, 7.2, 0);
    this.finishArch.add(banner);
    this.finishArch.visible = false;
    this.scene.add(this.finishArch);
  }

  _buildOpponentCar() {
    this.opponentCar = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.72, 4.0),
      new THREE.MeshLambertMaterial({ color: '#00f5d4', emissive: '#00f5d4', emissiveIntensity: 0.45 })
    );
    body.position.y = 0.42;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.55, 2.0),
      new THREE.MeshLambertMaterial({ color: '#ffe066', emissive: '#ffe066', emissiveIntensity: 0.25 })
    );
    cabin.position.set(0, 0.92, 0.15);
    const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2e63' });
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.1), tailMat);
      tail.position.set(side * 0.6, 0.48, 2.03);
      this.opponentCar.add(tail);
    }
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.25, 0.4),
      new THREE.MeshBasicMaterial({ color: '#ff3cac' })
    );
    beacon.position.set(0, 1.35, 0.15);
    this.opponentCar.add(body, cabin, beacon);
    this.opponentCar.visible = false;
    this.scene.add(this.opponentCar);
  }

  setCockpitVisible(visible) {
    if (this.cockpitGroup) this.cockpitGroup.visible = visible;
  }

  updateOpponentCar(visible, relZ, oppX) {
    if (!this.opponentCar) return;
    this.opponentCar.visible = visible;
    if (visible) {
      this.opponentCar.position.set(oppX, 0, relZ);
    }
  }

  _buildCockpit() {
    this.cockpitGroup = new THREE.Group();
    this.playerRig.add(this.cockpitGroup);

    this.hoodMat = new THREE.MeshLambertMaterial({ color: '#1b1838' });
    this.dashMat = new THREE.MeshLambertMaterial({ color: '#0d0c1d' });
    this.pillarMat = new THREE.MeshBasicMaterial({ color: '#090814' });

    // 引擎蓋（擋風玻璃下方可見的帥氣跑車車頭）
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 1.3), this.hoodMat);
    hood.position.set(0, 0.78, -1.05);
    hood.rotation.x = 0.08;
    this.cockpitGroup.add(hood);

    // 中控台 / 儀表台
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.55), this.dashMat);
    dash.position.set(0, 0.88, -0.42);
    this.cockpitGroup.add(dash);

    // 左右 A 柱（營造第一人稱車內包覆感）
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.1, 0.14), this.pillarMat);
      pillar.position.set(side * 1.02, 1.45, -0.35);
      pillar.rotation.z = side * 0.22;
      pillar.rotation.x = 0.35;
      this.cockpitGroup.add(pillar);
    }

    // 氣氛燈條（依狀態與內裝主題變色）
    const stripGeo = new THREE.BoxGeometry(1.85, 0.035, 0.04);
    const stripMat = new THREE.MeshBasicMaterial({ color: '#35e8ff' });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, 1.095, -0.38);
    this.cockpitGroup.add(strip);
    this.ambientStrips.push(stripMat);

    this._rebuildSteeringWheel({
      wheelColor: '#242240',
      gripColor: '#ff3cac',
      hubColor: '#35e8ff',
      wheelStyle: 'flat',
    });
  }

  _rebuildSteeringWheel(theme) {
    if (this.steeringWheel) {
      this.cockpitGroup.remove(this.steeringWheel);
    }
    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 1.03, -0.22);
    this.steeringWheel.rotation.x = -0.24;
    this.steeringWheel.scale.set(1.28, 1.28, 1.28);

    const wheelMat = new THREE.MeshLambertMaterial({ color: theme.wheelColor });
    const gripMat = new THREE.MeshBasicMaterial({ color: theme.gripColor });
    const hubMat = new THREE.MeshBasicMaterial({ color: theme.hubColor });
    const style = theme.wheelStyle || 'flat';

    if (style === 'yoke') {
      // 科技半幅 Yoke 方向盤（無上緣）
      const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), wheelMat);
      bottomBar.position.set(0, -0.13, 0);
      const leftGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.05), gripMat);
      leftGrip.position.set(-0.18, -0.02, 0);
      const rightGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.05), gripMat);
      rightGrip.position.set(0.18, -0.02, 0);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.035), wheelMat);
      spoke.position.set(0, -0.04, 0);
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.05), hubMat);
      hub.position.set(0, -0.04, 0.01);
      this.steeringWheel.add(bottomBar, leftGrip, rightGrip, spoke, hub);
    } else if (style === 'f1') {
      // F1 競技方向盤
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.045), wheelMat);
      topBar.position.set(0, 0.12, 0);
      const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.045), wheelMat);
      bottomBar.position.set(0, -0.12, 0);
      const leftGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.05), gripMat);
      leftGrip.position.set(-0.18, 0, 0);
      const rightGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.05), gripMat);
      rightGrip.position.set(0.18, 0, 0);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.04), wheelMat);
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.05), hubMat);
      hub.position.set(0, 0.02, 0.01);
      this.steeringWheel.add(topBar, bottomBar, leftGrip, rightGrip, plate, hub);
    } else if (style === 'classic' || style === 'helm') {
      // 復古三幅圓形/舵盤
      const segs = style === 'helm' ? 8 : 12;
      const radius = 0.175;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.042), i === 0 ? gripMat : wheelMat);
        seg.position.set(Math.sin(a) * radius, Math.cos(a) * radius, 0);
        seg.rotation.z = -a;
        this.steeringWheel.add(seg);
      }
      const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.032, 0.032), wheelMat);
      const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.17, 0.032), wheelMat);
      spokeV.position.set(0, -0.085, 0);
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.05), hubMat);
      hub.position.set(0, 0, 0.01);
      this.steeringWheel.add(spokeH, spokeV, hub);
    } else {
      // flat (運動平底) 或 hex (六角競技)
      const wScale = style === 'hex' ? 0.3 : 0.36;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(wScale, 0.045, 0.045), wheelMat);
      topBar.position.set(0, 0.17, 0);
      const centerMarker = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.052, 0.052), gripMat);
      centerMarker.position.set(0, 0.17, 0);
      const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.045), wheelMat);
      bottomBar.position.set(0, -0.15, 0);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.045), wheelMat);
      leftBar.position.set(-0.18, 0.01, 0);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.045), wheelMat);
      rightBar.position.set(0.18, 0.01, 0);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.035), wheelMat);
      spoke.position.set(0, -0.02, 0);
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), hubMat);
      hub.position.set(0, -0.02, 0.01);
      this.steeringWheel.add(topBar, centerMarker, bottomBar, leftBar, rightBar, spoke, hub);
    }

    this.cockpitGroup.add(this.steeringWheel);
  }

  applyCockpitTheme(theme) {
    this.currentTheme = theme;
    if (this.hoodMat) this.hoodMat.color.set(theme.hoodColor);
    if (this.dashMat) this.dashMat.color.set(theme.dashColor);
    if (this.pillarMat) this.pillarMat.color.set(theme.pillarColor);
    for (const mat of this.ambientStrips) {
      mat.color.set(theme.ambientColor);
    }
    this._rebuildSteeringWheel(theme);
  }

  setRoadMode(twoWay) {
    this.roadTexture = twoWay ? this.roadTextureTwoWay : this.roadTextureOneWay;
    if (this.roadMesh) {
      this.roadMesh.material.map = this.roadTexture;
      this.roadMesh.material.needsUpdate = true;
    }
  }

  triggerShake() {
    this.shakeTimer = 0.45;
  }

  _updateSkyCycle(progress) {
    // 0.0~0.3: 日出 -> 白天 | 0.3~0.55: 白天 | 0.55~0.8: 白天 -> 夕陽 | 0.8~1.0: 夕陽 -> 月光夜晚
    const sky = this.scene.background;
    const fog = this.scene.fog.color;
    let lampOn = true;

    if (progress < 0.3) {
      const t = progress / 0.3;
      sky.copy(this._skyColors.sunrise).lerp(this._skyColors.day, t);
      fog.copy(this._fogColors.sunrise).lerp(this._fogColors.day, t);
      this.sunMesh.visible = true;
      this.sunMesh.position.y = THREE.MathUtils.lerp(10, 58, t);
      this.sunMesh.material.color.set('#ff9e5e').lerp(new THREE.Color('#fff5cc'), t);
      this.moonMesh.material.opacity = 0;
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.2, 1.8, t);
      lampOn = t < 0.45;
    } else if (progress < 0.55) {
      sky.copy(this._skyColors.day);
      fog.copy(this._fogColors.day);
      this.sunMesh.visible = true;
      this.sunMesh.position.y = 58;
      this.sunMesh.material.color.set('#fff5cc');
      this.moonMesh.material.opacity = 0;
      this.hemiLight.intensity = 1.85;
      lampOn = false;
    } else if (progress < 0.8) {
      const t = (progress - 0.55) / 0.25;
      sky.copy(this._skyColors.day).lerp(this._skyColors.sunset, t);
      fog.copy(this._fogColors.day).lerp(this._fogColors.sunset, t);
      this.sunMesh.visible = true;
      this.sunMesh.position.y = THREE.MathUtils.lerp(58, 8, t);
      this.sunMesh.material.color.set('#fff5cc').lerp(new THREE.Color('#ff3c38'), t);
      this.moonMesh.material.opacity = 0;
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.85, 1.15, t);
      lampOn = t > 0.55;
    } else {
      const t = (progress - 0.8) / 0.2;
      sky.copy(this._skyColors.sunset).lerp(this._skyColors.night, t);
      fog.copy(this._fogColors.sunset).lerp(this._fogColors.night, t);
      this.sunMesh.visible = t < 0.35;
      this.sunMesh.position.y = THREE.MathUtils.lerp(8, -18, t);
      this.moonMesh.material.opacity = Math.min(1, t * 1.25);
      this.moonMesh.position.y = THREE.MathUtils.lerp(20, 44, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.95, t);
      lampOn = true;
    }

    const bulbColor = lampOn ? '#ffe066' : '#353a54';
    for (const mat of this.streetBulbs) {
      mat.color.set(bulbColor);
    }
  }

  update(dt, speedMs, playerX, steerNorm, isBoosting, isBraking, isInvincible, progress = 0, skyMode = 'cycle', policeAlert = false, remainingM = null) {
    if (this.finishArch) {
      if (remainingM !== null && remainingM <= 220 && remainingM > -15) {
        this.finishArch.visible = true;
        this.finishArch.position.z = -remainingM;
      } else {
        this.finishArch.visible = false;
      }
    }
    let skyProgress = progress;
    if (skyMode === 'sunrise') skyProgress = 0.0;
    else if (skyMode === 'day') skyProgress = 0.42;
    else if (skyMode === 'sunset') skyProgress = 0.72;
    else if (skyMode === 'night') skyProgress = 1.0;
    this._updateSkyCycle(skyProgress);

    // 道路貼圖捲動
    this.roadTexture.offset.y -= (speedMs * dt) / 16.25;

    // 都市大樓與路燈捲動循環
    for (const item of this.sceneryChunks) {
      item.group.position.z += speedMs * dt;
      if (item.group.position.z > 20) {
        item.group.position.z -= item.total;
      }
    }

    // 玩家左右移動與車身微傾
    this.playerRig.position.x = playerX;
    this.playerRig.rotation.z = THREE.MathUtils.lerp(this.playerRig.rotation.z, -steerNorm * 0.04, 0.18);

    // 方向盤同步旋轉
    if (this.steeringWheel) {
      this.steeringWheel.rotation.z = -steerNorm * 0.95;
    }

    // 氣氛燈顏色切換
    const baseAmbient = this.currentTheme ? this.currentTheme.ambientColor : '#35e8ff';
    let targetColor = isBoosting ? '#ff2e63' : isBraking ? '#ff9f1c' : baseAmbient;

    if (policeAlert) {
      const sirenBlue = Math.floor(performance.now() / 160) % 2 === 0;
      targetColor = sirenBlue ? '#2979ff' : '#ff1e42';
    } else if (!isBoosting && !isBraking && this.currentTheme?.isRgb) {
      const hue = (performance.now() * 0.0004) % 1;
      const c = new THREE.Color().setHSL(hue, 0.95, 0.58);
      targetColor = `#${c.getHexString()}`;
    }

    for (const mat of this.ambientStrips) {
      mat.color.set(targetColor);
    }

    // 加速拉寬視野 FOV，煞車前傾
    const baseFov = this.isMobile ? 64 : 72;
    const targetFov = isBoosting ? baseFov + 14 : isBraking ? baseFov - 6 : baseFov;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 0.1);
    this.camera.updateProjectionMatrix();

    // 碰撞震動與無敵閃爍
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      this.camera.position.x = (Math.random() - 0.5) * 0.18;
      this.camera.position.y = 1.35 + (Math.random() - 0.5) * 0.14;
    } else {
      this.camera.position.x = 0;
      this.camera.position.y = 1.35;
    }

    // 無敵保護時微幅閃爍車內氣氛燈
    if (isInvincible) {
      const blink = Math.floor(performance.now() / 100) % 2 === 0;
      for (const mat of this.ambientStrips) {
        mat.color.set(blink ? '#ffffff' : '#ff2e63');
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
