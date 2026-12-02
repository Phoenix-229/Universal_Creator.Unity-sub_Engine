// UC-T08-15.11: printable diagrams describe one connected asset per graph; references never rename its nodes.
'use strict';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/**
 * Orders a recipe's nodes without changing the recipe or accepting a cycle.
 * @param {object} graph Nodes and exact source/target port connections in one graph asset.
 * @returns {object[]} The nodes in dependency order, preserving author order at ties.
 * @throws {Error} When an edge introduces a cycle or refers to an unknown node.
 */
function orderedNodes(graph) {
  const pending = new Map(graph.nodes.map(n => [n.id, 0]));
  for (const wire of graph.wires) {
    if (!pending.has(wire.source) || !pending.has(wire.target)) throw new Error('Unknown diagram endpoint');
    pending.set(wire.target, pending.get(wire.target) + 1);
  }
  const queue = graph.nodes.filter(n => pending.get(n.id) === 0), result = [];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i]; result.push(node);
    for (const wire of graph.wires.filter(w => w.source === node.id)) {
      pending.set(wire.target, pending.get(wire.target) - 1);
      if (pending.get(wire.target) === 0) queue.push(graph.nodes.find(n => n.id === wire.target));
    }
  }
  if (result.length !== graph.nodes.length) throw new Error('Recipe diagram contains a cycle');
  return result;
}

function wrap(text, limit) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (lines[last] && (lines[last] + ' ' + word).length > limit) lines.push(word);
    else lines[last] += (lines[last] ? ' ' : '') + word;
  }
  return lines;
}

function panel(graph, included, references, panelNumber, catalogue) {
  const targets = new Set(included.map(n => n.id));
  const edges = graph.wires.map((wire, index) => ({...wire, number:index + 1})).filter(w => targets.has(w.target));
  const needed = new Set(included.map(n => n.id));
  for (const edge of edges) needed.add(edge.source);
  const sorted = orderedNodes(graph).filter(n => needed.has(n.id));
  const rank = new Map(sorted.map(n => [n.id, 0]));
  for (const node of sorted) for (const edge of edges.filter(w => w.target === node.id))
    rank.set(node.id, Math.max(rank.get(node.id), rank.get(edge.source) + 1));
  const layers = Array.from({length:Math.max(...rank.values()) + 1}, () => []);
  const items = new Map();
  for (const node of sorted) {
    const item = {id:node.id, node, rank:rank.get(node.id)};
    layers[item.rank].push(item); items.set(item.id, item);
  }
  // Intermediate lanes let a long wire pass between boxes rather than through a node.
  const paths = edges.map(edge => {
    const ids = [edge.source];
    for (let r = rank.get(edge.source) + 1; r < rank.get(edge.target); r++) {
      const id = '_wire' + edge.number + '_' + r, item = {id, rank:r};
      layers[r].push(item); items.set(id, item); ids.push(id);
    }
    ids.push(edge.target); return {edge, ids};
  });
  const links = paths.flatMap(p => p.ids.slice(1).map((id,i) => [p.ids[i],id]));
  for (let pass = 0; pass < 6; pass++) {
    const forward = pass % 2 === 0;
    const sequence = forward ? layers.slice(1) : layers.slice(0,-1).reverse();
    for (const layer of sequence) {
      const score = item => {
        const neighbours = links.filter(pair => pair[forward ? 1 : 0] === item.id).map(pair => items.get(pair[forward ? 0 : 1]));
        return neighbours.length ? neighbours.reduce((sum,n) => sum + layers[n.rank].indexOf(n), 0) / neighbours.length : layer.indexOf(item);
      };
      const scores = new Map(layer.map(item => [item.id,score(item)]));
      layer.sort((a,b) => scores.get(a.id) - scores.get(b.id));
    }
  }
  // One zoomable map keeps every node visible once. Ports, rather than box centres,
  // own the wire endpoints; long connections retain the intermediate empty lanes.
  const boxWidth = 300, columnStep = 346, margin = 32, layerGap = 78;
  const width = Math.max(...layers.map(l => l.length)) * columnStep + margin * 2;
  let cursorY = margin;
  for (const layer of layers) {
    for (const item of layer) {
      if (!item.node) continue;
      const connected = side => new Set(edges.filter(e => e[side === 'inputs' ? 'target' : 'source'] === item.id).map(e => e[side === 'inputs' ? 'input' : 'output']));
      const contract = catalogue.get(item.node.name);
      const ports = side => contract[side].filter(p => connected(side).has(p.name)).map(p => ({name:p.name, lines:wrap(p.name, Math.max(9, Math.floor(boxWidth / Math.max(1, connected(side).size) / 7.3) - 1))}));
      item.inputs = ports('inputs'); item.outputs = ports('outputs');
      item.titleLines = wrap(item.node.name, 29);
      item.inputHeight = item.inputs.length ? 18 + Math.max(...item.inputs.map(p => p.lines.length)) * 18 : 10;
      item.outputHeight = item.outputs.length ? 18 + Math.max(...item.outputs.map(p => p.lines.length)) * 18 : 25;
      item.headerHeight = 42 + item.titleLines.length * 20;
      item.height = item.inputHeight + item.headerHeight + item.outputHeight;
    }
    const layerHeight = Math.max(50, ...layer.map(item => item.height || 0));
    layer.forEach((item, index) => {
      item.x = margin + (index + 0.5) * (width - margin * 2) / layer.length - boxWidth / 2;
      item.y = cursorY + (layerHeight - (item.height || 0)) / 2;
      item.layerTop = cursorY; item.layerBottom = cursorY + layerHeight;
    });
    cursorY += layerHeight + layerGap;
  }
  const height = cursorY - layerGap + margin;
  const point = (item, side, name) => {
    if (!item.node) return {x:item.x + boxWidth / 2, y:side === 'outputs' ? item.layerBottom : item.layerTop};
    const ports = item[side], index = ports.findIndex(p => p.name === name);
    if (index < 0) throw new Error('Missing drawn port: ' + item.node.name + '.' + name);
    return {x:item.x + (index + 0.5) * boxWidth / ports.length, y:item.y + (side === 'outputs' ? item.height : 0)};
  };
  const colours = ['#236c83','#946120','#684f94','#2f7850','#a4484f','#48698b'];
  const markerPrefix = 'arrow' + graph.domain + panelNumber;
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Complete connected graph with named input and output ports"><defs>`;
  colours.forEach((colour,i) => { svg += `<marker id="${markerPrefix}_${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10Z" fill="${colour}"/></marker>`; });
  svg += '</defs>';
  for (const {edge,ids} of paths) {
    let d = '';
    for (let i = 1; i < ids.length; i++) {
      const source = items.get(ids[i-1]), target = items.get(ids[i]);
      const start = point(source, 'outputs', edge.output), end = point(target, 'inputs', edge.input);
      // Lateral turns stay in the inter-layer gap, never across an unrelated node.
      const mid = (source.layerBottom + target.layerTop) / 2;
      d += `${i === 1 ? 'M' : 'L'}${start.x},${start.y} L${start.x},${source.layerBottom} C${start.x},${mid} ${end.x},${mid} ${end.x},${target.layerTop} L${end.x},${end.y} `;
    }
    const key = String(edge.number).padStart(2,'0');
    const labelPosition = point(items.get(edge.target), 'inputs', edge.input), colour = colours[(edge.number - 1) % colours.length];
    svg += `<g data-diagram-wire="${key}" data-output-port="${escape(edge.output)}" data-input-port="${escape(edge.input)}"><path d="${d}" fill="none" stroke="${colour}" stroke-width="2.1" marker-end="url(#${markerPrefix}_${(edge.number-1)%colours.length})"/><rect x="${labelPosition.x-13}" y="${labelPosition.y-27}" width="26" height="18" rx="4" fill="white"/><text x="${labelPosition.x}" y="${labelPosition.y-13}" text-anchor="middle" font-size="14" font-weight="700" fill="${colour}">${key}</text></g>`;
  }
  for (const node of sorted) {
    const item = items.get(node.id), titleY = item.y + item.inputHeight;
    svg += `<g data-diagram-node="${escape(references.get(node.id))}"><rect x="${item.x}" y="${item.y}" width="${boxWidth}" height="${item.height}" rx="8" fill="#eaf3f0" stroke="#609485" stroke-width="1.5"/><text x="${item.x+boxWidth/2}" y="${titleY+23}" text-anchor="middle" font-size="16" font-weight="700" fill="#124a5b">${escape(references.get(node.id))}</text>`;
    item.titleLines.forEach((line,i) => {svg += `<text x="${item.x+boxWidth/2}" y="${titleY+46+i*20}" text-anchor="middle" font-size="18" font-weight="600" fill="#182c37">${escape(line)}</text>`;});
    for (const side of ['inputs','outputs']) {
      for (const port of item[side]) {
        const pos = point(item,side,port.name);
        const textY = side === 'inputs' ? pos.y + 22 : pos.y - 10 - (port.lines.length-1)*18;
        svg += `<circle cx="${pos.x}" cy="${pos.y}" r="4" fill="${side==='inputs'?'#fff':'#236c83'}" stroke="#236c83" stroke-width="1.5"/>`;
        port.lines.forEach((line,i) => {svg += `<text x="${pos.x}" y="${textY+i*18}" text-anchor="middle" font-size="14" fill="#164c5d">${escape(line)}</text>`;});
      }
    }
    if (!item.inputs.length && !item.outputs.length) svg += `<text x="${item.x+boxWidth/2}" y="${item.y+item.height-9}" text-anchor="middle" font-size="13" fill="#46616a">Uses manager settings; no wires</text>`;
    svg += '</g>';
  }
  return {svg:svg+'</svg>', wires:edges.map(e=>e.number), nodes:included.map(n=>references.get(n.id)), width, height,
    portLabels:sorted.flatMap(node => ['inputs','outputs'].flatMap(side => items.get(node.id)[side].map(port => ({node:references.get(node.id),side,name:port.name})))),
    pageWidthMm:Math.ceil(width*25.4/96)+28, pageHeightMm:Math.ceil(height*25.4/96)+70};
}

/**
 * Draws the complete recipe once on a zoomable PDF map, with exact port endpoints.
 * @param {object} graph One recipe with acyclic nodes and exact wires.
 * @param {Map<string,string>} references Printed T/L/V/X references for actual nodes.
 * @param {Map<string,object>} catalogue Verified node definitions and their declared port order.
 * @returns {object[]} One SVG map, its physical print dimensions and all drawn port labels.
 * @throws {Error} For a cycle, unknown endpoint or a missing port in the verified definitions.
 */
function graphPanels(graph, references, catalogue) {
  return [panel(graph,orderedNodes(graph),references,1,catalogue)];
}

module.exports = {graphPanels, orderedNodes};
