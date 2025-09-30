/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// --- CONFIGURATION ---
const PLANE_COUNT = 10;
const GRID_SIZE = 32; // Genetic plane grid size
const AGENTS_PER_PLANE = 10;
const Q_AGENTS = 5;
const GENDERED_AGENTS = 5;
const CANVAS_SIZE = 512;
const CELL_SIZE = CANVAS_SIZE / GRID_SIZE;
const TOTAL_AGENTS = 50;
const WORLD_WIDTH = 40; // Longitude segments
const WORLD_HEIGHT = 20; // Latitude segments

// Life Cycle & Economy
const FEMALE_FERTILITY_AGE = 250;
const MALE_FERTILITY_AGE = 300;
const COUPLING_DURATION = 3; // turns
const LP_INITIAL = 100;
const LP_METABOLISM_COST = 1;
const LP_MOVE_COST = 1;
const LP_UNCOUPLED_CHILD_COST = 1;
const LP_DESCENDANT_REWARD = 50;
const MEMORY_CAPACITY = 15;
const TURNS_PER_SEASON = 1;
const SEASON_MODIFIERS = [1.0, 1.25, 0.75, 0.5]; // Spring, Summer, Autumn, Winter
const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
const TILE_XP_THRESHOLDS = [100, 250, 500, 1000]; // XP needed to reach levels 1, 2, 3, 4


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
type AgentStrategy = 'Cooperative' | 'Exploitative';
type InteractionOutcome = 'Coupled';
type TileSpecialization = 'None' | 'Commune' | 'Extraction Hub' | 'Fortress';
type TilePolicy = 'Cooperative' | 'Exploitative' | 'Neutral';
type DiplomacyStatus = 'Ally' | 'Neutral' | 'War';

interface GridLocation { x: number; y: number; }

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
  gender: AgentGender;
  zIndexes: number[];
  markLocationsByPlane: MeiosisMarkLocation[][];
}

interface TileMemory {
    location: GridLocation;
    resourceLevel: number;
    cooperationLevel: number;
    visitedTurn: number;
}
interface AgentInteractionMemory {
    agentId: number;
    outcome: InteractionOutcome;
    turn: number;
}

interface Agent {
  id: number;
  gender: AgentGender;
  planes: PlaneData[];
  fitness: number;
  lifePoints: number;
  zPermutation: number[];
  meiosisObject: MeiosisObject;
  geneticDisposition: AgentStrategy;
  
  age: number;
  location: GridLocation;
  isFertile: boolean;
  isCoupling: number; // 0 if not, >0 for turns remaining
  couplingPartnerId: number | null;
  parentIds: [number, number] | null;
  childrenIds: number[];
  postFertilityDecay: number;

  memory: {
      tileMemory: TileMemory[];
      agentMemory: AgentInteractionMemory[];
  };
  currentCooperationScore: number;
  socialStatus: number;
}

interface TileData {
    stringFactor: number;
    crossingFactor: number;
    connectionFactor: number;
    areaFactor: number;
    zAxisFactor: number;
    volumeFactor: number;
    permutedFactor: number;
    resourceLevel: number;
    cooperationLevel: number; // 0 to 1

    // Progression & Society
    level: number;
    experience: number;
    specialization: TileSpecialization;
    policy: TilePolicy;
    diplomacy: Map<string, { status: DiplomacyStatus; tradeAgreement: boolean }>;
}

interface TurnHistory {
    turn: number;
    population: number;
    avgFitness: number;
    avgStringScore: number;
    avgAreaScore: number;
    avgConnectionScore: number;
    cooperativeRatio: number;
}

type TileEconomyStats = { [key: string]: number };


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
function shuffleArray<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}
function getTileCapacity(tile: TileData): number {
    return Math.floor(tile.resourceLevel / 100);
}


// --- SIMULATION CLASS ---
class Simulation {
  agents: Agent[] = [];
  agentMap: Map<number, Agent> = new Map();
  worldGrid: Agent[][][] = [];
  tiles: TileData[][] = [];
  selectedAgent: Agent | null = null;
  
  turn = 0;
  year = 0;
  season = 0; // 0:Spring, 1:Summer, 2:Autumn, 3:Winter
  
  isRunning = false;
  intervalId: number | null = null;
  nextAgentId = 0;
  history: TurnHistory[] = [];
  tileEconomyStats: TileEconomyStats = {};
  currentZoom = 1.0;
  
  constructor() {
    this.initializeWorld();
    this.populateWorld();
    this.renderWorldGrid();
    this.updateUI();
  }

  initializeWorld() {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
          this.worldGrid[y] = [];
          this.tiles[y] = [];
          for(let x = 0; x < WORLD_WIDTH; x++) {
              this.worldGrid[y][x] = [];
              this.tiles[y][x] = {
                  stringFactor: Math.random() * 2 - 1,
                  crossingFactor: Math.random() * 2 - 1,
                  connectionFactor: Math.random() * 2 - 1,
                  areaFactor: Math.random() * 2 - 1,
                  zAxisFactor: Math.random() * 2 - 1,
                  volumeFactor: Math.random() * 2 - 1,
                  permutedFactor: Math.random() * 2 - 1,
                  resourceLevel: 1000,
                  cooperationLevel: 0.5,
                  level: 0,
                  experience: 0,
                  specialization: 'None',
                  policy: 'Neutral',
                  diplomacy: new Map(),
              };
          }
      }
  }
  
  populateWorld() {
    for (let i = 0; i < TOTAL_AGENTS; i++) {
      const gender: AgentGender = Math.random() < 0.5 ? 'WQ' : 'MQ';
      let x, y;
      do {
        x = Math.floor(Math.random() * WORLD_WIDTH);
        y = Math.floor(Math.random() * WORLD_HEIGHT);
      } while (this.worldGrid[y][x].length >= getTileCapacity(this.tiles[y][x]));

      const agent = this.createAgent(gender, {x, y}, null);
      this.addAgent(agent);
    }
  }

  addAgent(agent: Agent) {
      this.agents.push(agent);
      this.agentMap.set(agent.id, agent);
      this.worldGrid[agent.location.y][agent.location.x].push(agent);
  }
  
  createAgent(gender: AgentGender, location: GridLocation, parentIds: [number, number] | null, inheritedPlanes?: PlaneData[]): Agent {
    const planes: PlaneData[] = inheritedPlanes ? [...inheritedPlanes] : [];
    
    if (!inheritedPlanes) {
        const zIndexes = new Set<number>();
        while (zIndexes.size < PLANE_COUNT) {
            zIndexes.add(Math.floor(Math.random() * GRID_SIZE));
        }
        const sortedZ = Array.from(zIndexes).sort((a, b) => a - b);
        for (let i = 0; i < PLANE_COUNT; i++) {
          planes.push(this.generatePlaneData(i, sortedZ[i], gender));
        }
    } else {
        const sortedPlanes = planes.sort((a,b) => a.zIndex - b.zIndex);
        sortedPlanes.forEach((plane, index) => {
            plane.planeIndex = index;
            plane.marks.forEach(mark => {
                mark.color = COLORS[(mark.label + plane.planeIndex) % PLANE_COUNT];
            });
        });
    }

    const zPermutation = Array.from({length: 10}, (_, k) => k);
    shuffleArray(zPermutation);

    const meiosisObject = this.createMeiosisObject(planes, gender);
    const fitnessMetrics = this.calculateFitnessMetrics(planes);
    const geneticDisposition: AgentStrategy = fitnessMetrics.connectionScore > fitnessMetrics.areaScore ? 'Cooperative' : 'Exploitative';

    return {
      id: this.nextAgentId++,
      gender,
      planes,
      fitness: parseFloat(fitnessMetrics.total.toFixed(2)),
      lifePoints: LP_INITIAL,
      zPermutation,
      meiosisObject,
      geneticDisposition,
      age: 0,
      location,
      isFertile: true,
      isCoupling: 0,
      couplingPartnerId: null,
      parentIds,
      childrenIds: [],
      postFertilityDecay: 0,
      memory: { tileMemory: [], agentMemory: [] },
      currentCooperationScore: geneticDisposition === 'Cooperative' ? 0.7 : 0.3,
      socialStatus: 0,
    };
  }

  calculateFitnessMetrics(planes: PlaneData[]): { total: number; stringScore: number; areaScore: number; connectionScore: number; } {
    let totalLength = 0, totalUniqueArea = 0, totalSharedArea = 0, totalZAxisLength = 0;
    planes.forEach(plane => {
        for(let i = 0; i < plane.marks.length - 1; i++) {
            totalLength += Math.hypot(plane.marks[i].x - plane.marks[i+1].x, plane.marks[i].y - plane.marks[i+1].y);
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
        planes[i].marks.forEach(mark1 => {
            const mark2 = planes[i+1].marks.find(m => m.label === mark1.label);
            if (mark2) {
                totalZAxisLength += Math.hypot(mark2.x - mark1.x, mark2.y - mark1.y, planes[i+1].zIndex - planes[i].zIndex);
            }
        });
    }
    const stringScore = totalLength;
    const areaScore = totalUniqueArea - totalSharedArea;
    const connectionScore = totalZAxisLength;
    const total = stringScore + areaScore + connectionScore;
    return { total, stringScore, areaScore, connectionScore };
  }
  
  generatePlaneData(planeIndex: number, zIndex: number, gender: AgentGender): PlaneData {
    const rawMarks: {x: number, y: number, type: MarkType}[] = [];
    const positions = new Set<string>();
    const genderedMarkType: MarkType = gender === 'WQ' ? 'W' : 'M';
    const types: MarkType[] = shuffleArray([
      ...Array(Q_AGENTS).fill('Q'), ...Array(GENDERED_AGENTS).fill(genderedMarkType),
    ]);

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
            if(color) intersections.push({x: v.x, y: h.y, color});
        });
    });

    return {
      planeIndex, zIndex, intersections, verticalMarks, horizontalMarks, qIsVertical,
      marks: labeledMarks.sort((a,b) => a.label - b.label),
      planeColor: COLORS[planeIndex % COLORS.length],
    };
  }

  createMeiosisObject(planes: PlaneData[], gender: AgentGender): MeiosisObject {
    const zIndexes = shuffleArray(planes.map(p => p.zIndex)).slice(0, 5).sort((a,b) => a - b);
    const markLocationsByPlane = planes.map(plane => 
        shuffleArray([...plane.marks]).slice(0, 5).map(mark => ({ x: mark.x, y: mark.y }))
    );
    return { gender, zIndexes, markLocationsByPlane };
  }

  // --- Simulation Loop ---
  toggleSimulation() {
      this.isRunning = !this.isRunning;
      if(this.isRunning) {
          this.intervalId = window.setInterval(() => this.tick(), 200);
          document.getElementById('play-pause-btn')!.textContent = 'Pause';
      } else {
          if(this.intervalId) clearInterval(this.intervalId);
          this.intervalId = null;
          document.getElementById('play-pause-btn')!.textContent = 'Play';
      }
  }

  tick() {
      this.turn++;
      this.season = (this.turn -1) % 4;
      this.year = Math.floor((this.turn - 1) / 4);

      this.processAllTiles();
      this.processTileDiplomacy();

      const agentsToProcess = shuffleArray([...this.agents]);
      const deceasedAgentIds = new Set<number>();

      for (const agent of agentsToProcess) {
          if(deceasedAgentIds.has(agent.id)) continue;
          this.processAgentTurn(agent, deceasedAgentIds);
      }
      
      this.agents = this.agents.filter(agent => !deceasedAgentIds.has(agent.id));
      
      this.updateTileEconomyStats();
      this.updateHistory();
      this.renderWorldGrid();
      this.updateUI();
  }

  processAllTiles() {
    const seasonalModifier = SEASON_MODIFIERS[this.season];
    for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let x = 0; x < WORLD_WIDTH; x++) {
            const tile = this.tiles[y][x];
            let regeneration = (0.1 + tile.cooperationLevel * 0.1);
            if (tile.specialization === 'Commune') regeneration *= 1.5;
            if (tile.specialization === 'Extraction Hub') regeneration *= 0.2;
            
            tile.resourceLevel = Math.min(20000, tile.resourceLevel + (regeneration * seasonalModifier));
        }
    }
  }

  processTileDiplomacy() {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
          for (let x = 0; x < WORLD_WIDTH; x++) {
              const tile = this.tiles[y][x];
              const neighbors = this.getNeighbors({x, y});
              for(const n_loc of neighbors) {
                  const neighborTile = this.tiles[n_loc.y][n_loc.x];
                  if (tile.policy === 'Cooperative' && neighborTile.policy === 'Cooperative') {
                      const key = `${n_loc.x},${n_loc.y}`;
                      if (!tile.diplomacy.has(key)) {
                          tile.diplomacy.set(key, {status: 'Neutral', tradeAgreement: true});
                          tile.resourceLevel += 50; // Trade bonus
                      }
                  }
              }
          }
      }
  }

  processAgentTurn(agent: Agent, deceasedAgentIds: Set<number>) {
      agent.age++;
      const maxAge = agent.gender === 'WQ' ? FEMALE_FERTILITY_AGE : MALE_FERTILITY_AGE;
      if(agent.age > maxAge) {
          agent.isFertile = false;
          agent.postFertilityDecay++;
          agent.lifePoints -= agent.postFertilityDecay;
      }
      agent.lifePoints -= LP_METABOLISM_COST;

      let unproductiveCost = 0;
      for (const childId of agent.childrenIds) {
          const child = this.agentMap.get(childId);
          if (child && child.childrenIds.length === 0) {
              unproductiveCost += LP_UNCOUPLED_CHILD_COST;
          }
      }
      agent.lifePoints -= unproductiveCost;

      this.updateCooperationScore(agent);
      
      this.processTileInteraction(agent);

      if (agent.lifePoints <= 0) {
          this.killAgent(agent, deceasedAgentIds);
          return;
      }

      if (agent.isCoupling > 0) {
          agent.isCoupling--;
          if (agent.isCoupling === 0 && agent.gender === 'WQ') {
              const partner = this.agentMap.get(agent.couplingPartnerId!);
              if(partner) {
                  this.reproduce(agent, partner);
                  partner.isCoupling = 0;
                  partner.couplingPartnerId = null;
              }
              agent.couplingPartnerId = null;
          }
          return;
      }

      if (agent.isFertile) {
          const partner = this.findPartner(agent);
          if (partner) {
              this.initiateCoupling(agent, partner);
              return;
          }
      }
      
      this.moveAgent(agent);
  }

  updateCooperationScore(agent: Agent) {
      let score = agent.currentCooperationScore;
      const dispositionScore = agent.geneticDisposition === 'Cooperative' ? 0.7 : 0.3;
      
      score += (dispositionScore - score) * 0.05;

      if (agent.memory.tileMemory.length > 0) {
          const avgCoop = agent.memory.tileMemory.reduce((acc, mem) => acc + mem.cooperationLevel, 0) / agent.memory.tileMemory.length;
          score += (avgCoop - score) * 0.1;
      }

      agent.currentCooperationScore = Math.max(0, Math.min(1, score));
  }

  processTileInteraction(agent: Agent) {
      const tile = this.tiles[agent.location.y][agent.location.x];
      let lifePointChange = 0;
      let xpGained = 0;
      const seasonalModifier = SEASON_MODIFIERS[this.season];
      const actionIsCooperative = agent.currentCooperationScore > 0.5;

      if (actionIsCooperative) {
          lifePointChange = 2 + (tile.cooperationLevel * 5);
          if(tile.specialization === 'Commune') lifePointChange *= 2;
          agent.lifePoints -= 0.5;
          tile.cooperationLevel = Math.min(1, tile.cooperationLevel + 0.02);
          xpGained = 2;
      } else {
          let exploitationFactor = 0.25;
          if (tile.specialization === 'Extraction Hub') exploitationFactor = 0.6;
          const exploitedAmount = tile.resourceLevel * exploitationFactor;
          lifePointChange = exploitedAmount * seasonalModifier;
          tile.resourceLevel -= exploitedAmount;
          tile.cooperationLevel = Math.max(0, tile.cooperationLevel - 0.01);
          xpGained = 1;
      }
      
      agent.lifePoints += lifePointChange;
      agent.socialStatus += xpGained; // Agent gains status for contributing
      tile.experience += xpGained;
      if (tile.level < TILE_XP_THRESHOLDS.length && tile.experience >= TILE_XP_THRESHOLDS[tile.level]) {
          this.levelUpTile(tile);
      }
  }

  levelUpTile(tile: TileData) {
      tile.level++;
      tile.experience = 0;

      // Auto-specialize based on inhabitants' influence
      const residents = this.worldGrid[this.getTileLocation(tile)!.y][this.getTileLocation(tile)!.x];
      if (residents.length > 0 && tile.specialization === 'None') {
          let coopWeight = 0;
          let exploitWeight = 0;
          residents.forEach(r => {
              const influence = 1 + r.socialStatus; // Status provides more weight
              if(r.geneticDisposition === 'Cooperative') coopWeight += influence;
              else exploitWeight += influence;
          });

          if(coopWeight > exploitWeight) tile.specialization = 'Commune';
          else tile.specialization = 'Extraction Hub';
      }
  }
  
  getTileLocation(tile: TileData): GridLocation | null {
      for(let y=0; y < WORLD_HEIGHT; y++) {
          const x = this.tiles[y].indexOf(tile);
          if (x > -1) return {x, y};
      }
      return null;
  }

  killAgent(agent: Agent, deceasedAgentIds: Set<number>) {
      deceasedAgentIds.add(agent.id);
      this.agentMap.delete(agent.id);
      const agentsOnTile = this.worldGrid[agent.location.y][agent.location.x];
      const index = agentsOnTile.findIndex(a => a.id === agent.id);
      if (index > -1) {
          agentsOnTile.splice(index, 1);
      }
  }

  reproduce(female: Agent, male: Agent) {
      const availableSpot = this.findAvailableAdjacent(female.location);
      if(!availableSpot) return;

      const inheritedPlanes = [
          ...shuffleArray(female.planes).slice(0, 5),
          ...shuffleArray(male.planes).slice(0, 5)
      ];
      
      const childGender = Math.random() < 0.5 ? 'WQ' : 'MQ';
      const child = this.createAgent(childGender, availableSpot, [female.id, male.id], inheritedPlanes);
      
      female.childrenIds.push(child.id);
      male.childrenIds.push(child.id);
      
      this.addAgent(child);
      this.rewardAncestors(female.id);
      this.rewardAncestors(male.id);
  }

  rewardAncestors(agentId: number) {
      const agent = this.agentMap.get(agentId);
      if(!agent) return;
      agent.lifePoints += LP_DESCENDANT_REWARD;
      agent.socialStatus += 10; // Gain status for successful lineage
      if(agent.parentIds) {
          this.rewardAncestors(agent.parentIds[0]);
          this.rewardAncestors(agent.parentIds[1]);
      }
  }

  findPartner(agent: Agent): Agent | null {
      const searchLocations = this.getNeighbors(agent.location, true); // true for self-tile

      for (const loc of shuffleArray(searchLocations)) {
        const potentialPartners = shuffleArray(this.worldGrid[loc.y][loc.x]);

        for (const partner of potentialPartners) {
            if (partner.id !== agent.id && partner.gender !== agent.gender && partner.isFertile && partner.isCoupling === 0) {
                return partner;
            }
        }
      }
    return null;
  }

  initiateCoupling(agentA: Agent, agentB: Agent) {
      agentA.isCoupling = COUPLING_DURATION;
      agentB.isCoupling = COUPLING_DURATION;
      agentA.couplingPartnerId = agentB.id;
      agentB.couplingPartnerId = agentA.id;
      this.addAgentInteractionToMemory(agentA, agentB, 'Coupled');
      this.addAgentInteractionToMemory(agentB, agentA, 'Coupled');
  }

  moveAgent(agent: Agent) {
      this.addTileToMemory(agent, agent.location);
      const newLocation = this.findAvailableAdjacent(agent.location, agent);
      if(newLocation) {
          agent.lifePoints -= LP_MOVE_COST;
          if(agent.lifePoints <= 0) return;
          
          const oldTileAgents = this.worldGrid[agent.location.y][agent.location.x];
          const agentIndex = oldTileAgents.findIndex(a => a.id === agent.id);
          if (agentIndex > -1) oldTileAgents.splice(agentIndex, 1);
          
          agent.location = newLocation;
          this.worldGrid[agent.location.y][agent.location.x].push(agent);
      }
  }

  addTileToMemory(agent: Agent, location: GridLocation) {
      const tile = this.tiles[location.y][location.x];
      const memory: TileMemory = {
          location: { ...location },
          resourceLevel: tile.resourceLevel,
          cooperationLevel: tile.cooperationLevel,
          visitedTurn: this.turn,
      };
      agent.memory.tileMemory.unshift(memory);
      if (agent.memory.tileMemory.length > MEMORY_CAPACITY) {
          agent.memory.tileMemory.pop();
      }
  }

  addAgentInteractionToMemory(agent: Agent, partner: Agent, outcome: InteractionOutcome) {
      const memory: AgentInteractionMemory = {
          agentId: partner.id,
          outcome,
          turn: this.turn,
      };
      agent.memory.agentMemory.unshift(memory);
      if (agent.memory.agentMemory.length > MEMORY_CAPACITY) {
          agent.memory.agentMemory.pop();
      }
  }

  getNeighbors({x, y}: GridLocation, includeSelf = false): GridLocation[] {
      const neighbors: GridLocation[] = [];
       for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (!includeSelf && dx === 0 && dy === 0) continue;
                
                let nx = (x + dx + WORLD_WIDTH) % WORLD_WIDTH;
                let ny = y + dy;

                // Simple vertical wrap for toroidal world
                if (ny < 0) ny = WORLD_HEIGHT -1;
                if (ny >= WORLD_HEIGHT) ny = 0;
                
                neighbors.push({x: nx, y: ny});
            }
        }
        return neighbors;
  }

  findAvailableAdjacent({x, y}: GridLocation, agent?: Agent): GridLocation | null {
      const options = shuffleArray(this.getNeighbors({x, y}));
      
      const validOptions = options.filter(loc => {
          const tile = this.tiles[loc.y][loc.x];
          const agentsOnTile = this.worldGrid[loc.y][loc.x];
          return agentsOnTile.length < getTileCapacity(tile);
      });

      if (validOptions.length === 0) return null;

      if (agent) {
          validOptions.sort((a, b) => {
              const tileA = this.tiles[a.y][a.x];
              const tileB = this.tiles[b.y][b.x];
              let scoreA, scoreB;
              if (agent.currentCooperationScore > 0.5) {
                  scoreA = tileA.cooperationLevel * 2 + tileA.resourceLevel;
                  scoreB = tileB.cooperationLevel * 2 + tileB.resourceLevel;
              } else {
                  scoreA = tileA.resourceLevel;
                  scoreB = tileB.resourceLevel;
              }
              return scoreB - scoreA;
          });
      }

      return validOptions[0];
  }

  updateHistory() {
      if (this.agents.length === 0) return;
      const totalAgents = this.agents.length;
      const coopCount = this.agents.filter(a => a.geneticDisposition === 'Cooperative').length;
      const fitnessMetrics = this.agents.map(a => this.calculateFitnessMetrics(a.planes));
      const avgStringScore = fitnessMetrics.reduce((sum, m) => sum + m.stringScore, 0) / totalAgents;
      const avgAreaScore = fitnessMetrics.reduce((sum, m) => sum + m.areaScore, 0) / totalAgents;
      const avgConnectionScore = fitnessMetrics.reduce((sum, m) => sum + m.connectionScore, 0) / totalAgents;
      const avgFitness = fitnessMetrics.reduce((sum, m) => sum + m.total, 0) / totalAgents;

      this.history.push({
          turn: this.turn, population: totalAgents, avgFitness, avgStringScore, avgAreaScore, avgConnectionScore,
          cooperativeRatio: coopCount / totalAgents,
      });
  }

  updateTileEconomyStats() {
      const stats: TileEconomyStats = {
          'Utopia': 0, 'Commune': 0, 'Developing': 0,
          'Wilderness': 0, 'Wasteland': 0, 'Contested': 0,
      };
      const R_HIGH = 12000, R_LOW = 5000;
      const C_HIGH = 0.8, C_LOW = 0.3;

      for (let y = 0; y < WORLD_HEIGHT; y++) {
          for (let x = 0; x < WORLD_WIDTH; x++) {
              const tile = this.tiles[y][x];
              if (tile.cooperationLevel >= C_HIGH) {
                  if (tile.resourceLevel >= R_HIGH) stats['Utopia']++;
                  else stats['Commune']++;
              } else if (tile.cooperationLevel < C_LOW) {
                  if (tile.resourceLevel >= R_HIGH) stats['Contested']++;
                  else if (tile.resourceLevel < R_LOW) stats['Wasteland']++;
                  else stats['Wilderness']++;
              } else {
                  stats['Developing']++;
              }
          }
      }
      this.tileEconomyStats = stats;
  }
  
  // --- Rendering & UI ---
  renderWorldGrid() {
    const sphereEl = document.getElementById('world-sphere');
    if (!sphereEl) return;
    sphereEl.innerHTML = '';
    const radius = 45; // in vmin, half of the container size

    for(let y=0; y < WORLD_HEIGHT; y++) {
        for(let x=0; x < WORLD_WIDTH; x++) {
            const phi = Math.acos(-1 + (2 * y) / (WORLD_HEIGHT -1));
            const theta = Math.sqrt(WORLD_HEIGHT * Math.PI) * phi;
            const lat = 180 / Math.PI * phi - 90;
            const lon = 180 / Math.PI * theta - 180;
            const latRad = y / WORLD_HEIGHT * Math.PI;
            const lonRad = x / WORLD_WIDTH * 2 * Math.PI;

            const tileWrapper = document.createElement('div');
            tileWrapper.className = 'tile-wrapper';

            const transform = `
                rotateY(${lonRad * 180 / Math.PI}deg)
                rotateX(${(latRad - Math.PI / 2) * 180 / Math.PI}deg)
                translateZ(${radius}vmin)
            `;
            tileWrapper.style.transform = transform;
            
            const cell = document.createElement('div');
            cell.className = 'grid-cell';
            
            const agentsOnTile = this.worldGrid[y][x];
            if (agentsOnTile.length > 0) {
                const agentEl = document.createElement('div');
                agentEl.className = 'world-agent';
                
                if (agentsOnTile.length === 1) {
                    agentEl.textContent = agentsOnTile[0].gender;
                } else {
                    agentEl.textContent = agentsOnTile.length.toString();
                }

                const representativeAgent = agentsOnTile[0];
                const agentColor = representativeAgent.gender === 'WQ' ? COLORS[1] : COLORS[2];
                agentEl.style.backgroundColor = agentColor;
                agentEl.style.borderColor = agentColor;
                agentEl.style.setProperty('--agent-color', agentColor);

                if (agentsOnTile.some(a => a.isCoupling > 0)) agentEl.classList.add('coupling');
                if (this.selectedAgent && agentsOnTile.some(a => a.id === this.selectedAgent!.id)) agentEl.classList.add('selected');

                agentEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.selectNextAgentOnTile(x, y)
                });
                cell.appendChild(agentEl);
            }
            tileWrapper.appendChild(cell);
            sphereEl.appendChild(tileWrapper);
        }
    }
  }

  updateUI() {
      document.getElementById('turn-counter')!.textContent = `${this.turn} (Y:${this.year}, ${SEASON_NAMES[this.season]})`;
      document.getElementById('population-counter')!.textContent = this.agents.length.toString();
      if(this.selectedAgent) {
          const stillAlive = this.agentMap.has(this.selectedAgent.id);
          if (stillAlive) {
              renderAgentInspector(this.selectedAgent, this.tiles, this.history, this.tileEconomyStats);
          } else {
              this.selectedAgent = null;
              document.getElementById('agent-inspector')?.classList.add('collapsed');
          }
      }
  }

  selectAgent(agent: Agent) {
    this.selectedAgent = agent;
    document.getElementById('agent-inspector')?.classList.remove('collapsed');
    renderAgentInspector(agent, this.tiles, this.history, this.tileEconomyStats);
    this.renderWorldGrid();
  }

  selectNextAgentOnTile(x: number, y: number) {
    const agentsOnTile = this.worldGrid[y][x];
    if (agentsOnTile.length === 0) return;
    const isSelectedOnThisTile = this.selectedAgent && this.selectedAgent.location.x === x && this.selectedAgent.location.y === y;
    const currentIndex = isSelectedOnThisTile ? agentsOnTile.findIndex(a => a.id === this.selectedAgent!.id) : -1;
    const nextIndex = (currentIndex + 1) % agentsOnTile.length;
    this.selectAgent(agentsOnTile[nextIndex]);
  }
}

// --- RENDERING ---
function renderAgentInspector(agent: Agent, tiles: TileData[][], history: TurnHistory[], economyStats: TileEconomyStats) {
    (document.getElementById('agent-title') as HTMLElement).textContent = `Agent #${agent.id} (${agent.gender})`;
    (document.getElementById('stat-fitness') as HTMLElement).textContent = agent.fitness.toString();
    (document.getElementById('stat-lp') as HTMLElement).textContent = Math.round(agent.lifePoints).toString();
    const ageInYears = Math.floor(agent.age / 4);
    (document.getElementById('stat-age') as HTMLElement).textContent = `${agent.age} (${ageInYears} years)`;
    (document.getElementById('stat-fertile') as HTMLElement).textContent = agent.isFertile.toString();
    (document.getElementById('stat-children') as HTMLElement).textContent = agent.childrenIds.length.toString();
    (document.getElementById('stat-status') as HTMLElement).textContent = agent.socialStatus.toString();

    renderInspector3D(agent);
    renderInspector2D(agent);
    renderMeiosisObject(agent);
    renderDataOutputs(agent, tiles, history, economyStats);
}

function renderInspector3D(agent: Agent) {
    const scene = document.getElementById('inspector-scene') as HTMLElement;
    scene.innerHTML = '';

    const SCENE_SIZE = 150;
    const SCENE_CELL_SIZE = SCENE_SIZE / GRID_SIZE;
    
    if (agent.planes.length === 0) return;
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
            const mark2 = plane2.marks.find(m => m.label === mark1.label);
            if (mark2) {
                create3DLine(scene, mark1.x, mark1.y, plane1.zIndex, mark2.x, mark2.y, plane2.zIndex, mark1.color, 'connection-line-3d', SCENE_CELL_SIZE, zCenter, Z_SCALE);
            }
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
    const distance = Math.hypot(dx, dy, dz);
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
  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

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
    let content = `<strong>Gender:</strong> ${agent.meiosisObject.gender}\n\n`;
    content += '<strong>Selected Z-Axis Locations:</strong>\n';
    content += agent.meiosisObject.zIndexes.join(', ');
    content += '\n\n<strong>Selected Mark Locations (by original Plane Index):</strong>\n';
    agent.meiosisObject.markLocationsByPlane.forEach((locations, planeIndex) => {
        const planeZ = agent.planes[planeIndex]?.zIndex ?? 'N/A';
        content += ` P${planeIndex} (Z:${planeZ}): `;
        content += locations.map(loc => `(${loc.x},${loc.y})`).join(', ');
        content += '\n';
    });
    container.textContent = content;
}

function renderDataOutputs(agent: Agent, tiles: TileData[][], history: TurnHistory[], economyStats: TileEconomyStats) {
    const dataContainers = {
        tileInteraction: document.getElementById('tile-interaction') as HTMLElement,
        agentMemory: document.getElementById('agent-memory') as HTMLElement,
        strings: document.getElementById('data-strings') as HTMLElement,
        crossings: document.getElementById('crossing-analysis') as HTMLElement,
        connections: document.getElementById('connection-analysis') as HTMLElement,
        areas: document.getElementById('area-analysis') as HTMLElement,
        zAxis: document.getElementById('z-axis-connections') as HTMLElement,
        volumes: document.getElementById('object-volumes') as HTMLElement,
        permuted: document.getElementById('permuted-connections') as HTMLElement,
    };
    Object.values(dataContainers).forEach(c => c.innerHTML = '');

    const tile = tiles[agent.location.y][agent.location.x];
    let tileStr = `<strong>Agent Mindset:</strong>\n`;
    tileStr += `  - Genetic Disposition: ${agent.geneticDisposition}\n`;
    tileStr += `  - Current Mindset: ${agent.currentCooperationScore > 0.5 ? 'Cooperative' : 'Exploitative'} (${(agent.currentCooperationScore * 100).toFixed(0)}%)\n\n`;
    tileStr += `<strong>Current Tile (${agent.location.x}, ${agent.location.y}) Stats:</strong>\n`;
    tileStr += `  - Level: ${tile.level} (XP: ${tile.experience.toFixed(0)}/${TILE_XP_THRESHOLDS[tile.level] || 'MAX'})\n`
    tileStr += `  - Specialization: ${tile.specialization}\n`
    tileStr += `  - Resource Level: ${tile.resourceLevel.toFixed(2)}\n`;
    tileStr += `  - Cooperation Level: ${(tile.cooperationLevel * 100).toFixed(1)}%\n`;
    dataContainers.tileInteraction.textContent = tileStr;

    let memoryStr = '<strong>Recent Tile Memory (newest first):</strong>\n';
    if (agent.memory.tileMemory.length > 0) {
        agent.memory.tileMemory.forEach(mem => {
            memoryStr += ` T${mem.visitedTurn}: Visited (${mem.location.x},${mem.location.y}). Res: ${mem.resourceLevel.toFixed(1)}, Coop: ${(mem.cooperationLevel*100).toFixed(0)}%\n`;
        });
    } else { memoryStr += '  None\n'; }
    memoryStr += '\n<strong>Recent Agent Interactions:</strong>\n';
     if (agent.memory.agentMemory.length > 0) {
        agent.memory.agentMemory.forEach(mem => {
            memoryStr += ` T${mem.turn}: ${mem.outcome} with Agent #${mem.agentId}\n`;
        });
    } else { memoryStr += '  None\n'; }
    dataContainers.agentMemory.textContent = memoryStr;

    let permutedStr = `<strong>Permutation Map: ${agent.zPermutation.join(', ')}</strong>\n`;
    for (let i = 0; i < agent.planes.length - 1; i++) {
        const plane1 = agent.planes[i], plane2 = agent.planes[i+1];
        permutedStr += `<strong>P${plane1.planeIndex}(Z:${plane1.zIndex}) -> P${plane2.planeIndex}(Z:${plane2.zIndex})</strong>\n`;
        plane1.marks.forEach(mark1 => {
            const permutedLabel = agent.zPermutation[mark1.label];
            const mark2 = plane2.marks.find(m => m.label === permutedLabel);
            if (mark2) permutedStr += `  Mark ${mark1.label} (${mark1.type}) -> Mark ${mark2.label} (${mark2.type})\n`;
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
        const plane1 = agent.planes[i], plane2 = agent.planes[i+1];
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
        crossStr += plane.intersections.length > 0
            ? plane.intersections.map(inter => `  (${inter.x},${inter.y}) -> ${inter.color}`).join('\n')
            : '  None';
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

    if (document.getElementById('heritage-viz')?.classList.contains('active')) {
        renderHeritageChart(history);
    }
    if (document.getElementById('economy-viz')?.classList.contains('active')) {
        renderEconomyHistogram(economyStats);
    }
}

function renderHeritageChart(history: TurnHistory[]) {
    const canvas = document.getElementById('heritage-chart') as HTMLCanvasElement;
    if (!canvas || !history || history.length < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    
    const padding = 30;
    const chartWidth = width - padding * 2;
    const chartHeight = height - padding * 2;

    const maxTurn = history[history.length - 1].turn;
    const getX = (turn: number) => padding + (turn / maxTurn) * chartWidth;
    
    const dataKeys: (keyof TurnHistory)[] = ['avgFitness', 'avgStringScore', 'avgAreaScore', 'avgConnectionScore', 'cooperativeRatio'];
    const colors = {
        avgFitness: '#FFFFFF',       // White
        avgStringScore: '#FF0000',    // Red
        avgAreaScore: '#00BFFF',     // Blue
        avgConnectionScore: '#008000',// Green
        cooperativeRatio: '#FFC0CB'  // Pink
    };

    let maxScore = 0;
    history.forEach(h => {
        maxScore = Math.max(maxScore, h.avgFitness, h.avgStringScore, h.avgAreaScore, h.avgConnectionScore);
    });

    const getY = (value: number, isRatio: boolean) => {
        const normalizedValue = isRatio ? value : (value / maxScore);
        return padding + chartHeight - (normalizedValue * chartHeight);
    };

    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, height - padding);
    ctx.lineTo(width - padding, height - padding);
    ctx.stroke();

    dataKeys.forEach(key => {
        if (key === 'turn' || key === 'population') return;
        const isRatio = key === 'cooperativeRatio';
        
        ctx.strokeStyle = colors[key];
        ctx.lineWidth = 2;
        ctx.beginPath();
        
        history.forEach((h, index) => {
            const x = getX(h.turn);
            const y = getY(h[key] as number, isRatio);
            if (index === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        ctx.stroke();
    });

    ctx.font = '10px Roboto Mono';
    let legendY = padding;
    Object.entries(colors).forEach(([key, color]) => {
        ctx.fillStyle = color;
        ctx.fillText(key.replace('avg','').replace('Score',''), width - padding + 5, legendY);
        legendY += 12;
    });
}

function renderEconomyHistogram(stats: TileEconomyStats) {
    const canvas = document.getElementById('economy-chart') as HTMLCanvasElement;
    if (!canvas || !stats) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    const padding = 40;
    const chartHeight = height - padding * 2;
    const categories = Object.keys(stats);
    const barWidth = (width - padding * 2) / (categories.length * 1.5);
    const maxValue = WORLD_WIDTH * WORLD_HEIGHT; 

    const colors: { [key: string]: string } = {
        'Utopia': '#00BFFF', 'Commune': '#008000', 'Developing': '#FFFF00',
        'Wilderness': '#966919', 'Wasteland': '#808080', 'Contested': '#FF0000',
    };

    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, height - padding);
    ctx.lineTo(width - padding, height - padding);
    ctx.stroke();

    ctx.font = '11px Roboto Mono';
    ctx.textAlign = 'center';
    
    categories.forEach((key, index) => {
        const value = stats[key];
        const barHeight = (value / maxValue) * chartHeight;
        const x = padding + index * (barWidth * 1.5) + (barWidth / 2);
        const y = height - padding - barHeight;
        
        ctx.fillStyle = colors[key] || '#FFFFFF';
        ctx.fillRect(x - barWidth / 2, y, barWidth, barHeight);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(value.toString(), x, y - 5);
        ctx.save();
        ctx.translate(x, height - padding + 5);
        ctx.rotate(Math.PI / 6);
        ctx.textAlign = 'left';
        ctx.fillText(key, 0, 0);
        ctx.restore();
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
  const sim = new Simulation();
  document.getElementById('play-pause-btn')?.addEventListener('click', () => sim.toggleSimulation());
  document.getElementById('inspector-toggle-btn')?.addEventListener('click', () => {
    document.getElementById('agent-inspector')?.classList.toggle('collapsed');
  });

  document.getElementById('world-view')?.addEventListener('wheel', (event) => {
      event.preventDefault();
      const zoomAmount = event.deltaY > 0 ? -0.1 : 0.1;
      sim.currentZoom = Math.max(0.5, Math.min(3, sim.currentZoom + zoomAmount));
      const zoomEl = document.getElementById('zoom-container');
      if (zoomEl) {
          zoomEl.style.transform = `scale(${sim.currentZoom})`;
      }
  }, { passive: false });


  document.querySelectorAll('.tab-button').forEach(button => {
    button.addEventListener('click', () => {
      const tabId = (button as HTMLElement).dataset.tab;
      if(!tabId) return;
      document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
      button.classList.add('active');
      const contentEl = document.getElementById(tabId)
      if (contentEl) {
        contentEl.classList.add('active');
        if (tabId === 'heritage-viz' && sim.selectedAgent) {
            renderHeritageChart(sim.history);
        }
        if (tabId === 'economy-viz' && sim.selectedAgent) {
            renderEconomyHistogram(sim.tileEconomyStats);
        }
      }
    });
  });
}

initializeApp();