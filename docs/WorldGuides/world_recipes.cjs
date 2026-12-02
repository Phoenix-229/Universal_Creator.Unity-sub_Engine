// UC-T08-15.11: separate world choices, checked against the inspected source and exported node schema.
'use strict';
const n = (id, name, settings = {}, extra = {}) => ({id, name, settings: Object.entries(settings).map(([name, value]) => ({name, value: String(value)})), ...extra});
const w = (source, output, target, input) => ({source, output, target, input});

function terrain(alpine) {
  const sea = alpine ? 0.28 : 0.18, height = alpine ? 1800 : 900;
  const nodes = alpine ? [
    n('plates', 'Tectonic Plate Seed', {seed: 64117, plateSize: 3600, oceanFraction: 0.25, plateRelief: 0.35, convergentUplift: 0.32, divergentRift: 0.16, marginWidth: 0.16}),
    n('ridges', 'Ridged Multifractal', {seed: 64229, size: 900, octaves: 6, amplitude: 0.22, roughness: 0.45}),
    n('relief', 'Blend', {mode: 'Add', opacity: 0.45}),
    n('continent', 'Continental Shape Mask', {seed: 64139, size: 2100, landRadius: 0.68, falloff: 2.8, coastNoise: 0.4, seaLevel: sea}),
    n('landRelief', 'Blend', {mode: 'Multiply', opacity: 1}),
    n('ice', 'Glacial Carve', {snowline: 0.68, snowlineFalloff: 0.1, carveDepth: 0.025, valleyWidth: 10, iterations: 3}),
  ] : [
    n('continent', 'Continental Shape Mask', {seed: 55117, size: 2200, landRadius: 0.62, falloff: 2.5, coastNoise: 0.4, seaLevel: sea}),
    n('hills', 'Hybrid Multifractal', {seed: 55229, size: 1500, bands: 6, roughness: 0.38, amplitude: 0.85}),
    n('relief', 'Blend', {mode: 'Multiply', opacity: 1}),
  ];
  nodes.push(
    n('rainErosion', 'Droplet Erosion', {seed: alpine ? 64331 : 55331, raindrops: 30000, erosionRadius: 2, maxLifetime: 48}),
    n('talus', 'Thermal Erosion', {iterations: 8, talusAngle: alpine ? 38 : 34, amount: 0.35}),
    // UC-T08-15.11: coastal wave shaping is gated by the original slope, preserving steep headlands.
    n('gentleShore', 'Slope', {minAngle: 0, maxAngle: alpine ? 14 : 18, falloff: 3}),
    n('waves', 'Coastal Erosion', {seaLevel: sea, waveHeight: alpine ? 0.002 : 0.004, strength: alpine ? 0.22 : 0.35}),
    n('shoreBlend', 'Blend', {mode: 'CopyOther', opacity: 1}),
    // UC-T39.6c: Green Coast grades its sea bed once, below the 0.18 waterline;
    // shelf floor 0.15 (27 m down at 900 m), break, abyssal floor 0.06 (108 m down).
    ...(alpine ? [] : [n('shelf', 'Coastal Shelf Shaper', {seaLevel: sea, shelfDepth: 0.03, shelfExtent: 0.45, slopeSharpness: 3, abyssalDepth: 0.06, reliefRetention: 0.35})]),
    n('spawner', 'Hydrology Spawner', {targetLakeCount: 3, generateOcean: true, drainageResolution: 256, seaLevel: sea}),
    n('lakeFill', 'Lake Fill', {drainageResolution: 256, seaLevel: sea, minDepth: 0.002}),
    n('lakeBasin', 'Lake Basin', {seed: alpine ? 64443 : 55443, maxDepth: alpine ? 0.02 : 0.015, shoreRunMetres: alpine ? 70 : 120, ruggedness: alpine ? 0.001 : 0.0007}),
    n('network', 'River Network', {solveResolution: 512, seaLevel: sea, channelInitiationFraction: alpine ? 0.002 : 0.003, generateLakeOutlets: true, minReachCells: 3, minOrderToCarve: 1, autoTrunkWidth: true, minTrenchDepthMetres: alpine ? 2 : 1.5, naturalSeed: alpine ? 64559 : 55559}),
  );
  if (alpine) nodes.push(n('manualCourse', 'River Course Input', {carveTrench: true, edgeFeatherMetres: 1.5, fallbackHalfWidthMetres: 3}), n('allRivers', 'Blend', {mode: 'Max', opacity: 1}));
  nodes.push(
    n('banks', 'River Banks', {bankBandMetres: alpine ? 8 : 12, floodplainMetres: alpine ? 30 : 60, bankEase: 0.001}),
    n('riverFill', 'River Fill', {drainageResolution: 512, bankFreeboard: 0.0015, minDepth: 0.0015}),
    n('lakeSeat', 'Water Bank Seat', {benchWidth: 2, maxRaiseMetres: 0.5, skirtWidth: 40, strength: 0.6}),
    n('riverSeat', 'Water Bank Seat', {benchWidth: 2, maxRaiseMetres: 0.5, skirtWidth: 30, strength: 0.6}),
    n('heightOut', 'Height Output', {heightScale: height, seaLevel: sea, seaFreeboardMetres: 2, continentalRiseMetres: alpine ? 30 : 45, continentalRiseDistanceMetres: 3000, continentalRiseStrength: 0.25, shoreGuardDeadzoneMetres: 80}),
    n('oceanMask', 'Ocean Level', {seaLevel: sea}),
    n('allWater', 'Water Mask'),
    n('climate', 'Climate Baseline Input', {yearFraction: alpine ? 0.47 : 0.25, allowMissingBaseline: false}),
    n('altitudeTemp', 'Temperature Map', {equatorTemperature: 1, poleTemperature: 0.8, poleDistance: 200000, lapseRate: alpine ? 0.75 : 0.2, noiseStrength: 0.025}),
    n('temperature', 'Blend', {mode: 'Multiply', opacity: 1}),
    n('terrainMoisture', 'Moisture Map', {baseMoisture: alpine ? 0.6 : 0.65, drainageInfluence: 0.25, rainShadowStrength: 0.25, windDirection: 270, noiseStrength: 0.06, seed: alpine ? 64661 : 55661}),
    n('moisture', 'Blend', {mode: 'Multiply', opacity: 1}),
    n('biomes', 'Biome Classifier'),
    n('splatOut', 'Biome Splat Output', {layerCount: 8, seaLevel: sea, snowLine: alpine ? 0.72 : 0.85, snowEnabled: alpine, beachHeight: alpine ? 0.0025 : 0.004, beachMaxSlope: alpine ? 10 : 12, bareLayer: 2}),
  );
  const wires = alpine ? [w('plates','Height','relief','A'), w('ridges','Height','relief','B'), w('relief','Height','landRelief','A'), w('continent','Height','landRelief','B'), w('landRelief','Height','ice','Height'), w('ice','Height','rainErosion','Height')] :
    [w('continent','Height','relief','A'), w('hills','Height','relief','B'), w('relief','Height','rainErosion','Height')];
  // UC-T39.6c: the shelf sits between coastal shaping and every hydrology consumer so
  // lakes, rivers and the ocean mask all read the same retuned sea bed.
  const coast = alpine ? 'shoreBlend' : 'shelf';
  if (!alpine) wires.push(w('shoreBlend','Height','shelf','Height'));
  wires.push(w('rainErosion','Height','talus','Height'), w('talus','Height','gentleShore','Height'), w('talus','Height','waves','Height'),
    w('talus','Height','shoreBlend','A'), w('waves','Height','shoreBlend','B'), w('gentleShore','Mask','shoreBlend','Mask'),
    w(coast,'Height','spawner','Height'), w(coast,'Height','lakeFill','Height'), w('spawner','Lake Mask','lakeFill','Lake Mask'),
    w(coast,'Height','lakeBasin','Height'), w('lakeFill','Water Mask','lakeBasin','Lake Mask'), w('lakeFill','Water Level','lakeBasin','Water Level'), w('lakeBasin','Height','network','Height'));
  let course='network', mask='network', maskPort='River Mask';
  if(alpine){wires.push(w('network','Height','manualCourse','Height'), w('network','River Mask','allRivers','A'), w('manualCourse','River Mask','allRivers','B')); course='manualCourse'; mask='allRivers'; maskPort='Height';}
  wires.push(w(course,'Height','banks','Height'), w(mask,maskPort,'banks','River Mask'), w('banks','Height','riverFill','Height'), w(mask,maskPort,'riverFill','River Mask'),
    w('banks','Height','lakeSeat','Height'), w('lakeFill','Water Level','lakeSeat','Water Level'), w('lakeFill','Water Mask','lakeSeat','Water Mask'),
    w('lakeSeat','Height','riverSeat','Height'), w('riverFill','Water Level','riverSeat','Water Level'), w('riverFill','Water Mask','riverSeat','Water Mask'),
    w('riverSeat','Height','heightOut','Height'), w('riverSeat','Height','oceanMask','Height'), w('oceanMask','Water Mask','allWater','Ocean Mask'),
    w('riverFill','Water Mask','allWater','River Mask'), w('lakeFill','Water Mask','allWater','Lake Mask'),
    w('riverSeat','Height','altitudeTemp','Height'), w('climate','Temperature (-20..40 C normalized)','temperature','A'), w('altitudeTemp','Height','temperature','B'),
    w('riverSeat','Height','terrainMoisture','Height'), w('climate','Moisture','moisture','A'), w('terrainMoisture','Height','moisture','B'),
    w('temperature','Height','biomes','Temperature'), w('moisture','Height','biomes','Moisture'), w('allWater','Water Mask','biomes','Wetness'),
    w('riverSeat','Height','splatOut','Height'), w('biomes','Biome','splatOut','Biome'), w('biomes','Blend','splatOut','Blend'), w('allWater','Water Mask','splatOut','Wetness'));
  return {domain:'TerrainWater', nodes, wires};
}

function lighting(alpine){
  return {domain:'LightingClimateWeather',nodes:[
    n('normal','Climate Baseline',{temperatureC:alpine?9:32,moisture01:alpine?0.22:0.4,windBearingDeg:270,windSpeedMetresPerSecond:alpine?5:3}),
    n('region','Climate Region',{boundsMetres:'-3000,-3000,3000,6000',blendDistanceMetres:250,priority:1,temperatureC:alpine?4:30,moisture01:alpine?0.75:0.72,windSpeedMetresPerSecond:4}),
    n('weatherA','Weather Region',{boundsMetres:'-3000,-3000,3000,6000',blendDistanceMetres:300,priority:1,temperatureC:alpine?8:30,humidity01:0.8,cloudCover01:0.7,precipitationMmPerHour:alpine?2:4,windSpeedMetresPerSecond:5,wetness01:0.45,visibilityMetres:alpine?5000:7000}),
    n('weatherB','Weather Region',{boundsMetres:'0,-3000,3000,6000',blendDistanceMetres:300,priority:1,temperatureC:alpine?5:32,humidity01:0.5,cloudCover01:0.3,precipitationMmPerHour:0,windSpeedMetresPerSecond:alpine?8:3,wetness01:0.1,visibilityMetres:15000}),
    n('weatherOut','Weather Output'), n('lightOut','Lighting Output'),
  ],wires:[w('normal','Climate','region','Baseline'),w('region','Climate','weatherOut','Climate Baseline'),w('weatherA','Weather Regions','weatherB','Previous Regions'),w('weatherB','Weather Regions','weatherOut','Weather Regions')]};
}

function vegetation(alpine){
  const nodes=[n('forest','World Graph Input',{selectedBiome:alpine?'BorealForest':'TropicalSeasonalForest'}),n('grassland','World Graph Input',{selectedBiome:alpine?'TemperateGrassland':'Savanna'}),
    n('trees','Tree Scatter',{prototypeIndex:0,density:alpine?12000:16000,minSpacing:6,maxSlope:alpine?32:28,shoreClearanceMetres:4,seed:alpine?64773:55773}),
    n('shrubs','Shrub Scatter',{prototypeIndex:0,density:alpine?18000:22000,minSpacing:3,maxSlope:35,shoreClearanceMetres:2,seed:alpine?64881:55881}),
    n('grass','Grass Detail',{detailLayerIndex:0,density:alpine?120000:180000,minSpacing:0.7,maxDensityPerCell:8,maxSlope:35,seed:alpine?64991:55991}),
    n('rocks','Rock Scatter',{density:alpine?1200:600,minSpacing:4,maxSlope:55,embedDepth:0.2,seed:alpine?65003:56003})];
  const wires=[];
  for(const id of ['trees','shrubs','grass','rocks']) wires.push(w('forest','Final Ground (normalized height)',id,'Height'));
  wires.push(w('forest','Accepted Biome Membership (0..1)','trees','Mask'),w('forest','Accepted Biome Membership (0..1)','shrubs','Mask'),w('grassland','Accepted Biome Membership (0..1)','grass','Mask'));
  return {domain:'Vegetation',nodes,wires};
}

function texture(alpine){
  const nodes=[], wires=[];
  ['Rock','Cliff Rock','Mud/Silt','Sand'].forEach((name,i)=>{
    const id='layer'+i, normal='normal'+i;
    nodes.push(n(id,'Albedo Layer',{layerName:name,tileSizeMetres:[6,9,4,7][i]+','+[6,9,4,7][i],metallic:0,smoothness:[0.2,0.18,0.25,0.15][i]}),n(normal,'Normal Map Layer',{strength:0.8,roughnessIsSmoothness:false}));
    wires.push(w(id,'Layer',normal,'Layer'),w(normal,'Layer','splat','Layer '+['R','G','B','A'][i]));
  });
  nodes.push(n('splat','Texture Splat',{heightBlend:true,heightTransition:0.15}),n('cliff','Cliff Surface',{angleStartDegrees:35,angleEndDegrees:60,triplanarScaleMetres:6}),
    n('macro','Macro Variation',{scaleMetres:alpine?300:220,amount:0.12}),n('snow','Snow Cover',{snowLineAltitude:alpine?1296:2000,falloffMetres:alpine?180:150,coverage:alpine?1:0,slopeLimitDegrees:52}),
    n('wet','Wetness',{wetnessAmount:alpine?0.15:0.25}),n('wetAmount','Scalar Parameter',{value:alpine?0.15:0.25}),
    n('fade','Distance Fade',{fadeStartMetres:180,fadeEndMetres:600}),n('grade','Colour Grade',{brightness:1,contrast:1,saturation:0.95}),
    n('water','Water Surface',{depthFadeMetres:alpine?8:6,flowMetresPerSecond:alpine?'0.08,0.04':'0.06,0.03'}),n('foam','Water Foam',{intensity:0.6,edgeWidthMetres:1.2}),n('caustic','Caustics',{intensity:0.35,depthFadeMetres:8}),
    n('final','Terrain Blend Final',{maxLayers:4,qualityLevel:'High'}),n('shader','Shader Output',{target:'UniverseCreatorTerrainLit',stage:'SurfaceFragment',materialName:alpine?'UC_AlpineTerrain':'UC_ContinentalTerrain',outputFolder:'Assets/UniverseCreator/Generated'}));
  wires.push(w('cliff','Surface','macro','Surface'),w('macro','Surface','snow','Surface'),w('snow','Surface','wet','Surface'),w('wetAmount','Value','wet','Wetness (0..1)'),
    w('wet','Surface','fade','Surface'),w('fade','Surface','grade','Surface'),w('grade','Surface','final','Surface'),w('splat','Splat','final','Splat'),
    w('water','Water','foam','Water'),w('foam','Water','caustic','Water'),w('caustic','Water','final','Water'),w('final','Surface','shader','Surface'));
  return {domain:'TextureMaterialShader',nodes,wires};
}

module.exports={worlds:[false,true].map(alpine=>({version:alpine?'V6.5':'V5.5',alpine,title:alpine?'Rift Highlands: alpine catchments and authored river journeys':'Green Coast: continental lowlands and branching river plains',
  objective:alpine?'A cold tectonic island-continent surrounded by ocean, with highland interiors, glacial valleys, lower coastal plains, cliff headlands, sheltered beaches, inland lakes and manually directed river journeys.':'A warm island-continent surrounded by ocean, with eroded inland uplands, branching river plains, seasonal forests, inland lakes and an irregular mix of sandy bays, low shores and rocky headlands.',
  graphs:[lighting(alpine),terrain(alpine),vegetation(alpine),texture(alpine)]}))};
