/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// --- CONFIGURATION ---
const PLANE_COUNT = 10;
const GRID_SIZE = 32;
const AGENTS_PER_PLANE = 10;
const Q_AGENTS = 5;
const GENDERED_AGENTS = 5;
const CANVAS_SIZE = 512;
const CELL_SIZE = CANVAS_SIZE / GRID_SIZE;
const TOTAL_AGENTS = 50;

const COLORS = [
  '#C0C0C0', '#FFC0CB', '#00BFFF', '#FFFF00', '#FF0000',
  '#008000', '#800080', '#FFA500', '#000000', '#FFD700',
];
const COLOR_NAMES = [
  'Silver', 'Pink', 'Blue', 'Yellow', 'Red',
  'Green', 'Purple', 'Orange', 'Black', 'Gold',
];

const BROWN_COLOR = '#A52A2A';
const GOLDEN_BROWN_COLOR = '#966919';

// --- TYPES ---
type AgentGender = 'WQ' | 'MQ';
type MarkType = 'Q' | 'W' | 'M';

interface Intersection {
    x: number;
    y: number;
    color: string;
}

interface Mark {
  x: number;
  y: number;
  type: MarkType;
  label: number; // 0-9
  color: string;
}

interface PlaneData {
  planeIndex: number;
  zIndex: number;
  marks: Mark[];
  verticalMarks: Mark[];
  horizontalMarks: Mark[];
  intersections: Intersection[];
  planeColor: string;
  qIsVertical: boolean;
}

interface MeiosisMarkLocation {
  x: number;
  y: number;
}
interface MeiosisObject {
  zIndexes: number[];
  markLocationsByPlane: MeiosisMarkLocation[][];
}

interface Agent {
  id: number;
  gender: AgentGender;
  planes: PlaneData[];
  fitness: number;
  lifePoints: number;
  element: HTMLDivElement | null;
  zPermutation: number[];
  meiosisObject: MeiosisObject;
}

// --- UTILITY FUNCTIONS ---
function getBoundingBox(marks: Mark[]): { minX: number, minY: number, maxX: number, maxY: number } | null {
    if (marks.length === 0) return null;
    let minX = GRID_SIZE, minY = GRID_SIZE, maxX = 0, maxY = 0;
    marks.forEach(m => {
        minX = Math.min(minX, m.x);
        minY = Math.min(minY, m.y);
        maxX = Math.max(maxX, m.x);
        maxY = Math.max(maxY, m.y);
    });
    return { minX, minY, maxX, maxY };
}

// --- SIMULATION CLASS ---
class Simulation {
  agents: Agent[] = [];
  worldGrid: (Agent | null)[];
  selectedAgent: Agent | null = null;
  
  constructor() {
    this.worldGrid = new Array(100).fill(null);
    this.populateWorld();
  }
  
  populateWorld() {
    for (let i = 0; i < TOTAL_AGENTS; i++) {
      const gender: AgentGender = Math.random() < 0.5 ? 'WQ' : 'MQ';
      const agent = this.createAgent(i, gender);
      this.agents.push(agent);
      
      let position;
      do {
        position = Math.floor(Math.random() * this.worldGrid.length);
      } while (this.worldGrid[position]);
      this.worldGrid[position] = agent;
    }
    this.renderWorldGrid();
  }
  
  createAgent(id: number, gender: AgentGender): Agent {
    const planes: PlaneData[] = [];
    
    // Generate ordered, unique Z-indices between 0 and 31
    const zIndexes = new Set<number>();
    while (zIndexes.size < PLANE_COUNT) {
        zIndexes.add(Math.floor(Math.random() * GRID_SIZE));
    }
    const sortedZ = Array.from(zIndexes).sort((a, b) => a - b);
    
    for (let i = 0; i < PLANE_COUNT; i++) {
      planes.push(this.generatePlaneData(i, sortedZ[i], gender));
    }

    // Generate Z-permutation for the new connection type
    const zPermutation = Array.from({length: 10}, (_, k) => k);
    for (let i = zPermutation.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [zPermutation[i], zPermutation[j]] = [zPermutation[j], zPermutation[i]];
    }

    const meiosisObject = this.createMeiosisObject(planes);

    // --- FITNESS CALCULATION ---
    let totalLength = 0;
    let totalUniqueArea = 0;
    let totalSharedArea = 0;
    let totalZAxisLength = 0;

    planes.forEach(plane => {
        for(let i = 0; i < plane.marks.length - 1; i++) {
            const markA = plane.marks[i];
            const markB = plane.marks[i+1];
            totalLength += Math.sqrt(Math.pow(markA.x - markB.x, 2) + Math.pow(markA.y - markB.y, 2));
        }
        const qMarks = plane.marks.filter(m => m.type === 'Q');
        const genderedMarks = plane.marks.filter(m => m.type !== 'Q');
        const qBox = getBoundingBox(qMarks);
        const genderedBox = getBoundingBox(genderedMarks);

        if (qBox && genderedBox) {
            const iMinX = Math.max(qBox.minX, genderedBox.minX), iMinY = Math.max(qBox.minY, genderedBox.minY);
            const iMaxX = Math.min(qBox.maxX, genderedBox.maxX), iMaxY = Math.min(qBox.maxY, genderedBox.maxY);
            const iWidth = iMaxX - iMinX + 1, iHeight = iMaxY - iMinY + 1;
            const sharedArea = (iWidth > 0 && iHeight > 0) ? iWidth * iHeight : 0;
            const qArea = (qBox.maxX - qBox.minX + 1) * (qBox.maxY - qBox.minY + 1);
            const genderedArea = (genderedBox.maxX - genderedBox.minX + 1) * (genderedBox.maxY - genderedBox.minY + 1);
            totalSharedArea += sharedArea;
            totalUniqueArea += (qArea - sharedArea) + (genderedArea - sharedArea);
        }
    });

    for (let i = 0; i < planes.length - 1; i++) {
        const plane1 = planes[i];
        const plane2 = planes[i+1];
        plane1.marks.forEach(mark1 => {
            const mark2 = plane2.marks.find(m => m.label === mark1.label);
            if (mark2) {
                const dx = mark2.x - mark1.x, dy = mark2.y - mark1.y, dz = plane2.zIndex - plane1.zIndex;
                totalZAxisLength += Math.sqrt(dx*dx + dy*dy + dz*dz);
            }
        });
    }

    const fitness = totalLength + totalUniqueArea - totalSharedArea + totalZAxisLength;

    return {
      id,
      gender,
      planes,
      fitness: parseFloat(fitness.toFixed(2)),
      lifePoints: 100,
      element: null,
      zPermutation,
      meiosisObject,
    };
  }
  
  generatePlaneData(planeIndex: number, zIndex: number, gender: AgentGender): PlaneData {
    const rawMarks: {x: number, y: number, type: MarkType}[] = [];
    const positions = new Set<string>();
    const genderedMarkType: MarkType = gender === 'WQ' ? 'W' : 'M';
    const types: MarkType[] = [
      ...Array(Q_AGENTS).fill('Q'), ...Array(GENDERED_AGENTS).fill(genderedMarkType),
    ];
    types.sort(() => Math.random() - 0.5);

    for (let i = 0; i < AGENTS_PER_PLANE; i++) {
      let x, y, key;
      do {
        x = Math.floor(Math.random() * GRID_SIZE);
        y = Math.floor(Math.random() * GRID_SIZE);
        key = `${x},${y}`;
      } while (positions.has(key));
      positions.add(key);
      rawMarks.push({ x, y, type: types[i] });
    }

    const labeledMarks: Mark[] = [];
    let remainingMarks = [...rawMarks];
    let labelCounter = 0;

    if (gender === 'MQ') {
        remainingMarks.sort((a,b) => a.x - b.x || a.y - b.y);
        for(let i = 0; i < 5; i++) labeledMarks.push({...remainingMarks.shift()!, label: labelCounter++, color: ''});
        remainingMarks.sort((a,b) => a.y - b.y || a.x - b.x);
        for(let i = 0; i < 5; i++) labeledMarks.push({...remainingMarks.shift()!, label: labelCounter++, color: ''});
    } else {
        remainingMarks.sort((a,b) => a.y - b.y || a.x - b.x);
        for(let i = 0; i < 5; i++) labeledMarks.push({...remainingMarks.shift()!, label: labelCounter++, color: ''});
        remainingMarks.sort((a,b) => a.x - b.x || a.y - b.y);
        for(let i = 0; i < 5; i++) labeledMarks.push({...remainingMarks.shift()!, label: labelCounter++, color: ''});
    }

    labeledMarks.forEach(mark => {
        mark.color = COLORS[(mark.label + planeIndex) % PLANE_COUNT];
    });

    const qIsVertical = Math.random() < 0.5;
    const verticalMarks = labeledMarks.filter(m => (m.type === 'Q') ? qIsVertical : !qIsVertical);
    const horizontalMarks = labeledMarks.filter(m => (m.type === 'Q') ? !qIsVertical : qIsVertical);

    const intersections: Intersection[] = [];
    verticalMarks.forEach(v => {
        horizontalMarks.forEach(h => {
            const color = getIntersectionColor(v.color, h.color);
            if(color) {
                intersections.push({x: v.x, y: h.y, color});
            }
        });
    });

    return {
      planeIndex,
      zIndex,
      marks: labeledMarks.sort((a,b) => a.label - b.label),
      verticalMarks,
      horizontalMarks,
      intersections,
      planeColor: COLORS[planeIndex % COLORS.length],
      qIsVertical
    };
  }

  createMeiosisObject(planes: PlaneData[]): MeiosisObject {
    // Part 1: Select 5 Z-axis locations
    const zIndexes = planes.map(p => p.zIndex);
    for (let i = zIndexes.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [zIndexes[i], zIndexes[j]] = [zIndexes[j], zIndexes[i]];
    }
    const selectedZIndexes = zIndexes.slice(0, 5).sort((a, b) => a - b);
    
    // Part 2: Select 5 mark locations from each of the 10 planes
    const markLocationsByPlane: MeiosisMarkLocation[][] = [];
    for (const plane of planes) {
        const shuffledMarks = [...plane.marks].sort(() => 0.5 - Math.random());
        const selectedMarks = shuffledMarks.slice(0, 5);
        markLocationsByPlane.push(selectedMarks.map(mark => ({ x: mark.x, y: mark.y })));
    }

    return {
        zIndexes: selectedZIndexes,
        markLocationsByPlane,
    };
  }

  renderWorldGrid() {
    const gridEl = document.getElementById('world-grid');
    if (!gridEl) return;
    gridEl.innerHTML = '';
    this.worldGrid.forEach(agent => {
        if (agent) {
            const agentEl = document.createElement('div');
            agentEl.className = 'world-agent';
            agentEl.textContent = agent.gender;
            const agentColor = agent.gender === 'WQ' ? COLORS[1] : COLORS[2];
            agentEl.style.backgroundColor = agentColor;
            agentEl.style.borderColor = agentColor;
            agentEl.style.setProperty('--agent-color', agentColor);
            agentEl.addEventListener('click', () => this.selectAgent(agent));
            agent.element = agentEl;
            gridEl.appendChild(agentEl);
        } else {
            const emptyEl = document.createElement('div');
            gridEl.appendChild(emptyEl);
        }
    });
  }

  selectAgent(agent: Agent) {
    if(this.selectedAgent && this.selectedAgent.element) {
        this.selectedAgent.element.classList.remove('selected');
    }
    this.selectedAgent = agent;
    agent.element?.classList.add('selected');
    
    document.getElementById('agent-inspector')?.classList.remove('collapsed');
    renderAgentInspector(agent);
  }
}

// --- RENDERING ---
function renderAgentInspector(agent: Agent) {
    (document.getElementById('agent-title') as HTMLElement).textContent = `Agent #${agent.id} (${agent.gender})`;
    (document.getElementById('stat-fitness') as HTMLElement).textContent = agent.fitness.toString();
    (document.getElementById('stat-lp') as HTMLElement).textContent = agent.lifePoints.toString();

    renderInspector3D(agent);
    renderInspector2D(agent);
    renderMeiosisObject(agent);
    renderDataOutputs(agent);
}

function renderInspector3D(agent: Agent) {
    const scene = document.getElementById('inspector-scene') as HTMLElement;
    scene.innerHTML = '';

    const SCENE_SIZE = 150;
    const SCENE_CELL_SIZE = SCENE_SIZE / GRID_SIZE;
    
    const minZ = agent.planes[0].zIndex;
    const maxZ = agent.planes[agent.planes.length - 1].zIndex;
    const zRange = maxZ - minZ;
    const zCenter = minZ + zRange / 2;
    const Z_SCALE = zRange > 0 ? (SCENE_SIZE / zRange) * 0.9 : 1;
    
    agent.planes.forEach(planeData => {
        const planeEl = document.createElement('div');
        planeEl.className = 'plane';
        const zPos = (planeData.zIndex - zCenter) * Z_SCALE;
        planeEl.style.transform = `translateZ(${zPos}px)`;
        const canvas = document.createElement('canvas');
        canvas.width = CANVAS_SIZE;
        canvas.height = CANVAS_SIZE;
        planeEl.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        if(ctx) drawPlaneOnCanvas(ctx, planeData);
        scene.appendChild(planeEl);
    });

    for (let i = 0; i < agent.planes.length - 1; i++) {
        const plane1 = agent.planes[i];
        const plane2 = agent.planes[i + 1];
        
        plane1.marks.forEach((mark1, markIndex) => {
            // Render Z-Axis Mark Connection "Strings"
            const mark2 = plane2.marks.find(m => m.label === mark1.label);
            if (mark2) {
                create3DLine(scene, mark1.x, mark1.y, plane1.zIndex, mark2.x, mark2.y, plane2.zIndex, mark1.color, 'connection-line-3d', SCENE_CELL_SIZE, zCenter, Z_SCALE);
            }

            // Render new Permuted Z-Axis Connection "Strings"
            const permutedLabel = agent.zPermutation[mark1.label];
            const permutedMark2 = plane2.marks.find(m => m.label === permutedLabel);
            if (permutedMark2) {
                create3DLine(scene, mark1.x, mark1.y, plane1.zIndex, permutedMark2.x, permutedMark2.y, plane2.zIndex, 'white', 'permuted-line-3d', SCENE_CELL_SIZE, zCenter, Z_SCALE);
            }
        });

        const matchedIntersections = new Set<Intersection>();
        plane1.intersections.forEach(int1 => {
            const closestMatch = plane2.intersections
                .filter(int2 => int1.color === int2.color && !matchedIntersections.has(int2))
                .sort((a,b) => (Math.hypot(int1.x - a.x, int1.y - a.y) - Math.hypot(int1.x - b.x, int1.y - b.y)))[0];

            if (closestMatch) {
                matchedIntersections.add(closestMatch);
                 create3DLine(scene, int1.x, int1.y, plane1.zIndex, closestMatch.x, closestMatch.y, plane2.zIndex, int1.color, 'intersection-line-3d', SCENE_CELL_SIZE, zCenter, Z_SCALE);
            }
        });
    }
}

function create3DLine(scene: HTMLElement, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, color: string, className: string, scale: number, zCenter: number, zScale: number) {
    const p1x = x1 * scale + scale / 2;
    const p1y = y1 * scale + scale / 2;
    const p1z = (z1 - zCenter) * zScale;
    const p2x = x2 * scale + scale / 2;
    const p2y = y2 * scale + scale / 2;
    const p2z = (z2 - zCenter) * zScale;
    const dx = p2x - p1x, dy = p2y - p1y, dz = p2z - p1z;
    const distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
    if(distance === 0) return;
    const rotX = Math.acos(dz / distance) * (180 / Math.PI);
    const rotY = Math.atan2(dy, dx) * (180 / Math.PI);
    const line = document.createElement('div');
    line.className = className;
    if(className !== 'permuted-line-3d') line.style.backgroundColor = color;
    line.style.height = `${distance}px`;
    line.style.transform = `translate3d(${p1x}px, ${p1y}px, ${p1z}px) rotateZ(${rotY}deg) rotateY(${-rotX}deg)`;
    scene.appendChild(line);
}

function renderInspector2D(agent: Agent) {
    const container = document.getElementById('inspector-planes') as HTMLElement;
    container.innerHTML = '';
    agent.planes.forEach((planeData) => {
        const canvasContainer = document.createElement('div');
        canvasContainer.className = 'plane-2d-container';
        const canvas = document.createElement('canvas');
        canvas.width = CANVAS_SIZE;
        canvas.height = CANVAS_SIZE;
        const label = document.createElement('div');
        label.className = 'plane-label';
        label.textContent = `P${planeData.planeIndex} (Z:${planeData.zIndex}) - ${COLOR_NAMES[planeData.planeIndex]}`;
        canvasContainer.appendChild(label);
        canvasContainer.appendChild(canvas);
        container.appendChild(canvasContainer);
        const ctx = canvas.getContext('2d');
        if (ctx) drawPlaneOnCanvas(ctx, planeData);
    });
}

function drawPlaneOnCanvas(ctx: CanvasRenderingContext2D, planeData: PlaneData) {
  const { marks, verticalMarks, horizontalMarks, intersections } = planeData;

  verticalMarks.forEach(v => {
    ctx.strokeStyle = v.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(v.x * CELL_SIZE + CELL_SIZE / 2, 0);
    ctx.lineTo(v.x * CELL_SIZE + CELL_SIZE / 2, CANVAS_SIZE);
    ctx.stroke();
  });
  horizontalMarks.forEach(h => {
    ctx.strokeStyle = h.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h.y * CELL_SIZE + CELL_SIZE / 2);
    ctx.lineTo(CANVAS_SIZE, h.y * CELL_SIZE + CELL_SIZE / 2);
    ctx.stroke();
  });
  
  intersections.forEach(intersection => {
      ctx.fillStyle = intersection.color;
      const markSize = CELL_SIZE * 0.8;
      const x = intersection.x * CELL_SIZE + (CELL_SIZE - markSize) / 2;
      const y = intersection.y * CELL_SIZE + (CELL_SIZE - markSize) / 2;
      ctx.fillRect(x, y, markSize, markSize);
  });

  const qMarks = marks.filter(m => m.type === 'Q');
  const genderedMarks = marks.filter(m => m.type !== 'Q');
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  drawBoundingBox(ctx, qMarks);
  drawBoundingBox(ctx, genderedMarks);
  ctx.setLineDash([]);
  
  ctx.strokeStyle = 'rgba(100, 100, 100, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < marks.length - 1; i++) {
    const markA = marks[i];
    const markB = marks[i+1];
    ctx.moveTo(markA.x * CELL_SIZE + CELL_SIZE / 2, markA.y * CELL_SIZE + CELL_SIZE / 2);
    ctx.lineTo(markB.x * CELL_SIZE + CELL_SIZE / 2, markB.y * CELL_SIZE + CELL_SIZE / 2);
  }
  ctx.stroke();

  marks.forEach((mark) => {
    const startX = mark.x * CELL_SIZE + CELL_SIZE / 2;
    const startY = mark.y * CELL_SIZE + CELL_SIZE / 2;
    ctx.fillStyle = mark.color;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(startX, startY, CELL_SIZE * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const textColors = ['#000', '#000', '#FFF', '#000', '#FFF', '#FFF', '#FFF', '#000', '#FFF', '#000'];
    const colorIndex = COLORS.indexOf(mark.color);
    ctx.fillStyle = textColors[colorIndex] ?? '#FFF';
    ctx.font = `bold ${CELL_SIZE * 0.45}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark.label.toString(), startX, startY);
  });
}

function drawBoundingBox(ctx: CanvasRenderingContext2D, marks: Mark[]) {
    const box = getBoundingBox(marks);
    if (!box) return;
    ctx.strokeRect(box.minX * CELL_SIZE, box.minY * CELL_SIZE, (box.maxX - box.minX + 1) * CELL_SIZE, (box.maxY - box.minY + 1) * CELL_SIZE);
}

function renderMeiosisObject(agent: Agent) {
    const container = document.getElementById('meiosis-object-display') as HTMLElement;
    if (!container) return;

    let content = '<strong>Selected Z-Axis Locations:</strong>\n';
    content += agent.meiosisObject.zIndexes.join(', ');
    content += '\n\n<strong>Selected Mark Locations (by original Plane Index):</strong>\n';
    
    agent.meiosisObject.markLocationsByPlane.forEach((locations, planeIndex) => {
        const planeZ = agent.planes[planeIndex].zIndex;
        content += ` P${planeIndex} (Z:${planeZ}): `;
        content += locations.map(loc => `(${loc.x},${loc.y})`).join(', ');
        content += '\n';
    });
    
    container.textContent = content;
}

// --- DATA OUTPUTS ---
function renderDataOutputs(agent: Agent) {
    const dataContainers = {
        strings: document.getElementById('data-strings') as HTMLElement,
        crossings: document.getElementById('crossing-analysis') as HTMLElement,
        connections: document.getElementById('connection-analysis') as HTMLElement,
        areas: document.getElementById('area-analysis') as HTMLElement,
        zAxis: document.getElementById('z-axis-connections') as HTMLElement,
        volumes: document.getElementById('object-volumes') as HTMLElement,
        permuted: document.getElementById('permuted-connections') as HTMLElement,
    };
    Object.values(dataContainers).forEach(c => c.innerHTML = '');

    let permutedStr = `<strong>Permutation Map: ${agent.zPermutation.join(', ')}</strong>\n`;
    for (let i = 0; i < agent.planes.length - 1; i++) {
        const plane1 = agent.planes[i];
        const plane2 = agent.planes[i+1];
        permutedStr += `<strong>P${plane1.planeIndex}(Z:${plane1.zIndex}) -> P${plane2.planeIndex}(Z:${plane2.zIndex})</strong>\n`;
        plane1.marks.forEach(mark1 => {
            const permutedLabel = agent.zPermutation[mark1.label];
            const mark2 = plane2.marks.find(m => m.label === permutedLabel);
            if (mark2) {
                 permutedStr += `  Mark ${mark1.label} (${mark1.type}) -> Mark ${mark2.label} (${mark2.type})\n`;
            }
        });
    }
    dataContainers.permuted.innerHTML = `<p>${permutedStr}</p>`;


    let volumeStr = ``;
    for (let i = 0; i < agent.planes.length - 1; i++) {
        const p1 = agent.planes[i], p2 = agent.planes[i+1];
        const height = p2.zIndex - p1.zIndex;
        const volume = height * GRID_SIZE * GRID_SIZE;
        volumeStr += `<strong>P${p1.planeIndex}-P${p2.planeIndex}:</strong> Height: ${height}, Volume: ${volume} units³\n`;
    }
    dataContainers.volumes.innerHTML = `<p>${volumeStr}</p>`;

    for (let i = 0; i < agent.planes.length - 1; i++) {
        const plane1 = agent.planes[i];
        const plane2 = agent.planes[i+1];
        let zStr = `<strong>P${plane1.planeIndex}(Z:${plane1.zIndex}) -> P${plane2.planeIndex}(Z:${plane2.zIndex}) Connections:</strong>\n`;
        plane1.marks.forEach(mark1 => {
            const mark2 = plane2.marks.find(m => m.label === mark1.label);
            if (mark2) {
                const color1 = COLOR_NAMES[COLORS.indexOf(mark1.color)] || 'N/A';
                const color2 = COLOR_NAMES[COLORS.indexOf(mark2.color)] || 'N/A';
                zStr += `  Mark ${mark1.label}: ${mark1.type}(${color1}) -> ${mark2.type}(${color2})\n`;
            }
        });
        dataContainers.zAxis.innerHTML += `<p>${zStr}</p>`;
    }

    agent.planes.forEach(plane => {
        let str = `<strong>P${plane.planeIndex} (Z:${plane.zIndex}, ${COLOR_NAMES[plane.planeIndex]}):</strong>\n`;
        for (let i=0; i < plane.marks.length - 1; i++) str += ` ${plane.marks[i].label}(${plane.marks[i].type})->${plane.marks[i+1].label}(${plane.marks[i+1].type}) |`;
        dataContainers.strings.innerHTML += `<p>${str.slice(0, -2)}</p>`;

        let crossStr = `<strong>P${plane.planeIndex} (Z:${plane.zIndex}) Crossings:</strong>\n`;
        if (plane.intersections.length > 0) {
            plane.intersections.forEach(inter => {
                crossStr += `  (${inter.x},${inter.y}) -> ${inter.color}\n`;
            });
        } else {
            crossStr += '  None\n';
        }
        dataContainers.crossings.innerHTML += `<p>${crossStr}</p>`;

        let connStr = `<strong>P${plane.planeIndex} (Z:${plane.zIndex}) Connections:</strong>\n`;
        for (let i = 0; i < plane.marks.length - 1; i++) {
            const markA = plane.marks[i], markB = plane.marks[i+1];
            const colorA = COLOR_NAMES[COLORS.indexOf(markA.color)] || 'N/A';
            const colorB = COLOR_NAMES[COLORS.indexOf(markB.color)] || 'N/A';
            connStr += `  ${markA.label}(${markA.type}, ${colorA}) -> ${markB.label}(${markB.type}, ${colorB})\n`;
        }
        dataContainers.connections.innerHTML += `<p>${connStr}</p>`;

        let areaStr = `<strong>P${plane.planeIndex} (Z:${plane.zIndex}) Area Analysis:</strong>\n`;
        const qMarks = plane.marks.filter(m => m.type === 'Q');
        const genderedMarks = plane.marks.filter(m => m.type !== 'Q');
        const qBox = getBoundingBox(qMarks);
        const genderedBox = getBoundingBox(genderedMarks);
        if (qBox && genderedBox) {
            const iMinX = Math.max(qBox.minX, genderedBox.minX), iMinY = Math.max(qBox.minY, genderedBox.minY);
            const iMaxX = Math.min(qBox.maxX, genderedBox.maxX), iMaxY = Math.min(qBox.maxY, genderedBox.maxY);
            const iWidth = iMaxX - iMinX + 1, iHeight = iMaxY - iMinY + 1;
            const sharedArea = (iWidth > 0 && iHeight > 0) ? iWidth * iHeight : 0;
            const qArea = (qBox.maxX - qBox.minX + 1) * (qBox.maxY - qBox.minY + 1);
            const genderedArea = (genderedBox.maxX - genderedBox.minX + 1) * (genderedBox.maxY - genderedBox.minY + 1);
            areaStr += `  Shared Area: ${sharedArea} units²\n  Unique Q Area: ${qArea - sharedArea} units²\n  Unique ${agent.gender === 'WQ' ? 'W' : 'M'} Area: ${genderedArea - sharedArea} units²\n`;
        } else { areaStr += '  Not enough marks to calculate area.\n'; }
        dataContainers.areas.innerHTML += `<p>${areaStr}</p>`;
    });
}

// --- COLOR & UTILITY FUNCTIONS ---
function hexToRgb(hex: string): {r: number, g: number, b: number} | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {r: parseInt(result[1], 16), g: parseInt(result[2], 16), b: parseInt(result[3], 16)} : null;
}
function rgbToHex(r: number, g: number, b: number): string {
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
}
function blendColors(colorA: string, colorB: string): string {
    const rgbA = hexToRgb(colorA), rgbB = hexToRgb(colorB);
    if (!rgbA || !rgbB) return colorA;
    const r = Math.round(rgbA.r * 0.5 + rgbB.r * 0.5);
    const g = Math.round(rgbA.g * 0.5 + rgbB.g * 0.5);
    const b = Math.round(rgbA.b * 0.5 + rgbB.b * 0.5);
    return rgbToHex(r, g, b);
}
function getIntersectionColor(colorA: string, colorB: string): string | null {
  const indexA = COLORS.indexOf(colorA), indexB = COLORS.indexOf(colorB);
  if (indexA === -1 || indexB === -1) return null;
  if (colorA === colorB) return BROWN_COLOR;
  if ((indexA === 1 && indexB === 8) || (indexA === 8 && indexB === 1)) return BROWN_COLOR;
  if (Math.abs(indexA - indexB) === 5) return BROWN_COLOR;
  if((indexA === 0 && indexB === 9) || (indexA === 9 && indexB === 0)) return GOLDEN_BROWN_COLOR;
  if(indexA === 0 || indexA === 9 || indexB === 0 || indexB === 9) return blendColors(colorA, colorB);
  if ((indexA === 2 && indexB === 5) || (indexA === 5 && indexB === 2)) return COLORS[3];
  return null;
}

// --- INITIALIZATION & EVENT LISTENERS ---
function initializeApp() {
  new Simulation();
  document.getElementById('inspector-toggle-btn')?.addEventListener('click', () => {
    document.getElementById('agent-inspector')?.classList.toggle('collapsed');
  });
  document.querySelectorAll('.tab-button').forEach(button => {
    button.addEventListener('click', () => {
      const tabId = (button as HTMLElement).dataset.tab;
      if(!tabId) return;
      document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(tabId)?.classList.add('active');
    });
  });
}

initializeApp();