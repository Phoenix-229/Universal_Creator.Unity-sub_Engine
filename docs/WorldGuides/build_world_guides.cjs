// UC-T08-15.11: build compact, source-checked PDF candidates without writing anything into Assets.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const book = require('./world_recipes.cjs');
const {graphPanels, orderedNodes} = require('./guide_diagrams.cjs');
const root = path.resolve(__dirname, '../..');
const schemaPath = path.join(root, 'Logs/UC_ISOLATED_T08_15_GUIDE_SCHEMA_20261119_232900064.log');
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8').replace(/^\uFEFF/, ''));
const catalogue = new Map(schema.nodes.map(n => [n.name, n]));
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
const workFolder = path.join(root, '.work/UC_GUIDE_CORRECTION_' + stamp);
const manifestPath = path.join(root, 'Logs/UC_ISOLATED_GUIDE_MANIFEST_' + stamp + '.log');
const manifest = {createdUtc:new Date().toISOString(), schemaPath, schemaSha256:crypto.createHash('sha256').update(fs.readFileSync(schemaPath)).digest('hex'), worlds:[]};
let checks = 0;
function requireContract(ok, message) { checks++; if (!ok) throw new Error(message); }
for (const world of book.worlds) for (const graph of world.graphs) {
  const ids = new Map(), used = new Set();
  for (const node of graph.nodes) {
    const contract = catalogue.get(node.name);
    requireContract(!!contract, world.version + ' node ' + node.name);
    requireContract(!ids.has(node.id), 'Unique node id ' + node.id); ids.set(node.id, contract);
    const domains = contract.domains.split(',').map(s=>s.trim());
    requireContract(domains.includes(graph.domain) || domains.includes('All'), node.name + ' domain ' + graph.domain);
    for (const setting of node.settings) {
      const field = contract.fields.find(f => f.name === setting.name);
      requireContract(!!field, node.name + ' field ' + setting.name);
      if(field.choices.length) requireContract(field.choices.includes(setting.value), node.name + ' enum ' + setting.value);
      if(['Single','Double','Int32','Int64'].includes(field.type)) {
        const value = Number(setting.value); requireContract(Number.isFinite(value), 'Finite ' + setting.name);
        if(field.type.startsWith('Int')) requireContract(Number.isInteger(value), 'Integer ' + setting.name);
        if(field.range.includes('..')) {const [min,max]=field.range.split('..').map(Number); requireContract(value>=min&&value<=max,'Range '+setting.name);}
        if(field.range.startsWith('>=')) requireContract(value>=Number(field.range.slice(2)),'Min '+setting.name);
      }
    }
  }
  for (const wire of graph.wires) {
    const source = ids.get(wire.source), target = ids.get(wire.target);
    requireContract(!!source && !!target, 'Known wire nodes');
    const output = source.outputs.find(p => p.name === wire.output), input = target.inputs.find(p => p.name === wire.input);
    requireContract(!!output && !!input, `Exact ports ${wire.source}.${wire.output} -> ${wire.target}.${wire.input}`);
    requireContract(output.type === input.type, `Port types ${wire.source} -> ${wire.target}`);
    requireContract(!used.has(wire.target + ':' + wire.input), 'One wire per input'); used.add(wire.target + ':' + wire.input);
  }
}
// UC-T08-15.11: guide recipes stay outside Assets; document generation never modifies the subengine.
fs.mkdirSync(workFolder, {recursive:true});
console.log(`Recipe checks: ${checks} passed; ` + book.worlds.map(w => w.version + ': ' + w.graphs.reduce((sum,g)=>sum+g.nodes.length,0) + ' nodes').join('; '));
if (process.argv.includes('--recipes-only')) process.exit(0);

// Only the selected node classes and their common field owners are read. Header groups mirror UCNodeView.
const classNames = new Set(book.worlds.flatMap(w=>w.graphs.flatMap(g=>g.nodes.map(n=>catalogue.get(n.name).type.split('.').pop()))));
for (const name of ['Generator','ScatterNodeBase','CreatorNode','ModifierNode','OutputNode']) classNames.add(name);
const sources = spawnSync('rg',['-l','--glob','*.cs','--glob','!**/_backup/**','--glob','!**/_retired/**',
  '\\bclass (' + [...classNames].join('|') + ')\\b','Assets/UniverseCreator/Core/Runtime'],{cwd:root,encoding:'utf8',timeout:15000,windowsHide:true});
if (sources.status !== 0) throw new Error('Cannot locate selected node sources: ' + (sources.error?.message || sources.stderr));
const definitions = new Map();
const sourceFiles = sources.stdout.trim().split(/\r?\n/).map(relative=>({relative,text:fs.readFileSync(path.join(root,relative),'utf8')}));
for (const {relative,text} of sourceFiles) {
  const masked = text.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|@"(?:""|[^"])*"|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    match=>match.replace(/[^\r\n]/g,' '));
  for (const name of classNames) {
    const hit = new RegExp('\\bclass ' + name + '\\b(?:\\s*:\\s*(\\w+))?').exec(masked);
    if (!hit) continue;
    const start = masked.indexOf('{',hit.index); let end = start+1, depth = 1;
    for (; end < masked.length && depth; end++) depth += masked[end] === '{' ? 1 : masked[end] === '}' ? -1 : 0;
    const body = text.slice(start+1,end-1), groups = new Map(); let group='Node body', pending=null;
    const tokens = /\[Header\("([^"]+)"\)\]|\bpublic\s+(?:readonly\s+)?[\w.<>\[\],?]+\s+(\w+)\s*(?==|;)/g;
    for (const token of body.matchAll(tokens)) {
      if (token[1]) { pending=token[1]; continue; }
      const field = token[2], advanced = ['seed','worldOffset','offset','turbulence','octaves','detail','lacunarity','persistence','wrapMode','interpolation'].includes(field);
      if (!advanced && pending) { group=pending; pending=null; }
      groups.set(field,advanced?'Advanced':group);
    }
    definitions.set(name,{base:hit[1],groups,source:relative});
  }
}
function fieldLocation(node, name) {
  let owner=catalogue.get(node.name).type.split('.').pop(); const visited=new Set();
  while (owner && !visited.has(owner)) {
    visited.add(owner); const definition=definitions.get(owner);
    if (!definition) break;
    if (definition.groups.has(name)) return definition.groups.get(name);
    owner=definition.base;
  }
  throw new Error('Selected field has no verified node UI declaration: ' + node.name + '.' + name);
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const table = (headers, rows) => '<table><thead><tr>' + headers.map(h=>'<th>'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const p = text => '<p>'+text+'</p>';
const ol = items => '<ol>'+items.map(item=>'<li>'+item+'</li>').join('')+'</ol>';
const page = (title, content, cls='', style='') => `<section class="page ${cls}"${style?' style="'+style+'"':''}><h1>${title}</h1>${content}</section>`;
const label = {LightingClimateWeather:'Lighting Graph',TerrainWater:'Node Graph (terrain and water)',Vegetation:'Vegetation Graph',TextureMaterialShader:'Texture Graph'};
const css = `@page{size:A4;margin:15mm 14mm 16mm}*{box-sizing:border-box}body{font:10pt/1.38 "Segoe UI",Arial,sans-serif;color:#182c37;margin:0}h1{font-size:21pt;line-height:1.17;color:#124a5b;margin:0 0 5mm}h2{font-size:13pt;margin:4mm 0 2mm;color:#16586b}h3{font-size:11pt;margin:3mm 0 2mm}p{margin:2.3mm 0}li{margin:2.3mm 0}table{width:100%;border-collapse:collapse;margin:3mm 0;font-size:9pt;table-layout:fixed}th,td{border:1px solid #bed0d4;padding:1.8mm;vertical-align:top;overflow-wrap:anywhere}th{background:#e5f0ee;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}code{font:8.5pt/1.4 Consolas,monospace;overflow-wrap:anywhere}.page{break-before:page}.page:first-child{break-before:auto}.diagram svg{display:block;width:100%;height:auto}.cover{padding-top:25mm}.cover h1{font-size:31pt}.note{border-left:3px solid #b27e32;background:#fff5e5;padding:3mm;margin:3mm 0}.eyebrow{font-size:10pt;letter-spacing:1px;text-transform:uppercase;color:#486f73}.muted{color:#46616a}.node-card{break-inside:avoid;margin:0 0 5mm}.node-card table th:nth-child(1){width:27%}.node-card table th:nth-child(2){width:20%}.node-card .ports{font-size:9pt}.node-card .note{font-size:9pt}.location{font-size:8.5pt;color:#46616a}.wiring th:first-child{width:8%}.wiring th:nth-child(2){width:46%}footer{margin-top:4mm;font-size:8pt;color:#46616a}`;
function concise(text) {
  const plain=String(text||'Use the specified value for this recipe.');
  if (plain.length <= 245) return plain;
  const sentences=plain.match(/[^.!?]+[.!?](?:\s|$)/g);
  return sentences?.[0]?.trim() || plain.slice(0,242)+'…';
}
function nodePages(world, graph, references){
  const ordered=orderedNodes(graph);
  const cards=ordered.map(node=>{
    const contract=catalogue.get(node.name), reference=references.get(node.id);
    const rows=node.settings.map(setting=>{
      const field=contract.fields.find(f=>f.name===setting.name), group=fieldLocation(node,setting.name);
      return [(group==='Node body'?'':'<span class="location">'+escape(group)+' → </span><br>')+escape(field.label),escape(setting.value),escape(concise(field.tooltip))];
    });
    const inputs=contract.inputs.map(port=>escape(port.name)+(graph.wires.some(w=>w.target===node.id&&w.input===port.name)?'':' <span class="muted">(leave empty)</span>')).join(' · ');
    const outputs=contract.outputs.map(port=>escape(port.name)+(graph.wires.some(w=>w.source===node.id&&w.output===port.name)?'':' <span class="muted">(unused)</span>')).join(' · ');
    return {weight:node.settings.length+5, html:`<article class="node-card" data-node="${reference}"><h2>${reference} · ${escape(node.name)}</h2>`+
      p(escape(concise(contract.tooltip)))+(rows.length?table(['Visible field / group','Enter','Why'],rows):p('Keep the fresh node defaults; the connected fields supply its data.'))+
      `<p class="ports"><b>Inputs:</b> ${inputs||'None'}<br><b>Outputs:</b> ${outputs||'None'}</p>`+
      nodeNote(world,node)+'</article>'};
  });
  let html='', start=0;
  while(start<cards.length){
    const count=start+1<cards.length&&cards[start].weight+cards[start+1].weight<=20?2:1;
    html+=page(label[graph.domain]+' · node settings',
      p('Expand these node bodies in Pointer mode. Open the named foldout where indicated. The printed references identify nodes in this guide; keep their Unity titles unchanged.')+cards.slice(start,start+count).map(card=>card.html).join(''));
    start+=count;
  }
  return html;
}
function nodeNote(world,node){const a=world.alpine;
  const notes={
    'continent':'The output is dimensionless landness. Multiplying it by relief creates a land/ocean distribution; never interpret the mask as elevation in metres. This node’s Sea Level sets its mask threshold.',
    'hills':'Size is world metres. Amplitude scales normalized height. The mask multiplies this field before erosion, preserving a continuous coastal transition.',
    'plates':'Plate Size is metres; relief/uplift/rift values are normalized height changes. This is a procedural tectonic shape model, not a geologically calibrated simulation. Boundary and Plate Id are intentionally unused outputs.',
    'ridges':'The smaller ridge field adds terrain detail to plate relief. Opacity on the downstream Blend limits its contribution before erosion.',
    'landRelief':'Multiply the tectonic/ridge relief by Continental Shape Mask. The mask fades the outside of this finite world below sea level while retaining highlands and valleys inland. This is the ocean boundary, not a second sea-height setting.',
    'gentleShore':'Angles are degrees measured on the eroded ground before coastal shaping. The selector fades between its minimum/maximum bounds. Steep shores return zero so the next Blend preserves their original height. Exactly flat ground needs no additional flattening.',
    'waves':'Wave Height is a normalized half-band: both recipes use 3.6 m around their sea plane. This calculates a candidate wave notch; only the Slope mask admits it into the terrain. Apply it before lake/river excavation so it cannot terrace their carved beds.',
    'shoreBlend':'A is the original eroded terrain; B is the coastal candidate; Mask is Slope → Mask. CopyOther with Opacity 1 replaces A only where the mask allows it. Cliffs remain original terrain; gentle shores receive the bounded wave effect.',
    'shelf':'Sea Level is the same 0.18 waterline as Ocean Level, Coastal Erosion and Height Output. Shelf Depth 0.03 puts the shelf floor 27 m below the 162 m waterline; the break then falls to Abyssal Depth 0.06, which is 54 m elevation and 108 m below sea. This pass shapes only ground below the waterline; the beach notch and all dry land above it keep their shaped height. Keep exactly one shelf node in the height chain.',
    'ice':'Snowline and Carve Depth are normalized elevation fractions, not Celsius or metres. This shapes high valleys; it does not create moving glaciers or a lake water body.',
    'spawner':'Target Lake Count is a request, not a guarantee: fewer closed basins may qualify. Native lake/ocean placement waits for terrain settlement and rejects already occupied basins. Keep this node connected. Do not use Lake Outlet Chunk Percentage: it has no execution effect.',
    'lakeFill':'The mask selects solved standing basins; the output Water Level is normalized height. The native spawner and graph fill share terrain evidence but publish at different times. Inspect the settled water report rather than expecting all target lakes before the first terrain commit.',
    'lakeBasin':'This graph node supplies a bounded generic basin correction. All eleven formation families belong to UCWaterBody/WaterCarveLayer in the later native carve step. Max Depth × world maximum height gives the metre cap: '+(a?'0.02 × 1800 = 36 m.':'0.015 × 900 = 13.5 m.')+' Ruggedness is normalized height; preserve the solved shoreline and manual per-node depths.',
    'network':'This node generates branching procedural trenches. Smaller Channel Initiation Fraction admits smaller headwater catchments. Auto Trunk Width takes precedence over the manual trunk width. Rivers follow drainage; a larger requested count cannot manufacture a valid outlet. Generate Lake Outlets samples already accepted bodies: newly placed lakes become available to the next deliberate terrain build.',
    'manualCourse':'This captures authored UCWaterBody river courses; RiverCourseSolver is its existing math owner, not a separate palette node. Carve Trench must remain on to cut the manual course into the graph. The manual river and automatic network heights form one downstream chain; the masks combine separately.',
    'allRivers':'Max unions procedural and manual membership without adding masks above one. This Blend output is named Height even though it carries a dimensionless river mask; the connected target input interprets it as a mask.',
    'banks':'Bank Ease is a normalized-height correction. Width controls are metres. This pass uses the combined river mask and preserves channel relief; inspect confluences and bed continuity after the native settle.',
    'riverFill':'Water Level is normalized height, not world metres. At this world scale, Bank Freeboard 0.0015 is '+(a?'2.7':'1.35')+' m. Depth and masks describe water; graph output alone does not certify the final native water mesh.',
    'heightOut':'Height Scale must match the world’s Max Height Meters. Sea elevation is '+(a?'0.28 × 1800 = 504 m':'0.18 × 900 = 162 m')+'. Sea Freeboard is metres and belongs to dry-land protection. Accepted lake interiors and river relief are protected by the repaired owner; do not add another floor clamp after this terminal. Coast settings remain deliberately modest.',
    'climate':'Run Baseline Climate before terrain. Allow Missing Baseline is false so a missing climate produces a useful failure. Temperature is encoded as (°C + 20)/60; Year Fraction is a fixed bake phase, not the live game clock.',
    'altitudeTemp':'Temperature Map produces a normalized ecology modifier. Its output is named Height. Multiplying it by baseline temperature introduces an authored altitude gradient; this blend is a habitat recipe, not a °C lapse-rate calculation. Geography of the runtime sun remains in the weather manager.',
    'terrainMoisture':'Wind Direction is degrees. The drainage and rain-shadow terms are terrain approximations for long-term habitat; live precipitation must not rewrite this baked field.',
    'biomes':'Use this Biome Classifier, whose encoding matches the ten production BiomeType values. Do not replace it with Whittaker Biome Classifier without migrating the encoding and consumers.',
    'splatOut':'Expand Rules and enter the biome rows on the surface-palette page. Slots 0–7 are rock, cliff, mud/silt, sand, snow, reserved road, grass and forest floor. Sand contributes only within '+(a?'4.5':'3.6')+' m of sea elevation, fading to zero at '+(a?'22':'24')+'° slope. Steeper coasts keep rock/biome coverage; sand is not painted around the whole map. Bare Layer 2 supplies the immediate water-edge/bed strip.',
    'forest':'Set Main Graph to this world’s terrain asset. Accepted Biome Membership is a selected class mask; use it on Mask, not on a scatter Biome inlet that expects encoded class IDs. The recipe leaves the latter inlet empty and relies on the accepted mask.',
    'grassland':'Set Main Graph to this world’s terrain asset. This reader selects a separate accepted biome for grass distribution and shares the same accepted world revision.',
    'trees':'Density is instances/km² with Use Ecology off. '+(a?'12,000':'16,000')+' trees/km² is '+(a?'120':'160')+' trees/ha before masks, spacing and slope rejection. Assign tree prototype 0. A forest mask of zero legitimately places no trees; inspect the accepted biome distribution before changing density.',
    'shrubs':'Assign shrub prototype 0. Density is instances/km² in this recipe, not the manager’s per-hectare or per-square-metre controls. Native shrubs and trees have distinct placement consumers.',
    'grass':'Assign grass detail layer 0 and its texture/prefab. Density is the graph’s candidate count per km²; Max Density Per Cell controls detail painting after acceptance. Detail resolution and patch dimensions are set on the vegetation manager.',
    'rocks':'Assign object/debris prototypes in the world library. This node has no habitat mask in the base recipe; height/slope and water rejection still apply. Rocks need actual meshes/materials and appropriate collider ownership.',
    'normal':'This is the authoritative long-term Climate Baseline in the Lighting Graph. Seasonal curves retain neutral fresh defaults; changing their keys deliberately requires rebuilding dependent terrain/vegetation. Current weather does not mutate these statistics.',
    'region':'Rect is world X, Z, width, depth in metres. Blending moves inward from its boundary. The regional climate overrides the base within this area; it does not introduce another clock.',
    'weatherA':'This authored western weather region is wet/cloudy. Rect and visibility are metres, precipitation is mm/hour, temperature is °C and wind speed is m/s. Velocity remains zero for a stationary demonstration.',
    'weatherB':'This eastern region is drier and more visible. Previous Regions chains the authored regions. Moving the Environment Sample Target between regions samples their declared state; graph application and runtime camera adaptation have different cadences.',
    'weatherOut':'Append-only typed inputs are Climate Baseline (8) and Weather Regions (9). The earlier bias ports remain disconnected at neutral defaults. Never route terrain into this terminal before initial baseline acceptance.',
    'lightOut':'Leave its optional bias inputs disconnected in the base recipe. Physical sun, moon, atmosphere, exposure and sky come from the existing lighting/weather managers and one shared clock; there are no invented Sun/Moon palette nodes here.',
    'splat':'Layer R/G/B/A correspond to control channels 0/1/2/3. These dress Rock, Cliff Rock, Mud/Silt and Sand for this biome palette. Membership inputs remain empty because accepted terrain control maps already carry surface coverage.',
    'cliff':'A disconnected Surface input is the supported empty base for this modifier chain, matching the existing Full PBR Surface template. Assign Rock Texture/Normal. Slope is measured in degrees; triplanar scale is metres.',
    'snow':'Snowline Altitude and Falloff are world metres. Coverage is '+(a?'1 for the alpine world.':'0 for this warm world.')+' Height input is Matrix; Coverage/Snowline inputs are Scalar. They remain empty and use the authored fields here. This descriptor does not simulate a snowpack.',
    'wetAmount':'Value is a dimensionless Scalar in 0–1. Do not connect the World Graph Input precipitation Matrix to this Scalar inlet. This is the baked material’s base wetness; camera-local runtime weather also supplies the existing shader globals.',
    'wet':'Wet Smoothness/darkening are material response parameters. Leave native weather response to the existing weather adapter; the scalar connection supplies only the authored baseline material wetness.',
    'shader':'Use the generated UniverseCreator terrain shader target and SurfaceFragment stage. ExistingMaterial is a different documented workflow, not an interchangeable export target. Write Terrain Layers remains on: the existing applier updates channels 0–3 and preserves native reserved layers 4–7 and their control paint. Additional native layers use URP AddPass; inspect their appearance separately. Applying to a target terrain is an explicit editor operation.',
    'water':'A Water Surface descriptor feeds the terrain graph’s water-material contract. Assign matching licensed water textures/materials to native bodies and verify the installed renderer path; this recipe does not claim that every native UCWaterBody automatically adopts the terrain’s material.',
  };
  const msg=notes[node.id]||(node.id.startsWith('layer')?'Assign the matching albedo texture; tiling is in world metres, metallic is 0 for this natural non-metal surface. Never reuse a differently lit photographic texture as a calibrated material.':node.id.startsWith('normal')?'Assign the matching normal map and available AO/roughness/height maps. Import normals as Normal Map; import data maps without sRGB. Roughness Is Smoothness is false for actual roughness maps. An absent map keeps the scalar fallback; do not guess channel packing.':'This stage uses the existing owner and declared units. Keep the exact incoming connections shown above and inspect the final native result.');
  return '<div class="note">'+msg+'</div>';
}

// UC-T08-15.11: publish one ordered procedure, with every arrow and setting tied to its actual graph.
const chapters = require('./guide_chapters.cjs');
for (const world of book.worlds) {
  const uiChecks=[];
  const steps=chapters({world, schema, catalogue, page, p, ol, table, escape, root, uiChecks});
  let content=steps.start;
  let diagramStyles='';
  const record={version:world.version,title:world.title,uiChecks,graphs:[]};
  for(const domain of ['LightingClimateWeather','TerrainWater','TextureMaterialShader','Vegetation']){
    const graph=world.graphs.find(g=>g.domain===domain);
    requireContract(!!graph,'One graph for '+domain);
    const prefix={LightingClimateWeather:'L',TerrainWater:'T',Vegetation:'V',TextureMaterialShader:'X'}[domain];
    const references=new Map(orderedNodes(graph).map((node,i)=>[node.id,prefix+String(i+1).padStart(2,'0')]));
    const panels=graphPanels(graph,references,catalogue);
    requireContract(panels.flatMap(panel=>panel.wires).sort((a,b)=>a-b).join(',')===graph.wires.map((_,i)=>i+1).join(','),'Complete diagram arrows '+domain);
    requireContract(panels.length===1 && panels[0].nodes.length===graph.nodes.length,'Every node on one complete map '+domain);
    for(const wire of graph.wires) for(const [id,side,port] of [[wire.source,'outputs',wire.output],[wire.target,'inputs',wire.input]])
      requireContract(panels[0].portLabels.some(label=>label.node===references.get(id)&&label.side===side&&label.name===port),'Drawn exact port '+id+'.'+port);
    content+=steps.before[domain]||'';
    for(const [index,panel] of panels.entries()){
      const pageName='map'+world.version.replace('.','').toLowerCase()+domain.toLowerCase();
      diagramStyles+=`@page ${pageName}{size:${panel.pageWidthMm}mm ${panel.pageHeightMm}mm;margin:12mm 14mm 15mm}`;
      content+=page(label[domain]+' · connected flowchart',
        p('Complete map: '+graph.nodes.length+' nodes and '+graph.wires.length+' wires in one graph asset. Zoom in to follow the labelled ports. Inputs are across the top of each box; outputs are across the bottom. Each arrow ends at its exact named input; its number matches the connection table.')+panel.svg+
        p('Create each printed node once. Optional unconnected ports are listed on its settings page. Every node field and recipe value follows the port-to-port connection tables.'),'diagram','page:'+pageName);
    }
    for(let start=0;start<graph.wires.length;start+=12) {
      const wires=graph.wires.slice(start,start+12);
      const endpoint=id=>references.get(id)+' · '+graph.nodes.find(n=>n.id===id).name;
      content+=page(`${label[domain]} · exact connections${start?' · continued':''}`,
        p(`Use ${graph.nodes.length} nodes in this one graph asset. Connect arrows ${start+1}–${start+wires.length} of ${graph.wires.length}; an input accepts one wire and an output may feed several inputs.`)+
        table(['Arrow','From node → output port','To node → input port'],wires.map((wire,i)=>[String(start+i+1).padStart(2,'0'),escape(endpoint(wire.source))+'<br><b>'+escape(wire.output)+'</b>',escape(endpoint(wire.target))+'<br><b>'+escape(wire.input)+'</b>'])));
    }
    content+=nodePages(world,graph,references);
    content+=steps.after[domain]||'';
    record.graphs.push({domain,title:label[domain],nodes:orderedNodes(graph).map(node=>({reference:references.get(node.id),name:node.name,settings:node.settings.map(setting=>({name:setting.name,label:catalogue.get(node.name).fields.find(f=>f.name===setting.name).label,value:setting.value,group:fieldLocation(node,setting.name)}))})),
      wires:graph.wires.map((wire,i)=>({number:i+1,source:references.get(wire.source),output:wire.output,target:references.get(wire.target),input:wire.input})),panels:panels.map(({wires,nodes,portLabels,pageWidthMm,pageHeightMm})=>({wires,nodes,portLabels,pageWidthMm,pageHeightMm}))});
  }
  content+=steps.finish;
  const output=path.join(workFolder,'UniverseCreator_World_Build_'+world.version+'.html');
  fs.writeFileSync(output,`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(world.version+' · '+world.title)}</title><style>${css}${diagramStyles}</style></head><body>${content}</body></html>`,'utf8');
  record.input=output; record.output=path.join(__dirname,'UniverseCreator_World_Build_'+world.version+'.pdf');
  record.candidate=path.join(workFolder,'UniverseCreator_World_Build_'+world.version+'.pdf');
  record.htmlSha256=crypto.createHash('sha256').update(fs.readFileSync(output)).digest('hex');
  manifest.worlds.push(record);
  console.log('Intermediate print source: '+path.relative(root,output));
}
manifest.sourceFiles=sourceFiles.map(({relative,text})=>({path:relative,sha256:crypto.createHash('sha256').update(text).digest('hex')}));
manifest.recipeChecks=checks;
fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2),'utf8');
console.log('Manifest: '+path.relative(root,manifestPath));
